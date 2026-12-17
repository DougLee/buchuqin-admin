<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { useRoute, useRouter } from "vue-router";
import { api, fetchAllPages } from "../../../../api";
import { effectiveCampusId, hasPerm, sessionUser } from "../../../../session";
import type { NightStoreDetail, Staff } from "../../../../types";
import { notify } from "../../../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../../../utils/money";
import { canAssignNightStore } from "../../../organization/staff/duties";
import NightLoadError from "../../NightLoadError.vue";
import { nightStoreStatus, rateText } from "../../night-shared";
import NightStoreDepositTab from "../components/NightStoreDepositTab.vue";
import NightStoreLiquidationTab from "../components/NightStoreLiquidationTab.vue";
import NightStoreProductsTab from "../components/NightStoreProductsTab.vue";
import NightStoreStockTxnsTab from "../components/NightStoreStockTxnsTab.vue";

/**
 * 夜宵店详情（IKSW1F，路由 /night-stores/:id）：区块化 Tab——
 * 基础信息（佣金/换楼长/停业）/ 商品与库存 / 押金 / 佣金 / 备货与流水 / 退出清算。
 * 退出清算为人工流程支撑：页面提供清单视图与操作入口，不做自动清算。
 */
const route = useRoute();
const router = useRouter();
const storeId = String(route.params.id ?? "");
const detail = ref<NightStoreDetail | null>(null);
const loading = ref(false);
const loadError = ref("");
let loadGeneration = 0;
const initialTab = String(route.query.tab || "basic");
const activeTab = ref(
  ["basic", "products", "deposit", "commission", "stock", "liquidation"].includes(initialTab)
    ? initialTab
    : "basic",
);
const canWrite = computed(() => hasPerm("PATCH /admin/night/stores/:id"));
const depositRefreshTick = ref(0);

async function load() {
  if (!storeId) return;
  const generation = ++loadGeneration;
  loadError.value = "";
  loading.value = true;
  try {
    const result = await api.nightStoreDetail(storeId);
    if (generation !== loadGeneration) return;
    detail.value = result;
    if (activeTab.value === "deposit") depositRefreshTick.value++;
    if (activeTab.value === "basic" && canWrite.value)
      void loadManagers(result.campusId, generation);
  } catch (e) {
    if (generation === loadGeneration)
      loadError.value = e instanceof Error ? e.message : "店铺详情加载失败";
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
}

onMounted(() => {
  void load();
});

watch(effectiveCampusId, (campus, previous) => {
  if (!previous || campus === previous) return;
  loadGeneration++;
  detail.value = null;
  refundOpen.value = false;
  void router.push("/night-stores");
});

function goBack() {
  void router.push("/night-stores");
}

/* ---------- 基础信息：佣金比例 / 换楼长 / 停业 ---------- */
const basicForm = reactive({ commissionPercent: 0, managerStaffId: "" });
watch(detail, (d) => {
  if (!d) return;
  basicForm.commissionPercent = d.commissionRate / 100;
  basicForm.managerStaffId = d.manager?.id ?? "";
});

const managers = ref<Staff[]>([]);
const eligibleManagers = computed(() => {
  const store = detail.value;
  if (!store) return [];
  return managers.value.filter(
    (staff) =>
      staff.id !== store.manager?.id &&
      canAssignNightStore(staff, store.buildingId, store.id),
  );
});
const managersLoading = ref(false);
async function loadManagers(campusId: string, generation: number) {
  managersLoading.value = true;
  try {
    const candidates = await fetchAllPages(
      (q) =>
        api.staff({
          ...q,
          role: "building-manager",
          campusId,
        }),
      100,
    );
    if (generation === loadGeneration) managers.value = candidates;
  } catch (e) {
    if (generation === loadGeneration)
      notify(e instanceof Error ? e.message : "楼长列表加载失败", "error");
  } finally {
    if (generation === loadGeneration) managersLoading.value = false;
  }
}

const managerChanged = computed(
  () => (basicForm.managerStaffId || "") !== (detail.value?.manager?.id ?? ""),
);
const saving = ref(false);

async function saveBasic() {
  if (!detail.value) return;
  const rate = Math.round(basicForm.commissionPercent * 100);
  if (!(rate >= 0 && rate <= 10000))
    return notify("佣金比例须在 0~100 之间", "error");
  saving.value = true;
  try {
    const body: Parameters<typeof api.updateNightStore>[1] = {};
    if (rate !== detail.value.commissionRate) body.commissionRate = rate;
    if (managerChanged.value) {
      body.managerStaffId = basicForm.managerStaffId || null;
      body.expectedManagerStaffId = detail.value.manager?.id ?? null;
    }
    if (!Object.keys(body).length) {
      notify("没有需要保存的变更");
      return;
    }
    if (body.managerStaffId === null) {
      try {
        await ElMessageBox.confirm(
          "解绑后店铺进入「招募中」，学生端不可下单。确认解绑楼长？",
          "解绑楼长",
          {
            type: "warning",
            confirmButtonText: "确认解绑",
            cancelButtonText: "取消",
          },
        );
      } catch {
        return;
      }
    } else if (body.managerStaffId) {
      try {
        await ElMessageBox.confirm(
          "保存后夜店订单和提醒将归给新负责人，白天楼栋分工按员工管理中的设置执行。确认交接？",
          "换绑楼长",
          {
            type: "warning",
            confirmButtonText: "确认换绑",
            cancelButtonText: "取消",
          },
        );
      } catch {
        return;
      }
    }
    await api.updateNightStore(storeId, body);
    notify("基础信息已更新");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "保存失败", "error");
  } finally {
    saving.value = false;
  }
}

function unbindManager() {
  basicForm.managerStaffId = "";
  void saveBasic();
}

async function setStatus(status: "closed" | "suspended") {
  if (!detail.value) return;
  const label =
    status === "suspended"
      ? "停业（学生端不可见）"
      : "恢复为打烊（楼长可自行开店）";
  try {
    await ElMessageBox.confirm(`确认将店铺置为「${label}」？`, "营业状态变更", {
      type: "warning",
      confirmButtonText: "确认",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  saving.value = true;
  try {
    await api.updateNightStore(storeId, { status });
    notify("营业状态已更新");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "操作失败", "error");
  } finally {
    saving.value = false;
  }
}

/* ---------- 押金退还（退出清算原路退；押金/清算两处共用） ---------- */
const depositBalance = computed(() => detail.value?.deposit ?? 0);
const refundOpen = ref(false);
const refundForm = reactive({
  mode: "full" as "full" | "partial",
  amount: 0,
  reason: "",
});
const refundSaving = ref(false);
const refundDraftKey = `night-deposit-refund:${sessionUser.value?.id}:${storeId}`;
const refundRequestId = ref(sessionStorage.getItem(refundDraftKey) || "");

function openRefund() {
  refundForm.mode = refundRequestId.value ? "partial" : "full";
  refundForm.amount =
    Number(sessionStorage.getItem(`${refundDraftKey}:amount`) || 0) / 100;
  refundForm.reason = sessionStorage.getItem(`${refundDraftKey}:reason`) || "";
  refundOpen.value = true;
}

async function submitRefund() {
  if (refundSaving.value) return;
  const amount =
    refundForm.mode === "full"
      ? depositBalance.value
      : yuanToFen(refundForm.amount);
  if (refundForm.mode === "partial" && !(amount && amount >= 1))
    return notify("退还金额必须大于 0", "error");
  if (
    !refundRequestId.value &&
    refundForm.mode === "partial" &&
    (amount ?? 0) > depositBalance.value
  )
    return notify("退还金额超过押金余额", "error");
  try {
    await ElMessageBox.confirm(
      refundRequestId.value
        ? "上次请求结果尚未确认，将使用原申请编号核对，避免重复退款。确认继续？"
        : `将按原路分配退还 ¥${fenToYuan(amount)} 押金，处理中预留额度，渠道确认成功后扣减余额。确认退还？`,
      "押金退还（退出清算）",
      {
        type: "warning",
        confirmButtonText: "确认退还",
        cancelButtonText: "取消",
      },
    );
  } catch {
    return;
  }
  refundSaving.value = true;
  try {
    if (!refundRequestId.value) {
      refundRequestId.value = `deposit-${crypto.randomUUID()}`;
      sessionStorage.setItem(refundDraftKey, refundRequestId.value);
      sessionStorage.setItem(`${refundDraftKey}:amount`, String(amount));
      sessionStorage.setItem(
        `${refundDraftKey}:reason`,
        refundForm.reason.trim(),
      );
    }
    const r = await api.nightRefundDeposit(
      storeId,
      refundRequestId.value,
      // An unknown response must check the original request even after the balance changes.
      sessionStorage.getItem(`${refundDraftKey}:amount`)
        ? Number(sessionStorage.getItem(`${refundDraftKey}:amount`))
        : amount,
      refundForm.reason.trim() || undefined,
    );
    notify(
      `已确认退还 ¥${fenToYuan(r.refunded)} · 处理中 ¥${fenToYuan(r.pending)}${r.failed ? ` · 失败待处理 ¥${fenToYuan(r.failed)}` : ""}`,
    );
    sessionStorage.removeItem(refundDraftKey);
    sessionStorage.removeItem(`${refundDraftKey}:amount`);
    sessionStorage.removeItem(`${refundDraftKey}:reason`);
    refundRequestId.value = "";
    refundOpen.value = false;
    await load();
  } catch (e) {
    if (!sessionStorage.getItem(`${refundDraftKey}:amount`))
      sessionStorage.setItem(`${refundDraftKey}:amount`, String(amount));
    notify(e instanceof Error ? e.message : "退还失败", "error");
  } finally {
    refundSaving.value = false;
  }
}

/* ---------- 佣金 ---------- */
const COMMISSION_STATUS = [
  { key: "estimated", label: "预计（订单未完结）" },
  { key: "pending", label: "待结算（可出账）" },
  { key: "settled", label: "已结算（进批次）" },
];
const commissionRows = computed(() => {
  const summary = detail.value?.commissionSummary ?? {};
  return COMMISSION_STATUS.map((s) => ({
    label: s.label,
    status: s.key,
    commission: summary.commission?.[s.key] ?? 0,
    deliveryFee: summary.deliveryFee?.[s.key] ?? 0,
    total:
      (summary.commission?.[s.key] ?? 0) + (summary.deliveryFee?.[s.key] ?? 0),
  }));
});

watch(activeTab, (tab) => {
  if (tab === "deposit") void load();
  if (tab === "basic" && detail.value && canWrite.value)
    void loadManagers(detail.value.campusId, loadGeneration);
});
</script>

<template>
  <div class="workspace">
    <div class="page-head">
      <div>
        <ElButton text @click="goBack">← 返回店铺列表</ElButton>
        <h1 class="detail-title">
          夜宵店·{{ detail?.buildingName || "加载中…" }}
          <ElTag
            v-if="detail"
            class="detail-tag"
            :type="nightStoreStatus(detail.status).tag"
            >{{ nightStoreStatus(detail.status).text }}</ElTag
          >
        </h1>
        <p v-if="detail" class="detail-sub">
          押金余额 ¥{{ fenToYuan(detail.deposit) }} · 佣金比例
          {{ rateText(detail.commissionRate) }}
          <template v-if="detail.manager">
            · 楼长 {{ detail.manager.name }}（{{
              detail.manager.staffNo
            }}）</template
          >
          <template v-else>· 楼长招募中</template>
        </p>
      </div>
    </div>
    <NightLoadError :message="loadError" :loading="loading" @retry="load" />
    <p v-if="loading && !detail" class="form-hint">加载中…</p>
    <p v-else-if="!detail" class="form-hint">店铺不存在或无权访问。</p>
    <template v-else>
      <nav class="detail-tabs single-line-tabs" aria-label="店铺详情分区">
        <ElButton
          v-for="t in [
            { key: 'basic', label: '基础信息' },
            { key: 'products', label: '商品与库存' },
            { key: 'deposit', label: '押金' },
            { key: 'commission', label: '佣金' },
            { key: 'stock', label: '备货与流水' },
            { key: 'liquidation', label: '退出清算' },
          ]"
          :key="t.key"
          text
          :class="{ active: activeTab === t.key }"
          @click="activeTab = t.key"
          >{{ t.label }}</ElButton
        >
      </nav>

      <!-- 基础信息 -->
      <section v-if="activeTab === 'basic'" class="detail-panel">
        <ElForm label-position="top">
          <ElRow :gutter="16">
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="佣金比例（%，按券后商品净实收计）">
                <ElInputNumber
                  v-model="basicForm.commissionPercent"
                  :min="0"
                  :max="100"
                  :step="0.5"
                  :precision="1"
                  :disabled="!canWrite"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem
                label="楼长（换绑=解绑重绑，交接前应先清算；清空=解绑转招募中）"
              >
                <ElSelect
                  v-model="basicForm.managerStaffId"
                  filterable
                  clearable
                  :loading="managersLoading"
                  :disabled="!canWrite"
                  placeholder="选择本栋夜店负责人"
                  no-data-text="本栋暂无可绑定的楼长"
                >
                  <ElOption
                    v-if="detail.manager"
                    :key="detail.manager.id"
                    :label="`${detail.manager.name}（${detail.manager.staffNo}）`"
                    :value="detail.manager.id"
                  />
                  <ElOption
                    v-for="s in eligibleManagers"
                    :key="s.id"
                    :label="`${s.name}（${s.staffNo}）`"
                    :value="s.id"
                  />
                </ElSelect>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="营业状态（营业恢复走楼长开店）">
                <div class="status-ops">
                  <ElTag :type="nightStoreStatus(detail.status).tag">{{
                    nightStoreStatus(detail.status).text
                  }}</ElTag>
                  <ElButton
                    v-if="canWrite && detail.status !== 'suspended'"
                    size="small"
                    type="danger"
                    plain
                    @click="setStatus('suspended')"
                    >停业</ElButton
                  >
                  <ElButton
                    v-else-if="canWrite"
                    size="small"
                    @click="setStatus('closed')"
                    >恢复打烊</ElButton
                  >
                </div>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="楼长电话">
                <ElInput :model-value="detail.manager?.phone || '—'" disabled />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="距下一押金档差额">
                <ElInput
                  :model-value="`¥${fenToYuan(detail.depositGapToNextTier)}`"
                  disabled
                />
              </ElFormItem>
            </ElCol>
          </ElRow>
        </ElForm>
        <ElButton
          v-if="canWrite"
          type="primary"
          :loading="saving"
          @click="saveBasic"
          >保存基础信息</ElButton
        >
        <p v-else class="form-hint">当前账号没有夜宵店铺管理权限</p>
      </section>

      <!-- 商品与库存 -->
      <NightStoreProductsTab
        v-else-if="activeTab === 'products'"
        :store-id="storeId"
        :products="detail.products ?? []"
        @refresh="load"
      />

      <!-- 押金 -->
      <NightStoreDepositTab
        v-else-if="activeTab === 'deposit'"
        :store-id="storeId"
        :deposit-balance="depositBalance"
        :loading="loading"
        :refresh-tick="depositRefreshTick"
        @refresh="load"
        @open-refund="openRefund"
      />

      <!-- 佣金 -->
      <section v-else-if="activeTab === 'commission'" class="detail-panel">
        <ElTable
          :data="commissionRows"
          row-key="status"
          empty-text="暂无佣金流水"
        >
          <ElTableColumn label="状态" min-width="200" prop="label" />
          <ElTableColumn label="商品佣金" width="130">
            <template #default="{ row }"
              >¥{{ fenToYuan(row.commission) }}</template
            >
          </ElTableColumn>
          <ElTableColumn label="配送费收入" width="130">
            <template #default="{ row }"
              >¥{{ fenToYuan(row.deliveryFee) }}</template
            >
          </ElTableColumn>
          <ElTableColumn label="小计" width="130">
            <template #default="{ row }">
              <b>¥{{ fenToYuan(row.total) }}</b>
            </template>
          </ElTableColumn>
        </ElTable>
        <p class="form-hint">
          佣金=券后商品净实收×店铺佣金比例；退款按比例冲减（adjust），退配送费触发冲回（clawback）。
          周账单出账与标记打款在「夜宵经营 → 夜宵结算」页操作。
        </p>
      </section>

      <!-- 备货与流水 -->
      <NightStoreStockTxnsTab
        v-else-if="activeTab === 'stock'"
        :store-id="storeId"
      />

      <!-- 退出清算 -->
      <NightStoreLiquidationTab
        v-else-if="activeTab === 'liquidation'"
        :store-id="storeId"
        :can-write="canWrite"
        :has-manager="!!detail.manager"
        @open-refund="openRefund"
        @unbind-manager="unbindManager"
      />
    </template>

    <!-- 押金退还（押金与退出清算共用） -->
    <ElDialog
      v-model="refundOpen"
      title="押金退还（退出清算）"
      width="min(520px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <p class="form-hint">
        当前押金余额 ¥{{ fenToYuan(depositBalance) }}。按原缴纳顺序退还，处理中预留额度，确认成功后才扣减余额。结果未知时会核对原申请。
      </p>
      <ElForm label-position="top">
        <ElFormItem label="退还金额">
          <ElRadioGroup v-model="refundForm.mode" :disabled="!!refundRequestId">
            <ElRadio value="full"
              >全额退（{{ fenToYuan(depositBalance) }} 元）</ElRadio
            >
            <ElRadio value="partial">部分退</ElRadio>
          </ElRadioGroup>
        </ElFormItem>
        <ElFormItem v-if="refundForm.mode === 'partial'" label="退还金额（元）">
          <ElInputNumber
            v-model="refundForm.amount"
            :disabled="!!refundRequestId"
            :min="0.01"
            :precision="2"
          />
        </ElFormItem>
        <ElFormItem label="事由（选填，留痕）">
          <ElInput
            v-model="refundForm.reason"
            :disabled="!!refundRequestId"
            maxlength="200"
            placeholder="如：楼长退出清算"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton @click="refundOpen = false">取消</ElButton>
        <ElButton type="warning" :loading="refundSaving" @click="submitRefund"
          >确认退还</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
.detail-title {
  display: flex;
  align-items: center;
  gap: 10px;
}
.detail-tag {
  transform: translateY(-2px);
}
.detail-sub {
  color: var(--muted);
  font-size: 13px;
}
.detail-tabs {
  display: flex;
  flex-wrap: nowrap;
  gap: 8px;
  margin-bottom: 18px;
  padding: 10px;
  overflow-x: auto;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  box-shadow: 0 8px 24px #163f2b08;
}
.detail-tabs button {
  flex: 0 0 auto;
  border-radius: 10px;
  min-height: 40px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
}
.detail-tabs button.el-button.active,
.detail-tabs button.el-button.active:hover,
.detail-tabs button.el-button.active:focus-visible {
  background: #07883b;
  border-color: #07883b;
  color: #fff;
}
.detail-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.status-ops {
  display: flex;
  align-items: center;
  gap: 10px;
}
.form-hint {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
  margin: 8px 0;
}
@media (max-width: 760px) {
  .detail-tabs,
  .detail-panel {
    border-radius: 14px;
  }
  .detail-panel {
    padding: 14px;
  }
}
</style>
