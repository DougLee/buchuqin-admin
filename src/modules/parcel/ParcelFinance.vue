<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan } from "../../utils/money";
import { fmtDateTime } from "../../utils/datetime";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { canParcel, messageOf, modeName, modes, parcel, parties, partyName, sizeName, sizes } from "./api";
import type { Bill, Page, Stats } from "./api";

const props = defineProps<{ campus: string; tab: "stats" | "bills" }>();
const filters = reactive({ from: "", to: "", size: "", mode: "" });
const rows = ref<Bill[]>([]);
const stats = ref<Stats>();
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const loading = ref(false);
const error = ref("");
const saving = ref(false);
const target = ref<Bill>();
const reference = ref("");
const asBill = (row: unknown) => row as Bill;

const netParties = parties.filter((p) => p !== "station");
const billStatus: Record<string, { label: string; tag: "warning" | "success" | "info" }> = {
  payable: { label: "待付款", tag: "warning" },
  pending: { label: "待付款", tag: "warning" },
  paid: { label: "已付款", tag: "success" },
  no_payment: { label: "无需付款", tag: "info" },
};

const dialogOpen = computed({
  get: () => !!target.value,
  set: (v: boolean) => { if (!v) target.value = undefined; },
});

let seq = 0;
async function load() {
  const id = ++seq;
  loading.value = true;
  error.value = "";
  try {
    if (props.tab === "stats") {
      if (filters.from && filters.to && filters.from > filters.to) throw new Error("结束日期须不早于开始日期");
      const data = await parcel<Stats>(props.campus, "stats", filters);
      if (id === seq) stats.value = data;
    } else {
      const data = await parcel<Page<Bill>>(props.campus, "bills", { page: page.value, pageSize: pageSize.value });
      if (id === seq) { rows.value = data.list; total.value = data.total; }
    }
  } catch (e) {
    if (id === seq) error.value = messageOf(e);
  } finally {
    if (id === seq) loading.value = false;
  }
}

const ratio = (a: number, b: number) => (b > 0 ? ((a / b) * 100).toFixed(1) + "%" : "暂无数据");
const metrics = computed(() => {
  const s = stats.value;
  if (!s) return [];
  return [
    ["生效订单", s.effective],
    ["接单率", ratio(s.accepted, s.effective)],
    ["完成率", ratio(s.completed, s.effective)],
    ["已接单", s.accepted],
    ["已完成", s.completed],
    ["进行中", s.inProgress],
    ["平均履约时长", s.avgMinutes == null ? "暂无数据" : s.avgMinutes.toFixed(1) + " 分钟"],
    ["零元订单", s.zeroOrders],
    ["优惠券消耗数", `${s.couponCount ?? 0} 张`],
    ["优惠券消耗金额", "¥" + fenToYuan(s.couponDiscount ?? s.originalDiscount ?? 0)],
    ["校方优惠承担", "¥" + fenToYuan(s.campusCost ?? 0)],
    ["平台优惠承担", "¥" + fenToYuan(s.platformCost ?? 0)],
    ["异常订单", s.issues],
    ["退款订单", s.refunded],
    ["成功退款金额", "¥" + fenToYuan(s.refundAmount)],
  ];
});

function openPay(b: Bill) {
  target.value = b;
  reference.value = "";
}

async function markPaid() {
  if (!target.value || saving.value || !reference.value.trim()) return;
  saving.value = true;
  try {
    await parcel(props.campus, `bills/${encodeURIComponent(target.value.id)}/pay`, {}, "POST", { reference: reference.value.trim() });
    ElMessage.success("已登记打款");
    target.value = undefined;
    await load();
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    saving.value = false;
  }
}

watch(() => [props.campus, props.tab, page.value, pageSize.value], load, { immediate: true });
</script>
<template>
  <template v-if="tab === 'stats'">
    <section class="admin-filter-panel pf-filters" aria-label="跑腿统计筛选">
      <ElDatePicker v-model="filters.from" type="date" value-format="YYYY-MM-DD" placeholder="开始日期" clearable style="width: 165px" />
      <ElDatePicker v-model="filters.to" type="date" value-format="YYYY-MM-DD" placeholder="结束日期" clearable style="width: 165px" />
      <ElSelect v-model="filters.size" clearable placeholder="全部规格" style="width: 140px">
        <ElOption v-for="s in sizes" :key="s" :label="sizeName[s]" :value="s" />
      </ElSelect>
      <ElSelect v-model="filters.mode" clearable placeholder="全部配送方式" style="width: 150px">
        <ElOption v-for="m in modes" :key="m" :label="modeName[m]" :value="m" />
      </ElSelect>
      <ElButton type="primary" :loading="loading" @click="load">查询</ElButton>
    </section>

    <section v-loading="loading" class="admin-table-panel pf-stats-panel">
      <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false" style="margin-bottom: 16px" />
      <div v-if="stats" class="pf-kpi-grid">
        <div v-for="[k, v] in metrics" :key="String(k)" class="pf-kpi">
          <div class="pf-kpi__label">{{ k }}</div>
          <div class="pf-kpi__val">{{ v }}</div>
        </div>
        <div v-for="p in netParties" :key="p" class="pf-kpi pf-kpi--accent">
          <div class="pf-kpi__label">{{ partyName[p] }}净结算</div>
          <div class="pf-kpi__val">¥{{ fenToYuan(stats.net[p] || 0) }}</div>
        </div>
      </div>
    </section>
  </template>

  <template v-else>
    <section class="admin-table-panel" aria-label="跑腿周账单">
      <div class="pf-bill-bar">
        <ElButton :loading="loading" @click="load">刷新周账单</ElButton>
      </div>
      <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false" style="margin: 0 16px 16px" />
      <ElTable v-loading="loading" :data="rows" row-key="id" empty-text="暂无周账单记录">
        <ElTableColumn label="结算周期" prop="period" width="130" />
        <ElTableColumn label="角色" width="110">
          <template #default="{ row }">{{ partyName[asBill(row).role] || asBill(row).role }}</template>
        </ElTableColumn>
        <ElTableColumn label="收款方" min-width="180">
          <template #default="{ row }">{{ row.payeeName || row.payee }}</template>
        </ElTableColumn>
        <ElTableColumn label="应付金额" width="120">
          <template #default="{ row }"><span class="pf-money">¥{{ fenToYuan(row.payable) }}</span></template>
        </ElTableColumn>
        <ElTableColumn label="状态" width="110">
          <template #default="{ row }">
            <ElTag :type="billStatus[row.status]?.tag || 'info'">{{ billStatus[row.status]?.label || row.status }}</ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn label="打款凭证 / 时间" min-width="200">
          <template #default="{ row }">
            <div>{{ row.reference || "—" }}</div>
            <div v-if="row.paidAt" class="pf-sub">{{ fmtDateTime(row.paidAt) }}</div>
          </template>
        </ElTableColumn>
        <ElTableColumn label="操作" width="110" fixed="right">
          <template #default="{ row }">
            <ElButton
              v-if="row.status !== 'paid' && row.payable > 0 && canParcel('POST', 'bills/:id/pay')"
              link
              type="primary"
              @click="openPay(asBill(row))"
            >
              登记打款
            </ElButton>
            <span v-else class="pf-sub">—</span>
          </template>
        </ElTableColumn>
      </ElTable>
      <AdminPagination v-if="!loading && !error && total" v-model:page="page" v-model:page-size="pageSize" :total="total" />
    </section>

    <ElDialog v-model="dialogOpen" title="登记打款" width="440px">
      <div v-if="target" class="pf-pay-form">
        <p style="margin: 0">收款方：<strong>{{ target.payeeName || target.payee }}</strong> · 应付 <strong>¥{{ fenToYuan(target.payable) }}</strong></p>
        <ElInput v-model.trim="reference" placeholder="填写转账流水号或打款备注" maxlength="200" />
      </div>
      <template #footer>
        <ElButton @click="dialogOpen = false">取消</ElButton>
        <ElButton type="primary" :loading="saving" :disabled="!reference.trim()" @click="markPaid">确认已打款</ElButton>
      </template>
    </ElDialog>
  </template>
</template>
<style scoped>
.pf-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.pf-stats-panel {
  padding: 20px;
}
.pf-kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
  gap: 14px;
}
.pf-kpi {
  padding: 16px 18px;
  border-radius: 14px;
  background: #f8faf9;
  border: 1px solid var(--line, #dce6df);
}
.pf-kpi--accent {
  background: #f1f8f4;
  border-color: #c5e3cf;
}
.pf-kpi__label {
  font-size: 12px;
  color: var(--muted, #64748b);
}
.pf-kpi__val {
  margin-top: 8px;
  font-size: 20px;
  font-weight: 700;
  color: var(--text, #1e293b);
  font-variant-numeric: tabular-nums;
}
.pf-bill-bar {
  padding: 16px 18px 12px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.pf-money {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pf-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted, #64748b);
}
.pf-pay-form {
  display: grid;
  gap: 12px;
}
</style>
