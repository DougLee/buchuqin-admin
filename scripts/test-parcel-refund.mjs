import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { computed, reactive, ref } from "vue";

function mountOperation(order, calls = []) {
  const src = fs
    .readFileSync(new URL("../src/modules/parcel/ParcelOperation.vue", import.meta.url), "utf8")
    .split('<script setup lang="ts">')[1]
    .split("</script>")[0]
    .replace(/defineProps<[\s\S]*?>\(\)/, "({ campus: 'c1', order: __order })")
    .replace(/defineEmits<[\s\S]*?>\(\)/, "(() => () => {})");
  const js = ts.transpileModule(src + "\nexport default { actions, action, form, refundable, failed, submit };", {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const deps = {
    vue: { computed, reactive, ref },
    "element-plus": { ElMessage: { success: () => {}, error: () => {} } },
    "./ScaledInput.vue": {},
    "./api": {
      messageOf: (e) => e?.message || "err",
      parcel: async (_c, path, _p, method, body) => calls.push({ path, method, body }),
    },
  };
  vm.runInNewContext(js, { exports, __order: order, require: (id) => deps[id] });
  return exports.default;
}

test("运营处理面板暴露核心 4 项操作并校验退款上限", async () => {
  const calls = [];
  const op = mountOperation(
    {
      id: "o1",
      status: "delivered",
      runnerId: "r1",
      issueStatus: "open",
      trades: [{ id: "t1", kind: "base", amount: 500, status: "paid" }],
      finance: { requestedRefund: 200, campusCost: 0, platformCost: 0 },
    },
    calls,
  );
  assert.deepEqual(Array.from(op.actions.value), ["admin-confirm", "terminate", "refund", "resolve"]);
  assert.equal(op.refundable.value, 300);

  op.action.value = "refund";
  op.form.reason = "协商部分退款";
  op.form.amount = 400;
  await op.submit();
  assert.equal(calls.length, 0);
  assert.match(op.failed.value, /3\.00/);

  op.form.amount = 200;
  await op.submit();
  assert.equal(calls.length, 1);
  assert.deepEqual({ ...calls[0].body }, { action: "refund", reason: "协商部分退款", amount: 200, voidUnbilled: true });
});
