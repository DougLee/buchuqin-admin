<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { api, fetchAllPages } from "../../../../api";
import CouponIssueDrawer, {
  type CouponIssuePayload,
} from "../../../../components/coupon/CouponIssueDrawer.vue";
import CouponRecordsDialog, {
  type CouponRecordsQuery,
} from "../../../../components/coupon/CouponRecordsDialog.vue";
import { usePagedList } from "../../../../composables/usePagedList";
import { COUPON_STATUS_TABS } from "../../../../dicts/status-tab";
import { nightEnabled, effectiveCampusId, hasPerm } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { Coupon } from "../../../../types";
import { confirmAction, notify } from "../../../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../../../utils/money";

const saving = ref(false),
  open = ref(false),
  editing = ref<Coupon | null>(null),
  status = ref("all"),
  // IKSW1F：适用业务维度（day 白天券 / night 夜宵券，双向隔离）；空=全部
  businessType = ref("");

const { rows, page, pageSize, total, loading, keyword, load, search } =
  usePagedList<Coupon>({
    keywordDebounceMs: 0,
    watchSources: [status, businessType, effectiveCampusId],
    resetPageOnWatch: false,
    errorMessage: "优惠券加载失败",
    fetcher: async (q) => {
      if (!effectiveCampusId.value) return null;
      return api.coupons(
        {
          page: q.page,
          pageSize: q.pageSize,
          keyword: q.keyword,
          campusId: effectiveCampusId.value,
        },
        status.value === "all" ? undefined : status.value,
        businessType.value || undefined,
      );
    },
  });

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
  if (!effectiveCampusId.value || !hasPerm("GET /admin/night/catalog")) return;
  scopeLoading.value = true;
  try {
    nightOptions.value = await fetchAllPages(
      (q) => api.nightCatalog(undefined, q.page, q.pageSize),
      100,
    );
  } catch (e) {
    notify(e instanceof Error ? e.message : "夜宵商品范围加载失败", "error");
  } finally {
    scopeLoading.value = false;
  }
}

function asCoupon(row: unknown) {
  return row as Coupon;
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
  if (form.businessType === "night") void loadNightOptions();
}

watch(
  () => form.businessType,
  (type) => {
    if (type === "night" && open.value) void loadNightOptions();
  },
);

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
      ...(form.businessType === "night"
        ? { nightProductIds: form.nightProductIds }
        : {}),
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
  if (!(await confirmAction(`确认删除「${row.name}」？`, "删除优惠券"))) return;
  try {
    await api.deleteCoupon(row.id);
    notify("优惠券已删除");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "删除失败", "error");
  }
}

/* ---------- 定向发放 ---------- */
const issueOpen = ref(false);
const issueCouponRow = ref<Coupon | null>(null);

const issueCouponMeta = computed(() => {
  const row = issueCouponRow.value;
  if (!row) return "";
  const kindText =
    row.kind === "platform" ? `金额券 ¥${fenToYuan(row.amount)}` : "异业券";
  return `${kindText} · 剩余 ${row.remain ?? "不限量"} 张`;
});

function openIssue(row: Coupon) {
  issueCouponRow.value = row;
  issueOpen.value = true;
}

async function submitIssue(body: CouponIssuePayload) {
  if (!issueCouponRow.value) return;
  const res = await api.issueCoupon(issueCouponRow.value.id, body);
  notify(`已定向发放 ${res.issued} 张券`);
}

/* ---------- 领取记录 ---------- */
const recordsOpen = ref(false);
function openRecords() {
  recordsOpen.value = true;
}
function fetchCouponRecords(query: CouponRecordsQuery) {
  return api.couponRecords(query);
}

watch(nightEnabled, (enabled) => {
  if (!enabled) {
    businessType.value = "day";
    form.businessType = "day";
    open.value = false;
  }
});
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
            @keyup.enter="search"
          /><ElButton @click="search">查询</ElButton>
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
          ><ElCol
            v-if="form.businessType === 'night' && form.kind === 'platform'"
            :span="24"
          >
            <ElFormItem label="适用夜宵商品">
              <ElSelect
                v-model="form.nightProductIds"
                multiple
                filterable
                clearable
                :loading="scopeLoading"
                :disabled="
                  !!editing?.claimed || !hasPerm('GET /admin/night/catalog')
                "
                placeholder="留空表示本校区全部夜宵商品"
                style="width: 100%"
              >
                <ElOption
                  v-for="product in nightOptions"
                  :key="product.id"
                  :value="product.id"
                  :label="product.name"
                />
                <ElOption
                  v-for="id in form.nightProductIds.filter(
                    (id) => !nightOptions.some((p) => p.id === id),
                  )"
                  :key="id"
                  :value="id"
                  :label="`历史商品 ${id}`"
                />
              </ElSelect>
              <span class="muted">
                仅适用商品金额计入门槛及抵扣；已发放后范围锁定。
              </span>
            </ElFormItem>
          </ElCol>
          <ElCol :span="24"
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
    ><CouponIssueDrawer
      v-model="issueOpen"
      :coupon-name="issueCouponRow?.name ?? ''"
      :coupon-meta="issueCouponMeta"
      :campus-key="effectiveCampusId || ''"
      :can-submit="hasPerm('POST /admin/coupons/:id/issue')"
      :submit-issue="submitIssue"
      @issued="load"
    /><CouponRecordsDialog
      v-model="recordsOpen"
      :coupons="rows"
      :campus-key="effectiveCampusId || ''"
      :fetch-records="fetchCouponRecords"
    /></AdminPageShell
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
</style>
