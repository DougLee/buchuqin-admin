<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { api, fetchAllPages } from "../../api";
import CouponIssueDrawer, {
  type CouponIssueMode,
  type CouponIssuePayload,
} from "../../components/coupon/CouponIssueDrawer.vue";
import CouponRecordsDialog, {
  type CouponRecordsQuery,
} from "../../components/coupon/CouponRecordsDialog.vue";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { fmtDateTime } from "../../utils/datetime";
import { confirmAction, notify } from "../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../utils/money";
import { canParcel, messageOf, parcel } from "./api";
import type { Config, Coupon, Page, ParcelCouponRecord } from "./api";

const props = defineProps<{ campus: string }>();
const allCoupons = ref<Coupon[]>([]);
const rows = ref<Coupon[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);
const loading = ref(false);
const error = ref("");
const saving = ref(false);
const formError = ref("");
const open = ref(false);
const increasingStock = ref(false);
const target = ref<Coupon>();
const config = ref<Config>();
const fallbackBuildings = ref<{ id: string; name: string }[]>([]);
const asCoupon = (row: unknown) => row as Coupon;

const buildings = computed(() =>
  config.value?.buildings?.length ? config.value.buildings : fallbackBuildings.value,
);

// 领取记录弹窗
const recordsOpen = ref(false);
const initialRecordCouponId = ref("");
const parcelRecordStatuses = [
  { label: "未使用", value: "claimed" },
  { label: "支付锁定", value: "locked" },
  { label: "已核销", value: "used" },
  { label: "已过期", value: "expired" },
];

function openRecords(couponId = "") {
  initialRecordCouponId.value = couponId;
  recordsOpen.value = true;
}

async function fetchParcelRecords(query: CouponRecordsQuery) {
  if (!props.campus) return { items: [], total: 0 };
  const params: Record<string, string | number> = {
    view: "records",
    page: query.page,
    pageSize: query.pageSize,
  };
  if (query.couponId) params.couponId = query.couponId;
  if (query.status) params.status = query.status;
  if (query.keyword) params.keyword = query.keyword;
  if (query.start) params.start = query.start;
  if (query.end) params.end = query.end;
  return parcel<{ items: ParcelCouponRecord[]; total: number }>(
    props.campus,
    "coupons",
    params,
  );
}

// 定向发放弹窗
const issueOpen = ref(false);
const issueTarget = ref<Coupon>();

const issueCouponMeta = computed(() => {
  const item = issueTarget.value;
  if (!item) return "";
  const minText = item.minSpend > 0 ? `满 ¥${fenToYuan(item.minSpend)} 可用` : "无门槛";
  const remain = Math.max(0, item.stock - (item.issued ?? 0));
  return `跑腿券 ¥${fenToYuan(item.amount)} · ${minText} · 剩余 ${remain} 张`;
});

function issueBudgetFor(
  mode: CouponIssueMode,
  phoneCount: number,
  userCount: number,
  per: number,
) {
  const p = config.value?.platform;
  const item = issueTarget.value;
  if (!item || p?.campusCouponBps == null || p?.platformCouponBps == null) return null;
  const unitCampus = Math.round((item.amount * p.campusCouponBps) / 10000);
  const unitPlatform = item.amount - unitCampus;
  const count =
    mode === "phones" ? phoneCount * per : mode === "users" ? userCount * per : 0;
  return {
    unitCampus,
    unitPlatform,
    count,
    campus: unitCampus * count,
    platform: unitPlatform * count,
  };
}

function issueBudgetTitle(
  mode: CouponIssueMode,
  phoneCount: number,
  userCount: number,
  per: number,
) {
  const info = issueBudgetFor(mode, phoneCount, userCount, per);
  if (!info) return "";
  return info.count > 0
    ? `按全额使用估算（${info.count} 张）：校区承担 ¥${fenToYuan(info.campus)}，平台承担 ¥${fenToYuan(info.platform)}`
    : `每张券按全额使用估算：校区承担 ¥${fenToYuan(info.unitCampus)}，平台承担 ¥${fenToYuan(info.unitPlatform)}`;
}

function issue(item: Coupon) {
  issueTarget.value = item;
  issueOpen.value = true;
  if (!buildings.value.length) void loadConfig();
}

async function submitParcelIssue(body: CouponIssuePayload) {
  if (!issueTarget.value) return;
  const res = await parcel<{ issued: number; skipped?: number }>(
    props.campus,
    "coupons/" + encodeURIComponent(issueTarget.value.id) + "/issue",
    {},
    "POST",
    body,
  );
  const issuedCount = res?.issued ?? 1;
  const skippedCount = res?.skipped ?? 0;
  notify(
    skippedCount > 0
      ? `已定向发放 ${issuedCount} 张券（${skippedCount} 人已达限领已跳过）`
      : `已定向发放 ${issuedCount} 张券`,
  );
}

function blank() {
  return {
    name: "",
    amountYuan: 2 as number | undefined,
    minSpendYuan: 0 as number | undefined,
    stock: 50,
    perUser: 1,
    startsAt: "",
    endsAt: "",
    public: true,
  };
}
const form = reactive(blank());
let seq = 0;

const budget = computed(() => {
  const p = config.value?.platform;
  const amountFen = form.amountYuan ? yuanToFen(form.amountYuan) : 0;
  if (!amountFen || !form.stock || p?.campusCouponBps == null || p?.platformCouponBps == null)
    return;
  const count =
    increasingStock.value && target.value
      ? Math.max(0, form.stock - target.value.stock)
      : form.stock;
  const campus = Math.round((amountFen * p.campusCouponBps) / 10000) * count;
  return { campus, platform: amountFen * count - campus };
});

async function loadConfig() {
  if (!props.campus) return;
  if (canParcel("GET", "config")) {
    try {
      config.value = await parcel<Config>(props.campus, "config");
    } catch {
      config.value = undefined;
    }
  }
  if (!config.value?.buildings?.length) {
    fetchAllPages(api.buildings)
      .then((list) => {
        fallbackBuildings.value = list.map((b) => ({ id: b.id, name: b.name }));
      })
      .catch(() => {});
  }
}

async function load() {
  const id = ++seq;
  loading.value = true;
  error.value = "";
  try {
    const result = await parcel<Page<Coupon> | Coupon[]>(props.campus, "coupons", {
      page: page.value,
      pageSize: pageSize.value,
    });
    if (id === seq) {
      const all = Array.isArray(result) ? result : result.list;
      allCoupons.value = all;
      total.value = Array.isArray(result) ? result.length : result.total;
      const offset = (page.value - 1) * pageSize.value;
      rows.value = all.length === total.value ? all.slice(offset, offset + pageSize.value) : all;
    }
  } catch (e) {
    if (id === seq) error.value = messageOf(e);
  } finally {
    if (id === seq) loading.value = false;
  }
}

function create() {
  increasingStock.value = false;
  Object.assign(form, blank());
  target.value = undefined;
  formError.value = "";
  open.value = true;
}

function increaseStock(item: Coupon) {
  target.value = item;
  form.amountYuan = Number(fenToYuan(item.amount));
  form.stock = item.stock + 10;
  increasingStock.value = true;
  formError.value = "";
  open.value = true;
}

async function submit() {
  if (saving.value) return;
  formError.value = "";
  saving.value = true;
  try {
    if (increasingStock.value && target.value) {
      await parcel(
        props.campus,
        "coupons/" + encodeURIComponent(target.value.id) + "/stock",
        {},
        "POST",
        { stock: form.stock },
      );
    } else {
      if (!form.name.trim()) throw new Error("请填写券名称");
      if (!form.amountYuan || form.amountYuan <= 0) throw new Error("请填写有效面值");
      if (!form.startsAt || !form.endsAt) throw new Error("请选择有效期起止时间");
      if (new Date(form.endsAt) <= new Date(form.startsAt))
        throw new Error("结束时间须晚于开始时间");
      await parcel(props.campus, "coupons", {}, "POST", {
        name: form.name.trim(),
        amount: yuanToFen(form.amountYuan),
        minSpend: yuanToFen(form.minSpendYuan || 0),
        stock: form.stock,
        perUser: form.perUser,
        public: form.public,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
      });
    }
    open.value = false;
    notify(increasingStock.value ? "已增加发放总量" : "已创建跑腿优惠券");
    await load();
  } catch (e) {
    formError.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}

async function stop(item: Coupon) {
  if (saving.value) return;
  const ok = await confirmAction(
    "停止后不能再领取这张券，已经领取的券继续有效。",
    "停止发放「" + item.name + "」",
    { confirmButtonText: "停止发放" },
  );
  if (!ok) return;
  saving.value = true;
  try {
    await parcel(props.campus, "coupons/" + encodeURIComponent(item.id) + "/stop", {}, "POST");
    notify("已停止发放");
    await load();
  } catch (e) {
    notify(messageOf(e), "error");
  } finally {
    saving.value = false;
  }
}

watch(pageSize, () => (page.value = 1));
watch(
  () => props.campus,
  () => {
    fallbackBuildings.value = [];
    recordsOpen.value = false;
    page.value = 1;
    void loadConfig();
    void load();
  },
  { immediate: true },
);
watch([page, pageSize], load);
</script>
<template>
  <section class="admin-filter-panel pc-toolbar" aria-label="跑腿优惠券操作">
    <ElButton v-if="canParcel('POST', 'coupons')" type="primary" @click="create">创建跑腿券</ElButton>
    <ElButton @click="openRecords()">领取记录</ElButton>
    <ElButton :loading="loading" @click="load">刷新</ElButton>
  </section>

  <section class="admin-table-panel" aria-label="跑腿优惠券列表">
    <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false" style="margin: 16px" />
    <ElTable v-loading="loading" :data="rows" row-key="id" empty-text="本校区暂无跑腿优惠券">
      <ElTableColumn label="券名称 / 状态" min-width="200">
        <template #default="{ row }">
          <div class="pc-name">{{ row.name }}</div>
          <div class="pc-tags">
            <ElTag v-if="row.active === false" size="small" type="info">已停发</ElTag>
            <ElTag v-else-if="row.public" size="small" type="success" effect="light">公开领取</ElTag>
            <ElTag v-else size="small" type="warning" effect="light">仅定向发放</ElTag>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="面值 / 门槛" width="150">
        <template #default="{ row }">
          <div class="pc-money">¥{{ fenToYuan(row.amount) }}</div>
          <div class="pc-sub">{{ row.minSpend > 0 ? `满 ¥${fenToYuan(row.minSpend)} 可用` : "无门槛" }}</div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="已领 / 总量" width="120">
        <template #default="{ row }">{{ row.issued ?? 0 }} / {{ row.stock }}</template>
      </ElTableColumn>
      <ElTableColumn label="已核销" width="90">
        <template #default="{ row }">
          <ElButton link type="primary" @click="openRecords(row.id)">{{ row.used ?? 0 }}</ElButton>
        </template>
      </ElTableColumn>
      <ElTableColumn label="每人限领" width="100">
        <template #default="{ row }">{{ row.perUser }} 张</template>
      </ElTableColumn>
      <ElTableColumn label="有效期" min-width="260">
        <template #default="{ row }">{{ fmtDateTime(row.startsAt) }} 至 {{ fmtDateTime(row.endsAt) }}</template>
      </ElTableColumn>
      <ElTableColumn label="操作" width="210" fixed="right">
        <template #default="{ row }">
          <template v-if="row.active !== false">
            <ElButton v-if="canParcel('POST', 'coupons/:id/issue')" link type="primary" @click="issue(asCoupon(row))">定向发放</ElButton>
            <ElButton
              v-if="canParcel('POST', 'coupons/:id/stock') && new Date(row.endsAt).getTime() > Date.now()"
              link
              type="primary"
              @click="increaseStock(asCoupon(row))"
            >
              增加总量
            </ElButton>
            <ElButton v-if="canParcel('POST', 'coupons/:id/stop')" link type="danger" :disabled="saving" @click="stop(asCoupon(row))">停发</ElButton>
          </template>
          <span v-else class="pc-sub">—</span>
        </template>
      </ElTableColumn>
    </ElTable>
    <AdminPagination v-if="!loading && !error && total" v-model:page="page" v-model:page-size="pageSize" :total="total" />
  </section>

  <!-- 创建 / 增加总量弹窗 -->
  <ElDialog
    v-model="open"
    :title="increasingStock && target ? '增加总量 · ' + target.name : '创建跑腿优惠券'"
    width="min(580px, 96vw)"
    :close-on-click-modal="false"
  >
    <ElForm label-position="top" :disabled="saving" @submit.prevent="submit">
      <ElFormItem v-if="increasingStock && target" :label="`调整后的发放总量（原 ${target.stock} 张）`">
        <ElInputNumber v-model="form.stock" :min="target.stock + 1" :step="10" :precision="0" style="width: 220px" />
      </ElFormItem>
      <ElRow v-else :gutter="16">
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="券名称"><ElInput v-model.trim="form.name" maxlength="48" placeholder="如：跑腿满减券" /></ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="领取方式">
            <ElSelect v-model="form.public" style="width: 100%">
              <ElOption label="公开领取（也可定向发放）" :value="true" />
              <ElOption label="仅定向发放" :value="false" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="面值（元）"><ElInputNumber v-model="form.amountYuan" :min="0.01" :precision="2" :step="1" style="width: 100%" /></ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="服务费门槛（元，0 为无门槛）"><ElInputNumber v-model="form.minSpendYuan" :min="0" :precision="2" :step="1" style="width: 100%" /></ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="发放总数"><ElInputNumber v-model="form.stock" :min="1" :step="10" :precision="0" style="width: 100%" /></ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="每人限领"><ElInputNumber v-model="form.perUser" :min="1" :max="form.stock || 1" :precision="0" style="width: 100%" /></ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="有效期开始">
            <ElDatePicker v-model="form.startsAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="选择开始时间" style="width: 100%" />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12">
          <ElFormItem label="有效期结束">
            <ElDatePicker v-model="form.endsAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" placeholder="选择结束时间" style="width: 100%" />
          </ElFormItem>
        </ElCol>
      </ElRow>
      <ElAlert
        v-if="budget"
        type="info"
        show-icon
        :closable="false"
        :title="`${increasingStock ? '本次新增券' : '本批券'}按全额使用估算：校区承担 ¥${fenToYuan(budget.campus)}，平台承担 ¥${fenToYuan(budget.platform)}`"
        style="margin-bottom: 12px"
      />
      <ElAlert v-if="formError" :title="formError" type="error" show-icon :closable="false" />
    </ElForm>
    <template #footer>
      <ElButton @click="open = false">取消</ElButton>
      <ElButton type="primary" :loading="saving" @click="submit">
        {{ increasingStock ? "确认增加" : "创建优惠券" }}
      </ElButton>
    </template>
  </ElDialog>

  <CouponIssueDrawer
    v-model="issueOpen"
    :coupon-name="issueTarget?.name ?? ''"
    :coupon-meta="issueCouponMeta"
    :buildings="buildings"
    :campus-key="campus"
    default-mode="phones"
    :mode-order="['phones', 'rooms', 'users']"
    :default-count="1"
    :max-count="issueTarget?.perUser"
    :count-unit-text="issueTarget ? `张 / 每人（限领 ${issueTarget.perUser} 张）` : '张 / 每人'"
    :can-submit="canParcel('POST', 'coupons/:id/issue')"
    :submit-issue="submitParcelIssue"
    @issued="load"
  >
    <template #extra="{ mode, phoneCount, userCount, count }">
      <ElAlert
        v-if="issueBudgetFor(mode, phoneCount, userCount, count)"
        type="info"
        show-icon
        :closable="false"
        :title="issueBudgetTitle(mode, phoneCount, userCount, count)"
        style="margin-top: 8px"
      />
    </template>
  </CouponIssueDrawer>

  <CouponRecordsDialog
    v-model="recordsOpen"
    title="跑腿券领取与核销记录"
    :coupons="allCoupons"
    :initial-coupon-id="initialRecordCouponId"
    :status-options="parcelRecordStatuses"
    show-amount
    export-sheet-name="跑腿券领取记录"
    export-file-prefix="跑腿优惠券领取记录"
    export-button-text="导出 Excel"
    :campus-key="campus"
    :fetch-records="fetchParcelRecords"
  />
</template>
<style scoped>
.pc-toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
}
.pc-name {
  font-weight: 500;
}
.pc-tags {
  margin-top: 4px;
}
.pc-money {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.pc-sub {
  margin-top: 2px;
  font-size: 12px;
  color: var(--muted, #64748b);
}
</style>
