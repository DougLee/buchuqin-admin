<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan } from "../../utils/money";
import { fmtDateTime } from "../../utils/datetime";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import {
  canParcel,
  messageOf,
  parcel,
  parties,
  partyName,
  sizes,
  sizeName,
  modes,
  modeName,
} from "./api";
import type { Page, Bill, Stats } from "./api";

const filters = reactive({ from: "", to: "", size: "", mode: "" });
const props = defineProps<{ campus: string; tab: "stats" | "bills" }>();
const rows = ref<Bill[]>([]),
  stats = ref<Stats>(),
  total = ref(0),
  page = ref(1),
  pageSize = ref(30);
const loading = ref(false),
  error = ref(""),
  saving = ref(false),
  target = ref<Bill>(),
  reference = ref(""),
  paymentStatus = ref<"paid" | "processing" | "failed">("paid"),
  paymentError = ref("");
const dialogOpen = computed({
  get: () => !!target.value,
  set: (open: boolean) => {
    if (!open) target.value = undefined;
  },
});
const billStatus: Record<string, string> = {
  pending: "待付款",
  ready: "待付款",
  payable: "待付款",
  paid: "已付款",
  processing: "付款待核",
  carry: "结转",
  carried: "结转",
  no_payment: "无需付款",
  reconcile: "平台对账",
  reconciled: "已对账",
};
let sequence = 0;
async function load() {
  const id = ++sequence;
  loading.value = true;
  error.value = "";
  try {
    if (props.tab === "stats") {
      if (filters.from && filters.to && filters.from > filters.to)
        throw new Error("结束日期须不早于开始日期");
      const data = await parcel<Stats>(props.campus, "stats", filters);
      if (id === sequence) stats.value = data;
    } else {
      const data = await parcel<Page<Bill>>(props.campus, "bills", {
        page: page.value,
        pageSize: pageSize.value,
      });
      if (id === sequence) {
        rows.value = data.list;
        total.value = data.total;
      }
    }
  } catch (e) {
    if (id === sequence) error.value = messageOf(e);
  } finally {
    if (id === sequence) loading.value = false;
  }
}
function ratio(a: number, b: number) {
  return b > 0 ? ((a / b) * 100).toFixed(1) + "%" : "暂无数据";
}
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
    [
      "平均履约时长",
      s.avgMinutes == null ? "暂无数据" : s.avgMinutes.toFixed(1) + " 分钟",
    ],
    ["零元订单", s.zeroOrders],
    ["异常订单", s.issues],
    ["退款订单", s.refunded],
    ["成功退款金额", "¥" + fenToYuan(s.refundAmount)],
  ];
});
function payable(b: Bill) {
  return (
    b.payable > 0 &&
    b.role !== "platform" &&
    ["payable", "processing"].includes(b.status)
  );
}
function start(b: Bill) {
  target.value = b;
  reference.value = "";
  paymentStatus.value = "paid";
  paymentError.value = "";
}
async function save() {
  const b = target.value;
  if (!b || saving.value || !reference.value.trim()) return;
  saving.value = true;
  paymentError.value = "";
  try {
    await parcel(
      props.campus,
      "bills/" + encodeURIComponent(b.id) + "/pay",
      {},
      "POST",
      { reference: reference.value.trim(), status: paymentStatus.value },
    );
    target.value = undefined;
    ElMessage.success(
      paymentStatus.value === "paid" ? "已登记实际付款" : "已记录付款核对状态",
    );
    await load();
  } catch (e) {
    paymentError.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}
watch(pageSize, () => (page.value = 1));
watch([page, pageSize], load, { immediate: true });
</script>
<template>
  <section class="parcel-block">
    <form v-if="tab === 'stats'" class="parcel-actions" @submit.prevent="load">
      <label class="parcel-field"
        >开始日期<input
          v-model="filters.from"
          type="date"
          :max="filters.to || undefined"
      /></label>
      <label class="parcel-field"
        >结束日期<input
          v-model="filters.to"
          type="date"
          :min="filters.from || undefined"
      /></label>
      <label class="parcel-field"
        >规格<select aria-label="规格" v-model="filters.size">
          <option value="">全部规格</option>
          <option v-for="key in sizes" :key="key" :value="key">
            {{ sizeName[key] }}
          </option>
        </select></label
      >
      <label class="parcel-field"
        >送法<select aria-label="送法" v-model="filters.mode">
          <option value="">全部送法</option>
          <option v-for="key in modes" :key="key" :value="key">
            {{ modeName[key] }}
          </option>
        </select></label
      >
      <ElButton native-type="submit">查询</ElButton>
    </form>
    <div v-else class="parcel-actions">
      <ElButton @click="load">刷新</ElButton>
    </div>
    <p v-if="error" class="parcel-error">{{ error }}</p>
    <p v-else-if="loading" class="parcel-empty">
      正在读取{{ tab === "stats" ? "统计" : "周账" }}…
    </p>
    <template v-else-if="tab === 'stats'"
      ><div class="parcel-grid stats">
        <div v-for="[label, value] in metrics" :key="label">
          <span>{{ label }}</span
          ><b>{{ value }}</b>
        </div>
      </div>
      <p class="parcel-note">
        订单按生效日期统计，现金退款按退款成功日期统计。统计截至
        {{ fmtDateTime(stats?.asOf) }}。
      </p>
      <section v-if="stats?.net">
        <h3>优惠与四方净额</h3>
        <div class="parcel-grid stats">
          <div>
            <span>原优惠抵扣</span
            ><b>¥{{ fenToYuan(stats.originalDiscount) }}</b>
          </div>
          <div>
            <span>校方优惠成本</span><b>¥{{ fenToYuan(stats.campusCost) }}</b>
          </div>
          <div>
            <span>平台优惠成本</span><b>¥{{ fenToYuan(stats.platformCost) }}</b>
          </div>
          <div v-for="key in parties" :key="key">
            <span>{{ partyName[key] }}净额</span
            ><b>¥{{ fenToYuan(stats.net[key]) }}</b>
          </div>
        </div>
      </section></template
    >
    <p v-else-if="!rows.length" class="parcel-empty">
      暂无周账单。已完成订单冻结满 24 小时且相关争议处理完毕后，按周出账。
    </p>
    <template v-else
      ><div class="parcel-table-wrap">
        <table class="parcel-table">
          <thead>
            <tr>
              <th>账期</th>
              <th>收款方</th>
              <th>本期净额</th>
              <th>期初结转</th>
              <th>期末结转</th>
              <th>应付款</th>
              <th>状态 / 凭证</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="b in rows" :key="b.id">
              <td>{{ b.period }}</td>
              <td>{{ partyName[b.role] || b.role }} · {{ b.payee }}</td>
              <td>¥{{ fenToYuan(b.amount) }}</td>
              <td>¥{{ fenToYuan(b.carryIn) }}</td>
              <td>
                ¥{{ fenToYuan(b.carryOut) }}
                <small
                  v-if="b.role === 'campus' && b.outstandingAdvance != null"
                >
                  平台垫付 ¥{{ fenToYuan(b.advanceAdded) }} · 本期抵回 ¥{{
                    fenToYuan(b.advanceRecovered)
                  }}
                  · 待抵回 ¥{{ fenToYuan(b.outstandingAdvance) }}
                </small>
              </td>
              <td>¥{{ fenToYuan(b.payable) }}</td>
              <td>
                {{ billStatus[b.status] || b.status
                }}<small v-if="b.reference"
                  >{{ b.reference }} · {{ fmtDateTime(b.paidAt) }}</small
                >
              </td>
              <td>
                <ElButton
                  v-if="payable(b) && canParcel('POST', 'bills/:id/pay')"
                  link
                  type="primary"
                  @click="start(b)"
                  >{{
                    b.status === "processing" ? "核对付款" : "登记付款结果"
                  }}</ElButton
                >
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <AdminPagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total="total"
        :page-sizes="[30]"
      />
    </template>
  </section>
  <ElDialog
    v-model="dialogOpen"
    title="登记付款结果"
    width="min(460px, 96vw)"
    :close-on-click-modal="false"
  >
    <form v-if="target" class="parcel-dialog" @submit.prevent="save">
      <p>
        {{ partyName[target.role] }} · {{ target.payee }} · 应付 ¥{{
          fenToYuan(target.payable)
        }}
      </p>
      <label class="parcel-field"
        >付款核对结果<select v-model="paymentStatus">
          <option value="paid">已核实到账</option>
          <option v-if="target.status !== 'processing'" value="processing">
            已发起，结果待核
          </option>
          <option v-if="target.status === 'processing'" value="failed">
            已核实未到账
          </option>
        </select></label
      >
      <label class="parcel-field"
        >已核实的付款流水号或凭证编号<input
          required
          v-model.trim="reference"
          maxlength="200"
      /></label>
      <p class="parcel-note">
        先核对是否实际到账。登记用于对账，不会发起转账。
      </p>
      <p v-if="paymentError" role="alert" class="parcel-error">
        {{ paymentError }}
      </p>
      <div class="parcel-actions">
        <ElButton type="primary" native-type="submit" :loading="saving"
          >保存核对结果</ElButton
        ><ElButton @click="dialogOpen = false">取消</ElButton>
      </div>
    </form>
  </ElDialog>
</template>
<style scoped>
.stats > div {
  padding: 16px;
  background: #f5f8f6;
  border-radius: 8px;
}
.stats b {
  display: block;
  font-size: 23px;
  margin-top: 6px;
}
td small {
  display: block;
  color: var(--muted);
}
</style>
