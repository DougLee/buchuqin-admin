<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import ScaledInput from "./ScaledInput.vue";
import { messageOf, parcel } from "./api";
import type { ParcelOrder } from "./api";

const props = defineProps<{ campus: string; order: ParcelOrder }>();
const emit = defineEmits<{ (e: "changed"): void }>();

const labels: Record<string, string> = {
  "admin-confirm": "核实已收货",
  refund: "办理退款",
  terminate: "取消并终止订单",
  resolve: "标记异常已处理",
};

const actions = computed(() => {
  const o = props.order;
  const list: string[] = [];
  if (["delivering", "delivered"].includes(o.status) && o.runnerId) list.push("admin-confirm");
  if (!["completed", "closed"].includes(o.status)) list.push("terminate");
  if (o.trades?.some((t) => ["paid", "late"].includes(t.status))) list.push("refund");
  if (o.issueStatus === "open") list.push("resolve");
  return list;
});

const action = ref("");
const saving = ref(false);
const failed = ref("");
const form = reactive({ reason: "", amount: undefined as number | undefined, voidUnbilled: true });

const paidTotal = computed(() =>
  (props.order.trades || []).filter((t) => ["paid", "late"].includes(t.status)).reduce((s, t) => s + t.amount, 0),
);
const refundedTotal = computed(() => props.order.finance?.requestedRefund || 0);
const refundable = computed(() => Math.max(0, paidTotal.value - refundedTotal.value));

async function submit() {
  if (!action.value || saving.value) return;
  if (!form.reason.trim()) {
    failed.value = "请填写核实依据或原因";
    return;
  }
  if (action.value === "refund" && (!form.amount || form.amount <= 0 || form.amount > refundable.value)) {
    failed.value = `退款金额须大于 0 且不超过可退余额 ¥${(refundable.value / 100).toFixed(2)}`;
    return;
  }
  saving.value = true;
  failed.value = "";
  try {
    await parcel(props.campus, `orders/${encodeURIComponent(props.order.id)}/action`, {}, "POST", {
      action: action.value,
      reason: form.reason.trim(),
      ...(action.value === "refund" ? { amount: form.amount, voidUnbilled: form.voidUnbilled } : {}),
    });
    ElMessage.success("操作已记录");
    action.value = "";
    form.reason = "";
    form.amount = undefined;
    form.voidUnbilled = true;
    emit("changed");
  } catch (e) {
    failed.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <form v-if="actions.length" class="parcel-block parcel-op" @submit.prevent="submit">
    <h3>运营处理</h3>
    <label>
      选择操作
      <select v-model="action">
        <option value="">请选择</option>
        <option v-for="a in actions" :key="a" :value="a">{{ labels[a] }}</option>
      </select>
    </label>
    <template v-if="action">
      <template v-if="action === 'refund'">
        <label>
          退款金额（元，最多可退 ¥{{ (refundable / 100).toFixed(2) }}）
          <ScaledInput required label="退款金额（元）" v-model="form.amount" />
        </label>
        <label class="parcel-op__check">
          <input v-model="form.voidUnbilled" type="checkbox" />
          同时作废本单未入周账的分成收益（全额退余额时系统也会自动作废）
        </label>
      </template>
      <label>
        核实依据 / 原因
        <textarea v-model.trim="form.reason" required maxlength="1000" placeholder="简述核实情况与处理依据" />
      </label>
      <p v-if="failed" role="alert" class="parcel-error">{{ failed }}</p>
      <ElButton type="primary" native-type="submit" :loading="saving">确认提交</ElButton>
    </template>
  </form>
</template>
<style scoped>
.parcel-op { display: grid; gap: 12px; margin-top: 18px; }
.parcel-op label { display: grid; gap: 6px; font-size: 13px; color: var(--muted, #64748b); }
.parcel-op label.parcel-op__check { display: flex; align-items: center; gap: 8px; color: var(--text, #1e293b); cursor: pointer; }
.parcel-op select, .parcel-op textarea { padding: 8px 10px; border: 1px solid var(--line, #dce6df); border-radius: 8px; font-size: 14px; color: var(--text, #1e293b); }
.parcel-op textarea { min-height: 76px; resize: vertical; }
</style>
