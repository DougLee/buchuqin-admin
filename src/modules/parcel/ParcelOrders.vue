<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import { canParcel, messageOf, modeName, parcel, sizeName, statusName } from "./api";
import type { DedicatedRunnerOption, Page, ParcelOrder } from "./api";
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
const dedicatedRunners = ref<DedicatedRunnerOption[]>([]);
const total = ref(0);
const loading = ref(true);
const error = ref("");
const selected = ref("");

const canDispatch = computed(() => canParcel("POST", "orders/:id/action"));
const assignTarget = ref<ParcelOrder | null>(null);
const assignRunnerId = ref("");
const assignReason = ref("");
const assigning = ref(false);
const assignError = ref("");

const canAssignOrder = (o: ParcelOrder) => o.status === "waiting" || (o.status === "accepted" && !o.pickedAt);

const sortedRunners = computed(() => {
  const bId = assignTarget.value?.buildingId || "";
  return [...dedicatedRunners.value].sort((a, b) => {
    const aMatch = bId && a.buildingIds.includes(bId) ? 1 : 0;
    const bMatch = bId && b.buildingIds.includes(bId) ? 1 : 0;
    return bMatch - aMatch || a.activeCount - b.activeCount;
  });
});

function runnerDisabledReason(r: DedicatedRunnerOption): string {
  const o = assignTarget.value;
  if (!o) return "";
  if (r.userId === o.buyerId) return "下单人本人";
  if (r.userId === o.runnerId) return "当前接单人";
  return "";
}

function runnerOptionLabel(r: DedicatedRunnerOption): string {
  const bId = assignTarget.value?.buildingId || "";
  const genderText = r.gender === "male" ? "男" : r.gender === "female" ? "女" : "";
  const match = bId && r.buildingIds.includes(bId) ? " · 负责本栋" : "";
  const disabled = runnerDisabledReason(r);
  return `${r.name}${r.phone ? ` (${r.phone})` : ""}${genderText ? ` · ${genderText}` : ""} · 在途 ${r.activeCount}/${r.maxLimit}${match}${disabled ? ` [${disabled}]` : ""}`;
}

function openAssign(order: ParcelOrder) {
  assignTarget.value = order;
  assignRunnerId.value = "";
  assignReason.value = "";
  assignError.value = "";
}

async function submitAssign() {
  const order = assignTarget.value;
  if (!order || assigning.value) return;
  if (!assignRunnerId.value) {
    assignError.value = "请选择要指派的专职跑腿员";
    return;
  }
  assigning.value = true;
  assignError.value = "";
  try {
    await parcel(props.campus, `orders/${encodeURIComponent(order.id)}/action`, {}, "POST", {
      action: "assign-runner",
      runnerId: assignRunnerId.value,
      reason: assignReason.value.trim(),
    });
    ElMessage.success(order.status === "accepted" ? "已改派给专职跑腿员" : "已指派给专职跑腿员");
    assignTarget.value = null;
    await load();
  } catch (e) {
    assignError.value = messageOf(e);
  } finally {
    assigning.value = false;
  }
}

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
      if (Array.isArray(data.dedicatedRunners)) dedicatedRunners.value = data.dedicatedRunners;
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
      <ElTableColumn label="操作" width="160" fixed="right">
        <template #default="{ row }">
          <div class="po-ops">
            <ElButton
              v-if="canDispatch && canAssignOrder(asOrder(row))"
              link
              type="success"
              @click.stop="openAssign(asOrder(row))"
            >
              {{ asOrder(row).status === "accepted" ? "改派专职" : "指派专职" }}
            </ElButton>
            <ElButton link type="primary" @click.stop="selected = row.id">查看详情</ElButton>
          </div>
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

  <ElDialog
    :model-value="!!assignTarget"
    :title="assignTarget?.status === 'accepted' ? '改派专职跑腿员' : '指派专职跑腿员'"
    width="520px"
    destroy-on-close
    @close="assignTarget = null"
  >
    <template v-if="assignTarget">
      <div class="po-assign-summary">
        <div><strong>订单：</strong>{{ assignTarget.orderNo || assignTarget.id }}</div>
        <div><strong>路线：</strong>{{ assignTarget.stationName }} → {{ assignTarget.buildingName }}（{{ modeName[assignTarget.mode] }} · {{ sizeName[assignTarget.size] }}）</div>
        <div v-if="assignTarget.runnerName"><strong>当前接单人：</strong>{{ assignTarget.runnerName }}</div>
      </div>
      <ElAlert
        v-if="!sortedRunners.length"
        type="warning"
        show-icon
        :closable="false"
        title="当前校区暂无已启用的专职跑腿员，请先前往「跑腿配置」添加并启用专职人员。"
        style="margin-bottom: 14px"
      />
      <ElForm v-else label-position="top" :disabled="assigning" @submit.prevent="submitAssign">
        <ElFormItem label="选择专职跑腿员" required>
          <ElSelect v-model="assignRunnerId" filterable placeholder="请选择专职跑腿员" style="width: 100%">
            <ElOption
              v-for="r in sortedRunners"
              :key="r.userId"
              :label="runnerOptionLabel(r)"
              :value="r.userId"
              :disabled="!!runnerDisabledReason(r)"
            />
          </ElSelect>
        </ElFormItem>
        <ElFormItem label="派单备注（选填）">
          <ElInput v-model.trim="assignReason" type="textarea" :rows="2" maxlength="200" placeholder="选填，如：高峰期手动调度 / 改派专职" />
        </ElFormItem>
      </ElForm>
      <ElAlert v-if="assignError" :title="assignError" type="error" show-icon :closable="false" />
    </template>
    <template #footer>
      <ElButton :disabled="assigning" @click="assignTarget = null">取消</ElButton>
      <ElButton type="primary" :loading="assigning" :disabled="!sortedRunners.length" @click="submitAssign">确认指派</ElButton>
    </template>
  </ElDialog>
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
.po-ops {
  display: flex;
  align-items: center;
  gap: 8px;
}
.po-assign-summary {
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: 10px;
  background: #f8faf9;
  border: 1px solid var(--line, #dce6df);
  font-size: 13px;
  line-height: 1.7;
}
</style>
