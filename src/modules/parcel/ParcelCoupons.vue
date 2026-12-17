<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api, fetchAllPages } from "../../api";
import type { AdminUser } from "../../types";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan, yuanToFen } from "../../utils/money";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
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

// 领取记录弹窗（对齐白天店 CouponPage：筛选 + 分页 + Excel 导出）
const recordsOpen = ref(false);
const recordsLoading = ref(false);
const recordsExporting = ref(false);
const recordRows = ref<ParcelCouponRecord[]>([]);
const recPage = ref(1);
const recPageSize = ref(20);
const recTotal = ref(0);
const recCouponId = ref("");
const recStatus = ref("");
const recKeyword = ref("");
const recStart = ref("");
const recEnd = ref("");

function openRecords(couponId = "") {
  recCouponId.value = couponId;
  recPage.value = 1;
  recordsOpen.value = true;
  void loadRecords();
}
function recordParams(p: number, ps: number) {
  const params: Record<string, string | number> = { view: "records", page: p, pageSize: ps };
  if (recCouponId.value) params.couponId = recCouponId.value;
  if (recStatus.value) params.status = recStatus.value;
  if (recKeyword.value.trim()) params.keyword = recKeyword.value.trim();
  if (recStart.value) params.start = recStart.value;
  if (recEnd.value) params.end = recEnd.value;
  return params;
}
async function loadRecords() {
  if (!props.campus) return;
  recordsLoading.value = true;
  try {
    const res = await parcel<{ items: ParcelCouponRecord[]; total: number }>(
      props.campus,
      "coupons",
      recordParams(recPage.value, recPageSize.value),
    );
    recordRows.value = res.items ?? [];
    recTotal.value = res.total ?? 0;
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    recordsLoading.value = false;
  }
}
function queryRecords() {
  recPage.value = 1;
  void loadRecords();
}
function resetRecords() {
  recCouponId.value = "";
  recStatus.value = "";
  recKeyword.value = "";
  recStart.value = "";
  recEnd.value = "";
  queryRecords();
}
function recordStatusText(value?: string) {
  if (value === "used") return "已核销";
  if (value === "locked") return "支付锁定";
  if (value === "expired") return "已过期";
  if (value === "claimed" || value === "available") return "未使用";
  return value || "—";
}
function recordStatusTag(value?: string) {
  if (value === "used") return "success";
  if (value === "locked") return "warning";
  if (value === "expired") return "danger";
  return "info";
}
async function exportRecords() {
  if (!props.campus || recordsExporting.value) return;
  recordsExporting.value = true;
  try {
    const all: ParcelCouponRecord[] = [];
    for (let p = 1; p <= 100; p++) {
      const res = await parcel<{ items: ParcelCouponRecord[]; total: number }>(
        props.campus,
        "coupons",
        recordParams(p, 100),
      );
      const batch = res.items ?? [];
      all.push(...batch);
      if (batch.length < 100 || all.length >= (res.total ?? 0)) break;
    }
    if (!all.length) {
      ElMessage.warning("当前筛选暂无记录可导出");
      return;
    }
    const header = ["用户昵称", "手机号", "券名", "面值(元)", "状态", "领取时间", "核销订单号", "核销时间"];
    const body = all.map((r) => [
      r.userNickname,
      r.userPhone || "",
      r.couponName,
      fenToYuan(r.amount),
      recordStatusText(r.status),
      fmtDateTime(r.claimedAt),
      r.orderNo ?? "",
      r.usedAt ? fmtDateTime(r.usedAt) : "",
    ]);
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
    sheet["!cols"] = header.map(() => ({ wch: 18 }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "跑腿券领取记录");
    XLSX.writeFile(book, `跑腿优惠券领取记录-${new Date().toISOString().slice(0, 10)}.xlsx`);
    ElMessage.success(`已导出 ${all.length} 条领取记录`);
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    recordsExporting.value = false;
  }
}

// 定向发放弹窗（对齐零食优惠券：按手机号 / 按寝室 / 按用户）
const issueOpen = ref(false);
const issueTarget = ref<Coupon>();
const issueMode = ref<"phones" | "rooms" | "users">("phones");
const issuePhones = ref("");
const issueBuildingId = ref("");
const issueFloor = ref<number | null>(null);
const issueRoomNos = ref("");
const issueCountInput = ref<number | null>(1);
const issueUsers = ref<AdminUser[]>([]);
const issueUsersTotal = ref(0);
const issueUsersLoaded = ref(false);
const issueUsersLoading = ref(false);
const issueUserSearch = ref("");
const issueChecked = ref<Record<string, boolean>>({});
const selectedUsersMap = ref<Record<string, AdminUser>>({});
const issueError = ref("");
const issuing = ref(false);
let userSearchSeq = 0;
let userSearchTimer: ReturnType<typeof setTimeout> | undefined;

const buildings = computed(() =>
  config.value?.buildings?.length ? config.value.buildings : fallbackBuildings.value,
);

function issueTokenList(text: string): string[] {
  return text
    .split(/[\s,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
const issuePhoneList = computed(() => [...new Set(issueTokenList(issuePhones.value))]);
const issueRoomNoList = computed(() => [...new Set(issueTokenList(issueRoomNos.value))]);
const selectedUserIds = computed(() =>
  Object.keys(issueChecked.value).filter((id) => issueChecked.value[id]),
);
const selectedUsers = computed(() =>
  selectedUserIds.value
    .map((id) => selectedUsersMap.value[id])
    .filter((u): u is AdminUser => Boolean(u)),
);
function toggleIssueUser(user: AdminUser, checked: boolean) {
  if (checked) {
    issueChecked.value[user.id] = true;
    selectedUsersMap.value[user.id] = user;
  } else {
    delete issueChecked.value[user.id];
    delete selectedUsersMap.value[user.id];
  }
}
const issueReady = computed(() => {
  if (issueMode.value === "phones") return issuePhoneList.value.length > 0;
  if (issueMode.value === "rooms") return !!issueBuildingId.value;
  return selectedUserIds.value.length > 0;
});
const issueBudget = computed(() => {
  const p = config.value?.platform;
  const item = issueTarget.value;
  if (!item || p?.campusCouponBps == null || p?.platformCouponBps == null) return;
  const per = Math.max(1, Math.round(issueCountInput.value ?? 1));
  const unitCampus = Math.round((item.amount * p.campusCouponBps) / 10000);
  const unitPlatform = item.amount - unitCampus;
  const count =
    issueMode.value === "phones"
      ? issuePhoneList.value.length * per
      : issueMode.value === "users"
        ? selectedUserIds.value.length * per
        : 0;
  return {
    unitCampus,
    unitPlatform,
    count,
    campus: unitCampus * count,
    platform: unitPlatform * count,
  };
});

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
  if (!amountFen || !form.stock || p?.campusCouponBps == null || p?.platformCouponBps == null) return;
  const count = increasingStock.value && target.value ? Math.max(0, form.stock - target.value.stock) : form.stock;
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
    const result = await parcel<Page<Coupon> | Coupon[]>(props.campus, "coupons", { page: page.value, pageSize: pageSize.value });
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

async function searchIssueUsers(keywordText = issueUserSearch.value) {
  const seq = ++userSearchSeq;
  issueUsersLoading.value = true;
  issueError.value = "";
  try {
    const res = await api.adminUsers(
      {
        page: 1,
        pageSize: 50,
        keyword: keywordText.trim() || undefined,
      },
      true,
    );
    if (seq !== userSearchSeq) return;
    issueUsers.value = res.items ?? [];
    issueUsersTotal.value = res.total ?? issueUsers.value.length;
    issueUsersLoaded.value = true;
    for (const u of issueUsers.value) {
      if (issueChecked.value[u.id]) selectedUsersMap.value[u.id] = u;
    }
  } catch {
    if (seq === userSearchSeq) {
      issueError.value = "用户列表加载失败，可改用「按手机号」或「按寝室」方式发放";
    }
  } finally {
    if (seq === userSearchSeq) issueUsersLoading.value = false;
  }
}

function issue(item: Coupon) {
  if (userSearchTimer) {
    clearTimeout(userSearchTimer);
    userSearchTimer = undefined;
  }
  issueTarget.value = item;
  issueMode.value = "phones";
  issuePhones.value = "";
  issueBuildingId.value = "";
  issueFloor.value = null;
  issueRoomNos.value = "";
  issueCountInput.value = 1;
  issueUserSearch.value = "";
  issueUsers.value = [];
  issueUsersTotal.value = 0;
  issueUsersLoaded.value = false;
  issueChecked.value = {};
  selectedUsersMap.value = {};
  issueError.value = "";
  issueOpen.value = true;
  if (!buildings.value.length) void loadConfig();
}

async function confirmIssue() {
  if (!issueTarget.value || issuing.value) return;
  issueError.value = "";
  const body: {
    userIds?: string[];
    phones?: string[];
    buildingId?: string;
    floor?: number;
    roomNos?: string[];
    count?: number;
  } = {};
  if (issueMode.value === "phones") {
    if (!issuePhoneList.value.length) {
      issueError.value = "请输入至少一个手机号";
      return;
    }
    body.phones = issuePhoneList.value;
  } else if (issueMode.value === "rooms") {
    if (!issueBuildingId.value) {
      issueError.value = "请选择楼栋";
      return;
    }
    body.buildingId = issueBuildingId.value;
    if (issueFloor.value != null) body.floor = Math.round(issueFloor.value);
    if (issueRoomNoList.value.length) body.roomNos = issueRoomNoList.value;
  } else {
    if (!selectedUserIds.value.length) {
      issueError.value = "请先勾选至少一名用户";
      return;
    }
    body.userIds = selectedUserIds.value;
  }
  if (issueCountInput.value != null && issueCountInput.value >= 1) {
    body.count = Math.round(issueCountInput.value);
  }
  issuing.value = true;
  try {
    const res = await parcel<{ issued: number; skipped?: number }>(
      props.campus,
      "coupons/" + encodeURIComponent(issueTarget.value.id) + "/issue",
      {},
      "POST",
      body,
    );
    const issuedCount = res?.issued ?? 1;
    const skippedCount = res?.skipped ?? 0;
    ElMessage.success(
      skippedCount > 0
        ? `已定向发放 ${issuedCount} 张券（${skippedCount} 人已达限领已跳过）`
        : `已定向发放 ${issuedCount} 张券`,
    );
    issueOpen.value = false;
    await load();
  } catch (e) {
    issueError.value = messageOf(e);
  } finally {
    issuing.value = false;
  }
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
      await parcel(props.campus, "coupons/" + encodeURIComponent(target.value.id) + "/stock", {}, "POST", { stock: form.stock });
    } else {
      if (!form.name.trim()) throw new Error("请填写券名称");
      if (!form.amountYuan || form.amountYuan <= 0) throw new Error("请填写有效面值");
      if (!form.startsAt || !form.endsAt) throw new Error("请选择有效期起止时间");
      if (new Date(form.endsAt) <= new Date(form.startsAt)) throw new Error("结束时间须晚于开始时间");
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
    ElMessage.success(increasingStock.value ? "已增加发放总量" : "已创建跑腿优惠券");
    await load();
  } catch (e) {
    formError.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}

async function stop(item: Coupon) {
  if (saving.value) return;
  try {
    await ElMessageBox.confirm("停止后不能再领取这张券，已经领取的券继续有效。", "停止发放「" + item.name + "」", {
      type: "warning",
      confirmButtonText: "停止发放",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  saving.value = true;
  try {
    await parcel(props.campus, "coupons/" + encodeURIComponent(item.id) + "/stop", {}, "POST");
    ElMessage.success("已停止发放");
    await load();
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    saving.value = false;
  }
}

watch(issueMode, (mode) => {
  issueError.value = "";
  if (mode === "users" && issueOpen.value && !issueUsersLoaded.value) {
    void searchIssueUsers(issueUserSearch.value);
  }
});
watch(issueUserSearch, (val) => {
  if (!issueOpen.value || issueMode.value !== "users") return;
  if (userSearchTimer) clearTimeout(userSearchTimer);
  userSearchTimer = setTimeout(() => {
    void searchIssueUsers(val);
  }, 300);
});
watch(issueOpen, (isOpen) => {
  if (!isOpen && userSearchTimer) {
    clearTimeout(userSearchTimer);
    userSearchTimer = undefined;
  }
});
onBeforeUnmount(() => {
  if (userSearchTimer) clearTimeout(userSearchTimer);
});
watch([recPage, recPageSize], () => {
  if (recordsOpen.value) void loadRecords();
});
watch(pageSize, () => (page.value = 1));
watch(
  () => props.campus,
  () => {
    userSearchSeq++;
    issueUsersLoaded.value = false;
    issueUsers.value = [];
    issueUsersTotal.value = 0;
    issueChecked.value = {};
    selectedUsersMap.value = {};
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

  <!-- 定向发放弹窗（对齐零食优惠券：按手机号 / 按寝室 / 按用户） -->
  <ElDialog
    v-model="issueOpen"
    title="定向发放"
    width="min(620px, calc(100vw - 32px))"
    align-center
    :close-on-click-modal="false"
  >
    <template v-if="issueTarget">
      <div class="issue-head">
        <p class="issue-coupon-name">{{ issueTarget.name }}</p>
        <p class="issue-coupon-meta">
          跑腿券 ¥{{ fenToYuan(issueTarget.amount) }}
          · {{ issueTarget.minSpend > 0 ? `满 ¥${fenToYuan(issueTarget.minSpend)} 可用` : "无门槛" }}
          · 剩余 {{ Math.max(0, issueTarget.stock - (issueTarget.issued ?? 0)) }} 张
        </p>
      </div>

      <div class="issue-step">
        <div class="issue-step-head">
          <span class="issue-step-no">1</span>
          <span class="issue-step-title">选择发放方式</span>
        </div>
        <ElSegmented
          v-model="issueMode"
          class="issue-modes"
          :options="[
            { label: '按手机号', value: 'phones' },
            { label: '按寝室', value: 'rooms' },
            { label: '按用户', value: 'users' },
          ]"
        />
      </div>

      <div class="issue-step">
        <div class="issue-step-head">
          <span class="issue-step-no">2</span>
          <span class="issue-step-title">圈定目标</span>
          <span
            v-if="issueMode === 'phones'"
            class="issue-chip"
            :class="{ 'issue-chip--on': issuePhoneList.length > 0 }"
          >
            已识别 {{ issuePhoneList.length }} 个号码
          </span>
          <span
            v-else-if="issueMode === 'users'"
            class="issue-chip"
            :class="{ 'issue-chip--on': selectedUserIds.length > 0 }"
          >
            已选 {{ selectedUserIds.length }} 人
          </span>
        </div>

        <template v-if="issueMode === 'phones'">
          <ElInput
            v-model="issuePhones"
            type="textarea"
            :rows="5"
            aria-label="手机号列表"
            placeholder="每行一个或逗号分隔&#10;13800000001&#10;13800000002"
          />
        </template>

        <template v-else-if="issueMode === 'rooms'">
          <div class="issue-room-row">
            <ElSelect v-model="issueBuildingId" clearable filterable placeholder="选择楼栋">
              <ElOption v-for="b in buildings" :key="b.id" :label="b.name" :value="b.id" />
            </ElSelect>
            <ElInputNumber
              v-model="issueFloor"
              :min="1"
              :precision="0"
              aria-label="楼层（选填）"
              placeholder="楼层（选填，如 6）"
            />
          </div>
          <ElInput
            v-model="issueRoomNos"
            type="textarea"
            :rows="2"
            aria-label="寝室号（选填）"
            placeholder="寝室号（选填，收窄范围）&#10;612, 613&#10;701"
          />
        </template>

        <template v-else>
          <ElInput
            v-model="issueUserSearch"
            clearable
            aria-label="搜索用户"
            placeholder="输入昵称 / 手机号搜索用户"
          />
          <div v-if="selectedUsers.length" class="issue-selected-tags">
            <ElTag
              v-for="user in selectedUsers"
              :key="user.id"
              size="small"
              closable
              @close="toggleIssueUser(user, false)"
            >
              {{ user.nickname || user.id }}
            </ElTag>
          </div>
          <p v-if="issueUsersLoading" class="issue-empty">正在加载用户列表…</p>
          <template v-else>
            <div v-if="issueUsers.length" class="issue-user-list">
              <ElCheckbox
                v-for="user in issueUsers"
                :key="user.id"
                :model-value="!!issueChecked[user.id]"
                @change="(val) => toggleIssueUser(user, Boolean(val))"
              >
                <span class="issue-user-name">{{ user.nickname || user.id }}</span>
                <span class="issue-user-sub">{{ user.phone || user.phoneMasked || user.id }}</span>
              </ElCheckbox>
            </div>
            <p v-else class="issue-empty">
              {{ issueUserSearch ? "没有匹配的用户，换个关键词试试。" : "暂无可选用户。" }}
            </p>
            <p v-if="issueUsersTotal > issueUsers.length" class="issue-user-hint">
              当前显示前 {{ issueUsers.length }} 位（共 {{ issueUsersTotal }} 位），可输入昵称或手机号精确搜索
            </p>
          </template>
        </template>
      </div>

      <div class="issue-step">
        <div class="issue-step-head">
          <span class="issue-step-no">3</span>
          <span class="issue-step-title">发放张数（每人）</span>
        </div>
        <div class="issue-count-row">
          <ElInputNumber
            v-model="issueCountInput"
            :min="1"
            :max="issueTarget.perUser"
            :precision="0"
            aria-label="发放张数（每人）"
            placeholder="默认 1"
          />
          <span class="issue-unit">张 / 每人（限领 {{ issueTarget.perUser }} 张）</span>
        </div>
      </div>

      <ElAlert
        v-if="issueBudget"
        type="info"
        show-icon
        :closable="false"
        :title="
          issueBudget.count > 0
            ? `按全额使用估算（${issueBudget.count} 张）：校区承担 ¥${fenToYuan(issueBudget.campus)}，平台承担 ¥${fenToYuan(issueBudget.platform)}`
            : `每张券按全额使用估算：校区承担 ¥${fenToYuan(issueBudget.unitCampus)}，平台承担 ¥${fenToYuan(issueBudget.unitPlatform)}`
        "
        style="margin-top: 8px"
      />
      <p v-if="issueError" class="issue-error">{{ issueError }}</p>
    </template>

    <template #footer>
      <div class="issue-footer">
        <p v-if="issueReady" class="issue-summary">
          <template v-if="issueMode === 'phones'">
            将向 {{ issuePhoneList.length }} 个号码 × {{ issueCountInput ?? 1 }} 张发放
          </template>
          <template v-else-if="issueMode === 'rooms'">
            将按楼栋 / 寝室地址匹配 × {{ issueCountInput ?? 1 }} 张发放
          </template>
          <template v-else>
            将向 {{ selectedUserIds.length }} 人 × {{ issueCountInput ?? 1 }} 张发放
          </template>
        </p>
        <p v-else class="issue-summary issue-summary--muted">请先完成上方「圈定目标」</p>
        <span class="issue-footer-actions">
          <ElButton :disabled="issuing" @click="issueOpen = false">取消</ElButton>
          <ElButton
            v-if="canParcel('POST', 'coupons/:id/issue')"
            type="primary"
            :loading="issuing"
            :disabled="!issueReady"
            @click="confirmIssue"
          >
            确认发放
          </ElButton>
        </span>
      </div>
    </template>
  </ElDialog>

  <!-- 领取记录弹窗（对齐白天店优惠券：筛选 + 分页 + Excel 导出） -->
  <ElDialog
    v-model="recordsOpen"
    title="跑腿券领取与核销记录"
    width="min(1080px, calc(100vw - 32px))"
    align-center
    :close-on-click-modal="false"
  >
    <section class="record-filters" aria-label="领取记录筛选">
      <ElForm label-position="top">
        <ElRow :gutter="12">
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="优惠券">
              <ElSelect v-model="recCouponId" clearable filterable placeholder="全部优惠券" style="width: 100%">
                <ElOption v-for="c in allCoupons" :key="c.id" :label="c.name" :value="c.id" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="状态">
              <ElSelect v-model="recStatus" clearable placeholder="全部状态" style="width: 100%">
                <ElOption label="未使用" value="claimed" />
                <ElOption label="支付锁定" value="locked" />
                <ElOption label="已核销" value="used" />
                <ElOption label="已过期" value="expired" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="关键词">
              <ElInput v-model="recKeyword" clearable placeholder="昵称 / 手机号 / 订单号" @keyup.enter="queryRecords" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="领取开始日期">
              <ElDatePicker v-model="recStart" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="领取结束日期">
              <ElDatePicker v-model="recEnd" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label=" ">
              <ElButton type="primary" :loading="recordsLoading" @click="queryRecords">查询</ElButton>
              <ElButton @click="resetRecords">重置</ElButton>
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
    </section>

    <ElTable v-loading="recordsLoading" :data="recordRows" row-key="id" empty-text="当前筛选暂无领取记录">
      <ElTableColumn prop="userNickname" label="用户昵称" min-width="130" />
      <ElTableColumn label="手机号" min-width="125">
        <template #default="{ row }">{{ row.userPhone || "—" }}</template>
      </ElTableColumn>
      <ElTableColumn prop="couponName" label="券名" min-width="150" />
      <ElTableColumn label="面值" width="90">
        <template #default="{ row }">¥{{ fenToYuan(row.amount) }}</template>
      </ElTableColumn>
      <ElTableColumn label="状态" width="100">
        <template #default="{ row }">
          <ElTag size="small" :type="recordStatusTag(row.status)">{{ recordStatusText(row.status) }}</ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn label="领取时间" min-width="150">
        <template #default="{ row }">{{ fmtDateTime(row.claimedAt) }}</template>
      </ElTableColumn>
      <ElTableColumn label="核销订单号" min-width="180">
        <template #default="{ row }">{{ row.orderNo || "—" }}</template>
      </ElTableColumn>
      <ElTableColumn label="核销时间" min-width="150">
        <template #default="{ row }">{{ row.usedAt ? fmtDateTime(row.usedAt) : "—" }}</template>
      </ElTableColumn>
    </ElTable>

    <AdminPagination
      v-model:page="recPage"
      v-model:page-size="recPageSize"
      :total="recTotal"
      :page-sizes="[10, 20, 50, 100]"
    />

    <template #footer>
      <ElButton :loading="recordsExporting" @click="exportRecords">导出 Excel</ElButton>
      <ElButton @click="recordsOpen = false">关闭</ElButton>
    </template>
  </ElDialog>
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
.issue-head {
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line, #e5e7eb);
}
.issue-coupon-name {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.issue-coupon-meta {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted, #64748b);
}
.issue-step {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
}
.issue-step + .issue-step {
  border-top: 1px dashed var(--line, #e5e7eb);
}
.issue-step-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.issue-step-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  border-radius: 50%;
  background: var(--green, #159c55);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.issue-step-title {
  font-size: 13px;
  font-weight: 600;
}
.issue-chip {
  margin-left: auto;
  padding: 2px 10px;
  border-radius: 999px;
  background: #f0f4f1;
  color: var(--muted, #64748b);
  font-size: 12px;
}
.issue-chip--on {
  background: rgba(21, 156, 85, 0.12);
  color: var(--green, #159c55);
  font-weight: 600;
}
.issue-modes {
  width: 100%;
}
.issue-modes :deep(.el-segmented__item) {
  flex: 1;
}
.issue-room-row,
.issue-count-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.issue-room-row :deep(.el-select) {
  flex: 1 1 auto;
}
.issue-room-row :deep(.el-input-number),
.issue-count-row :deep(.el-input-number) {
  flex: 0 0 160px;
  width: 160px;
}
.issue-unit {
  color: var(--muted, #64748b);
  font-size: 12px;
}
.issue-user-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  max-height: 240px;
  margin-top: 6px;
  padding: 6px;
  overflow: auto;
  border: 1px solid var(--line, #e5e7eb);
  border-radius: 10px;
  background: #fbfdfb;
}
.issue-user-list :deep(.el-checkbox) {
  display: flex;
  align-items: center;
  height: auto;
  margin-right: 0;
  padding: 7px 10px;
  border-radius: 8px;
}
.issue-user-list :deep(.el-checkbox__label) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
}
.issue-user-name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.issue-user-sub {
  flex: 0 0 auto;
  color: var(--muted, #64748b);
  font-size: 12px;
}
.issue-empty {
  margin: 6px 0 0;
  padding: 18px 0;
  text-align: center;
  color: var(--muted, #64748b);
  font-size: 12px;
}
.issue-selected-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 76px;
  overflow-y: auto;
}
.issue-user-hint {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted, #64748b);
}
.issue-error {
  margin: 10px 0 0;
  padding: 8px 12px;
  border-radius: 8px;
  border-left: 3px solid var(--el-color-danger, #f56c6c);
  background: rgba(245, 108, 108, 0.08);
  color: var(--el-color-danger, #f56c6c);
  font-size: 12px;
}
.issue-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.issue-summary {
  margin: 0;
  font-size: 12px;
  color: var(--text, #1f2937);
}
.issue-summary--muted {
  color: var(--muted, #64748b);
}
.issue-footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
</style>
