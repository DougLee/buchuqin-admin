<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { api } from "../../../../api";
import type { Order } from "../../../../types";
import { notify } from "../../../../utils/feedback";
import { fenToYuan } from "../../../../utils/money";

const props = defineProps<{
  modelValue: boolean;
  order: Order | null;
  campusId: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [open: boolean];
  submitted: [];
}>();

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (open: boolean) => emit("update:modelValue", open),
});

/* ---------- 行操作「退款」（#88/#89）：发起后进售后退款列表人工审核 ----------
 * 复用按商品退款端点（POST /admin/orders/:id/refunds，source 由服务端按
 * 订单状态判定）；整单一笔金额按行上限比例分摊到商品行上送。 */
/** 已退/占用金额口径同后端预检：pending/approved/refunding/refunded 之和 */
const REFUND_RESERVED_STATUSES = [
  "pending",
  "approved",
  "refunding",
  "refunded",
];
const UNSHIPPED_REFUND_STATUSES = [
  "paid",
  "picking",
  "waiting-first-mile",
  "arrived",
  "first-mile",
  "waiting-handover",
  "last-mile",
];
const UNSHIPPED_ARRIVED_STATUSES = [
  "arrived",
  "first-mile",
  "waiting-handover",
  "last-mile",
];

const refundReserved = ref(0);
const refundReservedLoading = ref(false);
const submitting = ref(false);
const refundForm = reactive({ amount: 0, reason: "" });
let queryGen = 0;

/** 商品额（分）：行快照优先，缺快照回落 实付−配送费 */
function goodsAmountOf(order: Order) {
  return order.productAmount ?? order.payableAmount - (order.deliveryFee ?? 0);
}

/** 当前可退余额（元）= 商品额 − 已退（含处理中）。
 *  IKUISI：未送达整单退款单改实付口径——已到店上限=实付（含运费）、
 *  未到店=实付−运费（券后商品额可能大于实付，旧口径显示误导且超额必被
 *  审核上限拦截）；送达后按行退款仍用商品额口径（行上限语义，零变化） */
function unshippedRefundCapFen(order: Order): number {
  const paid = order.payableAmount ?? 0;
  const fee = order.deliveryFee ?? 0;
  return Math.max(
    0,
    UNSHIPPED_ARRIVED_STATUSES.includes(order.status) ? paid : paid - fee,
  );
}

const refundAvailableYuan = computed(() =>
  props.order
    ? Math.max(
        0,
        (UNSHIPPED_REFUND_STATUSES.includes(props.order.status)
          ? unshippedRefundCapFen(props.order)
          : goodsAmountOf(props.order)) - refundReserved.value,
      ) / 100
    : 0,
);

watch(
  () => [props.modelValue, props.order] as const,
  async ([open, row]) => {
    if (!open || !row) {
      queryGen++;
      return;
    }
    const gen = ++queryGen;
    refundReserved.value = 0;
    refundForm.amount = 0;
    refundForm.reason = "";
    refundReservedLoading.value = true;
    try {
      const res = await api.refunds({
        page: 1,
        pageSize: 50,
        keyword: row.orderNo,
        campusId: props.campusId || undefined,
      });
      if (gen === queryGen && props.order?.id === row.id) {
        refundReserved.value = res.items
          .filter(
            (r) =>
              r.orderId === row.id &&
              REFUND_RESERVED_STATUSES.includes(r.status),
          )
          .reduce((sum, r) => sum + r.amount, 0);
      }
    } catch {
      /* 已退金额拉取失败按 0 展示，可退上限由后端兜底校验 */
    } finally {
      if (gen === queryGen) refundReservedLoading.value = false;
    }
    if (gen === queryGen && props.order?.id === row.id) {
      refundForm.amount = Number(refundAvailableYuan.value.toFixed(2));
    }
  },
  { immediate: true },
);

/** 单笔总额按各行上限比例分摊（最大余数法）：Σ=总额且每行不超上限 */
function allocateRefundAmounts(totalFen: number, caps: number[]) {
  const capSum = caps.reduce((sum, cap) => sum + cap, 0);
  const total = Math.min(totalFen, capSum);
  const amounts = caps.map((cap) => Math.floor((total * cap) / capSum));
  let left = total - amounts.reduce((sum, a) => sum + a, 0);
  const byFrac = caps
    .map((cap, i) => ({ i, frac: (total * cap) / capSum - amounts[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (const { i } of byFrac) {
    if (left <= 0) break;
    if (amounts[i] + 1 <= caps[i]) {
      amounts[i] += 1;
      left -= 1;
    }
  }
  for (let i = 0; left > 0 && i < amounts.length; i++) {
    while (left > 0 && amounts[i] < caps[i]) {
      amounts[i] += 1;
      left -= 1;
    }
  }
  return amounts;
}

async function submitRefund() {
  const order = props.order;
  if (!order || submitting.value) return;
  if (!refundForm.reason.trim()) {
    notify("请填写退款原因", "error");
    return;
  }
  const totalFen = Math.round(refundForm.amount * 100);
  if (!(totalFen >= 1)) {
    notify("退款金额必须至少 0.01 元", "error");
    return;
  }
  // 已支付未履约完成单（道哥 2026-10-31 定稿）：整单退款申请——不带商品行，
  // 金额=弹窗核定值（IKUISI：显式上送，此前被静默丢弃、后端锁定商品额未
  // 扣券导致券后单审核死锁），进售后审核队列（批准才原路退）。
  // 未出库（paid/picking）与已出库未送达都可发起，与后端白名单同口径。
  const unshipped = UNSHIPPED_REFUND_STATUSES.includes(order.status);
  const lines = (order.items ?? [])
    .map((item) => ({
      productId: item.product.id ?? "",
      cap: (item.product.price ?? 0) * item.quantity,
    }))
    .filter((line) => line.productId && line.cap > 0);
  if (!unshipped && !lines.length) {
    notify("订单商品快照缺失，请到售后退款页操作", "error");
    return;
  }
  submitting.value = true;
  try {
    if (unshipped) {
      await api.createOrderRefund(order.id, {
        remark: refundForm.reason.trim(),
        amount: totalFen,
      });
      emit("update:modelValue", false);
      notify("已提交整单退款申请，请到售后退款页审核");
      emit("submitted");
      return;
    }
    const amounts = allocateRefundAmounts(
      totalFen,
      lines.map((line) => line.cap),
    );
    await api.createOrderRefund(order.id, {
      productIds: lines.map((line) => line.productId),
      amounts: lines.map((line, i) => ({
        productId: line.productId,
        amount: amounts[i],
      })),
      remark: refundForm.reason.trim(),
    });
    emit("update:modelValue", false);
    notify("已提交退款申请，请到售后退款页审核");
    emit("submitted");
  } catch (error) {
    notify(error instanceof Error ? error.message : "退款提交失败", "error");
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <!-- #88/#89 行内退款弹窗：金额默认可退余额（可改）+原因必填 -->
  <ElDialog
    v-model="dialogOpen"
    title="发起退款"
    width="min(560px, calc(100vw - 32px))"
    align-center
    :close-on-click-modal="false"
  >
    <template v-if="order">
      <ElDescriptions :column="2" border>
        <ElDescriptionsItem label="订单编号" :span="2">
          {{ order.orderNo }}
        </ElDescriptionsItem>
        <ElDescriptionsItem label="实付">
          ¥{{ fenToYuan(order.payableAmount) }}
        </ElDescriptionsItem>
        <ElDescriptionsItem label="商品额">
          ¥{{ fenToYuan(goodsAmountOf(order)) }}
        </ElDescriptionsItem>
        <ElDescriptionsItem label="配送费">
          ¥{{ fenToYuan(order.deliveryFee ?? 0) }}
        </ElDescriptionsItem>
        <ElDescriptionsItem label="已退金额">
          {{
            refundReservedLoading ? "查询中…" : `¥${fenToYuan(refundReserved)}`
          }}
        </ElDescriptionsItem>
      </ElDescriptions>
      <ElForm label-position="top" class="refund-form">
        <ElFormItem label="退款金额（元）">
          <ElInputNumber
            v-model="refundForm.amount"
            :min="0"
            :max="refundAvailableYuan"
            :precision="2"
            :step="1"
            :disabled="refundReservedLoading"
          />
        </ElFormItem>
        <ElFormItem label="退款原因（必填）">
          <ElInput
            v-model="refundForm.reason"
            type="textarea"
            :rows="2"
            maxlength="120"
            show-word-limit
            placeholder="随退款申请展示给审核人"
          />
        </ElFormItem>
      </ElForm>
    </template>
    <template #footer>
      <ElButton @click="dialogOpen = false">取消</ElButton>
      <ElButton
        type="danger"
        :loading="submitting"
        :disabled="refundReservedLoading"
        @click="submitRefund"
      >
        提交退款申请
      </ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
/* #88/#89 退款弹窗 */
.refund-form {
  margin-top: 16px;
}
.refund-form :deep(.el-input-number) {
  width: 200px;
}
</style>
