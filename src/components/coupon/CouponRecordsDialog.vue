<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { fmtDateTime } from "../../utils/datetime";
import { exportXlsx } from "../../utils/exportXlsx";
import { notify } from "../../utils/feedback";
import { fenToYuan } from "../../utils/money";

export interface CouponRecordItem {
  id: string;
  userNickname?: string;
  userPhone?: string;
  couponName?: string;
  amount?: number;
  status?: string;
  claimedAt?: string | null;
  orderNo?: string | null;
  usedAt?: string | null;
}

export interface CouponRecordsQuery {
  couponId?: string;
  status?: string;
  keyword?: string;
  start?: string;
  end?: string;
  page: number;
  pageSize: number;
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    title?: string;
    coupons: Array<{ id: string; name: string }>;
    initialCouponId?: string;
    statusOptions?: Array<{ label: string; value: string }>;
    showAmount?: boolean;
    fetchRecords: (
      query: CouponRecordsQuery,
    ) => Promise<{ items: CouponRecordItem[]; total: number }>;
    exportSheetName?: string;
    exportFilePrefix?: string;
    exportButtonText?: string;
    campusKey?: string;
  }>(),
  {
    title: "领取记录",
    initialCouponId: "",
    statusOptions: () => [
      { label: "未使用", value: "claimed" },
      { label: "已核销", value: "used" },
    ],
    showAmount: false,
    exportSheetName: "领取记录",
    exportFilePrefix: "优惠券领取记录",
    exportButtonText: "导出",
    campusKey: "",
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
}>();

const open = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v),
});

const loading = ref(false);
const exporting = ref(false);
const rows = ref<CouponRecordItem[]>([]);
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const couponId = ref("");
const status = ref("");
const keyword = ref("");
const start = ref("");
const end = ref("");

let requestSeq = 0;
let skipPageWatch = false;

function buildFilters() {
  return {
    couponId: couponId.value || undefined,
    status: status.value || undefined,
    keyword: keyword.value.trim() || undefined,
    start: start.value || undefined,
    end: end.value || undefined,
  };
}

async function loadRecords() {
  const seq = ++requestSeq;
  loading.value = true;
  try {
    const res = await props.fetchRecords({
      ...buildFilters(),
      page: page.value,
      pageSize: pageSize.value,
    });
    if (seq !== requestSeq) return;
    rows.value = res.items ?? [];
    total.value = res.total ?? 0;
  } catch (e) {
    if (seq === requestSeq) {
      notify(e instanceof Error ? e.message : "领取记录加载失败", "error");
    }
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
}

function queryRecords() {
  if (page.value !== 1) {
    skipPageWatch = true;
    page.value = 1;
  }
  void loadRecords();
}

function resetRecords() {
  couponId.value = "";
  status.value = "";
  keyword.value = "";
  start.value = "";
  end.value = "";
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

function formatTime(value?: string | null) {
  if (!value) return "—";
  return fmtDateTime(value);
}

async function exportRecords() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const all: CouponRecordItem[] = [];
    for (let p = 1; p <= 100; p += 1) {
      const res = await props.fetchRecords({
        ...buildFilters(),
        page: p,
        pageSize: 100,
      });
      const batch = res.items ?? [];
      all.push(...batch);
      if (batch.length < 100 || all.length >= (res.total ?? 0)) break;
    }
    if (!all.length) {
      notify("当前筛选暂无记录可导出", "warning");
      return;
    }
    const headers = props.showAmount
      ? ["用户昵称", "手机号", "券名", "面值(元)", "状态", "领取时间", "核销订单号", "核销时间"]
      : ["用户昵称", "手机号", "券名", "状态", "领取时间", "核销订单号", "核销时间"];
    const body = all.map((r) =>
      props.showAmount
        ? [
            r.userNickname ?? "",
            r.userPhone || "",
            r.couponName ?? "",
            r.amount != null ? fenToYuan(r.amount) : "",
            recordStatusText(r.status),
            r.claimedAt ? formatTime(r.claimedAt) : "",
            r.orderNo ?? "",
            r.usedAt ? formatTime(r.usedAt) : "",
          ]
        : [
            r.userNickname ?? "",
            r.userPhone || "",
            r.couponName ?? "",
            recordStatusText(r.status),
            r.claimedAt ? formatTime(r.claimedAt) : "",
            r.orderNo ?? "",
            r.usedAt ? formatTime(r.usedAt) : "",
          ],
    );
    await exportXlsx({
      headers,
      rows: body,
      sheetName: props.exportSheetName,
      fileName: `${props.exportFilePrefix}-${new Date().toISOString().slice(0, 10)}.xlsx`,
    });
    notify(`已导出 ${all.length} 条领取记录`);
  } catch (e) {
    notify(e instanceof Error ? e.message : "导出失败", "error");
  } finally {
    exporting.value = false;
  }
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (!isOpen) return;
    couponId.value = props.initialCouponId || "";
    if (page.value !== 1) {
      skipPageWatch = true;
      page.value = 1;
    }
    void loadRecords();
  },
);

watch([page, pageSize], () => {
  if (skipPageWatch) {
    skipPageWatch = false;
    return;
  }
  if (props.modelValue) void loadRecords();
});

watch(
  () => props.campusKey,
  () => {
    requestSeq += 1;
    if (open.value) open.value = false;
  },
);
</script>

<template>
  <ElDialog
    v-model="open"
    :title="title"
    width="min(1080px, calc(100vw - 32px))"
    align-center
    :close-on-click-modal="false"
  >
    <section class="record-filters" aria-label="领取记录筛选">
      <ElForm label-position="top">
        <ElRow :gutter="12">
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="优惠券">
              <ElSelect
                v-model="couponId"
                clearable
                filterable
                placeholder="全部优惠券"
                style="width: 100%"
              >
                <ElOption v-for="c in coupons" :key="c.id" :label="c.name" :value="c.id" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="状态">
              <ElSelect v-model="status" clearable placeholder="全部状态" style="width: 100%">
                <ElOption
                  v-for="opt in statusOptions"
                  :key="opt.value"
                  :label="opt.label"
                  :value="opt.value"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="关键词">
              <ElInput
                v-model="keyword"
                clearable
                placeholder="昵称 / 手机号 / 订单号"
                @keyup.enter="queryRecords"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="领取开始日期">
              <ElDatePicker
                v-model="start"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="领取结束日期">
              <ElDatePicker
                v-model="end"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label=" ">
              <ElButton type="primary" :loading="loading" @click="queryRecords">查询</ElButton>
              <ElButton @click="resetRecords">重置</ElButton>
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
    </section>

    <ElTable v-loading="loading" :data="rows" row-key="id" empty-text="当前筛选暂无领取记录">
      <ElTableColumn prop="userNickname" label="用户昵称" min-width="130" />
      <ElTableColumn label="手机号" min-width="125">
        <template #default="{ row }">{{ row.userPhone || "—" }}</template>
      </ElTableColumn>
      <ElTableColumn prop="couponName" label="券名" min-width="150" />
      <ElTableColumn v-if="showAmount" label="面值" width="90">
        <template #default="{ row }">¥{{ fenToYuan(row.amount) }}</template>
      </ElTableColumn>
      <ElTableColumn label="状态" width="100">
        <template #default="{ row }">
          <ElTag size="small" :type="recordStatusTag(row.status)">
            {{ recordStatusText(row.status) }}
          </ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn label="领取时间" min-width="150">
        <template #default="{ row }">{{ formatTime(row.claimedAt) }}</template>
      </ElTableColumn>
      <ElTableColumn label="核销订单号" min-width="180">
        <template #default="{ row }">{{ row.orderNo || "—" }}</template>
      </ElTableColumn>
      <ElTableColumn label="核销时间" min-width="150">
        <template #default="{ row }">{{ formatTime(row.usedAt) }}</template>
      </ElTableColumn>
    </ElTable>

    <AdminPagination
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
      :page-sizes="[10, 20, 50, 100]"
    />

    <template #footer>
      <ElButton :loading="exporting" @click="exportRecords">{{ exportButtonText }}</ElButton>
      <ElButton @click="open = false">关闭</ElButton>
    </template>
  </ElDialog>
</template>

<style scoped>
.record-filters {
  margin-bottom: 4px;
}
.record-filters :deep(.el-form-item) {
  margin-bottom: 12px;
}
</style>
