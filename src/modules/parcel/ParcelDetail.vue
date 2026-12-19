<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { parcelPhotoBlob } from "../../api";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import { canParcel, messageOf, modeName, parcel, partyName, sizeName, statusName } from "./api";
import type { ParcelOrder } from "./api";
import ParcelOperation from "./ParcelOperation.vue";

const props = defineProps<{ id: string; campus: string }>();
const emit = defineEmits<{ (e: "close"): void; (e: "changed"): void }>();
const detail = ref<ParcelOrder>();
const error = ref("");
const loading = ref(false);
const imgUrls = ref<Record<string, string>>({});
const fetching = ref<Record<string, boolean>>({});
let active = true;

const eventName: Record<string, string> = {
  created: "提交订单",
  paid: "支付成功",
  accept: "接单",
  pickup: "拍照取件",
  deliver: "提交送达",
  confirm: "确认收货",
  verify: "收货码核验",
  correct: "补正取件资料",
  cancel: "取消订单",
  release: "跑腿员退回大厅",
  "pickup-timeout-release": "取件超时自动退回大厅",
  "buyer-timeout-release": "超时未取件买家强制退回大厅",
  "auto-assign": "大厅超时自动派给专职跑腿员",
  "admin-assign": "管理员指派专职跑腿员",
  "room-downgrade-suggest": "寝室单超时提示切换送到楼下",
  "downgrade-downstairs": "买家切换送到楼下并自动退差额",
  "surcharge-request": "跑腿员发起规格补差价",
  "surcharge-paid": "买家补付规格差价",
  "surcharge-reject": "买家拒绝加价申请",
  "surcharge-cancel": "跑腿员撤回加价申请",
  "pickup-overdue": "取件超时提醒",
  "auto-confirm": "满24小时自动确认收货",
  "admin-confirm": "运营核实收货",
  refund: "办理退款",
  report: "反馈问题",
  resolve: "异常已处理",
  closed: "关闭订单",
  late_payment: "关单后到账已自动退款",
};
const txStatus: Record<string, string> = {
  pending: "待付款",
  paid: "已付款",
  late: "迟到到账",
  expired: "已过期",
  requested: "退款已申请",
  processing: "退款处理中",
  succeeded: "退款成功",
  failed: "退款失败",
  unknown: "退款查询中",
};
const stageName: Record<string, string> = {
  screenshot: "取件短信",
  pickup: "取件",
  delivery: "交付",
  exception: "异常",
};

const photos = computed(() => {
  const d = detail.value;
  const all = new Map<string, string>();
  if (!d) return all;
  const shots = d.pickupScreenshots?.length ? d.pickupScreenshots : d.pickupScreenshot ? [d.pickupScreenshot] : [];
  shots.forEach((id, i) => {
    all.set(id, shots.length > 1 ? `取件短信 #${i + 1}` : "取件短信");
  });
  for (const p of d.pickupPhotos || []) {
    all.set(p.photoId, p.label || (p.kind === "overview" ? "包裹全景图" : "快递面单"));
  }
  if (d.pickupPhoto && !all.has(d.pickupPhoto)) all.set(d.pickupPhoto, "取件");
  if (d.deliveryPhoto) all.set(d.deliveryPhoto, "交付");
  for (const img of d.photos || []) {
    if (!all.has(img.id)) all.set(img.id, stageName[img.stage] || img.stage);
  }
  return all;
});

const loadedPreviewUrls = computed(() =>
  [...photos.value.keys()].map((id) => imgUrls.value[id]).filter((u): u is string => !!u),
);
function previewIndex(id: string) {
  const url = imgUrls.value[id];
  const idx = url ? loadedPreviewUrls.value.indexOf(url) : -1;
  return idx >= 0 ? idx : 0;
}
async function loadAllPhotos() {
  await Promise.all([...photos.value.keys()].map((id) => photo(id)));
}

async function load() {
  error.value = "";
  loading.value = true;
  try {
    detail.value = await parcel<ParcelOrder>(props.campus, "orders/" + encodeURIComponent(props.id));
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

function tradeSummary(tradeId: string) {
  const t = detail.value?.trades?.find((item) => item.id === tradeId);
  return t ? `服务费交易（¥${fenToYuan(t.amount)}）` : "关联支付交易";
}

const fields = computed(() => {
  const o = detail.value;
  if (!o) return [];
  const drop = [o.buildingName || o.buildingId, o.mode === "room" ? [o.floor, o.room].filter(Boolean).join(" / ") : o.point]
    .filter(Boolean)
    .join(" · ");
  return [
    ["订单", o.id],
    ["履约状态", statusName[o.status] || o.status],
    ["异常", o.issueStatus === "open" ? o.issueReason || "待核实" : o.issueStatus === "resolved" ? "已处理" : "—"],
    ["站点", o.stationName || o.stationId],
    ["配送至", drop],
    [
      "配送方式",
      o.packages && o.packages.length > 1
        ? `共 ${o.packages.length} 件 · ${modeName[o.mode]}`
        : `${sizeName[o.size]} · ${modeName[o.mode]}`,
    ],
    ...(o.packages && o.packages.length > 1
      ? [
          [
            "包裹明细",
            o.packages
              .map((p, i) => `#${i + 1} ${sizeName[p.size]}（¥${fenToYuan(p.fee)}）${p.code ? " " + p.code : ""}`)
              .join("；"),
          ] as [string, string],
        ]
      : []),
    ["下单用户", o.buyerName || o.buyerId],
    ["当前接单人", o.runnerName || o.runnerId],
    ["当前保管人", o.custodianName || o.custodianId],
    ...(o.pickupFields?.length
      ? o.pickupFields.map((f) => [f.label, f.value || "—"] as [string, string])
      : [["站点取件码", o.pickupCode]]),
    ...(o.receiptCode ? [["收货码（仅超管可见）", o.receiptCode]] : []),
    ["取件预留", [o.pickupName, o.pickupPhone].filter(Boolean).join(" · ")],
    ["收货联系人", [o.contactName, o.contactPhone].filter(Boolean).join(" · ")],
    ...(o.remark ? [["用户备注", o.remark] as [string, string]] : []),
    ...(o.downgradedFromRoom ? [["配送变更", "由「送到寝室」切换为「送到楼下」（已自动退差额）"] as [string, string]] : []),
    ...(o.surcharge
      ? [
          [
            "规格加价",
            `${o.surcharge.status === "paid" ? "已支付" : o.surcharge.status === "pending" ? "待支付" : o.surcharge.status === "rejected" ? "买家已拒绝" : "已撤回"} · ¥${fenToYuan(o.surcharge.amount || 0)}${o.surcharge.reason ? `（${o.surcharge.reason}）` : ""}`,
          ] as [string, string],
        ]
      : []),
    ["提交时间", fmtDateTime(o.createdAt)],
    ["接单时间", fmtDateTime(o.acceptedAt)],
    ["取件截止", fmtDateTime(o.pickupBy)],
    ["实际取件", fmtDateTime(o.pickedAt)],
    ["提交送达", fmtDateTime(o.deliveredAt)],
    ["基础服务费", "¥" + fenToYuan(o.fee)],
    ...(o.tip > 0 ? [["加急配送费", "¥" + fenToYuan(o.tip) + "（100%归跑腿员）"] as [string, string]] : []),
    ["优惠", "¥" + fenToYuan(o.discount)],
    ["实付金额", "¥" + fenToYuan(Math.max(0, o.fee - o.discount) + (o.tip || 0))],
    ["跑腿报酬", "¥" + fenToYuan(o.reward)],
  ];
});

async function changed() {
  emit("changed");
  await load();
}

onMounted(load);
onBeforeUnmount(() => {
  active = false;
  for (const url of Object.values(imgUrls.value)) URL.revokeObjectURL(url);
});
</script>
<template>
  <ElDialog :model-value="true" title="跑腿订单" width="min(850px, 96vw)" :close-on-click-modal="false" @close="emit('close')">
    <div class="parcel-dialog">
      <p v-if="error" class="parcel-error">{{ error }} <ElButton link @click="load">重试</ElButton></p>
      <p v-else-if="loading" class="parcel-note">正在读取订单…</p>
      <template v-else-if="detail">
        <dl class="parcel-grid">
          <div v-for="[label, value] in fields" :key="label"><dt>{{ label }}</dt><dd>{{ value || "—" }}</dd></div>
        </dl>

        <section v-if="photos.size && canParcel('GET', 'photos/:id')">
          <div class="parcel-proof-head">
            <h3>订单凭证</h3>
            <ElButton
              v-if="photos.size > 1 && loadedPreviewUrls.length < photos.size"
              link
              type="primary"
              size="small"
              @click="loadAllPhotos"
            >
              展开全部（{{ photos.size }} 张）
            </ElButton>
          </div>
          <div class="parcel-proof-grid">
            <div v-for="[photoId, stage] in photos" :key="photoId" class="parcel-proof">
              <ElButton v-if="!imgUrls[photoId]" :loading="fetching[photoId]" @click="photo(photoId)">查看{{ stage }}凭证</ElButton>
              <figure v-else class="parcel-proof-card">
                <ElImage
                  class="parcel-proof-img"
                  :src="imgUrls[photoId]"
                  :alt="stage + '凭证'"
                  :preview-src-list="loadedPreviewUrls"
                  :initial-index="previewIndex(photoId)"
                  preview-teleported
                  hide-on-click-modal
                  fit="contain"
                />
                <figcaption>{{ stage }}（点击放大）</figcaption>
              </figure>
            </div>
          </div>
        </section>

        <section v-if="detail.trades?.length || detail.refunds?.length || detail.finance || detail.postings?.length">
          <h3>订单资金明细</h3>
          <p v-for="t in detail.trades" :key="t.id">
            服务费交易 · ¥{{ fenToYuan(t.amount) }} · {{ txStatus[t.status] || t.status }}
            <template v-if="t.createdAt"> · {{ fmtDateTime(t.createdAt) }}</template>
            <template v-if="t.transactionId && !t.transactionId.startsWith('wx-test-')"> · 微信交易号 {{ t.transactionId }}</template>
          </p>
          <p v-for="r in detail.refunds" :key="r.id">
            退款 ¥{{ fenToYuan(r.amount) }} · {{ txStatus[r.status] || r.status }} · 原交易：{{ tradeSummary(r.tradeId) }}
          </p>
          <p v-if="detail.finance">
            累计退款 ¥{{ fenToYuan(detail.finance.requestedRefund) }} · 校区优惠成本 ¥{{ fenToYuan(detail.finance.campusCost) }} · 平台优惠成本 ¥{{ fenToYuan(detail.finance.platformCost) }}
          </p>
          <p v-if="detail.finance?.review" class="parcel-error">款项待核 · {{ detail.finance.review }}</p>
          <p v-for="p in detail.postings" :key="p.id">
            {{ partyName[p.role] || p.role }} · {{ p.payeeName || p.payee }} · ¥{{ fenToYuan(p.amount) }} · {{ p.reason }}
            <span v-if="p.billId"> · 已入账单</span>
          </p>
        </section>

        <section>
          <h3>操作记录</h3>
          <p v-if="!detail.events?.length" class="parcel-note">暂无操作记录。</p>
          <ol v-else>
            <li v-for="(ev, i) in detail.events" :key="ev.id || i">
              <strong>{{ eventName[ev.kind] || ev.kind }}</strong> · {{ fmtDateTime(ev.createdAt) }} ·
              {{ ev.actorName || (ev.actorId === "system" ? "系统" : ev.actorId) }}
              <br v-if="ev.note" />{{ ev.note }}
            </li>
          </ol>
        </section>

        <ParcelOperation v-if="canParcel('POST', 'orders/:id/action')" :order="detail" :campus="campus" @changed="changed" />
      </template>
    </div>
    <template #footer><ElButton @click="emit('close')">关闭</ElButton></template>
  </ElDialog>
</template>
<style scoped>
h3 { margin-top: 20px; font-size: 15px; }
li { margin-bottom: 9px; overflow-wrap: anywhere; }
.parcel-proof-head { display: flex; align-items: center; justify-content: space-between; margin-top: 20px; }
.parcel-proof-head h3 { margin: 0; }
.parcel-proof-grid { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 10px; }
.parcel-proof { display: inline-flex; }
.parcel-proof-card { margin: 0; padding: 8px; border: 1px solid #e4ece6; border-radius: 10px; background: #fafcfb; text-align: center; }
.parcel-proof-img { width: 180px; height: 180px; display: block; border-radius: 6px; cursor: zoom-in; background: #f2f5f3; }
.parcel-proof-card figcaption { margin-top: 6px; font-size: 12px; color: #5b6d62; }
</style>
