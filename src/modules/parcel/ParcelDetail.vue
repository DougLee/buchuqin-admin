<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { parcelPhotoBlob } from "../../api";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import {
  canParcel,
  messageOf,
  modeName,
  parcel,
  partyName,
  sizeName,
  statusName,
} from "./api";
import type { ParcelOrder, Party } from "./api";
import ParcelOperation from "./ParcelOperation.vue";

const props = defineProps<{ id: string; campus: string }>();
const emit = defineEmits<{ (e: "close"): void; (e: "changed"): void }>();
interface Posting {
  id: string;
  role: Party;
  payee: string;
  payeeName?: string;
  amount: number;
  reason: string;
  billId?: string;
}
interface Detail extends ParcelOrder {
  pickupScreenshot?: string;
  photos?: { id: string; stage: string }[];
  refunds?: Refund[];
  postings?: Posting[];
}
interface Refund {
  id: string;
  tradeId: string;
  amount: number;
  status: string;
  gatewayStatus?: string | null;
  merchantRefundNo?: string | null;
}
const retryReason = ref<Record<string, string>>({});
const retrying = ref("");
const detail = ref<Detail>();
const error = ref(""),
  loading = ref(false);
const imgUrls = ref<Record<string, string>>({}),
  fetching = ref<Record<string, boolean>>({});
let active = true;
const eventName: Record<string, string> = {
  created: "提交订单",
  paid: "支付成功",
  pay: "支付成功",
  effective: "订单生效",
  accept: "接单",
  accepted: "接单",
  pickup: "拍照取件",
  picked: "已取件",
  deliver: "提交送达",
  delivery: "交付",
  delivered: "提交送达",
  confirm: "确认收货",
  verify: "收货码核验",
  correct: "补正取件资料",
  cancel: "取消订单",
  tip: "自愿加价",
  "tip-reminder": "加价提醒",
  "pickup-overdue": "取件超时提醒",
  "receipt-reminder": "收货提醒",
  complete: "订单完成",
  issue: "报告异常",
  takeover: "实物接管",
  terminate: "运营终止",
  resolve: "异常处理",
  assign: "邀请接手",
  downgrade: "调整交付方式",
  refund: "核定退款",
  "refund-allocation-pending": "退款等待分笔核定",
  "retry-refund": "重办已关闭退款",
  respond: "受理异常",
  plan: "记录处置方案",
  report: "反馈问题",
  "handoff-ready": "实物交接确认",
  "handoff-accept": "接受转派",
  "admin-confirm": "运营核实收货",
  "handoff-proof": "交接依据",
  "escalation-response": "首次响应超时，已升级",
  "escalation-plan": "处置方案超时，已升级",
  "escalation-handoff": "实物接管超时，已升级",
  closed: "关闭订单",
  tip_paid: "加价到账",
  late_payment: "关单后到账",
  finance_adjustment: "财务调账",
};
function tradeSummary(tradeId: string) {
  const t = detail.value?.trades?.find((item) => item.id === tradeId);
  if (!t) return "关联支付交易";
  const label = t.kind === "tip" ? "加价交易" : "服务费交易";
  return `${label}（¥${fenToYuan(t.amount)}）`;
}
const transactionStatus: Record<string, string> = {
  pending: "待付款",
  paid: "已付款",
  late: "迟到到账",
  expired: "已过期",
  requested: "待退款",
  processing: "退款处理中",
  succeeded: "退款成功",
  failed: "待查退款结果",
  closed: "已关闭",
};
const stageName: Record<string, string> = {
  exception: "异常",
  pickup: "取件",
  delivery: "交付",
  deliver: "交付",
  screenshot: "取件短信",
  issue: "异常",
  handoff: "实物交接",
  "admin-handoff": "运营实物交接",
};
const photos = computed(() => {
  const d = detail.value;
  const all = new Map<string, string>();
  if (!d) return all;
  if (d.pickupScreenshot) all.set(d.pickupScreenshot, "取件短信");
  if (d.pickupPhoto) all.set(d.pickupPhoto, "取件");
  if (d.deliveryPhoto) all.set(d.deliveryPhoto, "交付");
  for (const img of d.photos || [])
    all.set(img.id, stageName[img.stage] || img.stage);
  return all;
});
async function load() {
  error.value = "";
  loading.value = true;
  try {
    detail.value = await parcel<Detail>(
      props.campus,
      "orders/" + encodeURIComponent(props.id),
    );
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    loading.value = false;
  }
}
async function photo(id: string) {
  if (fetching.value[id] || imgUrls.value[id]) return;
  fetching.value[id] = true;
  try {
    const blob = await parcelPhotoBlob(id, props.campus);
    if (active) imgUrls.value[id] = URL.createObjectURL(blob);
  } catch (e) {
    if (active) ElMessage.error(messageOf(e));
  } finally {
    fetching.value[id] = false;
  }
}
const fields = computed(() => {
  const o = detail.value;
  if (!o) return [];
  return [
    ["订单", o.id],
    ["履约状态", statusName[o.status]],
    [
      "异常",
      o.issueStatus === "open"
        ? o.issueReason || "待核实"
        : o.issueStatus === "resolved"
          ? "已处理"
          : "—",
    ],
    ["站点", o.stationName || o.stationId],
    [
      "配送至",
      [
        o.buildingName || o.buildingId,
        o.mode === "room"
          ? [o.floor, o.room].filter(Boolean).join(" / ")
          : o.point,
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    ["配送方式", sizeName[o.size] + " · " + modeName[o.mode]],
    ["下单用户", o.buyerName || o.buyerId],
    ["当前接单人", o.runnerName || o.runnerId],
    ["当前保管人", o.custodianName || o.custodianId],
    ["待接手人", o.handoffToName || o.handoffTo],
    ["站点取件码", o.pickupCode],
    ...(o.receiptCode ? [["收货码（仅超管可见）", o.receiptCode]] : []),
    ["取件预留", [o.pickupName, o.pickupPhone].filter(Boolean).join(" · ")],
    ["收货联系人", [o.contactName, o.contactPhone].filter(Boolean).join(" · ")],
    ["提交时间", fmtDateTime(o.createdAt)],
    ["接单时间", fmtDateTime(o.acceptedAt)],
    ["取件截止", fmtDateTime(o.pickupBy)],
    ["实际取件", fmtDateTime(o.pickedAt)],
    ["提交送达", fmtDateTime(o.deliveredAt)],
    ...(o.issueAt
      ? [
          ["异常提交", fmtDateTime(o.issueAt)],
          ["首次响应", fmtDateTime(o.issueRespondedAt)],
          ["确定处置方案", fmtDateTime(o.issuePlanAt)],
        ]
      : []),
    ["服务费", "¥" + fenToYuan(o.fee)],
    ["优惠", "¥" + fenToYuan(o.discount)],
    ["有效加价", "¥" + fenToYuan(o.tip)],
    ["跑腿总报酬（含加价）", "¥" + fenToYuan(o.reward + o.tip)],
  ];
});
async function changed() {
  emit("changed");
  await load();
}
async function retryRefund(line: Refund) {
  const reason = retryReason.value[line.id]?.trim();
  if (!reason || retrying.value) return;
  retrying.value = line.id;
  try {
    await parcel(
      props.campus,
      "orders/" + encodeURIComponent(props.id) + "/action",
      {},
      "POST",
      {
        action: "retry-refund",
        lineId: line.id,
        expectedRefundNo: line.merchantRefundNo || line.id,
        reason,
      },
    );
    delete retryReason.value[line.id];
    ElMessage.success("已登记退款重办");
    await changed();
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    retrying.value = "";
  }
}
onMounted(load);
onBeforeUnmount(() => {
  active = false;
  for (const url of Object.values(imgUrls.value)) URL.revokeObjectURL(url);
});
</script>
<template>
  <ElDialog
    :model-value="true"
    title="跑腿订单"
    width="min(850px, 96vw)"
    :close-on-click-modal="false"
    @close="emit('close')"
  >
    <div class="parcel-dialog">
      <p v-if="error" class="parcel-error">
        {{ error }} <ElButton link @click="load">重试</ElButton>
      </p>
      <p v-else-if="loading" class="parcel-note">正在读取订单…</p>
      <template v-else-if="detail">
        <dl class="parcel-grid">
          <div v-for="[label, value] in fields" :key="label">
            <dt>{{ label }}</dt>
            <dd>{{ value || "—" }}</dd>
          </div>
        </dl>
        <section v-if="photos.size && canParcel('GET', 'photos/:id')">
          <h3>订单凭证</h3>
          <div v-for="[id, stage] in photos" :key="id" class="parcel-proof">
            <ElButton
              v-if="!imgUrls[id]"
              :loading="fetching[id]"
              @click="photo(id)"
              >查看{{ stage }}凭证</ElButton
            >
            <figure v-else>
              <img :src="imgUrls[id]" :alt="stage + '凭证'" />
              <figcaption>{{ stage }}</figcaption>
            </figure>
          </div>
        </section>
        <section
          v-if="
            detail.trades?.length ||
            detail.refunds?.length ||
            detail.finance ||
            detail.postings?.length
          "
        >
          <h3>订单资金明细</h3>
          <p v-for="t in detail.trades" :key="t.id">
            {{ t.kind === "tip" ? "加价交易" : "服务费交易" }} · ¥{{
              fenToYuan(t.amount)
            }}
            · {{ transactionStatus[t.status] || t.status
            }}<template v-if="t.createdAt">
              · {{ fmtDateTime(t.createdAt) }}</template
            ><template v-if="t.transactionId && !t.transactionId.startsWith('wx-test-')">
              · 微信交易号 {{ t.transactionId }}</template
            >
          </p>
          <div v-for="r in detail.refunds" :key="r.id">
            退款 ¥{{ fenToYuan(r.amount) }} ·
            {{
              r.gatewayStatus === "CLOSED"
                ? "微信已关闭退款"
                : transactionStatus[r.status] || r.status
            }}
            · 原交易：{{ tradeSummary(r.tradeId) }}
            <form
              v-if="
                r.status === 'failed' &&
                (!r.gatewayStatus || r.gatewayStatus === 'CLOSED') &&
                canParcel('POST', 'orders/:id/action')
              "
              class="parcel-actions"
              @submit.prevent="retryRefund(r)"
            >
              <label
                >重办依据
                <input
                  v-model.trim="retryReason[r.id]"
                  required
                  maxlength="500"
              /></label>
              <ElButton
                native-type="submit"
                :loading="retrying === r.id"
                :disabled="!!retrying || !retryReason[r.id]"
                >核对微信结果并重办</ElButton
              >
            </form>
          </div>
          <p v-if="detail.finance">
            核定累计退款 ¥{{ fenToYuan(detail.finance.requestedRefund) }} ·
            校区优惠成本 ¥{{ fenToYuan(detail.finance.campusCost) }} ·
            平台优惠成本 ¥{{ fenToYuan(detail.finance.platformCost) }}
          </p>
          <p v-if="detail.finance?.review" class="parcel-error">
            款项待核 · {{ detail.finance.review }}
          </p>
          <p v-if="detail.finance?.pendingIndependentIssue && detail.issueStatus === 'open'" class="parcel-note">
            此单另有履约异常，完成退款分配后仍需处理。
          </p>
          <p v-for="p in detail.postings" :key="p.id">
            {{ partyName[p.role] || p.role }} ·
            {{ p.payeeName || p.payee }} · ¥{{ fenToYuan(p.amount) }} ·
            {{ p.reason }} <span v-if="p.billId">· 已入账单</span>
          </p>
        </section>
        <section>
          <h3>操作记录</h3>
          <p v-if="!detail.events?.length" class="parcel-note">
            暂无操作记录。
          </p>
          <ol>
            <li v-for="(ev, i) in detail.events" :key="ev.id || i">
              <strong>{{ eventName[ev.kind] || ev.kind }}</strong> ·
              {{ fmtDateTime(ev.createdAt) }} ·
              {{ ev.actorName || (ev.actorId === "system" ? "系统" : ev.actorId)
              }}<br />{{ ev.note }}
            </li>
          </ol>
        </section>
        <ParcelOperation
          v-if="canParcel('POST', 'orders/:id/action')"
          :order="detail"
          :campus="campus"
          @changed="changed"
        />
      </template>
    </div>
    <template #footer
      ><ElButton @click="emit('close')">关闭</ElButton></template
    >
  </ElDialog>
</template>
<style scoped>
h3 {
  margin-top: 20px;
  font-size: 15px;
}
li {
  margin-bottom: 9px;
  overflow-wrap: anywhere;
}
.parcel-proof {
  display: inline-block;
  margin: 4px;
}
figure {
  margin: 0;
}
img {
  max-width: 100%;
  max-height: 320px;
  object-fit: contain;
}
</style>
