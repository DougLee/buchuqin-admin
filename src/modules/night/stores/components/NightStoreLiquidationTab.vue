<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api } from "../../../../api";
import { hasPerm } from "../../../../session";
import type { NightLiquidation } from "../../../../types";
import { notify } from "../../../../utils/feedback";
import { fenToYuan } from "../../../../utils/money";
import { nightOrderStatus } from "../../night-shared";

const props = defineProps<{
  storeId: string;
  canWrite: boolean;
  hasManager: boolean;
}>();

const emit = defineEmits<{
  "open-refund": [];
  "unbind-manager": [];
}>();

const liq = ref<NightLiquidation | null>(null);
const liqLoading = ref(false);

async function loadLiq() {
  liqLoading.value = true;
  try {
    liq.value = await api.nightLiquidation(props.storeId);
  } catch (e) {
    notify(e instanceof Error ? e.message : "清算清单加载失败", "error");
  } finally {
    liqLoading.value = false;
  }
}

const liqCommissionRows = computed(() =>
  Object.entries(liq.value?.commission ?? {}).map(([key, amount]) => {
    const [type, status] = key.split(":");
    return {
      key,
      label: `${type === "commission" ? "商品佣金" : "配送费"}（${
        status === "estimated"
          ? "预计"
          : status === "pending"
            ? "待结算"
            : "已结算"
      }）`,
      amount,
    };
  }),
);

onMounted(() => {
  void loadLiq();
});
</script>

<template>
  <section class="detail-panel">
    <div class="panel-toolbar">
      <span class="muted">
        退出清算是人工流程：先清库存（退货/报损）、处理未完订单、佣金出账打款，最后退押金、解绑楼长。
      </span>
      <ElButton :loading="liqLoading" @click="loadLiq">刷新清单</ElButton>
    </div>
    <template v-if="liq">
      <ElRow :gutter="16" class="liq-stats">
        <ElCol :xs="12" :sm="6">
          <div class="liq-stat">
            <span class="liq-stat-label">押金余额</span>
            <b>¥{{ fenToYuan(liq.deposit) }}</b>
          </div>
        </ElCol>
        <ElCol :xs="12" :sm="6">
          <div class="liq-stat">
            <span class="liq-stat-label">剩余库存货值</span>
            <b>¥{{ fenToYuan(liq.stock.totalValue) }}</b>
          </div>
        </ElCol>
        <ElCol :xs="12" :sm="6">
          <div class="liq-stat">
            <span class="liq-stat-label">未完订单</span>
            <b>{{ liq.openOrders.reduce((s, o) => s + o.count, 0) }} 单</b>
          </div>
        </ElCol>
        <ElCol :xs="12" :sm="6">
          <div class="liq-stat">
            <span class="liq-stat-label">佣金余额（合计）</span>
            <b
              >¥{{
                fenToYuan(
                  Object.values(liq.commission).reduce((s, v) => s + v, 0),
                )
              }}</b
            >
          </div>
        </ElCol>
      </ElRow>
      <div class="liq-block">
        <h3>剩余库存（含货值）</h3>
        <ElTable
          :data="liq.stock.items"
          row-key="id"
          empty-text="无剩余库存"
        >
          <ElTableColumn label="商品" min-width="180" prop="name" />
          <ElTableColumn label="库存" width="90" prop="stock" />
          <ElTableColumn label="夜宵售价" width="110">
            <template #default="{ row }">¥{{ fenToYuan(row.price) }}</template>
          </ElTableColumn>
          <ElTableColumn label="货值" width="110">
            <template #default="{ row }">¥{{ fenToYuan(row.value) }}</template>
          </ElTableColumn>
        </ElTable>
        <p class="form-hint">
          清库存走「商品与库存」Tab 的库存调整（退货出库 / 报损）。
        </p>
      </div>
      <div class="liq-block">
        <h3>未完订单</h3>
        <ElTable
          :data="liq.openOrders"
          row-key="status"
          empty-text="无未完订单——可进入押金退还"
        >
          <ElTableColumn label="状态" min-width="140">
            <template #default="{ row }">{{
              nightOrderStatus(row.status).text
            }}</template>
          </ElTableColumn>
          <ElTableColumn label="单数" width="100" prop="count" />
        </ElTable>
        <p class="form-hint">
          未完订单处理完（配送完成或后台退款）才可退押金。
        </p>
      </div>
      <div class="liq-block">
        <h3>佣金余额</h3>
        <ElTable
          :data="liqCommissionRows"
          row-key="key"
          empty-text="无佣金余额"
        >
          <ElTableColumn label="类别" min-width="200" prop="label" />
          <ElTableColumn label="金额" width="130">
            <template #default="{ row }">¥{{ fenToYuan(row.amount) }}</template>
          </ElTableColumn>
        </ElTable>
        <p class="form-hint">
          待结算佣金先在「夜宵结算」页出账、打款，再退押金。
        </p>
      </div>
      <div class="liq-block">
        <h3>清算操作</h3>
        <div class="deposit-ops">
          <ElButton
            v-if="hasPerm('POST /admin/night/stores/:id/deposit/refund')"
            type="warning"
            plain
            @click="emit('open-refund')"
            >押金退还（原路退）</ElButton
          >
          <ElButton
            v-if="canWrite && hasManager"
            type="danger"
            plain
            @click="emit('unbind-manager')"
            >解绑楼长</ElButton
          >
        </div>
        <ul class="liq-hints">
          <li v-for="h in liq.hints" :key="h">{{ h }}</li>
        </ul>
      </div>
    </template>
    <p v-else class="form-hint">点「刷新清单」拉取退出清算视图。</p>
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
.muted {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.deposit-ops {
  display: flex;
  gap: 10px;
}
.liq-stats {
  margin-bottom: 6px;
}
.liq-stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #fbfdfb;
}
.liq-stat b {
  font-size: 18px;
}
.liq-stat-label {
  color: var(--muted);
  font-size: 12px;
}
.liq-block {
  margin-top: 18px;
}
.liq-block h3 {
  margin: 0 0 10px;
  font-size: 14px;
}
.liq-hints {
  margin: 12px 0 0;
  padding-left: 18px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.9;
}
.form-hint {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
  margin: 8px 0;
}
@media (max-width: 760px) {
  .detail-panel {
    border-radius: 14px;
    padding: 14px;
  }
}
</style>
