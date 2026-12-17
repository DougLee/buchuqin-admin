<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { api } from "../../../../api";
import { ORDER_STATUS_TABS } from "../../../../dicts";
import { effectiveCampusId, hasPerm } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { Order, OrderDeliveryMember } from "../../../../types";
import { fmtDateTime } from "../../../../utils/datetime";
import { exportXlsx } from "../../../../utils/exportXlsx";
import { notify } from "../../../../utils/feedback";
import { fenToYuan } from "../../../../utils/money";
import OrderDetailDialog from "../components/OrderDetailDialog.vue";
import OrderRefundDialog from "../components/OrderRefundDialog.vue";

const rows = ref<Order[]>([]);
const loading = ref(false);
const detailOpen = ref(false);
const statusOpen = ref(false);
const refundOpen = ref(false);
const working = ref(false);
const selected = ref<Order | null>(null);
const refundOrder = ref<Order | null>(null);
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const keyword = ref("");
const statusKey = ref("all");
const deliveryMode = ref("");
const dateRange = ref<[string, string] | null>(null);
const counts = ref<Record<string, number>>({});
const statusForm = reactive({ status: "", reason: "" });

let generation = 0;
let countsGeneration = 0;
let countsLoadedForCampus = "";
let timer: number | undefined;

const campusId = effectiveCampusId;
/** 「配送中」分组补 arrived（已到店：骑手扫码/按钮确认取货后的态，位于
 *  已接单 waiting-first-mile 与首公里 first-mile 之间）。dicts 的
 *  ORDER_STATUS_TABS 为多页共享字典，此处本地展开注入，不动共享常量。 */
const ORDER_TABS: typeof ORDER_STATUS_TABS = ORDER_STATUS_TABS.map((tab) => {
  if (tab.key !== "delivering") return tab;
  const statuses = [...tab.statuses];
  statuses.splice(statuses.indexOf("waiting-first-mile") + 1, 0, "arrived");
  return { ...tab, statuses };
});
const currentTab = computed(
  () => ORDER_TABS.find((tab) => tab.key === statusKey.value) ?? ORDER_TABS[0],
);

function asOrder(row: unknown) {
  return row as Order;
}

function itemNames(order: Order) {
  return (
    (order.items ?? [])
      .map((item) => `${item.product?.name ?? "未知商品"} ×${item.quantity}`)
      .join("、") || "—"
  );
}

function addressText(order: Order) {
  return (
    [order.address?.buildingName, order.address?.room].filter(Boolean).join("") ||
    "—"
  );
}

/** 配送方式（IKP0AP 顺带，道哥 2026-10-20）：即时达/预约达，预约带送达时段 */
function modeText(order: Order) {
  if (order.deliveryMode === "scheduled")
    return order.deliverySlot ? `预约达 · ${order.deliverySlot}` : "预约达";
  return "即时达";
}

function statusText(order: Order) {
  return order.status === "delivered"
    ? "待用户确认"
    : order.statusText || order.status;
}

/** 未进入终态（待用户确认/已完成/已退款/已取消）才可发起退款 */
function refundable(order: Order) {
  return !["delivered", "completed", "refunded", "cancelled"].includes(
    order.status,
  );
}

function tabCount(key: string) {
  const tab = ORDER_TABS.find((item) => item.key === key);
  return tab?.statuses.length
    ? tab.statuses.reduce((sum, status) => sum + (counts.value[status] ?? 0), 0)
    : Object.values(counts.value).reduce((sum, count) => sum + count, 0);
}

async function loadCounts(targetCampusId: string) {
  const req = ++countsGeneration;
  try {
    const result = await api.orderStatusCounts(targetCampusId);
    if (req === countsGeneration && campusId.value === targetCampusId) {
      counts.value = result;
      countsLoadedForCampus = targetCampusId;
    }
  } catch {
    /* 状态计数失败不阻断订单列表 */
  }
}

async function load(refreshCounts = false) {
  if (!campusId.value) {
    generation++;
    countsGeneration++;
    countsLoadedForCampus = "";
    counts.value = {};
    rows.value = [];
    total.value = 0;
    loading.value = false;
    return;
  }

  const request = ++generation;
  const targetCampusId = campusId.value;
  const shouldRefreshCounts =
    refreshCounts === true || countsLoadedForCampus !== targetCampusId;
  loading.value = true;
  if (shouldRefreshCounts) {
    void loadCounts(targetCampusId);
  }
  try {
    const result = await api.orders(
      currentTab.value.statuses.length
        ? currentTab.value.statuses.join(",")
        : "all",
      {
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value.trim() || undefined,
        campusId: targetCampusId,
        deliveryMode: deliveryMode.value || undefined,
        start: dateRange.value?.[0],
        end: dateRange.value?.[1],
      },
    );
    if (request === generation) {
      rows.value = result.items;
      total.value = result.total;
    }
  } catch (error) {
    if (request === generation) {
      notify(error instanceof Error ? error.message : "订单加载失败", "error");
    }
  } finally {
    if (request === generation) loading.value = false;
  }
}

/** 订单导出 Excel（道哥 2026-10-23，A 方案全量列）：按当前筛选（页签/
 *  关键字/配送方式/日期）分页拉全（后端 pageSize 封顶 100，循环翻页）。
 *  配送链（骑手/楼长）只在单查端点开启——逐单拉详情补齐，并发 5 控制节奏；
 *  成本/毛利走行内成本快照（服务端 RBAC 裁剪后无权限自然为空）。 */
const exporting = ref(false);
async function exportOrders() {
  if (exporting.value) return;
  exporting.value = true;
  try {
    const all: Order[] = [];
    const batchSize = 100;
    const statuses = currentTab.value.statuses.length
      ? currentTab.value.statuses.join(",")
      : "all";
    for (let p = 1; ; p++) {
      const r = await api.orders(statuses, {
        page: p,
        pageSize: batchSize,
        keyword: keyword.value.trim() || undefined,
        campusId: campusId.value,
        deliveryMode: deliveryMode.value || undefined,
        start: dateRange.value?.[0],
        end: dateRange.value?.[1],
      });
      all.push(...r.items);
      if (all.length >= r.total || !r.items.length) break;
    }
    // 逐单补配送链：并发 5（GET /admin/orders 列表行不含 deliveryChain，骑手/楼长只在单查端点返回；
    // 若行内已有 deliveryChain 则跳过请求）
    const details = new Map<string, Order>();
    const queue = all.filter((row) => !row.deliveryChain);
    async function worker() {
      for (;;) {
        const row = queue.shift();
        if (!row) return;
        try {
          details.set(row.id, await api.orderDetail(row.id));
        } catch {
          /* 单单失败不影响整体，导出该单配送链列显示 — */
        }
      }
    }
    if (queue.length) {
      await Promise.all(
        Array.from({ length: Math.min(5, queue.length) }, worker),
      );
    }
    const money = (v?: number | null) =>
      v == null ? "" : `¥${fenToYuan(v)}`;
    const costOf = (o: Order): number | null => {
      const lines = (o.items ?? []) as Array<{
        product?: { unitGrossCost?: number };
        quantity: number;
      }>;
      let sum = 0;
      for (const line of lines) {
        const unit = line.product?.unitGrossCost;
        if (unit == null) return null; // 任一行成本缺失（无权限/老快照）→ 整单不算
        sum += unit * line.quantity;
      }
      return lines.length ? sum : null;
    };
    const chain = (m?: OrderDeliveryMember | null) =>
      m?.name ? (m.phone ? `${m.name} ${m.phone}` : m.name) : "—";
    const header = [
      "订单号",
      "状态",
      "下单时间",
      "支付时间",
      "配送方式",
      "收货人",
      "电话",
      "寝室",
      "商品明细",
      "商品额",
      "配送费",
      "优惠",
      "实付",
      "成本",
      "毛利",
      "骑手",
      "楼长",
    ];
    const exportRows = all.map((o) => {
      const d = details.get(o.id) ?? o;
      const cost = costOf(o);
      return [
        o.orderNo,
        statusText(o),
        fmtDateTime(o.createdAt),
        o.paidAt ? fmtDateTime(o.paidAt) : "",
        modeText(o),
        o.address?.contactName || "",
        o.address?.phone || o.userPhone || "",
        addressText(o),
        itemNames(o),
        money(o.productAmount),
        money(o.deliveryFee),
        o.discount ? `¥${fenToYuan(o.discount)}` : "",
        money(o.payableAmount),
        cost == null ? "" : money(cost),
        cost == null ? "" : money(o.payableAmount - cost),
        chain(d?.deliveryChain?.rider),
        chain(d?.deliveryChain?.manager),
      ];
    });
    await exportXlsx({
      headers: header,
      rows: exportRows,
      sheetName: "订单列表",
      fileName: `订单列表-${new Date().toISOString().slice(0, 10)}.xlsx`,
    });
    notify(`已导出 ${all.length} 笔订单`);
  } catch (e) {
    notify(e instanceof Error ? e.message : "导出失败", "error");
  } finally {
    exporting.value = false;
  }
}

function openDetail(row: Order) {
  selected.value = row;
  detailOpen.value = true;
}

/** 道哥 2026-10-15：待出库单在订单配送页直出库（与拣货页同动作——
 *  paid 一步转待配送 + 出库流水 + 末端路线 lastMileMode 固化）。
 *  免去跳拣货页的往返；拣货复核流照旧可用。 */
async function outbound(row: Order) {
  working.value = true;
  try {
    await api.orderAction(row.id, "outbound");
    notify("出库成功，订单已进入配送流程");
    await load(true);
  } catch (error) {
    notify(error instanceof Error ? error.message : "出库失败", "error");
  } finally {
    working.value = false;
  }
}

function openStatus(row: Order, target = "") {
  selected.value = row;
  statusForm.status = target;
  statusForm.reason = "";
  statusOpen.value = true;
}

async function submitStatus() {
  if (!selected.value || !statusForm.status) {
    notify("请选择目标状态", "error");
    return;
  }
  if (!statusForm.reason.trim()) {
    notify("请填写变更原因", "error");
    return;
  }
  working.value = true;
  try {
    await api.updateOrderStatus(
      selected.value.id,
      statusForm.status,
      statusForm.reason.trim(),
    );
    statusOpen.value = false;
    detailOpen.value = false;
    notify("订单状态已更新");
    await load(true);
  } catch (error) {
    notify(error instanceof Error ? error.message : "更新失败", "error");
  } finally {
    working.value = false;
  }
}

async function print(row: Order) {
  working.value = true;
  try {
    await api.printReceipt(row.id);
    notify("小票已提交打印");
  } catch (error) {
    notify(error instanceof Error ? error.message : "打印失败", "error");
  } finally {
    working.value = false;
  }
}

function openRefund(row: Order) {
  refundOrder.value = row;
  refundOpen.value = true;
}

watch(
  [page, pageSize, statusKey, deliveryMode, dateRange, campusId],
  () => void load(),
);
watch(keyword, () => {
  if (timer) clearTimeout(timer);
  timer = window.setTimeout(() => {
    page.value = 1;
    void load();
  }, 280);
});
onMounted(() => void load(true));
</script>

<template>
  <AdminPageShell
    title="订单配送"
    eyebrow="ORDER CONTROL"
    description="监控当前顶部校区的订单生命周期与配送进度。"
  >
    <template #actions>
      <ElButton :loading="exporting" @click="exportOrders">导出</ElButton>
      <ElButton :loading="loading" @click="load(true)">刷新</ElButton>
    </template>

    <section class="order-filter-panel" aria-label="订单筛选">
      <div
        class="status-tabs single-line-tabs"
        role="tablist"
        aria-label="订单状态"
      >
        <button
          v-for="tab in ORDER_TABS"
          :key="tab.key"
          type="button"
          role="tab"
          class="status-tab"
          :class="{ active: statusKey === tab.key }"
          :aria-selected="statusKey === tab.key"
          @click="statusKey = tab.key"
        >
          <span>{{ tab.label }}</span>
          <small>{{ tabCount(tab.key) }}</small>
        </button>
      </div>

      <ElForm class="order-filters" aria-label="订单查询条件">
        <ElRow :gutter="10" align="middle">
          <ElCol :xs="24" :sm="12" :lg="7">
            <ElFormItem>
              <ElInput
                v-model="keyword"
                clearable
                placeholder="搜索订单号、手机号或商品"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="5">
            <ElFormItem>
              <ElSelect
                v-model="deliveryMode"
                clearable
                placeholder="全部配送方式"
              >
                <ElOption label="即时达" value="instant" />
                <ElOption label="预约达" value="scheduled" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="18" :lg="9">
            <ElFormItem>
              <ElDatePicker
                v-model="dateRange"
                type="daterange"
                value-format="YYYY-MM-DD"
                start-placeholder="开始日期"
                end-placeholder="结束日期"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="6" :lg="3">
            <ElFormItem>
              <ElButton
                class="search-button"
                type="primary"
                :loading="loading"
                @click="load()"
              >
                搜索
              </ElButton>
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
    </section>

    <section class="order-table-panel" aria-label="订单列表">
      <ElTable
        v-loading="loading"
        :data="rows"
        row-key="id"
        :empty-text="campusId ? '暂无订单' : '请先在顶部选择校区'"
        @row-click="(row) => openDetail(asOrder(row))"
      >
        <!-- IKRSIV #87：当日分拣序号（小票票头同款 dailySeq），历史单无值为 — -->
        <ElTableColumn label="当日序号" width="90">
          <template #default="{ row }">{{
            asOrder(row).dailySeq ?? "—"
          }}</template>
        </ElTableColumn>
        <ElTableColumn prop="orderNo" label="订单编号" min-width="190" />
        <ElTableColumn label="商品" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">{{ itemNames(asOrder(row)) }}</template>
        </ElTableColumn>
        <ElTableColumn label="用户/寝室" min-width="150">
          <template #default="{ row }">
            {{ row.userPhone || "—" }}
            <div class="cell-sub">{{ addressText(asOrder(row)) }}</div>
          </template>
        </ElTableColumn>
        <ElTableColumn label="实付" width="110">
          <template #default="{ row }"
            >¥{{ fenToYuan(row.payableAmount) }}</template
          >
        </ElTableColumn>
        <ElTableColumn prop="statusText" label="状态" width="140">
          <template #default="{ row }">
            <ElTag>{{ statusText(asOrder(row)) }}</ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn label="下单时间" width="175">
          <template #default="{ row }">{{
            fmtDateTime(row.createdAt)
          }}</template>
        </ElTableColumn>
        <ElTableColumn label="操作" fixed="right" width="210">
          <template #default="{ row }">
            <div class="order-actions" @click.stop>
              <!-- 道哥 2026-10-15：查看/推进已删——点行即开详情；推进与改状态职责重叠且与自提路线不兼容 -->
              <ElButton
                v-if="
                  hasPerm('POST /admin/orders/:id/actions/outbound') &&
                  asOrder(row).status === 'paid'
                "
                size="small"
                type="primary"
                @click="outbound(asOrder(row))"
              >
                出库
              </ElButton>
              <ElButton
                v-if="hasPerm('POST /admin/orders/:id/status')"
                size="small"
                @click="openStatus(asOrder(row))"
              >
                改状态
              </ElButton>
              <ElButton
                v-if="hasPerm('POST /admin/orders/:id/print-receipt')"
                size="small"
                @click="print(asOrder(row))"
              >
                补打
              </ElButton>
              <!-- #88/#89：行内发起退款（未进终态且有退款审核权），提交后进售后退款列表 -->
              <ElButton
                v-if="
                  hasPerm('POST /admin/refunds/:id/audit') &&
                  refundable(asOrder(row))
                "
                size="small"
                type="danger"
                plain
                @click="openRefund(asOrder(row))"
              >
                退款
              </ElButton>
            </div>
          </template>
        </ElTableColumn>
      </ElTable>
      <AdminPagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total="total"
      />
    </section>

    <OrderDetailDialog
      v-model="detailOpen"
      :order="selected"
      @mark-exception="(order) => openStatus(order, 'exception')"
    />

    <ElDialog
      v-model="statusOpen"
      title="修改订单状态"
      width="min(520px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <ElForm label-position="top">
        <ElRow>
          <ElCol :span="24">
            <ElFormItem label="目标状态">
              <ElSelect v-model="statusForm.status">
                <ElOption label="待出库" value="paid" />
                <ElOption label="拣货中" value="picking" />
                <ElOption label="配送中" value="last-mile" />
                <!-- 2026-10-16 道哥拍板：补录通道（线下送达兜底）——原因必填，
                     后端同事务补提成快照+推用户收货通知 -->
                <ElOption label="已送达（待用户确认）" value="delivered" />
                <ElOption label="已完成" value="completed" />
                <ElOption label="异常" value="exception" />
                <ElOption label="已取消" value="cancelled" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="变更原因">
              <ElInput v-model="statusForm.reason" type="textarea" :rows="3" />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton @click="statusOpen = false">取消</ElButton>
        <ElButton type="primary" :loading="working" @click="submitStatus"
          >确认修改</ElButton
        >
      </template>
    </ElDialog>

    <OrderRefundDialog
      v-model="refundOpen"
      :order="refundOrder"
      :campus-id="campusId"
      @submitted="load(true)"
    />
  </AdminPageShell>
</template>

<style scoped>
.order-filter-panel,
.order-table-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: 0 8px 24px #163f2b08;
}

.order-filter-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 16px 18px;
  margin-bottom: 18px;
}

.status-tabs {
  display: flex;
  flex: 1 1 720px;
  gap: 6px;
  padding-bottom: 4px;
}

.status-tab {
  display: inline-flex;
  min-height: 40px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 15px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--muted);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
  transition:
    color 160ms ease,
    background-color 160ms ease,
    box-shadow 160ms ease;
}

.status-tab:hover {
  color: var(--green);
  background: #f0f7f3;
}

.status-tab:focus-visible {
  outline: 3px solid rgb(22 163 74 / 18%);
  outline-offset: 2px;
}

.status-tab.active {
  color: #fff;
  background: var(--green);
  box-shadow: 0 5px 14px rgb(17 91 61 / 18%);
}

.status-tab small {
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  opacity: 0.78;
}

.order-filters {
  flex: 0 1 780px;
  min-width: 560px;
}

.order-filters :deep(.el-form-item) {
  margin-bottom: 0;
}

.order-filters :deep(.el-input),
.order-filters :deep(.el-select),
.order-filters :deep(.el-date-editor) {
  width: 100%;
}

.search-button {
  width: 100%;
}

.order-table-panel {
  overflow: hidden;
}

.order-table-panel :deep(.el-table__row) {
  cursor: pointer;
}

.order-table-panel :deep(.el-table__row:hover > td.el-table__cell) {
  background: #f6faf8;
}

.order-actions {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  width: 100%;
}

.order-actions :deep(.el-button) {
  width: 100%;
  min-width: 0;
  min-height: 32px;
  margin: 0;
  padding-inline: 8px;
}

.cell-sub {
  margin-top: 4px;
  color: var(--muted);
  font-size: 12px;
}

.el-dialog .el-select {
  width: 100%;
}

@media (max-width: 1500px) {
  .order-filter-panel {
    align-items: stretch;
    flex-direction: column;
  }

  .status-tabs,
  .order-filters {
    flex-basis: auto;
    width: 100%;
  }

  .order-filters {
    min-width: 0;
  }
}

@media (max-width: 760px) {
  .order-filter-panel {
    padding: 12px;
    border-radius: 14px;
  }

  .status-tabs {
    flex-wrap: nowrap;
    margin: 0 -12px;
    padding: 0 12px 4px;
    overflow-x: auto;
    scrollbar-width: thin;
  }

  .status-tab {
    min-width: max-content;
    min-height: 44px;
  }

  .order-filters :deep(.el-form-item) {
    margin-bottom: 10px;
  }

  .order-filters :deep(.el-col:last-child .el-form-item) {
    margin-bottom: 0;
  }

  .order-table-panel {
    border-radius: 14px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .status-tab {
    transition: none;
  }
}
</style>
