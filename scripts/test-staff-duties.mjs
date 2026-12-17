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
    buildings: async () => ({ items: [
      { id: 'day-building', name: '1号楼', dayManager: { id: 'manager', name: '小李' } },
      { id: 'night-building', name: '2号楼', dayManager: null },
      { id: 'split', name: '3号楼', dayManager: { id: 'day-owner', name: '小王' } },
      { id: 'open', name: '4号楼', dayManager: null },
      { id: 'no-store', name: '5号楼', dayManager: null },
    ] }),
    nightStores: async (_, page, size, campus) => {
      campuses.push(campus);
      return { items: [
        { id: 'old', buildingId: 'night-building', buildingName: '2号楼', campusId: campus, manager: { id: 'manager', name: '小李' } },
        { id: 'vacant', buildingId: 'split', buildingName: '3号楼', campusId: campus, manager: null },
        { id: 'open-store', buildingId: 'open', buildingName: '4号楼', campusId: campus, manager: null },
      ] };
    },
    createStaff: async data => bodies.push(data),
    updateStaff: async (_, data) => bodies.push(data),
    ...overrides,
  };
  const page = load(formScript + '\nexport { showForm, form, save, stores, changeCampus, changeBuilding, dutyUnavailable, beginReassignment, pendingOnly, confirmDuties };', {
    vue: { ...vue, onMounted() {} },
    'element-plus': { ElMessage: msg => notices.push(msg.message), ElMessageBox: { confirm: async () => true } },
    '../../../../utils/feedback': { notify: msg => notices.push(msg) },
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

function newManager(s) {
  s.showForm();
  Object.assign(s.form, { name: '小张', staffNo: 'X02', phone: '12345' });
}
function selectBuilding(s, buildingId) {
  s.form.buildingId = buildingId;
  s.changeBuilding();
}
const sameBuilding = { ...existing, buildingId: 'night-building' };

test('先选楼栋再选业务，已有人管白天的楼仍能加入仅夜店楼长', async () => {
  const s = setup();
  newManager(s);
  await tick();
  assert.ok(s.dutyUnavailable('day'));
  assert.ok(s.dutyUnavailable('night'));
  await s.save();
  assert.equal(s.bodies.length, 0);

  selectBuilding(s, 'split');
  await tick();
  assert.match(s.dutyUnavailable('day'), /小王/);
  assert.match(s.dutyUnavailable('both'), /小王/);
  assert.equal(s.dutyUnavailable('night'), '');
  s.form.duty = 'day';
  await s.save();
  assert.equal(s.bodies.length, 0);

  s.form.duty = 'night';
  await s.save();
  assert.deepEqual([s.bodies[0].dayDuty, s.bodies[0].buildingId, s.bodies[0].nightStoreId], [false, null, 'vacant']);
});

test('改选楼栋清空业务，无店或已有夜店负责人时仍可只管白天', async () => {
  const s = setup();
  newManager(s);
  selectBuilding(s, 'open');
  await tick();
  s.form.duty = 'both';

  selectBuilding(s, 'night-building');
  await tick();
  assert.equal(s.form.duty, '');
  assert.match(s.dutyUnavailable('night'), /小李/);
  assert.match(s.dutyUnavailable('both'), /小李/);
  assert.equal(s.dutyUnavailable('day'), '');
  s.form.duty = 'night';
  await s.save();
  assert.equal(s.bodies.length, 0);

  selectBuilding(s, 'no-store');
  await tick();
  assert.ok(s.dutyUnavailable('night'));
  assert.ok(s.dutyUnavailable('both'));
  assert.equal(s.dutyUnavailable('day'), '');
  s.form.duty = 'day';
  await s.save();
  assert.equal(s.bodies[0].dayDuty, true);
  assert.equal(s.bodies[0].buildingId, 'no-store');
  assert.ok(!s.bodies[0].nightStoreId);
});

test('同栋兼任自动绑定该栋夜店', async () => {
  const s = setup();
  newManager(s);
  selectBuilding(s, 'open');
  await tick();
  assert.equal(s.dutyUnavailable('both'), '');
  s.form.duty = 'both';
  await s.save();
  const body = s.bodies[0];
  assert.deepEqual([body.dayDuty, body.buildingId, body.nightStoreId], [true, 'open', 'open-store']);
});

test('编辑历史跨楼兼任可保留原分工，主动调整才按所选楼栋同步', async () => {
  const s = setup();
  s.showForm(existing);
  await tick();
  s.form.name = '李同学';
  await s.save();
  assert.equal(s.bodies[0].name, '李同学');
  for (const field of ['dayDuty', 'buildingId', 'nightStoreId']) assert.ok(!(field in s.bodies[0]));

  s.showForm(existing);
  s.beginReassignment();
  selectBuilding(s, 'open');
  await tick();
  s.form.duty = 'both';
  await s.save();
  assert.equal(s.bodies[1].buildingId, 'open');
  assert.equal(s.bodies[1].nightStoreId, 'open-store');
  assert.equal(s.bodies[1].expectedNightStoreId, 'old');
});

test('夜店专职回显本楼，转兼任自动绑定同一栋楼的白天岗位', async () => {
  const s = setup();
  s.showForm({ ...existing, dayDuty: false, buildingId: null });
  await tick();
  assert.equal(s.form.buildingId, 'night-building');
  assert.equal(s.form.duty, 'night');
  assert.equal(s.dutyUnavailable('both'), '');
  s.form.duty = 'both';
  await s.save();
  assert.equal(s.bodies[0].dayDuty, true);
  assert.equal(s.bodies[0].buildingId, 'night-building');
  assert.ok(!('nightStoreId' in s.bodies[0]));
});

test('无夜店写权限仍能编辑普通资料，但不能撤销已有夜店绑定', async () => {
  const s = setup(false);
  s.showForm(sameBuilding);
  await tick();
  assert.equal(s.campuses.length, 0);
  s.form.name = '李同学';
  await s.save();
  assert.equal(s.bodies[0].name, '李同学');
  assert.ok(!('nightStoreId' in s.bodies[0]));

  s.showForm(sameBuilding);
  await tick();
  assert.ok(s.dutyUnavailable('day'));
  s.form.duty = 'day';
  await s.save();
  assert.equal(s.bodies.length, 1);
  assert.match(s.notices.at(-1), /权限/);
});

test('撤销同栋夜店时发送原绑定供并发核对', async () => {
  const s = setup();
  s.showForm(sameBuilding);
  await tick();
  s.form.duty = 'day';
  await s.save();
  assert.equal(s.bodies[0].nightStoreId, null);
  assert.equal(s.bodies[0].expectedNightStoreId, 'old');
  assert.ok(!('buildingId' in s.bodies[0]));
});

test('切校区清空楼栋和业务范围，迟到的原校区门店不会被选中', async () => {
  let finish;
  const s = setup(true, {
    nightStores: async (_, page, size, campus) => campus === 'campus' ? await new Promise(resolve => { finish = resolve; })
      : { items: [{ id: 'next-store', buildingId: 'open', campusId: campus, manager: null }] },
    rbacPermmenu: async campus => ({ nightAccess: { enabled: campus === 'next' }, super: true }),
  });
  newManager(s);
  selectBuilding(s, 'open');
  await tick();
  s.form.duty = 'both';
  s.form.campusId = 'next';
  s.changeCampus();
  assert.equal(s.form.buildingId, '');
  assert.equal(s.form.duty, '');
  selectBuilding(s, 'open');
  await tick();
  finish({ items: [{ id: 'old-store', buildingId: 'open', campusId: 'campus', manager: null }] });
  await tick();
  assert.deepEqual(Array.from(s.stores.value, v => v.id), ['next-store']);
  s.form.duty = 'both';
  await s.save();
  assert.equal(s.bodies[0].nightStoreId, 'next-store');
});

test('待核对筛选由后端分页，只在显式确认时记录核对结果', async () => {
  const queries = [];
  const s = setup(true, { staff: async query => { queries.push(query); return { items: [], total: 0 }; } });
  s.pendingOnly.value = true;
  await tick();
  assert.equal(queries.at(-1).dutyReview, 'pending');
  await s.confirmDuties(sameBuilding);
  assert.equal(s.bodies.length, 0);
  await s.confirmDuties({ ...sameBuilding, dutyReviewPending: true });
  assert.deepEqual({ ...s.bodies[0] }, { confirmDuties: true, expectedDayDuty: true, expectedDayBuildingId: 'night-building', expectedNightStoreId: 'old' });
});

test('白天调配邀请只列在职正式白天楼长和兼任楼长', async () => {
  const candidates = [
    { ...existing, id: 'both' },
    { ...existing, id: 'only-day', nightStores: [] },
    { ...existing, id: 'only-night', dayDuty: false },
    { ...existing, id: 'intern', role: 'intern-building-manager' },
  ];
  const script = read('../src/modules/organization/dispatch/pages/DispatchPage.vue').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  const pagedList = load(read('../src/composables/usePagedList.ts'), {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    '../utils/feedback': { notify() {} },
  });
  const view = load(script + '\nexport { prepare, staff };', {
    vue: { ...vue, onMounted() {} },
    '../../../../composables/usePagedList': pagedList,
    '../../../../utils/feedback': { notify() {}, confirmAction: async () => true },
    '../../../../session': { effectiveCampusId: vue.ref('campus') },
    '../../../../api': {
      api: { staff: async () => candidates, buildings: async () => [] },
      fetchAllPages: callback => callback({ page: 1, pageSize: 100 }),
    },
  });
  await view.prepare();
  assert.deepEqual(Array.from(view.staff.value, row => row.id), ['both', 'only-day']);
});

test('夜店管理按本栋筛选在职正式楼长，同一人不能占两家店', () => {
  const dayManager = { ...existing, nightStores: [] };
  const onlyNight = { ...dayManager, dayDuty: false, buildingId: null };
  assert.equal(duties.canAssignNightStore(dayManager, 'day-building'), true);
  assert.equal(duties.canAssignNightStore(dayManager, 'night-building'), false);
  assert.equal(duties.canAssignNightStore({ ...dayManager, buildingId: null }, 'day-building'), false);
  assert.equal(duties.canAssignNightStore(onlyNight, 'night-building'), true);
  assert.equal(duties.canAssignNightStore({ ...onlyNight, nightStores: existing.nightStores }, 'open', 'open-store'), false);
  assert.equal(duties.canAssignNightStore({ ...sameBuilding }, 'night-building', 'old'), true);
  assert.equal(duties.canAssignNightStore({ ...dayManager, role: 'intern-building-manager' }, 'day-building'), false);
});
