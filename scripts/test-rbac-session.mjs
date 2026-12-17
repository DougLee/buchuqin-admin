// Bundle actual browser modules; deferred fetches reproduce response ordering without a server.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { test } from 'node:test';
import { File } from 'node:buffer';
const require = createRequire(import.meta.url);
const { build } = require(require.resolve('esbuild', { paths: [dirname(require.resolve('vite'))] }));
const result = await build({
  stdin: { contents: 'export * from "./src/api.ts"; export * from "./src/session.ts";', resolveDir: resolve('.') },
  bundle: true, platform: 'node', format: 'esm', write: false,
});
const storage = new Map();
globalThis.localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) };
globalThis.window = { location: { hash: '#/products' } };
const pending = [];
globalThis.fetch = (url, options) => new Promise(resolve => pending.push({ url, options, resolve }));
const m = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
const response = (data, status = 200) => new Response(JSON.stringify({
  data,
  message: status === 401 ? '登录已失效，请重新登录' : 'rejected',
}), { status });
const tick = () => new Promise(resolve => setImmediate(resolve));
async function next() { await tick(); assert.ok(pending.length, 'expected a pending fetch'); return pending.shift(); }
async function login(id = 'A', token = `token-${id}`, campusId = 'campus-A') {
  const promise = m.login(id, 'fake');
  (await next()).resolve(response({ token, user: { id, campusId, role: 'rbac' } }));
  const value = await promise;
  m.applySession(value.user);
}
function reset() { assert.equal(pending.length, 0); m.clearSession(); m.clearToken(); window.location.hash = '#/products'; }
function me(perms = []) { return { account: { id: 'A' }, contextCampusId: 'campus-A', perms, menus: [], super: false, platform: false, roles: [], switchableCampuses: [], rbacVersion: 1 }; }

test('session response ordering', async t => {
  await t.test('effective campus uses account campus for single-campus accounts and header selection for multi-campus accounts', () => {
    reset();
    m.applySession({ id: 'A', campusId: 'campus-owned', role: 'rbac' });
    m.accountOrgLevel.value = 'campus';
    m.activeCampus.value = '';
    assert.equal(m.effectiveCampusId.value, 'campus-owned');
    m.activeCampus.value = 'campus-header-ignored';
    assert.equal(m.effectiveCampusId.value, 'campus-owned');
    m.accountOrgLevel.value = 'org';
    assert.equal(m.effectiveCampusId.value, 'campus-header-ignored');
    m.activeCampus.value = '';
    assert.equal(m.effectiveCampusId.value, '');
  });
  for (const [name, request] of [
    ['JSON', () => m.api.adminCampuses()],
    ['upload', () => m.uploadImage(new File(['fake'], 'test.webp', { type: 'image/webp' }))],
    ['import', () => m.api.importRooms('building-A', new File(['fake'], 'rooms.xlsx'))],
    ['download', () => m.downloadRoomTemplate('building-A')],
  ]) {
    await t.test(`${name}: old 401 cannot log out new account`, async () => {
      reset(); await login();
      const old = request(); const rejected = assert.rejects(old, /会话已切换/);
      const stale = await next();
      await login('B'); stale.resolve(response(null, 401)); await rejected;
      assert.equal(m.sessionUser.value.id, 'B'); assert.equal(storage.get('adminToken'), 'token-B');
      assert.equal(window.location.hash, '#/products');
    });
  }
  await t.test('old successful data cannot enter new campus even with identical token', async () => {
    reset(); await login();
    const old = m.api.adminCampuses(); const rejected = assert.rejects(old, /会话已切换/);
    const stale = await next(); m.applySession({ ...m.sessionUser.value, campusId: 'campus-B' });
    stale.resolve(response(['campus-A'])); await rejected;
  });
  await t.test('body decoding also checks session after await', async () => {
    reset(); await login();
    const old = m.api.adminCampuses(); const rejected = assert.rejects(old, /会话已切换/);
    let finishBody;
    (await next()).resolve({ status: 200, ok: true, json: () => new Promise(resolve => { finishBody = resolve; }) });
    await tick(); await login('B'); finishBody({ data: ['campus-A'] }); await rejected;
  });
  await t.test('current 401 clears the session', async () => {
    reset(); await login();
    const current = m.api.adminCampuses(); const rejected = assert.rejects(current, /登录已失效/);
    (await next()).resolve(response(null, 401)); await rejected;
    assert.equal(m.sessionUser.value, null); assert.equal(storage.has('adminToken'), false);
    assert.equal(window.location.hash, '#/login');
  });
  await t.test('logout invalidates pending login', async () => {
    reset(); const old = m.login('A', 'fake'); const rejected = assert.rejects(old, /会话已切换/);
    const stale = await next(); m.clearSession(); m.clearToken();
    stale.resolve(response({ token: 'late', user: { id: 'A' } })); await rejected;
    assert.equal(storage.has('adminToken'), false);
  });
  await t.test('latest login attempt wins even if earlier response arrives first', async () => {
    reset(); const first = m.login('A', 'fake'); const rejected = assert.rejects(first, /请求已更新/);
    const earlier = await next(); const second = m.login('B', 'fake'); const latest = await next();
    earlier.resolve(response({ token: 'A', user: { id: 'A' } })); await rejected;
    latest.resolve(response({ token: 'B', user: { id: 'B' } })); await second;
    assert.equal(storage.get('adminToken'), 'B');
  });
  await t.test('late campus switch cannot overwrite newly logged-in account', async () => {
    reset(); await login(); const old = m.api.switchAdminCampus('campus-B'); const rejected = assert.rejects(old, /会话已切换/);
    const stale = await next(); await login('B');
    stale.resolve(response({ token: 'old-campus-B', user: { id: 'A' } })); await rejected;
    assert.equal(storage.get('adminToken'), 'token-B');
  });
  await t.test('older permission refresh cannot restore permissions after newer revoke', async () => {
    reset(); await login(); const old = m.loadRbac(); const stale = await next();
    const fresh = m.loadRbac(); (await next()).resolve(response(me([]))); await fresh;
    (await next()).resolve(response([])); await tick(); // capability refresh launched after RBAC success
    stale.resolve(response(me(['PATCH /admin/products/:id']))); await old;
    assert.equal(m.hasPerm('PATCH /admin/products/123'), false);
  });
  await t.test('transient permission refresh failure preserves last known good routes', async () => {
    reset(); await login();
    m.applyRbac({ ...me(['GET /admin/orders']), menus: [
      { id: 'orders', code: 'orders', viewPath: 'orders', path: '/orders', type: 1, authorized: true },
    ] });
    const refresh = m.loadRbac();
    (await next()).resolve(response(null, 500));
    assert.equal(await refresh, true);
    assert.equal(m.rbacLoaded.value, true);
    assert.equal(m.menuPath('orders'), '/orders');
    assert.equal(m.hasPerm('GET /admin/orders'), true);
  });
  await t.test('explicit permission denial still fails closed', async () => {
    reset(); await login();
    m.applyRbac({ ...me(['GET /admin/orders']), menus: [
      { id: 'orders', code: 'orders', viewPath: 'orders', path: '/orders', type: 1, authorized: true },
    ] });
    const refresh = m.loadRbac();
    (await next()).resolve(response(null, 403));
    assert.equal(await refresh, false);
    assert.equal(m.rbacLoaded.value, false);
    assert.equal(m.menuPath('orders'), undefined);
  });
  await t.test('dashboard summary ignores the header campus while drill-down stays explicit', async () => {
    reset(); await login();
    m.activeCampus.value = 'campus-header';
    const summary = m.api.dashboard(undefined, { skipActiveCampus: true });
    const summaryRequest = await next();
    assert.equal(summaryRequest.url, '/api/v1/admin/dashboard');
    summaryRequest.resolve(response({ campusRows: [], kpis: {} }));
    await summary;

    const drillDown = m.api.dashboard('campus-drill', { skipActiveCampus: true });
    const drillRequest = await next();
    assert.equal(drillRequest.url, '/api/v1/admin/dashboard?campus=campus-drill');
    drillRequest.resolve(response({ campus: { id: 'campus-drill' }, kpis: {} }));
    await drillDown;
  });
  await t.test('permission refresh cannot restore authorization after logout', async () => {
    reset(); await login(); const old = m.loadRbac(); const stale = await next();
    m.clearSession(); m.clearToken(); stale.resolve(response(me(['PATCH /admin/products/:id'])));
    assert.equal(await old, false); assert.equal(m.rbacLoaded.value, false); assert.equal(m.patterns.value.size, 0);
  });
  await t.test('internal links follow moved authorized menus and ignore display-only ancestors', () => {
    reset();
    m.applyRbac({ ...me(), menus: [
      { id: 'parent', code: 'orders', viewPath: 'orders', path: '/old-orders', type: 1, authorized: false },
      { id: 'new', code: 'custom-orders', viewPath: 'orders', path: '/operations/orders', type: 1, authorized: true, isShow: false },
    ] });
    assert.equal(m.menuPath('orders'), '/operations/orders');
    assert.equal(m.menuPath('purchase'), undefined);
    m.clearSession(); assert.equal(m.menuPath('orders'), undefined);
  });
  await t.test('platform permission is operation-specific and scope-only changes clear cached pages', () => {
    reset();
    const perms = ['GET /admin/campus-config', 'PATCH /admin/notices/:id'];
    m.applyRbac({ ...me(perms), platform: true, platformPerms: [perms[0]] });
    assert.equal(m.hasPlatformPerm(perms[0]), true);
    assert.equal(m.hasPerm('PATCH /admin/notices/123'), true);
    assert.equal(m.hasPlatformPerm('PATCH /admin/notices/123'), false);
    const epoch = m.authorizationEpoch.value;
    m.applyRbac({ ...me(perms), platform: false, platformPerms: [] });
    assert.ok(m.authorizationEpoch.value > epoch);
    assert.equal(m.hasPlatformPerm(perms[0]), false);
    m.clearSession(); assert.equal(m.hasPlatformPerm(perms[0]), false);
  });
  await t.test('permission method and segment matching stays narrow', () => {
    reset(); m.applyRbac(me(['PATCH /admin/products/:id']));
    assert.equal(m.hasPerm('PATCH /admin/products/123/'), true);
    assert.equal(m.hasPerm('GET /admin/products/123'), false);
    assert.equal(m.hasPerm('PATCH /admin/products/123/status'), false);
  });
});

test('night enrollment narrows existing grants and campus changes clear the old visibility', () => {
  reset();m.applySession({id:'A',campusId:'campus-A',role:'rbac'});
  const permissions=['GET /admin/night/stores','GET /admin/night/config','POST /admin/night/orders/:id/refund'];
  m.applyRbac({...me(permissions),nightAccess:{authorized:false,enrolled:true,enabled:false},menus:[]});
  assert.equal(m.hasPerm('GET /admin/night/stores'),false);
  m.applyRbac({...me(permissions),nightAccess:{authorized:true,enrolled:true,enabled:true},menus:[]});
  assert.equal(m.hasPerm('GET /admin/night/config'),true);
  m.applyRbac({...me(permissions),nightAccess:{authorized:false,enrolled:false,enabled:false,history:true},menus:[]});
  assert.equal(m.hasPerm('POST /admin/night/orders/order/refund'),true);
  assert.equal(m.hasPerm('GET /admin/night/config'),false);
  m.activeCampus.value='campus-B';assert.equal(m.nightEnabled.value,false);assert.equal(m.nightAccess.value.history,undefined);
  reset();
});

test('unchanged RBAC payload skips localStorage rewrite until payload or campus changes', () => {
  reset();
  const payload = { ...me(['GET /admin/orders']), nightAccess: { authorized: true, enrolled: true, enabled: true } };
  let writes = 0;
  const originalSetItem = globalThis.localStorage.setItem;
  globalThis.localStorage.setItem = (...args) => {
    if (args[0] === 'adminRbac') writes++;
    return originalSetItem(...args);
  };
  try {
    assert.equal(m.applyRbac(payload), true);
    assert.equal(writes, 1);
    assert.equal(m.applyRbac(payload), false);
    assert.equal(writes, 1);
    m.activeCampus.value = 'campus-B';
    assert.equal(m.nightEnabled.value, false);
    assert.equal(m.applyRbac(payload), true);
    assert.equal(m.nightEnabled.value, true);
    assert.equal(writes, 2);
  } finally {
    globalThis.localStorage.setItem = originalSetItem;
    reset();
  }
});
