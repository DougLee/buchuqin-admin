<script setup lang="ts">
import { ref, watch } from "vue";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import { messageOf, modeName, parcel, sizeName, statusName } from "./api";
import type { ParcelOrder, Page } from "./api";
import ParcelDetail from "./ParcelDetail.vue";

const props = defineProps<{ campus: string }>();

const STATUS_TABS = [
  { label: "全部", value: "" },
  { label: "待支付", value: "pending_payment" },
  { label: "待接单", value: "waiting" },
  { label: "待取件", value: "accepted" },
  { label: "配送中", value: "delivering" },
  { label: "待确认收货", value: "delivered" },
  { label: "已完成", value: "completed" },
  { label: "已关闭", value: "closed" },
];

type TagType = "primary" | "success" | "warning" | "info" | "danger";
const statusTag: Record<string, TagType> = {
  pending_payment: "info",
  waiting: "warning",
  accepted: "primary",
  delivering: "primary",
  delivered: "warning",
  completed: "success",
  closed: "info",
};

const keyword = ref("");
const search = ref("");
const status = ref("");
const issue = ref("");
const page = ref(1);
const pageSize = ref(20);
const rows = ref<ParcelOrder[]>([]);
const total = ref(0);
const loading = ref(true);
const error = ref("");
const selected = ref("");

const asOrder = (row: unknown) => row as ParcelOrder;
let sequence = 0;

async function load() {
  const seq = ++sequence;
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Page<ParcelOrder>>(props.campus, "orders", {
      q: search.value,
      status: status.value,
      issue: issue.value,
      page: page.value,
      pageSize: pageSize.value,
    });
    if (seq === sequence) {
      rows.value = data.list;
      total.value = data.total;
    }
  } catch (e) {
    if (seq === sequence) error.value = messageOf(e);
  } finally {
    if (seq === sequence) loading.value = false;
  }
}

function runSearch() {
  search.value = keyword.value.trim();
  page.value = 1;
}

watch([status, issue, search, pageSize], () => {
  page.value = 1;
});
watch([status, issue, search, page, pageSize], load, { immediate: true });
</script>
<template>
  <section class="admin-filter-panel" aria-label="跑腿订单筛选">
    <ElSegmented v-model="status" :options="STATUS_TABS" class="po-tabs" />
    <div class="po-filters">
      <ElInput
        v-model="keyword"
        clearable
        placeholder="搜索订单编号 / 站点 / 楼栋"
        style="max-width: 280px"
        @keyup.enter="runSearch"
        @clear="runSearch"
      />
      <ElButton type="primary" @click="runSearch">搜索</ElButton>
      <ElSelect v-model="issue" clearable placeholder="全部订单" style="width: 170px">
        <ElOption label="异常待核实 / 待处理" value="open" />
      </ElSelect>
      <ElButton :loading="loading" @click="load">刷新</ElButton>
    </div>
  </section>

  <section class="admin-table-panel" aria-label="跑腿订单列表">
    <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false" style="margin: 16px" />
    <ElTable
      v-loading="loading"
      :data="rows"
      row-key="id"
      empty-text="当前筛选条件下没有跑腿订单"
      @row-click="(row: unknown) => (selected = asOrder(row).id)"
    >
      <ElTableColumn label="订单 / 提交时间" min-width="190">
        <template #default="{ row }">
          <div class="po-mono">{{ row.orderNo || row.id }}</div>
          <div class="po-sub">{{ fmtDateTime(row.createdAt) }}</div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="取件与配送" min-width="210">
        <template #default="{ row }">
          <div class="po-route">{{ row.stationName || row.stationId }} → {{ row.buildingName || row.buildingId }}</div>
          <div class="po-tags">
            <ElTag v-if="asOrder(row).tip > 0" size="small" type="danger" effect="dark">加急 +¥{{ fenToYuan(asOrder(row).tip) }}</ElTag>
            <ElTag v-if="(asOrder(row).packageCount ?? 1) > 1" size="small" type="success" effect="light">共 {{ asOrder(row).packageCount }} 件</ElTag>
            <ElTag size="small" effect="plain">{{ sizeName[asOrder(row).size] }}</ElTag>
            <ElTag size="small" :type="asOrder(row).mode === 'room' ? 'warning' : 'info'" effect="plain">{{ modeName[asOrder(row).mode] }}</ElTag>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="状态" width="130">
        <template #default="{ row }">
          <div class="po-status">
            <ElTag :type="statusTag[row.status] || 'info'">{{ statusName[row.status] || row.status }}</ElTag>
            <ElTag v-if="row.issueStatus === 'open'" size="small" type="danger">异常待处理</ElTag>
          </div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="服务费" width="130">
        <template #default="{ row }">
          <div class="po-money">¥{{ fenToYuan(row.fee + (row.tip || 0)) }}</div>
          <div v-if="row.tip > 0" class="po-sub">含加急 ¥{{ fenToYuan(row.tip) }}</div>
          <div v-if="row.discount > 0" class="po-sub">券减 ¥{{ fenToYuan(row.discount) }}</div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="下单人 / 接单人" min-width="170">
        <template #default="{ row }">
          <div>{{ row.buyerName || row.buyerId || "—" }}</div>
          <div class="po-sub">接单：{{ row.runnerName || row.custodianName || "待接单" }}</div>
        </template>
      </ElTableColumn>
      <ElTableColumn label="操作" width="100" fixed="right">
        <template #default="{ row }">
          <ElButton link type="primary" @click.stop="selected = row.id">查看详情</ElButton>
        </template>
      </ElTableColumn>
    </ElTable>
    <AdminPagination
      v-if="!loading && !error && total"
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
    />
  </section>

  <ParcelDetail
    v-if="selected"
    :key="selected"
    :id="selected"
    :campus="campus"
    @close="selected = ''"
    @changed="load"
  />
</template>
<style scoped>
.po-tabs {
  margin-bottom: 14px;
  max-width: 100%;
  overflow-x: auto;
}
.po-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}
.po-mono {
  font-variant-numeric: tabular-nums;
  font-weight: 500;
}
.po-route {
  font-weight: 500;
}
.po-tags {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}
.po-status {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
}
.po-money {
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.po-sub {
  margin-top: 3px;
  font-size: 12px;
  color: var(--muted, #64748b);
}
</style>
