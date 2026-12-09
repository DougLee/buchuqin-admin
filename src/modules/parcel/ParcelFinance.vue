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

const billStatus: Record<string, string> = {
  payable: "待付款",
  pending: "待付款",
  paid: "已付款",
  no_payment: "无需付款",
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

watch(() => [props.campus, props.tab, page.value], load, { immediate: true });
</script>
<template>
  <section class="parcel-block">
    <template v-if="tab === 'stats'">
      <div class="parcel-toolbar">
        <label>开始日期 <input v-model="filters.from" type="date" /></label>
        <label>结束日期 <input v-model="filters.to" type="date" /></label>
        <label>规格 <select v-model="filters.size"><option value="">全部</option><option v-for="s in sizes" :key="s" :value="s">{{ sizeName[s] }}</option></select></label>
        <label>配送方式 <select v-model="filters.mode"><option value="">全部</option><option v-for="m in modes" :key="m" :value="m">{{ modeName[m] }}</option></select></label>
        <ElButton type="primary" @click="load">查询</ElButton>
      </div>
      <p v-if="error" class="parcel-error">{{ error }}</p>
      <p v-else-if="loading" class="parcel-empty">统计加载中…</p>
      <template v-else-if="stats">
        <dl class="parcel-grid">
          <div v-for="[k, v] in metrics" :key="String(k)"><dt>{{ k }}</dt><dd>{{ v }}</dd></div>
          <div v-for="p in parties" :key="p"><dt>{{ partyName[p] }}净结算</dt><dd>¥{{ fenToYuan(stats.net[p] || 0) }}</dd></div>
        </dl>
      </template>
    </template>

    <template v-else>
      <div class="parcel-toolbar">
        <ElButton @click="load">刷新周账单</ElButton>
      </div>
      <p v-if="error" class="parcel-error">{{ error }}</p>
      <p v-else-if="loading" class="parcel-empty">加载周账单中…</p>
      <p v-else-if="!rows.length" class="parcel-empty">暂无周账单记录。</p>
      <div v-else class="parcel-table-wrap">
        <table class="parcel-table">
          <thead>
            <tr><th>结算周期</th><th>角色</th><th>收款方</th><th>应付金额</th><th>状态</th><th>打款凭证 / 时间</th><th>操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="b in rows" :key="b.id">
              <td>{{ b.period }}</td>
              <td>{{ partyName[b.role] || b.role }}</td>
              <td>{{ b.payeeName || b.payee }}</td>
              <td>¥{{ fenToYuan(b.payable) }}</td>
              <td>{{ billStatus[b.status] || b.status }}</td>
              <td>{{ b.reference || "—" }}<small v-if="b.paidAt">{{ fmtDateTime(b.paidAt) }}</small></td>
              <td>
                <ElButton v-if="b.status !== 'paid' && b.payable > 0 && canParcel('POST', 'bills/:id/pay')" link type="primary" @click="openPay(b)">登记打款</ElButton>
                <span v-else>—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AdminPagination v-if="!loading && !error && total" v-model:page="page" v-model:page-size="pageSize" :total="total" />
    </template>

    <ElDialog v-model="dialogOpen" title="登记打款" width="440px">
      <div v-if="target" class="pay-form">
        <p>收款方：<strong>{{ target.payeeName || target.payee }}</strong> · 应付 <strong>¥{{ fenToYuan(target.payable) }}</strong></p>
        <ElInput v-model.trim="reference" placeholder="填写转账流水号或打款备注" maxlength="200" />
      </div>
      <template #footer>
        <ElButton @click="dialogOpen = false">取消</ElButton>
        <ElButton type="primary" :loading="saving" :disabled="!reference.trim()" @click="markPaid">确认已打款</ElButton>
      </template>
    </ElDialog>
  </section>
</template>
<style scoped>
td small { display: block; color: var(--muted, #64748b); font-size: 12px; }
.pay-form { display: grid; gap: 12px; }
</style>
