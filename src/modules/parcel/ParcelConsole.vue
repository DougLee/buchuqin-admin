<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from "vue";
import { effectiveCampusId } from "../../session";
import AdminPageShell from "../../shared/ui/AdminPageShell.vue";
import { canParcel } from "./api";

const ParcelOrders = defineAsyncComponent(() => import("./ParcelOrders.vue"));
const ParcelSettings = defineAsyncComponent(() => import("./ParcelSettings.vue"));
const ParcelCoupons = defineAsyncComponent(() => import("./ParcelCoupons.vue"));
const ParcelFinance = defineAsyncComponent(() => import("./ParcelFinance.vue"));

const props = defineProps<{ section?: "orders" | "config" | "coupons" | "finance" }>();

const allSections = [
  { key: "orders", title: "订单处理" },
  { key: "config", title: "营业配置" },
  { key: "coupons", title: "优惠券" },
  { key: "bills", title: "周账付款" },
  { key: "stats", title: "运营统计" },
];
const pageMeta: Record<string, { eyebrow: string; title: string; description: string }> = {
  orders: { eyebrow: "PARCEL ORDERS", title: "跑腿订单", description: "校园跑腿订单查询、凭证核验、异常跟进与退款处理。" },
  config: { eyebrow: "PARCEL SETTINGS", title: "跑腿配置", description: "校区营业状态、并发上限、取件站点、服务费定价与平台分成配置。" },
  coupons: { eyebrow: "PARCEL COUPONS", title: "跑腿优惠券", description: "跑腿服务费专属优惠券：新建、定向发放、补充库存与停发管理。" },
  finance: { eyebrow: "PARCEL SETTLEMENTS", title: "跑腿结算", description: "跑腿员与校区周账单打款留痕，以及履约与净结算统计。" },
};
const meta = computed(() =>
  props.section && pageMeta[props.section]
    ? pageMeta[props.section]
    : { eyebrow: "PARCEL SERVICE", title: "跑腿服务", description: "校园跑腿订单、配置、优惠券与周账结算管理。" },
);
const sections = computed(() => {
  if (!props.section) return allSections;
  if (props.section === "finance") return allSections.filter((s) => s.key === "bills" || s.key === "stats");
  return allSections.filter((s) => s.key === props.section);
});
const visible = computed(() => sections.value.filter((section) => canParcel("GET", section.key)));
const tab = ref(props.section === "finance" ? "bills" : props.section || "orders");
watch(
  visible,
  (items) => {
    if (!items.some((item) => item.key === tab.value)) tab.value = items[0]?.key || "";
  },
  { immediate: true },
);
</script>
<template>
  <AdminPageShell :title="meta.title" :eyebrow="meta.eyebrow" :description="meta.description">
    <p v-if="!effectiveCampusId" class="empty-hint">请先在顶部选择经营校区。</p>
    <template v-else>
      <nav v-if="visible.length > 1" class="parcel-cc-tabs single-line-tabs" :aria-label="meta.title">
        <ElButton
          v-for="item in visible"
          :key="item.key"
          text
          :class="{ active: tab === item.key }"
          @click="tab = item.key"
        >
          {{ item.title }}
        </ElButton>
      </nav>
      <div :key="effectiveCampusId">
        <ParcelOrders v-if="tab === 'orders'" :campus="effectiveCampusId" />
        <ParcelSettings v-else-if="tab === 'config'" :campus="effectiveCampusId" />
        <ParcelCoupons v-else-if="tab === 'coupons'" :campus="effectiveCampusId" />
        <ParcelFinance v-else-if="tab === 'bills' || tab === 'stats'" :key="tab" :campus="effectiveCampusId" :tab="tab" />
        <p v-else class="empty-hint">当前账号没有可查看的跑腿服务权限。</p>
      </div>
    </template>
  </AdminPageShell>
</template>
<style>
.parcel-cc-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  margin-bottom: 18px;
  padding: 10px;
  overflow-x: auto;
  background: #fff;
  border: 1px solid var(--line, #dce6df);
  border-radius: 18px;
  box-shadow: 0 8px 24px #163f2b08;
}
.parcel-cc-tabs .el-button {
  flex: 0 0 auto;
  margin: 0 !important;
  border-radius: 10px;
  min-height: 38px;
  padding: 8px 16px;
  font-weight: 500;
  color: var(--muted, #64748b);
}
.parcel-cc-tabs .el-button.active {
  background: var(--brand, #14532d) !important;
  color: #fff !important;
  font-weight: 600;
}
.parcel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr));
  gap: 14px;
}
.parcel-note {
  color: var(--muted, #64748b);
  font-size: 13px;
  line-height: 1.65;
}
.parcel-error {
  color: #dc2626;
  font-size: 13px;
}
.parcel-dialog {
  max-height: 72vh;
  overflow-y: auto;
}
.parcel-dialog dt {
  font-size: 12px;
  color: var(--muted, #64748b);
}
.parcel-dialog dd {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
.empty-hint {
  color: var(--muted, #64748b);
  font-size: 13px;
  padding: 16px 0;
}
</style>
