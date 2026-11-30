<script setup lang="ts">
import { ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { api } from "../../../../api";
import { TXN_TYPE_TEXT } from "../../../../dicts";
import { effectiveCampusId } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { InventoryTxn } from "../../../../types";

const rows = ref<InventoryTxn[]>([]);
const loading = ref(false);
const productName = ref("");
const operationType = ref("");
const operator = ref("");
const dateRange = ref<[string, string] | null>(null);
const page = ref(1);
const pageSize = ref(10);
const total = ref(0);
let generation = 0;

function readFilters() {
  return {
    productName: productName.value.trim(),
    type: operationType.value,
    operator: operator.value.trim(),
    start: dateRange.value?.[0],
    end: dateRange.value?.[1],
  };
}
const appliedFilters = ref(readFilters());
function search() {
  page.value = 1;
  appliedFilters.value = readFilters();
}
function resetFilters() {
  productName.value = "";
  operationType.value = "";
  operator.value = "";
  dateRange.value = null;
  search();
}
// 保留列表的 YYYY-MM-DD HH:mm 格式，展示日期与北京时间筛选一致。
const beijingTime = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function quantityText(row: InventoryTxn) {
  const value = row.quantity ?? row.delta;
  if (value === undefined || value === null) return "—";
  return row.type === "adjust" && value > 0 ? `+${value}` : String(value);
}
function asTxn(row: unknown): InventoryTxn {
  return row as InventoryTxn;
}

async function load() {
  if (!effectiveCampusId.value) {
    generation += 1;
    rows.value = [];
    total.value = 0;
    loading.value = false;
    return;
  }
  const request = ++generation;
  loading.value = true;
  try {
    const result = await api.inventoryTxns(undefined, {
      page: page.value,
      pageSize: pageSize.value,
      ...appliedFilters.value,
      campusId: effectiveCampusId.value,
    });
    if (request === generation) {
      rows.value = result.items;
      total.value = result.total;
    }
  } catch (error) {
    if (request === generation) {
      rows.value = [];
      total.value = 0;
      ElMessage.error(error instanceof Error ? error.message : "流水加载失败");
    }
  } finally {
    if (request === generation) loading.value = false;
  }
}

watch([effectiveCampusId, pageSize], ([campus], [previousCampus]) => {
  page.value = 1;
  if (campus !== previousCampus) {
    rows.value = [];
    total.value = 0;
  }
});
watch([page, pageSize, effectiveCampusId, appliedFilters], load, { immediate: true });
</script>

<template>
  <AdminPageShell
    title="出入库流水"
    eyebrow="INVENTORY LEDGER"
    description="采购入库、盘点调整与订单出库的全部流水记录。"
  >
    <section class="admin-filter-panel" aria-label="流水筛选">
      <ElForm class="admin-filter-form" label-position="top" @submit.prevent="search">
        <ElRow :gutter="12" align="bottom" class="filter-row">
          <ElCol :xs="24" :sm="12" :lg="5">
            <ElFormItem label="商品名称">
              <ElInput v-model="productName" clearable placeholder="输入商品名称" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="4">
            <ElFormItem label="操作类型">
              <ElSelect v-model="operationType" clearable placeholder="全部类型">
                <ElOption v-for="(label, value) in TXN_TYPE_TEXT" :key="value" :label="label" :value="value" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="4">
            <ElFormItem label="操作人">
              <ElInput v-model="operator" clearable placeholder="输入姓名或账号" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="7">
            <ElFormItem label="时间范围（北京时间）">
              <ElDatePicker v-model="dateRange" type="daterange" value-format="YYYY-MM-DD"
                start-placeholder="开始日期" end-placeholder="结束日期" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="4">
            <ElButton native-type="submit" type="primary">查询</ElButton>
            <ElButton @click="resetFilters">重置</ElButton>
          </ElCol>
        </ElRow>
      </ElForm>
    </section>
    <section class="admin-table-panel" aria-label="出入库流水列表">
      <ElTable
        v-loading="loading"
        :data="rows"
        row-key="id"
        :empty-text="effectiveCampusId ? '暂无流水' : '请先在顶部选择校区'"
      >
        <ElTableColumn label="时间" min-width="170"
          ><template #default="{ row }">{{
            beijingTime.format(new Date(row.createdAt))
          }}</template></ElTableColumn
        >
        <ElTableColumn label="类型" min-width="120"
          ><template #default="{ row }"
            ><ElTag
              :type="
                row.type === 'stock-in'
                  ? 'success'
                  : row.type === 'stock-out'
                    ? 'warning'
                    : 'info'
              "
              >{{ TXN_TYPE_TEXT[row.type] ?? row.type }}</ElTag
            ></template
          ></ElTableColumn
        >
        <ElTableColumn label="商品" min-width="220"
          ><template #default="{ row }">{{
            row.product?.name || row.productId
          }}</template></ElTableColumn
        >
        <ElTableColumn label="数量" width="110"
          ><template #default="{ row }"
            ><strong>{{ quantityText(asTxn(row)) }}</strong></template
          ></ElTableColumn
        >
        <ElTableColumn
          prop="reason"
          label="原因"
          min-width="220"
          show-overflow-tooltip
        />
        <ElTableColumn label="操作人" min-width="150"
          ><template #default="{ row }">{{
            row.operatorName || row.operator || "—"
          }}</template></ElTableColumn
        >
      </ElTable>
      <AdminPagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total="total"
      />
    </section>
  </AdminPageShell>
</template>

<style scoped>
.filter-row { row-gap: 12px; }
</style>
