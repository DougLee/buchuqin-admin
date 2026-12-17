<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "../../../../api";
import { hasPerm } from "../../../../session";
import type { Order, OrderDeliveryMember } from "../../../../types";
import { resolveImageUrl } from "../../../../utils/image";
import { fenToYuan } from "../../../../utils/money";

const props = defineProps<{
  modelValue: boolean;
  order: Order | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [open: boolean];
  "mark-exception": [order: Order];
}>();

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (open: boolean) => emit("update:modelValue", open),
});

const selected = ref<Order | null>(null);
let fetchGen = 0;

/** IKP0AP：列表行无配送链（deliveryChain 只在单查端点开启）——先以列表行
 *  秒开弹窗，异步拉详情替换补齐骑手/楼长；拉取失败静默保留列表行展示。 */
watch(
  () => [props.modelValue, props.order] as const,
  async ([open, row]) => {
    if (!open || !row) {
      fetchGen++;
      return;
    }
    const gen = ++fetchGen;
    selected.value = row;
    try {
      const detail = await api.orderDetail(row.id);
      if (gen === fetchGen && selected.value?.id === row.id) {
        selected.value = detail;
      }
    } catch {
      /* 详情拉取失败不打断弹窗，链路人员显示列表行口径（—） */
    }
  },
  { immediate: true },
);

function addressText(order: Order) {
  return (
    [order.address?.buildingName, order.address?.room].filter(Boolean).join("") ||
    "—"
  );
}

/** 配送方式（IKP0AP 顺带，道哥 2026-10-20）：即时达/预约达，预约带送达时段 */
function modeText(order: Order) {
  if (order.deliveryMode === "scheduled")
    return order.deliverySlot ? `预约达 · ${order.deliverySlot}` : "预约达";
  return "即时达";
}

function statusText(order: Order) {
  return order.status === "delivered"
    ? "待用户确认"
    : order.statusText || order.status;
}

/** IKP0AP：配送链路人员展示（姓名 · 电话），未接单/自提等场景为空显示 —。
 *  PC 端不挂 tel 链接，号码文本可直接选中复制。 */
function chainText(member: OrderDeliveryMember | null | undefined) {
  if (!member?.name) return "—";
  return member.phone ? `${member.name} · ${member.phone}` : member.name;
}

/* ---------- IKRSJ2 #83：详情弹窗商品行售价/成本/毛利 + 金额汇总 ----------
 *  成本口径=行综合成本快照 unitGrossCost（与导出同源，服务端按 cost.read
 *  裁剪——无权限/老快照为 null，显示「—」fail-closed）。 */
const itemLines = computed(() =>
  (selected.value?.items ?? []).map((item) => {
    const price = (item.product?.price ?? 0) as number;
    const qty = item.quantity ?? 0;
    const unitCost = (item.product?.unitGrossCost ?? null) as number | null;
    return {
      name: item.product?.name || "未知商品",
      qty,
      price,
      unitCost,
      subtotal: price * qty,
      lineProfit: unitCost == null ? null : (price - unitCost) * qty,
    };
  }),
);

const itemTotals = computed(() => {
  const o = selected.value;
  if (!o) return null;
  const costTotal = itemLines.value.every((l) => l.unitCost == null)
    ? null
    : itemLines.value.reduce((sum, l) => sum + (l.unitCost ?? 0) * l.qty, 0);
  return {
    productAmount: o.productAmount ?? 0,
    deliveryFee: o.deliveryFee ?? 0,
    discount: o.discount ?? 0,
    payable: o.payableAmount ?? 0,
    costTotal,
    gross: costTotal == null ? null : (o.payableAmount ?? 0) - costTotal,
  };
});

const fmt = (fen: number | null) => (fen == null ? "—" : `¥${fenToYuan(fen)}`);
</script>

<template>
  <ElDialog
    v-model="dialogOpen"
    title="订单详情"
    width="min(860px, calc(100vw - 32px))"
    align-center
  >
    <template v-if="selected">
      <ElDescriptions :column="3" border>
        <ElDescriptionsItem label="订单编号">{{
          selected.orderNo
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="状态">{{
          statusText(selected)
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="实付"
          >¥{{ fenToYuan(selected.payableAmount) }}</ElDescriptionsItem
        >
        <ElDescriptionsItem label="收货人">{{
          selected.address?.contactName || "—"
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="电话">{{
          selected.address?.phone || selected.userPhone || "—"
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="寝室">{{
          addressText(selected)
        }}</ElDescriptionsItem>
        <!-- 配送方式（道哥 2026-10-20）：即时达/预约达，预约单带送达时段 -->
        <ElDescriptionsItem label="配送方式">{{
          modeText(selected)
        }}</ElDescriptionsItem>
        <ElDescriptionsItem label="备注" :span="3">{{
          selected.remark || "—"
        }}</ElDescriptionsItem>
      </ElDescriptions>
      <!-- IKP0AP：配送链路（接单骑手/楼长），无数据显示 — -->
      <section class="delivery-chain" aria-label="配送信息">
        <strong>配送信息</strong>
        <ElDescriptions :column="2" border>
          <ElDescriptionsItem label="骑手">
            {{ chainText(selected.deliveryChain?.rider) }}
          </ElDescriptionsItem>
          <ElDescriptionsItem label="楼长">
            {{ chainText(selected.deliveryChain?.manager) }}
          </ElDescriptionsItem>
        </ElDescriptions>
      </section>
      <!-- IKRQR7：转单留痕（谁在何时从何状态转出），无记录不渲染 -->
      <section
        v-if="selected.transferLogs?.length"
        class="delivery-chain"
        aria-label="转单记录"
      >
        <strong>转单记录</strong>
        <ElTable
          :data="selected.transferLogs"
          size="small"
          class="transfer-table"
        >
          <ElTableColumn label="转单骑手" min-width="120">
            <template #default="{ row }"
              >{{ row.staffName }}（{{ row.staffNo }}）</template
            >
          </ElTableColumn>
          <ElTableColumn prop="fromStatus" label="转出时状态" min-width="160" />
          <ElTableColumn label="转单时间" min-width="150">
            <template #default="{ row }">{{
              row.createdAt.replace("T", " ").slice(0, 16)
            }}</template>
          </ElTableColumn>
        </ElTable>
      </section>
      <ElTable :data="itemLines" class="items-table">
        <ElTableColumn label="商品" min-width="140">
          <template #default="{ row }">{{ row.name }}</template>
        </ElTableColumn>
        <ElTableColumn label="单价" width="90">
          <template #default="{ row }">{{ fmt(row.price) }}</template>
        </ElTableColumn>
        <ElTableColumn prop="qty" label="数量" width="70" />
        <ElTableColumn label="小计" width="90">
          <template #default="{ row }">{{ fmt(row.subtotal) }}</template>
        </ElTableColumn>
        <ElTableColumn label="成本" width="90">
          <template #default="{ row }">{{ fmt(row.unitCost) }}</template>
        </ElTableColumn>
        <ElTableColumn label="毛利" width="90">
          <template #default="{ row }">{{ fmt(row.lineProfit) }}</template>
        </ElTableColumn>
      </ElTable>
      <!-- IKRSJ2 #83：金额汇总（配送费/优惠券/综合毛利一并展示） -->
      <div v-if="itemTotals" class="order-amounts">
        <span>商品额 {{ fmt(itemTotals.productAmount) }}</span>
        <span>配送费 {{ fmt(itemTotals.deliveryFee) }}</span>
        <span>优惠 {{ fmt(itemTotals.discount) }}</span>
        <span>实付 {{ fmt(itemTotals.payable) }}</span>
        <span class="order-amounts__gross"
          >综合毛利
          {{ itemTotals.gross == null ? "—" : fmt(itemTotals.gross) }}</span
        >
      </div>
      <div
        v-for="group in [
          {
            label: '骑手交接',
            images: selected.package?.handoverProof?.images || [],
          },
          {
            label: '送达凭证',
            images:
              selected.package?.proof?.images ||
              selected.package?.deliveredProof?.images ||
              [],
          },
        ]"
        :key="group.label"
        v-show="group.images.length"
        class="proof"
      >
        <strong>{{ group.label }}</strong>
        <ElImage
          v-for="image in group.images"
          :key="image"
          :src="resolveImageUrl(image)"
          :preview-src-list="group.images.map(resolveImageUrl)"
          class="proof-image"
        />
      </div>
    </template>
    <template #footer>
      <ElButton
        v-if="selected && hasPerm('POST /admin/orders/:id/status')"
        type="danger"
        plain
        @click="emit('mark-exception', selected)"
      >
        标记异常
      </ElButton>
      <ElButton @click="dialogOpen = false">关闭</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.transfer-table {
  margin-top: 8px;
  width: 100%;
}
.delivery-chain {
  margin-top: 16px;
}
.delivery-chain > strong {
  display: block;
  margin-bottom: 10px;
}
.order-amounts {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 18px;
  margin-top: 10px;
  padding: 10px 12px;
  background: #f5f8f5;
  border-radius: 8px;
  font-size: 12px;
  color: #41564b;
}
.order-amounts__gross {
  font-weight: 700;
  color: #159c55;
}
.items-table {
  margin-top: 16px;
}
.proof {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}
.proof-image {
  width: 72px;
  height: 72px;
  border-radius: 8px;
}
</style>
