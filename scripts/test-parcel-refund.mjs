import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { computed, nextTick, reactive, ref, watch } from "vue";

function setup(component, exposed, order, parcel = async () => ({})) {
  const source = readFileSync(
    new URL("../src/modules/parcel/" + component + ".vue", import.meta.url),
    "utf8",
  );
  const script = source.match(
    /<script setup lang="ts">([\s\S]*?)<\/script>/,
  )[1];
  const code = ts.transpileModule(script + "\nexport { " + exposed + " };", {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    defineProps: () => ({ campus: "campus", id: order.id, order }),
    defineEmits: () => () => {},
    require(name) {
      if (name === "vue")
        return {
          computed,
          ref,
          reactive,
          watch,
          onMounted() {},
          onBeforeUnmount() {},
        };
      if (name === "./api") return { parcel };
      if (name === "element-plus") return { ElMessage: { success() {} } };
      return {};
    },
  });
  return exports;
}

test("已关闭订单退款待分配时可以办理分笔，但不能手动结束异常", () => {
  const order = reactive({
    id: "o",
    status: "closed",
    issueStatus: "open",
    finance: { pendingAllocation: 300 },
  });
  const { actions } = setup("ParcelOperation", "actions", order);
  assert.ok(actions.value.includes("refund"));
  assert.ok(!actions.value.includes("resolve"));
  order.finance.pendingAllocation = null;
  assert.ok(actions.value.includes("resolve"));
});

async function openRefund(status, finance = {}) {
  const calls = [];
  const { action, form, submit, failed } = setup(
    "ParcelOperation",
    "action, form, submit, failed",
    { id: "o", status, finance },
    async (...args) => calls.push(JSON.parse(JSON.stringify(args[4]))),
  );
  action.value = "refund";
  await nextTick();
  form.reason = "已核实两笔原交易";
  return { calls, form, submit, failed };
}

test("普通部分退款必须选择承担方或明确选择平台关怀", async () => {
  const { calls, form, submit, failed } = await openRefund("completed");
  form.amount = 300;
  assert.equal(form.payer, "");
  await submit();
  assert.match(failed.value, /请选择退款承担方/);
  assert.equal(calls.length, 0);
  form.payer = "station";
  await submit();
  assert.deepEqual(calls[0], {
    action: "refund",
    reason: form.reason,
    full: false,
    goodwill: false,
    payer: "station",
    amount: 300,
  });
});

test("已有承担口径的退款按原金额和责任方分配，或明确改为服务问题全退", async () => {
  for (const [payer, goodwill] of [
    ["runner", false],
    ["platform", true],
  ]) {
    const { calls, form, submit } = await openRefund("completed", {
      pendingAllocation: 300,
      pendingRefundPayer: payer,
      pendingRefundGoodwill: goodwill,
    });
    assert.deepEqual(
      [form.amount, form.payer, form.goodwill],
      [300, payer, goodwill],
    );
    Object.assign(form, {
      base: 250,
      tip: 50,
      amount: 600,
      payer: "campus",
      goodwill: !goodwill,
    });
    await submit();
    assert.deepEqual(calls[0], {
      action: "refund",
      reason: form.reason,
      full: false,
      goodwill,
      payer,
      amount: 300,
      allocations: { base: 250, tip: 50 },
    });
    form.full = true;
    await submit();
    assert.deepEqual(calls[1], {
      action: "refund",
      reason: form.reason,
      full: true,
      goodwill: false,
    });
  }
});

test("历史待分配退款须手工确认责任方，且两笔分配合计必须匹配", async () => {
  for (const goodwill of [false, true]) {
    const { calls, form, submit, failed } = await openRefund("completed", {
      pendingAllocation: 300,
    });
    assert.equal(form.payer, "");
    await submit();
    assert.equal(calls.length, 0);
    if (goodwill) form.goodwill = true;
    else form.payer = "campus";
    Object.assign(form, { base: 150, tip: 100 });
    await submit();
    assert.match(failed.value, /合计/);
    assert.equal(calls.length, 0);
    form.tip = 150;
    await submit();
    assert.deepEqual(calls[0], {
      action: "refund",
      reason: form.reason,
      full: false,
      goodwill,
      payer: goodwill ? "platform" : "campus",
      confirmLiability: true,
      amount: 300,
      allocations: { base: 150, tip: 150 },
    });
  }
});

test("已终止订单仅补录已核定金额的分配", async () => {
  const { calls, form, submit } = await openRefund("closed", {
    pendingAllocation: 300,
  });
  Object.assign(form, {
    full: true,
    amount: 990,
    payer: "platform",
    goodwill: true,
    base: 300,
    tip: 0,
  });
  await submit();
  assert.deepEqual(calls[0], {
    action: "refund",
    reason: form.reason,
    amount: 300,
    allocations: { base: 300, tip: 0 },
  });
});

test("退款重办按当前商户退款号与核实依据提交，重复点击只发起一次", async () => {
  const calls = [];
  let finish;
  const { retryRefund, retryReason } = setup(
    "ParcelDetail",
    "retryRefund, retryReason",
    { id: "o" },
    async (...args) => {
      if (args[3] === "POST") {
        calls.push(args);
        await new Promise((resolve) => {
          finish = resolve;
        });
      }
      return {};
    },
  );
  const line = { id: "line", merchantRefundNo: "second-attempt" };
  await retryRefund(line);
  assert.equal(calls.length, 0);
  retryReason.value.line = " 已核对微信关闭结果 ";
  const first = retryRefund(line);
  await retryRefund(line);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), [
    "campus",
    "orders/o/action",
    {},
    "POST",
    {
      action: "retry-refund",
      lineId: "line",
      expectedRefundNo: "second-attempt",
      reason: "已核对微信关闭结果",
    },
  ]);
  finish();
  await first;
});
