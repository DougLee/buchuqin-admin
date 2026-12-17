import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';
const source = fs.readFileSync(new URL('../src/modules/night/stores/pages/NightCatalogPanel.vue', import.meta.url), 'utf8').match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
function setup(withForm = false, mocks = {}) {
  const exports = {}, pending = [], notices = [], writes = [], campus = vue.ref('c');
  const code = ts.transpileModule(source + '\nexport { startImport, onCandidateFilter, onCandidateLoadMore, candidates, candidatePage, candidateTotal, candidateCategories, importSelection, edit, form, save, barcodeLookup, lookupAttempt, categoryConflict, importOpen, importCatalog, selectCatalog, changeSelectedStatus, selectedCatalogIds, page };', { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  vm.runInNewContext(code, { exports, window: { setTimeout: setImmediate, clearTimeout: clearImmediate }, defineExpose() {}, require(name) {
    if (name === 'vue') return { ...vue, watch: withForm ? vue.watch : () => {}, onMounted() {}, onBeforeUnmount() {} };
    if (name.endsWith('/api')) return { api: {
      nightCampusCatalogCandidates: (...args) => new Promise((resolve, reject) => pending.push({ args, resolve, reject })),
      nightCatalog: async () => ({ items: [], total: 0, categories: [] }),
      createNightCatalog: async data => writes.push(data),
      updateNightCatalog: async (_, data) => writes.push(data),
      ...mocks.api,
    } };
    if (name.endsWith('/money')) return { fenToYuan: n => n / 100, yuanToFen: n => Math.round(n * 100) };
    if (name.endsWith('/session')) return { effectiveCampusId: campus, hasPerm: mocks.hasPerm ?? (() => true) };
    if (name.endsWith('/feedback')) return { notify: (message, type = 'success') => notices.push({ message, type: typeof type === 'boolean' ? (type ? 'error' : 'success') : type }) };
    if (name === 'element-plus') return { ElMessage: value => notices.push(value), ElMessageBox: { confirm: mocks.confirm } };
    return {};
  } });
  return { ...exports, pending, campus, notices, writes };
}
const result = (id, total = 3, alreadyAdded = false) => ({
  source: 'campus',
  items: [{ id, name: id, price: 100, alreadyAdded }],
  total,
  categories: [{ id: 'campus-cat', name: '校区类别' }],
});
test('筛选旧响应不能覆盖新结果，跨校区响应不落位', async () => {
  const s = setup(); const old = s.startImport();
  s.onCandidateFilter({ categoryId: 'campus-cat', keyword: 'new' });
  assert.deepEqual(s.pending[1].args, ['c', 'new', 1, 50, 'campus-cat']);
  s.pending[1].resolve(result('new')); await new Promise(r => setImmediate(r));
  s.pending[0].resolve(result('old')); await old;
  assert.equal(s.candidates.value[0].id, 'new'); assert.equal(s.candidateCategories.value[0].id, 'campus-cat');
  s.onCandidateFilter({ categoryId: 'all', keyword: 'other' }); s.campus.value = 'different';
  s.pending[2].resolve(result('other')); await new Promise(r => setImmediate(r));
  assert.equal(s.candidates.value[0].id, 'new');
});
test('加载更多失败后重试同页，不跳页，成功后再推进页码', async () => {
  const s = setup(); const initial = s.startImport(); s.pending[0].resolve(result('one')); await initial;
  const failed = s.onCandidateLoadMore(); assert.equal(s.pending[1].args[2], 2);
  s.pending[1].reject(Error('offline')); await failed; assert.equal(s.candidatePage.value, 1);
  const retry = s.onCandidateLoadMore(); assert.equal(s.pending[2].args[2], 2);
  s.pending[2].resolve(result('two')); await retry;
  assert.equal(s.candidatePage.value, 2); assert.equal(s.candidates.value.map(p => p.id).join(','), 'one,two');
});
test('已加入的商品标记为不可选，刷新后清除旧勾选', async () => {
  const s = setup();
  const initial = s.startImport();
  s.pending[0].resolve(result('same'));
  await initial;
  s.importSelection.value.same = 1;

  s.onCandidateFilter({ categoryId: 'all', keyword: 'same' });
  s.pending[1].resolve(result('same', 1, true));
  await new Promise(r => setImmediate(r));
  assert.equal(s.candidates.value[0].disabledReason, '已加入');
  assert.equal(s.importSelection.value.same, undefined);
});
test('旧接口返回的官方商品无法出现在校区选品中', async () => {
  const s = setup();
  const initial = s.startImport();
  s.pending[0].resolve({ items: [{ id: 'official', name: '官方商品', price: 100 }], total: 1 });
  await initial;
  assert.equal(s.candidates.value.length, 0);
  assert.match(s.notices[0].message, /接口版本不匹配/);
});

const tick = () => new Promise(resolve => setImmediate(resolve));
const barcodeResult = (barcode, alreadyAdded = false) => ({
  source: 'campus',
  items: [{ barcode, categoryId: 'drinks', alreadyAdded }],
  categories: [{ id: 'drinks', name: '饮品专区' }],
});

test('手工补充仅采用当前条码的精确结果，匹配商品保存时省略分类', async () => {
  const s = setup(true);
  s.edit();
  Object.assign(s.form, { name: '加多宝', price: 3, categoryId: 'manual', barcode: '0123' });
  await tick();
  s.form.barcode = '0456';
  await tick();
  assert.deepEqual(s.pending[1].args, ['c', '0456', 1, 1, undefined, '0456']);
  s.pending[0].resolve(barcodeResult('0123', true));
  await tick();
  await s.save();
  assert.equal(s.writes.length, 0);
  assert.equal(s.barcodeLookup.value.state, 'loading');
  s.pending[1].resolve(barcodeResult('0456'));
  await tick();
  assert.equal(s.barcodeLookup.value.categoryName, '饮品专区');
  await s.save();
  assert.equal(s.writes.length, 1);
  assert.equal('categoryId' in s.writes[0], false);
});

test('无匹配校区商品要求选择分类，已关联商品编辑价格不回传历史分类', async () => {
  const s = setup(true);
  s.edit();
  Object.assign(s.form, { name: '新品', price: 5, barcode: '0001' });
  await tick();
  s.pending[0].resolve({ source: 'campus', items: [], categories: [] });
  await tick();
  await s.save();
  assert.equal(s.writes.length, 0);
  assert.match(s.notices[0].message, /请选择本校区商品分类/);
  s.form.categoryId = 'biscuits';
  await s.save();
  assert.equal(s.writes[0].categoryId, 'biscuits');

  s.edit({ id: 'night', name: '饮料', price: 500, categoryId: 'legacy', categoryName: '夜间精选',
    warehouseProductId: 'warehouse', categoryNeedsReview: true, warehouseCategoryName: '饮品专区' });
  assert.equal(s.categoryConflict.value, true);
  s.form.price = 6;
  await s.save();
  assert.equal(s.writes[1].price, 600);
  assert.equal('categoryId' in s.writes[1], false);
});

test('条码查询失败可重试，已加入的商品不会以新品提交', async () => {
  const s = setup(true);
  s.edit();
  Object.assign(s.form, { name: '重复商品', price: 3, categoryId: 'drinks', barcode: '0123' });
  await tick();
  s.pending[0].reject(Error('offline'));
  await tick();
  assert.equal(s.barcodeLookup.value.state, 'error');
  await s.save();
  s.lookupAttempt.value++;
  await tick();
  s.pending[1].resolve(barcodeResult('0123', true));
  await tick();
  assert.equal(s.barcodeLookup.value.alreadyAdded, true);
  await s.save();
  assert.equal(s.writes.length, 0);
});

test('切换校区并重开录入弹窗后，旧校区匹配不能覆盖新结果', async () => {
  const s = setup(true);
  s.edit();
  s.form.barcode = '0012';
  await tick();
  s.campus.value = 'next-campus';
  await tick();
  s.edit();
  s.form.barcode = '0012';
  await tick();
  assert.equal(s.pending[1].args[0], 'next-campus');
  s.pending[1].resolve({ source: 'campus', items: [], categories: [] });
  await tick();
  s.pending[0].resolve(barcodeResult('0012'));
  await tick();
  assert.equal(s.barcodeLookup.value.state, 'new');
});

test('全量同步在筛选和勾选时仍只传校区，等待期间重复点击只提交一次', async () => {
  const calls = [];
  let finish;
  const s = setup(true, { api: {
    syncOnSaleNightCampusCatalog: (...args) => {
      calls.push(args);
      return new Promise(resolve => { finish = resolve; });
    },
  } });
  const initial = s.startImport();
  s.pending[0].resolve(result('sku'));
  await initial;
  s.onCandidateFilter({ categoryId: 'one-category', keyword: '茶' });
  s.importSelection.value = { sku: 1 };
  const first = s.importCatalog('on-sale');
  await s.importCatalog('on-sale');
  await s.importCatalog('selected');
  assert.deepEqual(calls, [['c']]);
  finish({ importedCount: 120, skippedCount: 7 });
  await first;
  assert.equal(s.importOpen.value, false);
  assert.match(s.notices[0].message, /新增 120 种，跳过已加入的 7 种/);
});

test('勾选批量上下架只操作本页勾选项，刷新及翻页清空选中项', async () => {
  const calls = [];
  const s = setup(true, { confirm: async () => {}, api: {
    batchNightCatalogStatus: async (campus, ids, status) => {
      calls.push([campus, Array.from(ids), status]);
      return { updatedCount: 1, skippedCount: 1 };
    },
  } });
  for (const status of ['on-sale', 'off-sale']) {
    s.selectCatalog([{ id: 'a' }, { id: 'b' }]);
    await s.changeSelectedStatus(status);
    assert.equal(s.selectedCatalogIds.value.length, 0);
  }
  s.selectCatalog([{ id: 'old-page' }]);
  s.page.value++;
  await tick();
  await s.changeSelectedStatus('on-sale');
  assert.deepEqual(calls, [['c', ['a', 'b'], 'on-sale'], ['c', ['a', 'b'], 'off-sale']]);
  assert.match(s.notices[0].message, /已上架 1 种/);
  assert.match(s.notices[1].message, /已下架 1 种/);
});

test('批量操作确认期间切校区、换页或取消都不会发出修改', async () => {
  let proceed, cancel;
  const calls = [];
  const s = setup(true, { confirm: () => new Promise((resolve, reject) => { proceed = resolve; cancel = reject; }),
    api: { batchNightCatalogStatus: (...args) => calls.push(args) } });
  for (const change of ['campus', 'page', 'cancel']) {
    s.selectCatalog([{ id: 'old' }]);
    const first = s.changeSelectedStatus('off-sale');
    await s.changeSelectedStatus('on-sale');
    if (change === 'campus') { s.campus.value = 'c2'; s.campus.value = 'c'; }
    if (change === 'page') s.page.value++;
    await tick();
    if (change === 'cancel') cancel('cancel'); else proceed();
    await first;
  }
  assert.deepEqual(calls, []);
  assert.equal(s.notices.length, 0);
});
