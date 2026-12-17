<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { api, fetchAllPages } from "../../../../api";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { NightStockTxnRow } from "../../../../types";
import { fmtDateTime } from "../../../../utils/datetime";
import { notify } from "../../../../utils/feedback";
import { NIGHT_STOCK_TXN_TYPE } from "../../night-shared";

const props = defineProps<{
  storeId: string;
}>();

/* ---------- 完整库存流水：未筛选走服务端分页；按类型筛选因后端暂未支持 type 参数回退全量分页缓存 ---------- */
const txns = ref<NightStockTxnRow[]>([]);
const txnTotal = ref(0);
const txnsAll = ref<NightStockTxnRow[]>([]);
const txnsAllLoaded = ref(false);
const txnsLoading = ref(false);
const txnTypeFilter = ref("");
const txnPage = ref(1);
const txnPageSize = ref(20);
let txnGeneration = 0;

const txnTypeName = (t: string) => NIGHT_STOCK_TXN_TYPE[t] ?? t;

async function loadTxns(forceRefresh = false) {
  const gen = ++txnGeneration;
  if (forceRefresh === true) txnsAllLoaded.value = false;
  txnsLoading.value = true;
  try {
    if (!txnTypeFilter.value) {
      const res = await api.nightStockTxns(
        props.storeId,
        txnPage.value,
        txnPageSize.value,
      );
      if (gen !== txnGeneration) return;
      txns.value = res.items;
      txnTotal.value = res.total;
    } else if (!txnsAllLoaded.value) {
      const all = await fetchAllPages(
        (q) => api.nightStockTxns(props.storeId, q.page, q.pageSize),
        100,
      );
      if (gen !== txnGeneration) return;
      txnsAll.value = all;
      txnsAllLoaded.value = true;
    }
  } catch (e) {
    if (gen === txnGeneration) {
      notify(e instanceof Error ? e.message : "库存流水加载失败", "error");
    }
  } finally {
    if (gen === txnGeneration) txnsLoading.value = false;
  }
}

const txnsFiltered = computed(() =>
  txnTypeFilter.value
    ? txnsAll.value.filter((t) => t.type === txnTypeFilter.value)
    : txns.value,
);
const txnsPaged = computed(() => {
  if (!txnTypeFilter.value) return txns.value;
  const start = (txnPage.value - 1) * txnPageSize.value;
  return txnsFiltered.value.slice(start, start + txnPageSize.value);
});
const txnsTotalDisplay = computed(() =>
  txnTypeFilter.value ? txnsFiltered.value.length : txnTotal.value,
);

watch([txnPage, txnPageSize], () => {
  if (!txnTypeFilter.value) void loadTxns();
});
watch(txnTypeFilter, () => {
  txnPage.value = 1;
  void loadTxns();
});

onMounted(() => {
  void loadTxns();
});
</script>

<template>
  <section class="detail-panel">
    <div class="panel-toolbar">
      <span class="muted">
        新备货申请提交即预留仓库库存和额度，楼长确认实收后计入夜宵店库存。备货审核在店铺列表的「备货审核与出库」中操作。
      </span>
      <ElSelect
        v-model="txnTypeFilter"
        aria-label="库存流水类型"
        class="txn-type-select"
      >
        <ElOption label="全部流水" value="" />
        <ElOption
          v-for="(label, value) in NIGHT_STOCK_TXN_TYPE"
          :key="value"
          :label="label"
          :value="value"
        />
      </ElSelect>
      <ElButton :loading="txnsLoading" @click="loadTxns(true)">刷新流水</ElButton>
    </div>
    <ElTable
      v-loading="txnsLoading"
      :data="txnsPaged"
      row-key="id"
      empty-text="暂无流水"
    >
      <ElTableColumn label="商品" min-width="180"
        ><template #default="{ row }">{{
          row.product?.catalogProduct.name || row.nightProductId
        }}</template></ElTableColumn
      >
      <ElTableColumn label="类型" width="110">
        <template #default="{ row }">{{ txnTypeName(row.type) }}</template>
      </ElTableColumn>
      <ElTableColumn label="变动" width="90">
        <template #default="{ row }">
          <span :class="row.delta >= 0 ? 'amount-plus' : 'amount-minus'">{{
            row.delta >= 0 ? `+${row.delta}` : row.delta
          }}</span>
        </template>
      </ElTableColumn>
      <ElTableColumn label="变动后库存" width="110" prop="afterStock" />
      <ElTableColumn label="原因/备注" min-width="200" prop="remark" />
      <ElTableColumn label="关联单据" min-width="160"
        ><template #default="{ row }"
          ><span :title="row.refId || ''">{{
            row.refId ? row.refId.slice(-12).toUpperCase() : "—"
          }}</span></template
        ></ElTableColumn
      >
      <ElTableColumn label="时间" min-width="150">
        <template #default="{ row }">{{ fmtDateTime(row.createdAt) }}</template>
      </ElTableColumn>
    </ElTable>
    <AdminPagination
      v-model:page="txnPage"
      v-model:page-size="txnPageSize"
      :total="txnsTotalDisplay"
    />
  </section>
</template>

<style scoped>
.detail-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.txn-type-select {
  width: 200px;
  max-width: 100%;
}
.muted {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.amount-plus {
  color: #07883b;
  font-variant-numeric: tabular-nums;
}
.amount-minus {
  color: #d03050;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 760px) {
  .detail-panel {
    border-radius: 14px;
    padding: 14px;
  }
}
</style>
