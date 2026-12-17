<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api, fetchAllPages } from "../../../../api";
import { COUPON_STATUS_TABS } from "../../../../dicts/status-tab";
import { nightEnabled, effectiveCampusId, hasPerm } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { AdminUser, Building, Coupon, CouponRecord } from "../../../../types";
import { fenToYuan, yuanToFen } from "../../../../utils/money";
const rows = ref<Coupon[]>([]),
  loading = ref(false),
  saving = ref(false),
  open = ref(false),
  editing = ref<Coupon | null>(null),
  page = ref(1),
  pageSize = ref(20),
  total = ref(0),
  keyword = ref(""),
  status = ref("all"),
  // IKSW1F：适用业务维度（day 白天券 / night 夜宵券，双向隔离）；空=全部
  businessType = ref("");
const form = reactive({
  kind: "platform" as "platform" | "partner",
  trigger: "manual" as "manual" | "lottery" | "signup",
  name: "",
  remark: "",
  amount: 5,
  threshold: 20,
  totalMode: "limited",
  total: 100,
  expiryMode: "forever",
  expiresAt: "",
  featuredAfterPay: false,
  perUserLimit: 1,
  targetedOnly: false,
  // IKSW1F：创建时选白天/夜宵；创建后不可改（后端 UpdateCouponDto 不收）
  businessType: "day" as "day" | "night",
  nightProductIds: [] as string[],
});
const nightOptions = ref<Array<{ id: string; name: string }>>([]);
const scopeLoading = ref(false);
async function loadNightOptions() {
  if (!effectiveCampusId.value || !hasPerm('GET /admin/night/catalog')) return;
  scopeLoading.value = true;
  try { nightOptions.value = await fetchAllPages(q => api.nightCatalog(undefined, q.page, q.pageSize), 100); }
  catch (e) { notify(e instanceof Error ? e.message : '夜宵商品范围加载失败', 'error'); }
  finally { scopeLoading.value = false; }
}
function notify(message: string, type: "success" | "error" = "success") {
  ElMessage({ message, type, showClose: true });
}
function asCoupon(row: unknown) {
  return row as Coupon;
}
async function load() {
  if (!effectiveCampusId.value) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const r = await api.coupons(
      {
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value.trim() || undefined,
        campusId: effectiveCampusId.value,
      },
      status.value === "all" ? undefined : status.value,
      businessType.value || undefined,
    );
    rows.value = r.items;
    total.value = r.total;
  } catch (e) {
    notify(e instanceof Error ? e.message : "优惠券加载失败", "error");
  } finally {
    loading.value = false;
  }
}
function edit(row?: Coupon) {
  editing.value = row ?? null;
  Object.assign(form, {
    kind: row?.kind ?? "platform",
    trigger: row?.trigger ?? "manual",
    name: row?.name ?? "",
    remark: row?.remark ?? "",
    amount: Number(fenToYuan(row?.amount ?? 500)),
    threshold: Number(fenToYuan(row?.threshold ?? 2000)),
    totalMode: row?.total === null ? "unlimited" : "limited",
    total: row?.total ?? 100,
    expiryMode: row?.expiresAt ? "date" : "forever",
    expiresAt: row?.expiresAt?.slice(0, 10) ?? "",
    featuredAfterPay: !!row?.featuredAfterPay,
    perUserLimit: Number(
      (row as Coupon & { perUserLimit?: number })?.perUserLimit ?? 1,
    ),
    targetedOnly: !!(row as Coupon & { targetedOnly?: boolean })?.targetedOnly,
    nightProductIds: [...(row?.nightProductIds ?? [])],
    // 新建默认跟随当前列表筛选（夜宵 Tab 下建券默认夜宵券）；编辑回显不可改
    businessType:
      (row?.businessType as "day" | "night" | undefined) ??
      (businessType.value === "night" ? "night" : "day"),
  });
  open.value = true;
  if (form.businessType === 'night') void loadNightOptions();
}
watch(() => form.businessType, type => { if (type === 'night' && open.value) void loadNightOptions(); });
async function save() {
  if (!form.name.trim()) return notify("请填写券名称", "error");
  if (form.kind === "platform" && form.amount <= 0)
    return notify("金额券面额必须大于 0", "error");
  if (form.totalMode === "limited" && form.total < 1)
    return notify("限量券总量至少为 1", "error");
  if (form.expiryMode === "date" && !form.expiresAt)
    return notify("请选择有效期", "error");
  saving.value = true;
  try {
    const common = {
      name: form.name.trim(),
      remark: form.remark.trim(),
      featuredAfterPay: form.featuredAfterPay,
      perUserLimit: Math.max(0, form.perUserLimit),
      targetedOnly: form.targetedOnly,
      ...(form.businessType === 'night' ? { nightProductIds: form.nightProductIds } : {}),
    };
    if (editing.value) {
      await api.updateCoupon(editing.value.id, {
        ...common,
        ...(editing.value.kind === "platform" && !editing.value.claimed
          ? {
              amount: yuanToFen(form.amount),
              threshold: yuanToFen(form.threshold),
            }
          : {}),
        total: form.totalMode === "unlimited" ? null : form.total,
        expiresAt: form.expiryMode === "forever" ? null : form.expiresAt,
      });
    } else {
      await api.createCoupon({
        ...common,
        kind: form.kind,
        trigger: form.trigger,
        // IKSW1F：适用业务随表单提交（缺省 day，后端同口径）
        businessType: form.businessType,
        amount: form.kind === "partner" ? 0 : yuanToFen(form.amount),
        threshold: form.kind === "partner" ? 0 : yuanToFen(form.threshold),
        ...(form.totalMode === "limited" ? { total: form.total } : {}),
        ...(form.expiryMode === "date" ? { expiresAt: form.expiresAt } : {}),
      });
    }
    open.value = false;
    notify(editing.value ? "优惠券已更新" : "优惠券已创建");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "保存失败", "error");
  } finally {
    saving.value = false;
  }
}
async function toggle(row: Coupon) {
  try {
    await api.updateCouponStatus(
      row.id,
      row.status === "active" ? "paused" : "active",
    );
    notify(row.status === "active" ? "优惠券已暂停" : "优惠券已启用");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "操作失败", "error");
  }
}
async function remove(row: Coupon) {
  try {
    await ElMessageBox.confirm(`确认删除「${row.name}」？`, `删除优惠券`, {
      type: "warning",
    });
    await api.deleteCoupon(row.id);
    notify("优惠券已删除");
    await load();
  } catch (e) {
    if (e !== "cancel" && e !== "close")
      notify(e instanceof Error ? e.message : "删除失败", "error");
  }
}
/* ---------- 定向发放抽屉（自旧版 DataPage 回迁，模块化重构时丢失） ---------- */
const issueOpen = ref(false),
  issueCouponRow = ref<Coupon | null>(null),
  issueCountInput = ref<number | null>(null),
  issueUserSearch = ref(""),
  users = ref<AdminUser[]>([]),
  usersTotal = ref(0),
  usersLoading = ref(false),
  usersError = ref(""),
  issueChecked = ref<Record<string, boolean>>({}),
  selectedUsersMap = ref<Record<string, AdminUser>>({}),
  // IKD6FI：定向方式——用户多选之外新增「按手机号」「按寝室」（楼栋+楼层+寝室号）
  issueMode = ref<"users" | "phones" | "rooms">("users"),
  issuePhones = ref(""),
  issueBuildingId = ref(""),
  issueFloor = ref<number | null>(null),
  issueRoomNos = ref(""),
  buildings = ref<Building[]>([]),
  issuing = ref(false);
let userSearchSeq = 0;
let userSearchTimer: ReturnType<typeof setTimeout> | undefined;

async function searchIssueUsers(keywordText = issueUserSearch.value) {
  const seq = ++userSearchSeq;
  usersLoading.value = true;
  usersError.value = "";
  try {
    // IKKKC2：定向发券场景明文优先（plainPhone=1 下发），服务端按关键词分页搜索
    const res = await api.adminUsers(
      {
        page: 1,
        pageSize: 50,
        keyword: keywordText.trim() || undefined,
      },
      true,
    );
    if (seq !== userSearchSeq) return;
    users.value = res.items ?? [];
    usersTotal.value = res.total ?? users.value.length;
    for (const u of users.value) {
      if (issueChecked.value[u.id]) selectedUsersMap.value[u.id] = u;
    }
  } catch {
    if (seq === userSearchSeq) {
      usersError.value = "用户列表加载失败，可改用「按手机号」或「按寝室」方式发放";
    }
  } finally {
    if (seq === userSearchSeq) usersLoading.value = false;
  }
}

function toggleIssueUser(user: AdminUser, checked: boolean) {
  if (checked) {
    issueChecked.value[user.id] = true;
    selectedUsersMap.value[user.id] = user;
  } else {
    delete issueChecked.value[user.id];
    delete selectedUsersMap.value[user.id];
  }
}

async function openIssue(row: Coupon) {
  if (userSearchTimer) {
    clearTimeout(userSearchTimer);
    userSearchTimer = undefined;
  }
  issueCouponRow.value = row;
  issueOpen.value = true;
  usersError.value = "";
  issueChecked.value = {};
  selectedUsersMap.value = {};
  issueMode.value = "users";
  issuePhones.value = "";
  issueUserSearch.value = "";
  users.value = [];
  usersTotal.value = 0;
  issueCountInput.value = null;
  issueBuildingId.value = "";
  issueFloor.value = null;
  issueRoomNos.value = "";
  // 寝室定向的楼栋下拉（懒加载一次，失败不阻断用户模式）
  if (!buildings.value.length)
    fetchAllPages(api.buildings)
      .then((list) => (buildings.value = list))
      .catch(() => {});
  await searchIssueUsers("");
}
const selectedUserIds = computed(() =>
  Object.keys(issueChecked.value).filter((id) => issueChecked.value[id]),
);
const selectedUsers = computed(() =>
  selectedUserIds.value
    .map((id) => selectedUsersMap.value[id])
    .filter((u): u is AdminUser => Boolean(u)),
);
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
function userLabel(u: AdminUser) {
  return u.nickname || u.id;
}
function userSub(u: AdminUser) {
  // IKKKC2：定向发券场景明文优先（plainPhone=1 下发）
  return u.phone || u.phoneMasked || u.id;
}
/* IKD6FI：手机号/寝室号均按换行、逗号（中英文）、分号切分 */
function issueTokenList(text: string): string[] {
  return text
    .split(/[\s,，;；]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
const issuePhoneList = computed(() => issueTokenList(issuePhones.value));
const issueRoomNoList = computed(() => issueTokenList(issueRoomNos.value));
/** 提交就绪（IKD6FI）：按当前定向方式校验必填项。 */
const issueReady = computed(() => {
  if (issueMode.value === "users") return selectedUserIds.value.length > 0;
  if (issueMode.value === "phones") return issuePhoneList.value.length > 0;
  return !!issueBuildingId.value;
});
async function confirmIssue() {
  if (!issueCouponRow.value) return;
  usersError.value = "";
  // IKD6FI：三种定向方式组装 body，后端与显式 userIds 并集去重
  const body: {
    userIds?: string[];
    phones?: string[];
    buildingId?: string;
    floor?: number;
    roomNos?: string[];
    count?: number;
  } = {};
  if (issueMode.value === "users") {
    const ids = selectedUserIds.value;
    if (!ids.length) {
      usersError.value = "请先勾选至少一名用户";
      return;
    }
    body.userIds = ids;
  } else if (issueMode.value === "phones") {
    if (!issuePhoneList.value.length) {
      usersError.value = "请输入至少一个手机号";
      return;
    }
    body.phones = issuePhoneList.value;
  } else {
    if (!issueBuildingId.value) {
      usersError.value = "请选择楼栋";
      return;
    }
    body.buildingId = issueBuildingId.value;
    // 楼层/寝室号选填，用于收窄范围
    if (issueFloor.value != null) body.floor = Math.round(issueFloor.value);
    if (issueRoomNoList.value.length) body.roomNos = issueRoomNoList.value;
  }
  // IKKEWS 修复（随迁移保留）：发放张数随 body 提交，缺省后端恒按 1 张发
  if (issueCountInput.value != null && issueCountInput.value >= 1)
    body.count = Math.round(issueCountInput.value);
  if (issuing.value) return;
  issuing.value = true;
  try {
    const res = await api.issueCoupon(issueCouponRow.value.id, body);
    notify(`已定向发放 ${res.issued} 张券`);
    issueOpen.value = false;
    await load();
  } catch (e) {
    usersError.value = e instanceof Error ? e.message : "发放失败";
  } finally {
    issuing.value = false;
  }
}
watch([page, pageSize, status, businessType, effectiveCampusId], load);
watch(nightEnabled, enabled => { if (!enabled) { businessType.value = "day"; form.businessType = "day"; open.value = false; } });
onMounted(load);
/* ---------- IKRSJ0 #99：领取记录（领取/核销流水，弹层直查+导出） ---------- */
const recordsOpen = ref(false),
  recordsLoading = ref(false),
  recordsExporting = ref(false),
  recordRows = ref<CouponRecord[]>([]),
  recPage = ref(1),
  recPageSize = ref(20),
  recTotal = ref(0),
  recCouponId = ref(""),
  recStatus = ref(""),
  recKeyword = ref(""),
  recStart = ref(""),
  recEnd = ref("");
function openRecords() {
  recordsOpen.value = true;
  recPage.value = 1;
  void loadRecords();
}
/** 弹层筛选 → 端点参数（未选的条件不传）。 */
function recordFilters() {
  return {
    couponId: recCouponId.value || undefined,
    status: recStatus.value || undefined,
    keyword: recKeyword.value.trim() || undefined,
    start: recStart.value || undefined,
    end: recEnd.value || undefined,
  };
}
async function loadRecords() {
  recordsLoading.value = true;
  try {
    const r = await api.couponRecords({
      ...recordFilters(),
      page: recPage.value,
      pageSize: recPageSize.value,
    });
    recordRows.value = r.items ?? [];
    recTotal.value = r.total ?? 0;
  } catch (e) {
    notify(e instanceof Error ? e.message : "领取记录加载失败", "error");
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
  if (value === "claimed") return "未使用";
  return value || "—";
}
function fmtRecordTime(value?: string | null) {
  return value ? value.replace("T", " ").slice(0, 16) : "—";
}
/* 导出按当前筛选全量拉齐（后端 pageSize 封顶 100，翻页循环），SheetJS 生成 xlsx */
async function exportRecords() {
  recordsExporting.value = true;
  try {
    const all = await fetchAllPages((query) =>
      api.couponRecords({
        ...recordFilters(),
        page: query.page,
        pageSize: query.pageSize,
      }),
    );
    if (!all.length) {
      notify("当前筛选暂无记录可导出", "error");
      return;
    }
    const header = [
      "用户昵称", "手机号", "券名", "状态", "领取时间", "核销订单号", "核销时间",
    ];
    const rows = all.map((r) => [
      r.userNickname,
      r.userPhone,
      r.couponName,
      recordStatusText(r.status),
      fmtRecordTime(r.claimedAt),
      r.orderNo ?? "",
      fmtRecordTime(r.usedAt),
    ]);
    const XLSX = await import("xlsx");
    const sheet = XLSX.utils.aoa_to_sheet([header, ...rows]);
    sheet["!cols"] = header.map(() => ({ wch: 18 }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, "领取记录");
    XLSX.writeFile(
      book,
      `优惠券领取记录-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
    notify(`已导出 ${all.length} 条领取记录`);
  } catch (e) {
    notify(e instanceof Error ? e.message : "导出失败", "error");
  } finally {
    recordsExporting.value = false;
  }
}
watch([recPage, recPageSize], () => void loadRecords());
</script>
<template>
  <AdminPageShell
    title="优惠券配置"
    eyebrow="COUPONS"
    description="配置当前顶部校区的优惠券预算、领取门槛与核销效果。"
    ><template #actions
      ><ElButton @click="openRecords">领取记录</ElButton
      ><ElButton
        v-if="effectiveCampusId && hasPerm('POST /admin/coupons')"
        type="primary"
        @click="edit()"
        >新建优惠券</ElButton
      ></template
    >
    <div v-if="!effectiveCampusId" class="empty-hint">请先在顶部选择校区。</div>
    <template v-else>
      <section
        class="admin-filter-panel admin-filter-panel--split"
        aria-label="优惠券筛选"
      >
        <ElTabs v-model="status" class="marketing-tabs"
          ><ElTabPane
            v-for="tab in COUPON_STATUS_TABS"
            :key="tab.key"
            :label="tab.label"
            :name="tab.key"
        /></ElTabs>
        <!-- IKSW1F：适用业务维度（白天券/夜宵券双向隔离；空=全部不过滤） -->
        <ElSegmented
          v-if="nightEnabled"
          v-model="businessType"
          class="marketing-biz"
          :options="[
            { label: '全部', value: '' },
            { label: '白天券', value: 'day' },
            { label: '夜宵券', value: 'night' },
          ]"
        />
        <div class="admin-filter-form marketing-search">
          <ElInput
            v-model="keyword"
            clearable
            placeholder="搜索优惠券"
            @keyup.enter="
              page = 1;
              load();
            "
          /><ElButton
            @click="
              page = 1;
              load();
            "
            >查询</ElButton
          >
        </div>
      </section>
      <section class="admin-table-panel" aria-label="优惠券列表">
        <ElTable v-loading="loading" :data="rows" row-key="id"
          ><ElTableColumn
            prop="name"
            label="优惠券"
            min-width="180"
          /><ElTableColumn label="类型"
            ><template #default="{ row }">{{
              row.kind === "platform" ? "金额券" : "异业券"
            }}</template></ElTableColumn
          ><ElTableColumn v-if="nightEnabled" label="适用" width="90"
            ><template #default="{ row }"
              ><ElTag
                size="small"
                :type="row.businessType === 'night' ? 'warning' : 'success'"
                >{{ row.businessType === "night" ? "夜宵" : "白天" }}</ElTag
              ></template
            ></ElTableColumn
          ><ElTableColumn label="面额"
            ><template #default="{ row }">{{
              row.kind === "platform" ? `¥${fenToYuan(row.amount)}` : "权益券"
            }}</template></ElTableColumn
          ><ElTableColumn label="门槛"
            ><template #default="{ row }">{{
              row.threshold ? `¥${fenToYuan(row.threshold)}` : "无门槛"
            }}</template></ElTableColumn
          ><ElTableColumn label="总量"
            ><template #default="{ row }">{{
              row.total ?? "不限量"
            }}</template></ElTableColumn
          ><ElTableColumn label="剩余"
            ><template #default="{ row }">{{
              row.remain ?? "不限量"
            }}</template></ElTableColumn
          ><ElTableColumn prop="claimed" label="领取" /><ElTableColumn
            prop="used"
            label="核销"
          /><ElTableColumn label="有效期" min-width="150"
            ><template #default="{ row }">{{
              row.expiresAt?.slice(0, 10) || "长期"
            }}</template></ElTableColumn
          ><ElTableColumn label="操作" width="300" fixed="right"
            ><template #default="{ row }"
              ><ElButton
                v-if="hasPerm('PATCH /admin/coupons/:id')"
                link
                type="primary"
                @click="edit(asCoupon(row))"
                >编辑</ElButton
              ><ElButton
                v-if="hasPerm('PATCH /admin/coupons/:id')"
                link
                @click="toggle(asCoupon(row))"
                >{{ row.status === "active" ? "暂停" : "启用" }}</ElButton
              ><ElButton
                v-if="hasPerm('POST /admin/coupons/:id/issue')"
                link
                type="primary"
                @click="openIssue(asCoupon(row))"
                >定向发放</ElButton
              ><ElButton
                v-if="!row.claimed && hasPerm('DELETE /admin/coupons/:id')"
                link
                type="danger"
                @click="remove(asCoupon(row))"
                >删除</ElButton
              ></template
            ></ElTableColumn
          ></ElTable
        ><AdminPagination
          v-model:page="page"
          v-model:page-size="pageSize"
          :total="total"
        /></section></template
    ><ElDialog
      v-model="open"
      :title="editing ? '编辑优惠券' : '新建优惠券'"
      width="min(760px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      ><ElForm label-position="top"
        ><ElRow :gutter="16"
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="券品种"
              ><ElSelect v-model="form.kind" :disabled="!!editing"
                ><ElOption label="金额券" value="platform" /><ElOption
                  label="异业券"
                  value="partner" /></ElSelect></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="发放方式"
              ><ElSelect v-model="form.trigger" :disabled="!!editing"
                ><ElOption label="手动领取" value="manual" /><ElOption
                  label="转盘抽奖"
                  value="lottery" /><ElOption
                  label="新人注册"
                  value="signup" /></ElSelect></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem v-if="nightEnabled" label="适用业务"
              ><ElSelect v-model="form.businessType" :disabled="!!editing"
                ><ElOption label="白天券（即时送/预约达）" value="day" /><ElOption
                  label="夜宵券（楼长夜宵店专用）"
                  value="night" /></ElSelect
              ><div v-if="editing" class="muted">
                适用业务创建后不可改
              </div></ElFormItem
            ></ElCol
          ><ElCol v-if="form.businessType === 'night' && form.kind === 'platform'" :span="24">
            <ElFormItem label="适用夜宵商品">
              <ElSelect v-model="form.nightProductIds" multiple filterable clearable :loading="scopeLoading" :disabled="!!editing?.claimed || !hasPerm('GET /admin/night/catalog')" placeholder="留空表示本校区全部夜宵商品" style="width: 100%">
                <ElOption v-for="product in nightOptions" :key="product.id" :value="product.id" :label="product.name" />
                <ElOption v-for="id in form.nightProductIds.filter(id => !nightOptions.some(p => p.id === id))" :key="id" :value="id" :label="`历史商品 ${id}`" />
              </ElSelect>
              <span class="muted">仅适用商品金额计入门槛及抵扣；已发放后范围锁定。</span>
            </ElFormItem>
          </ElCol><ElCol :span="24"
            ><ElFormItem label="券名称"
              ><ElInput v-model="form.name" /></ElFormItem></ElCol
          ><ElCol v-if="form.kind === 'platform'" :xs="24" :sm="12"
            ><ElFormItem label="面额（元）"
              ><ElInputNumber
                v-model="form.amount"
                :min="0.01"
                :precision="2"
                :disabled="!!editing?.claimed" /></ElFormItem></ElCol
          ><ElCol v-if="form.kind === 'platform'" :xs="24" :sm="12"
            ><ElFormItem label="使用门槛（元）"
              ><ElInputNumber
                v-model="form.threshold"
                :min="0"
                :precision="2"
                :disabled="!!editing?.claimed" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="发放总量"
              ><ElSelect v-model="form.totalMode"
                ><ElOption label="限量" value="limited" /><ElOption
                  label="不限量"
                  value="unlimited" /></ElSelect></ElFormItem></ElCol
          ><ElCol v-if="form.totalMode === 'limited'" :xs="24" :sm="12"
            ><ElFormItem label="总量张数"
              ><ElInputNumber
                v-model="form.total"
                :min="1" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="有效期"
              ><ElSelect v-model="form.expiryMode"
                ><ElOption label="长期有效" value="forever" /><ElOption
                  label="固定日期"
                  value="date" /></ElSelect></ElFormItem></ElCol
          ><ElCol v-if="form.expiryMode === 'date'" :xs="24" :sm="12"
            ><ElFormItem label="有效期至"
              ><ElDatePicker
                v-model="form.expiresAt"
                type="date"
                value-format="YYYY-MM-DD" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="每人限领"
              ><ElInputNumber
                v-model="form.perUserLimit"
                :min="0" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="展示设置"
              ><ElCheckbox v-model="form.featuredAfterPay"
                >支付后推荐</ElCheckbox
              ><ElCheckbox v-model="form.targetedOnly"
                >仅定向发放</ElCheckbox
              ></ElFormItem
            ></ElCol
          ><ElCol :span="24"
            ><ElFormItem label="优惠说明"
              ><ElInput
                v-model="form.remark"
                type="textarea" /></ElFormItem></ElCol></ElRow></ElForm
      ><template #footer
        ><ElButton @click="open = false">取消</ElButton
        ><ElButton type="primary" :loading="saving" @click="save"
          >保存</ElButton
        ></template
      ></ElDialog
    ><ElDialog
      v-model="issueOpen"
      title="定向发放"
      width="min(620px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      ><template v-if="issueCouponRow"
        ><div class="issue-head">
          <p class="issue-coupon-name">{{ issueCouponRow.name }}</p>
          <p class="issue-coupon-meta">
            {{
              issueCouponRow.kind === "platform"
                ? `金额券 ¥${fenToYuan(issueCouponRow.amount)}`
                : "异业券"
            }}
            · 剩余 {{ issueCouponRow.remain ?? "不限量" }} 张
          </p>
        </div>
        <!-- ① 发放方式 -->
        <div class="issue-step">
          <div class="issue-step-head">
            <span class="issue-step-no">1</span>
            <span class="issue-step-title">选择发放方式</span>
          </div>
          <ElSegmented
            v-model="issueMode"
            class="issue-modes"
            :options="[
              { label: '按用户', value: 'users' },
              { label: '按手机号', value: 'phones' },
              { label: '按寝室', value: 'rooms' },
            ]"
          />
        </div>
        <!-- ② 圈定目标 -->
        <div class="issue-step">
          <div class="issue-step-head">
            <span class="issue-step-no">2</span>
            <span class="issue-step-title">圈定目标</span>
            <span
              v-if="issueMode === 'users'"
              class="issue-chip"
              :class="{ 'issue-chip--on': selectedUserIds.length > 0 }"
              >已选 {{ selectedUserIds.length }} 人</span
            >
            <span
              v-else-if="issueMode === 'phones'"
              class="issue-chip"
              :class="{ 'issue-chip--on': issuePhoneList.length > 0 }"
              >已识别 {{ issuePhoneList.length }} 个号码</span
            >
          </div>
          <template v-if="issueMode === 'users'"
            ><ElInput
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
                {{ userLabel(user) }}
              </ElTag>
            </div>
            <p v-if="usersLoading" class="issue-empty">
              <span class="issue-spinner" aria-hidden="true"></span>
              正在加载用户列表…
            </p>
            <template v-else
              ><div v-if="users.length" class="issue-user-list">
                <ElCheckbox
                  v-for="user in users"
                  :key="user.id"
                  :model-value="!!issueChecked[user.id]"
                  @change="(val) => toggleIssueUser(user, Boolean(val))"
                >
                  <span class="issue-user-name">{{ userLabel(user) }}</span>
                  <span class="issue-user-sub">{{ userSub(user) }}</span>
                </ElCheckbox>
              </div>
              <p v-else class="issue-empty">
                {{
                  issueUserSearch
                    ? "没有匹配的用户，换个关键词试试。"
                    : "暂无可选用户。"
                }}
              </p>
              <p v-if="usersTotal > users.length" class="issue-user-hint">
                当前显示前 {{ users.length }} 位（共 {{ usersTotal }} 位），可输入昵称或手机号精确搜索
              </p>
            </template></template
          >
          <template v-else-if="issueMode === 'phones'"
            ><ElInput
              v-model="issuePhones"
              type="textarea"
              :rows="5"
              aria-label="手机号列表"
              placeholder="每行一个或逗号分隔&#10;13800000001&#10;13800000002"
            />
          </template>
          <template v-else
            ><div class="issue-room-row">
              <ElSelect
                v-model="issueBuildingId"
                clearable
                placeholder="选择楼栋"
                ><ElOption
                  v-for="b in buildings"
                  :key="b.id"
                  :label="b.name"
                  :value="b.id"
              /> </ElSelect
              ><ElInputNumber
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
        </div>
        <!-- ③ 发放张数 -->
        <div class="issue-step">
          <div class="issue-step-head">
            <span class="issue-step-no">3</span>
            <span class="issue-step-title">发放张数（每人）</span>
          </div>
          <div class="issue-count-row">
            <ElInputNumber
              v-model="issueCountInput"
              :min="1"
              :precision="0"
              aria-label="发放张数（每人）"
              placeholder="默认 1"
            />
            <span class="issue-unit">张 / 每人</span>
          </div>
        </div>
        <p v-if="usersError" class="issue-error">{{ usersError }}</p></template
      ><template #footer
        ><div class="issue-footer"
          ><p v-if="issueReady" class="issue-summary"
            ><template v-if="issueMode === 'users'"
              >将向 {{ selectedUserIds.length }} 人 ×
              {{ issueCountInput ?? 1 }} 张发放</template
            ><template v-else-if="issueMode === 'phones'"
              >将向 {{ issuePhoneList.length }} 个号码 ×
              {{ issueCountInput ?? 1 }} 张发放</template
            ><template v-else
              >将按楼栋 / 寝室地址匹配 × {{ issueCountInput ?? 1 }} 张发放</template
            ></p
          ><p v-else class="issue-summary issue-summary--muted"
            >请先完成上方「圈定目标」</p
          >
          <span class="issue-footer-actions"
            ><ElButton :disabled="issuing" @click="issueOpen = false"
              >取消</ElButton
            ><ElButton
              v-if="hasPerm('POST /admin/coupons/:id/issue')"
              type="primary"
              :loading="issuing"
              :disabled="!issueReady"
              @click="confirmIssue"
              >确认发放</ElButton
            ></span
          ></div
        ></template
      ></ElDialog
    ><!-- IKRSJ0 #99：领取记录弹层（筛选+表格+分页+导出） --><ElDialog
      v-model="recordsOpen"
      title="领取记录"
      width="min(1080px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      ><section class="record-filters" aria-label="领取记录筛选"
        ><ElForm label-position="top"
          ><ElRow :gutter="12"
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label="优惠券"
                ><ElSelect
                  v-model="recCouponId"
                  clearable
                  filterable
                  placeholder="全部优惠券"
                  ><ElOption
                    v-for="c in rows"
                    :key="c.id"
                    :label="c.name"
                    :value="c.id"
                  /></ElSelect></ElFormItem></ElCol
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label="状态"
                ><ElSelect
                  v-model="recStatus"
                  clearable
                  placeholder="全部状态"
                  ><ElOption label="未使用" value="claimed" /><ElOption
                    label="已核销"
                    value="used" /></ElSelect></ElFormItem></ElCol
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label="关键词"
                ><ElInput
                  v-model="recKeyword"
                  clearable
                  placeholder="昵称 / 手机号 / 订单号"
                  @keyup.enter="queryRecords"
                /></ElFormItem></ElCol
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label="领取开始日期"
                ><ElDatePicker
                  v-model="recStart"
                  type="date"
                  value-format="YYYY-MM-DD"
                  style="width: 100%" /></ElFormItem></ElCol
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label="领取结束日期"
                ><ElDatePicker
                  v-model="recEnd"
                  type="date"
                  value-format="YYYY-MM-DD"
                  style="width: 100%" /></ElFormItem></ElCol
            ><ElCol :xs="24" :sm="12" :lg="8"
              ><ElFormItem label=" "
                ><ElButton
                  type="primary"
                  :loading="recordsLoading"
                  @click="queryRecords"
                  >查询</ElButton
                ><ElButton @click="resetRecords">重置</ElButton></ElFormItem
              ></ElCol
            ></ElRow
          ></ElForm
        ></section
      ><ElTable
        v-loading="recordsLoading"
        :data="recordRows"
        row-key="id"
        empty-text="当前筛选暂无领取记录"
        ><ElTableColumn
          prop="userNickname"
          label="用户昵称"
          min-width="140"
        /><ElTableColumn label="手机号" min-width="130"
          ><template #default="{ row }">{{
            row.userPhone || "—"
          }}</template></ElTableColumn
        ><ElTableColumn prop="couponName" label="券名" min-width="160" /><ElTableColumn
          label="状态"
          width="100"
          ><template #default="{ row }"
            ><ElTag size="small" :type="row.status === 'used' ? 'success' : 'info'">{{
              recordStatusText(row.status)
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="领取时间" min-width="150"
          ><template #default="{ row }">{{
            fmtRecordTime(row.claimedAt)
          }}</template></ElTableColumn
        ><ElTableColumn label="核销订单号" min-width="180"
          ><template #default="{ row }">{{
            row.orderNo || "—"
          }}</template></ElTableColumn
        ><ElTableColumn label="核销时间" min-width="150"
          ><template #default="{ row }">{{
            fmtRecordTime(row.usedAt)
          }}</template></ElTableColumn
        ></ElTable
      ><AdminPagination
        v-model:page="recPage"
        v-model:page-size="recPageSize"
        :total="recTotal"
        :page-sizes="[10, 20, 50, 100]"
      /><template #footer
        ><ElButton :loading="recordsExporting" @click="exportRecords"
          >导出</ElButton
        ><ElButton @click="recordsOpen = false">关闭</ElButton></template
      ></ElDialog
    ></AdminPageShell
  >
</template>
<style scoped>
.marketing-tabs {
  flex: 1 1 auto;
  min-width: 0;
}
/* IKSW1F：白天券/夜宵券维度切换 */
.marketing-biz {
  flex: 0 0 auto;
}
.marketing-search {
  display: flex;
  align-items: center;
  gap: 10px;
}
.marketing-search :deep(.el-input) {
  flex: 1 1 280px;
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
.empty-hint {
  padding: 48px;
  text-align: center;
  color: var(--muted);
}
/* IKRSJ0 #99：领取记录弹层筛选区 */
.record-filters {
  margin-bottom: 4px;
}
.record-filters :deep(.el-form-item) {
  margin-bottom: 12px;
}
.el-select,
.el-input-number,
.el-date-editor {
  width: 100%;
}
@media (max-width: 760px) {
  .marketing-search {
    align-items: stretch;
    flex-direction: column;
  }
  .marketing-search :deep(.el-button) {
    min-height: 44px;
    margin: 0;
  }
}
/* ---------- 定向发放弹框 ---------- */
/* 券种上下文：名称突出 + 类型/剩余量辅助行 */
.issue-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}
.issue-coupon-name {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}
.issue-coupon-meta {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
/* 三步纵向分区：序号徽章 + 标题 + 右侧计数 chip */
.issue-step {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
}
.issue-step + .issue-step {
  border-top: 1px dashed var(--line);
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
  background: var(--green);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.issue-step-title {
  font-size: 13px;
  font-weight: 600;
}
.issue-step-head .issue-hint {
  margin: 0;
}
.issue-chip {
  margin-left: auto;
  padding: 2px 10px;
  border-radius: 999px;
  background: #f0f4f1;
  color: var(--muted);
  font-size: 12px;
  transition:
    background-color 0.2s,
    color 0.2s;
}
.issue-chip--on {
  background: rgba(21, 156, 85, 0.12);
  color: var(--green);
  font-weight: 600;
}
/* 方式切换满宽三分 */
.issue-modes {
  width: 100%;
}
.issue-modes :deep(.el-segmented__item) {
  flex: 1;
}
/* 用户列表：行卡式勾选，hover/选中只动背景色（无布局位移） */
.issue-user-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  max-height: 264px;
  margin-top: 8px;
  padding: 6px;
  overflow: auto;
  border: 1px solid var(--line);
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
  cursor: pointer;
  transition: background-color 0.2s;
}
.issue-user-list :deep(.el-checkbox:hover) {
  background: #eef4f0;
}
.issue-user-list :deep(.el-checkbox.is-checked) {
  background: rgba(21, 156, 85, 0.08);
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
  color: var(--muted);
  font-size: 12px;
}
/* 加载 spinner（transform 动画，respect reduced-motion） */
.issue-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 6px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  vertical-align: -2px;
  animation: issue-spin 0.8s linear infinite;
}
@keyframes issue-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .issue-spinner {
    animation: none;
  }
}
.issue-hint,
.issue-empty {
  margin: 6px 0 0;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.issue-empty {
  padding: 18px 0;
  text-align: center;
}
/* 寝室行 / 张数行：主输入自适应 + 数字输入定宽 */
.issue-room-row {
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
.issue-count-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.issue-unit {
  color: var(--muted);
  font-size: 12px;
}
/* 错误提示：靠近问题、带恢复路径文案，底色浅红 + 左侧强调线 */
.issue-error {
  margin: 10px 0 0;
  padding: 8px 12px;
  border-radius: 8px;
  border-left: 3px solid var(--el-color-danger, #f56c6c);
  background: rgba(245, 108, 108, 0.08);
  color: #b32318;
  font-size: 12px;
  line-height: 1.6;
}
/* 底部：左侧发放预览摘要 + 右侧操作 */
.issue-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
  flex-wrap: wrap;
}
.issue-footer-actions {
  display: flex;
  margin-left: auto;
}
.issue-summary {
  margin: 0;
  color: var(--green);
  font-size: 13px;
  font-weight: 600;
}
.issue-summary--muted {
  color: var(--muted);
  font-weight: 400;
}
@media (max-width: 760px) {
  .issue-room-row {
    flex-wrap: wrap;
  }
  .issue-room-row :deep(.el-select),
  .issue-room-row :deep(.el-input-number) {
    flex: 1 1 100%;
    width: 100%;
  }
  .issue-footer-actions {
    width: 100%;
    margin-left: 0;
  }
  .issue-footer-actions :deep(.el-button) {
    flex: 1;
  }
}
</style>
