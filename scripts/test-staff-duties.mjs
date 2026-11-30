import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';

function load(source, imports) {
  const exports = {};
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  vm.runInNewContext(compiled.outputText, { exports, require: name => imports[name] || {} });
  return exports;
}
function read(path) { return fs.readFileSync(new URL(path, import.meta.url), 'utf8'); }
const duties = load(read('../src/modules/organization/staff/duties.ts'), {});
const formScript = read('../src/modules/organization/staff/pages/StaffPage.vue').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
const tick = () => new Promise(resolve => setImmediate(resolve));
function setup(writable = true, overrides = {}) {
  const bodies = [], campuses = [], notices = [];
  const api = {
    staff: async () => ({ items: [], total: 0 }),
    buildings: async () => ({ items: [] }),
    nightStores: async (_, page, size, campus) => {
      campuses.push(campus);
      return { items: [
        { id: 'vacant', buildingName: '3号楼', campusId: campus, manager: null },
        { id: 'other', buildingName: '4号楼', campusId: campus, manager: { id: 'another' } },
      ] };
    },
    createStaff: async data => bodies.push(data),
    updateStaff: async (_, data) => bodies.push(data),
    ...overrides,
  };
  const page = load(formScript + '\nexport { showForm, form, save, stores, changeCampus, canAssignNight, pendingOnly, confirmDuties };', {
    vue: { ...vue, onMounted() {} },
    'element-plus': { ElMessage: msg => notices.push(msg.message), ElMessageBox: { confirm: async () => true } },
    '../../../../api': { api, fetchAllPages: async fn => (await fn({ page: 1, pageSize: 100 })).items },
    '../../../../session': { effectiveCampusId: vue.ref('campus'), sessionUser: vue.ref({ campusId: 'campus' }), hasPerm: () => writable, hasPlatformPerm: () => writable },
    '../duties': duties,
  });
  return { ...page, bodies, campuses, notices };
}
const existing = {
  id: 'manager', campusId: 'campus', name: '小李', staffNo: 'X01', role: 'building-manager',
  phone: '12345', status: 'online', dayDuty: true, buildingId: 'day-building',
  nightStores: [{ id: 'old', buildingId: 'night-building', building: { name: '2号楼' } }],
};

test('仅夜店的新楼长只绑定夜店，不能占用已由其他人负责的店', async () => {
  const s = setup();
  s.showForm();
  Object.assign(s.form, { name: '小李', staffNo: 'X01', phone: '12345', duty: 'night' });
  await tick();
  assert.deepEqual(s.campuses, ['campus']);
  await s.save();
  assert.equal(s.bodies.length, 0);
  s.form.nightStoreId = 'other';
  await s.save();
  assert.equal(s.bodies.length, 0);
  s.form.nightStoreId = 'vacant';
  await s.save();
  assert.deepEqual([s.bodies[0].dayDuty, s.bodies[0].buildingId, s.bodies[0].nightStoreId], [false, null, 'vacant']);
});

test('兼任人员改普通资料保留原分工，撤销夜店时发送原绑定供并发核对', async () => {
  const s = setup();
  s.showForm(existing);
  await tick();
  assert.equal(s.form.duty, 'both');
  assert.equal(s.form.buildingId, existing.buildingId);
  await s.save();
  for (const field of ['dayDuty', 'buildingId', 'nightStoreId']) assert.ok(!(field in s.bodies[0]));
  s.showForm(existing);
  s.form.duty = 'day';
  await s.save();
  assert.equal(s.bodies[1].nightStoreId, null);
  assert.equal(s.bodies[1].expectedNightStoreId, 'old');
  assert.ok(!('buildingId' in s.bodies[1]));
});

test('无夜店写权限时保留已有绑定，夜店专职改为兼任需要选白天楼栋', async () => {
  const s = setup(false);
  s.showForm(existing);
  await tick();
  assert.equal(s.campuses.length, 0);
  s.form.duty = 'day';
  await s.save();
  assert.match(s.notices.at(-1), /权限/);
  const t = setup();
  t.showForm({ ...existing, dayDuty: false, buildingId: null });
  t.form.duty = 'both';
  await t.save();
  assert.equal(t.bodies.length, 0);
  t.form.buildingId = 'day-building';
  await t.save();
  assert.equal(t.bodies[0].dayDuty, true);
  assert.equal(t.bodies[0].buildingId, 'day-building');
  assert.ok(!('nightStoreId' in t.bodies[0]));
});

test('切校区重查权限，旧校区返回的店铺不能进入新校区候选', async () => {
  let finish;
  const s = setup(true, {
    nightStores: async (_, page, size, campus) => campus === 'campus' ? await new Promise(resolve => { finish = resolve; })
      : { items: [{ id: 'next-store', campusId: campus, manager: null }] },
    rbacPermmenu: async campus => ({ nightAccess: { enabled: campus === 'next' }, super: true }),
  });
  s.showForm(existing);
  await tick();
  s.form.campusId = 'next'; s.changeCampus();
  await tick();
  finish({ items: [{ id: 'old-store', campusId: 'campus', manager: null }] });
  await tick();
  assert.deepEqual(Array.from(s.stores.value, v => v.id), ['next-store']);
  assert.equal(s.form.nightStoreId, '');
});

test('待核对筛选由后端分页，只在显式确认时记录核对结果', async () => {
  const queries = [];
  const s = setup(true, { staff: async query => { queries.push(query); return { items: [], total: 0 }; } });
  s.pendingOnly.value = true;
  await tick();
  assert.equal(queries.at(-1).dutyReview, 'pending');
  await s.confirmDuties(existing);
  assert.equal(s.bodies.length, 0);
  await s.confirmDuties({ ...existing, dutyReviewPending: true });
  assert.deepEqual({ ...s.bodies[0] }, { confirmDuties: true, expectedDayDuty: true, expectedDayBuildingId: 'day-building', expectedNightStoreId: 'old' });
});

test('白天调配邀请只列在职正式白天楼长和兼任楼长', async () => {
  const candidates = [
    { ...existing, id: 'both' },
    { ...existing, id: 'only-day', nightStores: [] },
    { ...existing, id: 'only-night', dayDuty: false },
    { ...existing, id: 'intern', role: 'intern-building-manager' },
  ];
  const script = read('../src/modules/organization/dispatch/pages/DispatchPage.vue').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const view = load(script + '\nexport { prepare, staff };', {
    vue: { ...vue, onMounted() {} },
    '../../../../session': { effectiveCampusId: vue.ref('campus') },
    '../../../../api': {
      api: { staff: async () => candidates, buildings: async () => [] },
      fetchAllPages: callback => callback({ page: 1, pageSize: 100 }),
    },
  });
  await view.prepare();
  assert.deepEqual(Array.from(view.staff.value, row => row.id), ['both', 'only-day']);
});
