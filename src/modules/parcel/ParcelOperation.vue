<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { ElMessage } from "element-plus";
import ScaledInput from "./ScaledInput.vue";
import { messageOf, parcel } from "./api";
import type { DedicatedRunnerOption, ParcelOrder } from "./api";

const props = defineProps<{ campus: string; order: ParcelOrder }>();
const emit = defineEmits<{ (e: "changed"): void }>();

const canAssign = computed(
  () => props.order.status === "waiting" || (props.order.status === "accepted" && !props.order.pickedAt),
);

const labels = computed<Record<string, string>>(() => ({
  "assign-runner": props.order.status === "accepted" ? "改派专职跑腿员" : "指派专职跑腿员",
  "admin-confirm": "核实已收货",
  refund: "办理退款",
  terminate: "取消并终止订单",
  resolve: "标记异常已处理",
}));

const actions = computed(() => {
  const o = props.order;
  const list: string[] = [];
  if (canAssign.value) list.push("assign-runner");
  if (["delivering", "delivered"].includes(o.status) && o.runnerId) list.push("admin-confirm");
  if (!["completed", "closed"].includes(o.status)) list.push("terminate");
  if (o.trades?.some((t) => ["paid", "late"].includes(t.status))) list.push("refund");
  if (o.issueStatus === "open") list.push("resolve");
  return list;
});

const runnerOptions = computed(() => {
  const list = props.order.dedicatedRunners || [];
  const bId = props.order.buildingId;
  return [...list].sort((a, b) => {
    const aMatch = a.buildingIds.includes(bId) ? 1 : 0;
    const bMatch = b.buildingIds.includes(bId) ? 1 : 0;
    return bMatch - aMatch || a.activeCount - b.activeCount;
  });
});

function runnerDisabledReason(r: DedicatedRunnerOption): string {
  if (r.userId === props.order.buyerId) return "下单人本人";
  if (r.userId === props.order.runnerId) return "当前接单人";
  return "";
}

function runnerLabel(r: DedicatedRunnerOption): string {
  const genderText = r.gender === "male" ? "男" : r.gender === "female" ? "女" : "";
  const match = r.buildingIds.includes(props.order.buildingId) ? " · 负责本栋" : "";
  const disabled = runnerDisabledReason(r);
  return `${r.name}${r.phone ? ` (${r.phone})` : ""}${genderText ? ` · ${genderText}` : ""} · 在途 ${r.activeCount}/${r.maxLimit}${match}${disabled ? ` [${disabled}]` : ""}`;
}

const action = ref("");
const saving = ref(false);
const failed = ref("");
const form = reactive({
  runnerId: "",
  reason: "",
  amount: undefined as number | undefined,
  voidUnbilled: true,
});

const paidTotal = computed(() =>
  (props.order.trades || []).filter((t) => ["paid", "late"].includes(t.status)).reduce((s, t) => s + t.amount, 0),
);
const refundedTotal = computed(() => props.order.finance?.requestedRefund || 0);
const refundable = computed(() => Math.max(0, paidTotal.value - refundedTotal.value));

async function submit() {
  if (!action.value || saving.value) return;
  if (action.value === "assign-runner") {
    if (!form.runnerId) {
      failed.value = "请选择要指派的专职跑腿员";
      return;
    }
  } else if (!form.reason.trim()) {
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
      ...(action.value === "assign-runner" ? { runnerId: form.runnerId } : {}),
      ...(action.value === "refund" ? { amount: form.amount, voidUnbilled: form.voidUnbilled } : {}),
    });
    ElMessage.success(action.value === "assign-runner" ? "已指派给专职跑腿员" : "操作已记录");
    action.value = "";
    form.runnerId = "";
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
  <section v-if="actions.length" class="parcel-op">
    <h3 class="parcel-op__title">运营处理</h3>
    <ElForm label-position="top" :disabled="saving" @submit.prevent="submit">
      <ElFormItem label="选择操作">
        <ElSelect v-model="action" clearable placeholder="请选择运营操作" style="width: 260px">
          <ElOption v-for="a in actions" :key="a" :label="labels[a]" :value="a" />
        </ElSelect>
      </ElFormItem>
      <template v-if="action">
        <template v-if="action === 'assign-runner'">
          <ElAlert
            v-if="!runnerOptions.length"
            type="warning"
            show-icon
            :closable="false"
            title="当前校区暂无已启用的专职跑腿员，请先前往「跑腿配置」添加并启用专职人员。"
            style="margin-bottom: 12px"
          />
          <ElFormItem v-else label="选择专职跑腿员">
            <ElSelect v-model="form.runnerId" filterable placeholder="请选择专职跑腿员" style="width: 100%">
              <ElOption
                v-for="r in runnerOptions"
                :key="r.userId"
                :label="runnerLabel(r)"
                :value="r.userId"
                :disabled="!!runnerDisabledReason(r)"
              />
            </ElSelect>
          </ElFormItem>
        </template>
        <template v-if="action === 'refund'">
          <ElFormItem :label="`退款金额（元，最多可退 ¥${(refundable / 100).toFixed(2)}）`">
            <ScaledInput required label="退款金额（元）" v-model="form.amount" />
          </ElFormItem>
          <ElFormItem>
            <ElCheckbox v-model="form.voidUnbilled">同时作废本单未入周账的分成收益（全额退余额时自动作废）</ElCheckbox>
          </ElFormItem>
        </template>
        <ElFormItem :label="action === 'assign-runner' ? '派单备注（选填）' : '核实依据 / 原因'">
          <ElInput
            v-model.trim="form.reason"
            type="textarea"
            :rows="action === 'assign-runner' ? 2 : 3"
            maxlength="1000"
            :placeholder="action === 'assign-runner' ? '选填，如：高峰期手动调度 / 改派专职' : '简述核实情况与处理依据'"
          />
        </ElFormItem>
        <ElAlert v-if="failed" :title="failed" type="error" show-icon :closable="false" style="margin-bottom: 12px" />
        <ElButton type="primary" :loading="saving" :disabled="action === 'assign-runner' && !runnerOptions.length" @click="submit">
          {{ action === "assign-runner" ? "确认指派" : "确认提交" }}
        </ElButton>
      </template>
    </ElForm>
  </section>
</template>
<style scoped>
.parcel-op {
  margin-top: 20px;
  padding: 18px 20px;
  background: #f8faf9;
  border: 1px solid var(--line, #dce6df);
  border-radius: 14px;
}
.parcel-op__title {
  margin: 0 0 14px;
  font-size: 15px;
  font-weight: 600;
}
</style>
