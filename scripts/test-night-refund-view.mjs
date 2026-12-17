import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';

function read(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

function compile(source, imports = {}, globals = {}) {
  const exports = {};
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  vm.runInNewContext(compiled.outputText, { ...globals, exports, require: name => imports[name] || {} });
  return exports;
}

const shared = compile(read('../src/modules/night/night-shared.ts'));
const view = compile(read('../src/modules/night/orders/refund-view.ts'), { '../night-shared': shared });
const createdAt = '2026-11-28T10:15:00.000Z';
const opened = Date.parse(createdAt);
const day = 24 * 60 * 60 * 1000;

test('申请已记录、正在发送或微信已受理时不告警，也不宣称资金已到账', () => {
  for (const status of ['requested', 'submitting', 'processing']) {
    const message = status === 'processing' ? '微信退款处理中' : '';
    const result = view.refundView({ status, message, createdAt }, opened + 1000);
    assert.equal(result.alert, null, status);
    assert.equal(result.canSync, false, status);
    assert.doesNotMatch(result.label, /到账|退款成功/);
  }
});

test('查单未知和业务结算待重试保留异常说明及主动核对', () => {
  for (const [status, message] of [
    ['unknown', '退款查单暂不可用，系统将继续核对'],
    ['processing', '资金状态已返回，业务结算待重试'],
  ]) {
    const result = view.refundView({ status, message, createdAt }, opened + 1000);
    assert.equal(result.alert, 'warning');
    assert.equal(result.canSync, true);
    assert.ok(result.description, status);
  }
});

test('原申请满 24 小时仍未确认时才提示超时，终态不受时长影响', () => {
  for (const status of ['requested', 'submitting', 'processing']) {
    assert.equal(view.refundView({ status, createdAt }, opened + day - 1).alert, null);
    const overdue = view.refundView({ status, createdAt }, opened + day);
    assert.equal(overdue.alert, 'warning');
    assert.equal(overdue.canSync, true);
  }
  const confirmed = view.refundView({ status: 'succeeded', createdAt }, opened + day);
  assert.match(confirmed.label, /到账/);
  assert.equal(confirmed.alert, null);
  assert.equal(confirmed.canSync, false);
  const declined = view.refundView({ status: 'failed', message: '微信退款未完成，请核对后重试', createdAt }, opened + day);
  assert.equal(declined.alert, 'error');
  assert.equal(declined.canSync, false);
  assert.match(declined.description, /未完成/);
});

const order = {
  id: 'order-a', status: 'completed', paidAt: createdAt, timeline: [], refund: null,
  afterSaleStatus: 'requested', productAmount: 508, couponDiscount: 0, deliveryFee: 0,
};

test('每单一次退款，历史成功记录、进行中及取消退款均不可另起后台退款', () => {
  assert.equal(view.canStartRefund(order), true);
  assert.equal(view.canStartRefund({ ...order, timeline: [{ key: 'refund' }] }), false);
  assert.equal(view.canStartRefund({ ...order, afterSaleStatus: 'refund-processing' }), false);
  for (const status of ['requested', 'submitting', 'processing', 'unknown', 'succeeded']) {
    assert.equal(view.canStartRefund({ ...order, refund: { kind: 'admin', status } }), false, status);
  }
  for (const status of ['pending-payment', 'cancelled', 'cancelling', 'refunded']) {
    assert.equal(view.canStartRefund({ ...order, status }), false, status);
  }
  assert.equal(view.canStartRefund({ ...order, refund: { kind: 'cancel', status: 'failed' } }), false);
  assert.equal(view.canStartRefund({ ...order, refund: { kind: 'admin', status: 'failed' } }), true);
});

const pageSource = read('../src/modules/night/orders/pages/NightOrdersPage.vue')
  .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
function setupPage({ api, elementPlus = {}, globals = {} }) {
  return compile(pageSource + '\nexport { openRefund, refundForm, submitRefund, openDetail, detail };', {
    vue: { ...vue, onMounted() {}, onActivated() {}, onDeactivated() {} },
    '../refund-view': view,
    '../../night-shared': shared,
    '../../../../utils/money': { fenToYuan: value => (value / 100).toFixed(2) },
    '../../../../utils/feedback': { notify: (message, type = 'success') => elementPlus.ElMessage?.({ message, type: typeof type === 'boolean' ? (type ? 'error' : 'success') : type }) },
    '../../../../session': { effectiveCampusId: vue.ref('campus'), hasPerm: () => true },
    '../../../../api': { api },
    'element-plus': elementPlus,
  }, globals);
}

test('连续点击确认只提交一次，微信受理后给出发起成功的反馈', async () => {
  const confirmations = [], writes = [], notices = [];
  const page = setupPage({
    api: {
      nightOrderDetail: async () => order,
      nightOrderRefund: async id => { writes.push(id); return { refundStatus: 'processing' }; },
      nightOrders: async () => ({ items: [], total: 0 }),
    },
    elementPlus: {
      ElMessage: notice => notices.push(notice),
      ElMessageBox: { confirm: () => new Promise(resolve => confirmations.push(resolve)) },
    },
  });
  page.openRefund(order);
  await new Promise(resolve => setImmediate(resolve));
  page.refundForm.reason = '核对订单后原路退款';
  const first = page.submitRefund(), second = page.submitRefund();
  assert.equal(confirmations.length, 1);
  confirmations[0]();
  await Promise.all([first, second]);
  assert.deepEqual(writes, [order.id]);
  const feedback = notices.at(-1);
  assert.equal(feedback.type, 'success');
  assert.match(feedback.message, /已发起|已提交|已受理|发起成功/);
  assert.doesNotMatch(feedback.message, /核对|到账/);
});

test('打开的在途退款会自动读到失败结果，页面不可见时暂停，终态清除定时器', async () => {
  const timers = new Set();
  const reads = [];
  const document = { hidden: false, addEventListener() {}, removeEventListener() {} };
  let latest = { ...order, refund: { kind: 'admin', status: 'processing', createdAt } };
  const page = setupPage({
    api: {
      nightOrderDetail: async () => { reads.push('detail'); return latest; },
      nightOrders: async () => { reads.push('list'); return { items: [latest], total: 1 }; },
    },
    globals: {
      document,
      window: {
        setInterval(callback) { timers.add(callback); return callback; },
        clearInterval(callback) { timers.delete(callback); },
      },
    },
  });
  await page.openDetail(order);
  await vue.nextTick();
  assert.equal(timers.size, 1);
  const [refresh] = timers;
  document.hidden = true;
  await refresh();
  assert.deepEqual(reads, ['detail']);
  latest = { ...latest, refund: { ...latest.refund, status: 'failed', message: '微信退款未完成' } };
  document.hidden = false;
  await refresh();
  await vue.nextTick();
  assert.deepEqual(reads, ['detail', 'list', 'detail']);
  assert.equal(page.detail.value.refund.status, 'failed');
  assert.equal(timers.size, 0);
});
