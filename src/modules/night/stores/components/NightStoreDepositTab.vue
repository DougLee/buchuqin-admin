<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { api } from "../../../../api";
import { hasPerm } from "../../../../session";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { NightDepositRefundView, NightDepositTxnRow } from "../../../../types";
import { fmtDateTime } from "../../../../utils/datetime";
import { notify } from "../../../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../../../utils/money";
import { depositTxnView } from "../../night-shared";

const props = defineProps<{
  storeId: string;
  depositBalance: number;
  loading: boolean;
  refreshTick: number;
}>();

const emit = defineEmits<{
  refresh: [];
  "open-refund": [];
}>();

/* ---------- 押金流水 ---------- */
const depositTxns = ref<NightDepositTxnRow[]>([]);
const depositTxnPage = ref(1);
const depositTxnPageSize = ref(20);
const depositTxnTotal = ref(0);
const depositTxnKind = ref("");
const depositTxnBusy = ref(false);
let depositTxnGeneration = 0;

async function loadDepositTxns() {
  if (!hasPerm("GET /admin/night/stores/:id/deposit-txns")) return;
  const generation = ++depositTxnGeneration;
  depositTxnBusy.value = true;
  try {
    const result = await api.nightDepositTransactions(
      props.storeId,
      { page: depositTxnPage.value, pageSize: depositTxnPageSize.value },
      depositTxnKind.value || undefined,
    );
    if (generation !== depositTxnGeneration) return;
    depositTxns.value = result.items;
    depositTxnTotal.value = result.total;
  } catch (error) {
    if (generation === depositTxnGeneration)
      notify(error instanceof Error ? error.message : "押金流水加载失败", "error");
  } finally {
    if (generation === depositTxnGeneration) depositTxnBusy.value = false;
  }
}

/* ---------- 退押记录 ---------- */
const depositRefunds = ref<NightDepositRefundView[]>([]);
const depositRefundPage = ref(1);
const depositRefundPageSize = ref(10);
const depositRefundTotal = ref(0);
const refundHistoryBusy = ref(false);

async function loadDepositRefunds() {
  if (!hasPerm("GET /admin/night/stores/:id/deposit-refunds")) return;
  refundHistoryBusy.value = true;
  try {
    const result = await api.nightDepositRefunds(props.storeId, {
      page: depositRefundPage.value,
      pageSize: depositRefundPageSize.value,
    });
    depositRefunds.value = result.items;
    depositRefundTotal.value = result.total;
  } catch (error) {
    notify(error instanceof Error ? error.message : "退押记录加载失败", "error");
  } finally {
    refundHistoryBusy.value = false;
  }
}

async function checkDepositRefund(value: unknown) {
  const row = value as NightDepositRefundView;
  if (refundHistoryBusy.value) return;
  refundHistoryBusy.value = true;
  try {
    if (row.pending) await api.nightDepositRefundSync(props.storeId, row.requestId);
    else if (row.failed) {
      await ElMessageBox.confirm(
        "沿用原申请，仅重试失败的分配款项。确认已核对渠道结果？",
        "重试退押",
        { type: "warning" },
      );
      await api.nightRefundDeposit(props.storeId, row.requestId, row.requested);
    }
    emit("refresh");
    await Promise.all([loadDepositTxns(), loadDepositRefunds()]);
  } catch (error) {
    if (error instanceof Error) notify(error.message, "error");
  } finally {
    refundHistoryBusy.value = false;
  }
}

/* ---------- 判责扣除 ---------- */
const deductOpen = ref(false);
const deductForm = reactive({ amount: 0, reason: "" });
const deductSaving = ref(false);

function openDeduct() {
  deductForm.amount = 0;
  deductForm.reason = "";
  deductOpen.value = true;
}

async function submitDeduct() {
  const amount = yuanToFen(deductForm.amount);
  if (!(amount >= 1)) return notify("扣除金额必须大于 0", "error");
  if (amount > props.depositBalance)
    return notify("扣除金额超过押金余额（不得扣到负数）", "error");
  if (!deductForm.reason.trim()) return notify("请填写判责事由", "error");
  try {
    await ElMessageBox.confirm(
      `判责扣除 ¥${fenToYuan(amount)} 将即时减少押金余额（押金=进货额度），并写入流水留痕。确认扣除？`,
      "押金判责扣除",
      {
        type: "warning",
        confirmButtonText: "确认扣除",
        cancelButtonText: "取消",
      },
    );
  } catch {
    return;
  }
  deductSaving.value = true;
  try {
    await api.nightDeductDeposit(props.storeId, amount, deductForm.reason.trim());
    notify("押金已扣除");
    deductOpen.value = false;
    emit("refresh");
  } catch (e) {
    notify(e instanceof Error ? e.message : "扣除失败", "error");
  } finally {
    deductSaving.value = false;
  }
}

/* ---------- IKY6QE 追加：押金补录（线下收款补录/运营赠送） ---------- */
const addOpen = ref(false);
const addForm = reactive({ amount: 0, reason: "" });
const addSaving = ref(false);

function openAdd() {
  addForm.amount = 0;
  addForm.reason = "";
  addOpen.value = true;
}

async function submitAdd() {
  const amount = yuanToFen(addForm.amount);
  if (!(amount >= 1)) return notify("补录金额必须大于 0", "error");
  if (!addForm.reason.trim()) return notify("请填写补录原因（留痕）", "error");
  try {
    await ElMessageBox.confirm(
      `补录押金 ¥${fenToYuan(amount)} 将即时增加押金余额（押金=进货额度），并写入流水留痕。确认补录？`,
      "押金补录",
      { type: "info", confirmButtonText: "确认补录", cancelButtonText: "取消" },
    );
  } catch {
    return;
  }
  addSaving.value = true;
  try {
    await api.nightAddDeposit(props.storeId, amount, addForm.reason.trim());
    notify("押金已补录");
    addOpen.value = false;
    emit("refresh");
  } catch (e) {
    notify(e instanceof Error ? e.message : "补录失败", "error");
  } finally {
    addSaving.value = false;
  }
}

watch([depositTxnPage, depositTxnPageSize], () => {
  void loadDepositTxns();
});
watch(depositTxnKind, () => {
  depositTxnPage.value = 1;
  void loadDepositTxns();
});
watch([depositRefundPage, depositRefundPageSize], () => {
  void loadDepositRefunds();
});
watch(
  () => props.refreshTick,
  () => {
    void loadDepositTxns();
    void loadDepositRefunds();
  },
);

onMounted(() => {
  void loadDepositTxns();
  void loadDepositRefunds();
});
</script>

<template>
  <section class="detail-panel">
    <div class="deposit-head">
      <div class="deposit-balance">
        <span class="deposit-label">押金余额</span>
        <span class="deposit-amount">¥{{ fenToYuan(depositBalance) }}</span>
        <span class="muted"
          >历史库存货值、在途及待审核事项占用额度；退押处理中预留额度。</span
        >
      </div>
      <div class="deposit-ops">
        <ElButton :loading="loading" @click="emit('refresh')">刷新账务</ElButton>
        <ElButton
          v-if="hasPerm('POST /admin/night/stores/:id/deposit/deduct')"
          type="danger"
          plain
          @click="openDeduct"
          >判责扣除</ElButton
        >
        <ElButton
          v-if="hasPerm('POST /admin/night/stores/:id/deposit/add')"
          type="success"
          plain
          @click="openAdd"
          >补录押金</ElButton
        >
        <ElButton
          v-if="hasPerm('POST /admin/night/stores/:id/deposit/refund')"
          type="warning"
          plain
          @click="emit('open-refund')"
          >押金退还</ElButton
        >
      </div>
    </div>
    <ElSelect
      v-model="depositTxnKind"
      placeholder="全部押金类型"
      clearable
      style="width: 200px; margin-bottom: 16px"
      ><ElOption label="缴纳" value="deposit" /><ElOption
        label="判责扣除"
        value="deduct" /><ElOption label="确认退还" value="refund"
    /></ElSelect>
    <ElTable
      :data="depositTxns"
      v-loading="depositTxnBusy"
      row-key="id"
      empty-text="暂无押金流水（楼长在小程序端按 500 元档缴纳）"
    >
      <ElTableColumn label="类型" width="120">
        <template #default="{ row }">
          <ElTag
            :type="depositTxnView(row.type).minus ? 'danger' : 'success'"
            size="small"
            >{{ depositTxnView(row.type).text }}</ElTag
          >
        </template>
      </ElTableColumn>
      <ElTableColumn label="金额" width="120">
        <template #default="{ row }">
          <span
            :class="
              depositTxnView(row.type).minus ? 'amount-minus' : 'amount-plus'
            "
          >
            {{ depositTxnView(row.type).minus ? "−" : "+" }}¥{{
              fenToYuan(row.amount)
            }}
          </span>
        </template>
      </ElTableColumn>
      <ElTableColumn label="支付/退款单号" min-width="200">
        <template #default="{ row }">{{ row.payOrderNo || "—" }}</template>
      </ElTableColumn>
      <ElTableColumn label="事由/备注" min-width="200" prop="remark" />
      <ElTableColumn label="时间" min-width="150">
        <template #default="{ row }">{{ fmtDateTime(row.createdAt) }}</template>
      </ElTableColumn>
    </ElTable>
    <AdminPagination
      v-model:page="depositTxnPage"
      v-model:page-size="depositTxnPageSize"
      :total="depositTxnTotal"
    />
    <p class="form-hint">
      押金余额 = 累计缴纳 − 判责扣除 − 已确认退还；处理中申请单列如下。
    </p>
    <template v-if="hasPerm('GET /admin/night/stores/:id/deposit-refunds')">
      <h3>退押申请</h3>
      <ElTable
        :data="depositRefunds"
        v-loading="refundHistoryBusy"
        row-key="requestId"
        empty-text="暂无退押申请"
      >
        <ElTableColumn label="申请时间" min-width="160"
          ><template #default="{ row }">{{
            fmtDateTime(row.createdAt)
          }}</template></ElTableColumn
        >
        <ElTableColumn
          prop="requestId"
          label="申请编号"
          min-width="240"
          show-overflow-tooltip
        />
        <ElTableColumn label="申请金额" min-width="110"
          ><template #default="{ row }"
            >¥{{ fenToYuan(row.requested) }}</template
          ></ElTableColumn
        >
        <ElTableColumn label="已确认退还" min-width="120"
          ><template #default="{ row }"
            >¥{{ fenToYuan(row.refunded) }}</template
          ></ElTableColumn
        >
        <ElTableColumn label="处理中" min-width="110"
          ><template #default="{ row }"
            >¥{{ fenToYuan(row.pending) }}</template
          ></ElTableColumn
        >
        <ElTableColumn label="失败待处理" min-width="120"
          ><template #default="{ row }"
            >¥{{ fenToYuan(row.failed) }}</template
          ></ElTableColumn
        >
        <ElTableColumn label="操作" min-width="120" fixed="right"
          ><template #default="{ row }"
            ><ElButton
              v-if="
                (row.pending || row.failed) &&
                hasPerm('POST /admin/night/stores/:id/deposit/refunds/:requestId/sync')
              "
              link
              type="primary"
              :disabled="refundHistoryBusy"
              @click="checkDepositRefund(row)"
              >{{ row.pending ? "核对原申请" : "重试失败款项" }}</ElButton
            ><span v-else class="muted">已完成</span></template
          ></ElTableColumn
        >
      </ElTable>
      <AdminPagination
        v-model:page="depositRefundPage"
        v-model:page-size="depositRefundPageSize"
        :total="depositRefundTotal"
      />
    </template>

    <!-- 判责扣除 -->
    <ElDialog
      v-model="deductOpen"
      title="押金判责扣除"
      width="min(480px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <p class="form-hint">
        当前押金余额 ¥{{ fenToYuan(depositBalance) }}（不得扣到负数）
      </p>
      <ElForm label-position="top">
        <ElFormItem label="扣除金额（元）">
          <ElInputNumber
            v-model="deductForm.amount"
            :min="0.01"
            :precision="2"
          />
        </ElFormItem>
        <ElFormItem label="判责事由（留痕）">
          <ElInput
            v-model="deductForm.reason"
            maxlength="200"
            show-word-limit
            placeholder="如：缺货判责 / 客诉赔付分摊"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton @click="deductOpen = false">取消</ElButton>
        <ElButton type="danger" :loading="deductSaving" @click="submitDeduct"
          >确认扣除</ElButton
        >
      </template>
    </ElDialog>

    <!-- IKY6QE 追加：押金补录 -->
    <ElDialog
      v-model="addOpen"
      title="押金补录"
      width="min(480px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <p class="form-hint">
        当前押金余额 ¥{{ fenToYuan(depositBalance) }}（补录后即时增加进货额度）
      </p>
      <ElForm label-position="top">
        <ElFormItem label="补录金额（元）">
          <ElInputNumber v-model="addForm.amount" :min="0.01" :precision="2" />
        </ElFormItem>
        <ElFormItem label="补录原因（留痕）">
          <ElInput
            v-model="addForm.reason"
            maxlength="200"
            show-word-limit
            placeholder="如：线下收款补录 / 运营赠送额度"
          />
        </ElFormItem>
      </ElForm>
      <template #footer>
        <ElButton @click="addOpen = false">取消</ElButton>
        <ElButton type="primary" :loading="addSaving" @click="submitAdd"
          >确认补录</ElButton
        >
      </template>
    </ElDialog>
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
.muted {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.deposit-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.deposit-balance {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.deposit-label {
  color: var(--muted);
  font-size: 13px;
}
.deposit-amount {
  font-size: 26px;
  font-weight: 700;
  color: #07883b;
}
.deposit-ops {
  display: flex;
  gap: 10px;
}
.amount-plus {
  color: #07883b;
  font-variant-numeric: tabular-nums;
}
.amount-minus {
  color: #d03050;
  font-variant-numeric: tabular-nums;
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
