<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { effectiveCampusId } from "../../session";
import AdminPageShell from "../../shared/ui/AdminPageShell.vue";
import { canParcel } from "./api";
import ParcelOrders from "./ParcelOrders.vue";
import ParcelSettings from "./ParcelSettings.vue";
import ParcelCoupons from "./ParcelCoupons.vue";
import ParcelFinance from "./ParcelFinance.vue";

const props = defineProps<{ section?: "orders" | "config" | "coupons" | "finance" }>();

const allSections = [
  { key: "orders", title: "订单处理" },
  { key: "config", title: "营业配置" },
  { key: "coupons", title: "优惠券" },
  { key: "bills", title: "周账付款" },
  { key: "stats", title: "运营统计" },
];
const pageTitles: Record<string, string> = {
  orders: "跑腿订单",
  config: "跑腿配置",
  coupons: "跑腿优惠券",
  finance: "跑腿结算",
};
const pageTitle = computed(() => (props.section ? pageTitles[props.section] || "跑腿服务" : "跑腿服务"));
const sections = computed(() => {
  if (!props.section) return allSections;
  if (props.section === "finance") return allSections.filter((s) => s.key === "bills" || s.key === "stats");
  return allSections.filter((s) => s.key === props.section);
});
const visible = computed(() =>
  sections.value.filter((section) => canParcel("GET", section.key)),
);
const tab = ref(props.section === "finance" ? "bills" : props.section || "orders");
watch(
  visible,
  (items) => {
    if (!items.some((item) => item.key === tab.value))
      tab.value = items[0]?.key || "";
  },
  { immediate: true },
);
</script>
<template>
  <AdminPageShell :title="pageTitle">
    <div class="parcel-console">
      <p v-if="!effectiveCampusId" class="data-panel parcel-empty">
        请先在顶部选择经营校区。
      </p>
      <template v-else>
        <nav v-if="visible.length > 1" class="parcel-tabs" :aria-label="pageTitle">
          <button
            v-for="item in visible"
            :key="item.key"
            type="button"
            :class="{ active: tab === item.key }"
            :aria-pressed="tab === item.key"
            @click="tab = item.key"
          >
            {{ item.title }}
          </button>
        </nav>
        <div :key="effectiveCampusId">
          <ParcelOrders v-if="tab === 'orders'" :campus="effectiveCampusId" />
          <ParcelSettings
            v-else-if="tab === 'config'"
            :campus="effectiveCampusId"
          />
          <ParcelCoupons
            v-else-if="tab === 'coupons'"
            :campus="effectiveCampusId"
          />
          <ParcelFinance
            v-else-if="tab === 'bills' || tab === 'stats'"
            :key="tab"
            :campus="effectiveCampusId"
            :tab="tab"
          />
          <p v-else class="parcel-empty">当前账号没有可查看的跑腿服务。</p>
        </div>
      </template>
    </div>
  </AdminPageShell>
</template>
<style>
.parcel-console {
  display: grid;
  gap: 16px;
}
.parcel-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  padding: 10px;
  overflow-x: auto;
  background: #fff;
  border: 1px solid var(--line, #dce6df);
  border-radius: 18px;
  box-shadow: 0 8px 24px #163f2b08;
}
.parcel-tabs button {
  flex: 0 0 auto;
  border: 1px solid var(--line, #dce6df);
  background: #fff;
  color: var(--text, #1e293b);
  border-radius: 10px;
  min-height: 40px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
  transition: all 0.15s ease;
}
.parcel-tabs button:hover {
  border-color: #07883b;
  color: #07883b;
}
.parcel-tabs button.active {
  background: #07883b;
  border-color: #07883b;
  color: #fff;
}
.parcel-block {
  background: #fff;
  border: 1px solid var(--line, #dce6df);
  border-radius: 18px;
  padding: 22px;
  margin-bottom: 16px;
  box-shadow: 0 8px 24px #163f2b08;
}
.parcel-block h2,
.parcel-block h3 {
  font-size: 16px;
  margin: 0 0 14px;
}
.parcel-block h4 {
  font-size: 14px;
  margin: 12px 0;
}
.parcel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 175px), 1fr));
  gap: 14px;
}
.parcel-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  font-size: 13px;
  color: var(--muted);
}
.parcel-field input:not([type="checkbox"]),
.parcel-field select,
.parcel-field textarea,
.parcel-table input,
.parcel-table select {
  min-width: 0;
  width: 100%;
  padding: 7px 9px;
  border: 1px solid var(--line, #dce6df);
  border-radius: 6px;
  font: inherit;
  background: var(--surface, white);
  color: var(--text);
}
.parcel-console fieldset,
.parcel-dialog fieldset {
  min-width: 0;
  border: 0;
  padding: 0;
  margin: 0;
}
.parcel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  align-items: center;
  margin: 12px 0;
}
.parcel-note,
.parcel-empty {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.65;
}
.parcel-empty {
  padding: 24px;
  text-align: center;
}
.parcel-error {
  color: #a32121;
}
.parcel-table-wrap {
  overflow-x: auto;
}
.parcel-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.parcel-table th,
.parcel-table td {
  padding: 10px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: middle;
}
.parcel-table th {
  white-space: nowrap;
  color: var(--muted);
  font-weight: 600;
}
.parcel-table th:first-child,
.parcel-table td:first-child {
  padding-left: 0;
}
.parcel-table input[type="checkbox"] {
  width: auto;
}
.parcel-dialog {
  max-height: 72vh;
  overflow-y: auto;
}
.parcel-dialog dt {
  font-size: 12px;
  color: var(--muted);
}
.parcel-dialog dd {
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
.parcel-dialog textarea {
  min-height: 72px;
}
</style>
