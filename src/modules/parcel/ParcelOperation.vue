<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { sessionUser } from "../../session";
import { ElMessage } from "element-plus";
import ScaledInput from "./ScaledInput.vue";
import {
  canParcel,
  messageOf,
  parcel,
  parties,
  partyName,
  uploadHandoffPhoto,
} from "./api";
import type { ParcelOrder, Page, Runner, Party } from "./api";

const props = defineProps<{ campus: string; order: ParcelOrder }>();
const emit = defineEmits<{ (e: "changed"): void }>();
const labels: Record<string, string> = {
  assign: "指派或转派",
  takeover: "登记本人接管",
  downgrade: "送寝室改楼下",
  confirm: "核实后代确认",
  terminate: "异常终止",
  refund: "核定售后退款",
  respond: "受理异常",
  plan: "记录处置方案",
  resolve: "结束异常处理",
  "handoff-ready": "确认实物已交给接手人",
};
const actions = computed(() => {
  const o = props.order;
  const result: string[] = [];
  if (["waiting", "accepted", "delivering"].includes(o.status))
    result.push("assign");
  if (
    o.runnerId &&
    o.custodianId &&
    ["delivering", "delivered"].includes(o.status)
  )
    result.push("takeover");
  if (o.handoffTo && o.pickedAt && o.custodianId === sessionUser.value?.id)
    result.push("handoff-ready");
  if (o.mode === "room" && ["accepted", "delivering"].includes(o.status))
    result.push("downgrade");
  if (
    o.runnerId &&
    o.custodianId === o.runnerId &&
    ((o.status === "delivered" && o.deliveredAt && o.deliveryPhoto) ||
      (o.status === "delivering" &&
        o.events?.every((e) => e.kind !== "takeover")))
  )
    result.push("confirm");
  if (["waiting", "accepted", "delivering", "delivered"].includes(o.status))
    result.push("terminate");
  if (
    o.status === "completed" ||
    (o.status === "closed" && o.finance?.pendingAllocation != null)
  )
    result.push("refund");
  if (o.issueStatus === "open") {
    if (!o.issueRespondedAt) result.push("respond");
    result.push("plan");
    if (o.finance?.pendingAllocation == null) result.push("resolve");
  }
  return result;
});
const file = ref<File>();
const photoId = ref("");
const action = ref(""),
  saving = ref(false),
  failed = ref(""),
  search = ref(""),
  runners = ref<Runner[]>([]),
  searching = ref(false);
const runnerError = ref("");
let searchSeq = 0;
function newForm() {
  return {
    reason: "",
    place: "",
    reference: "",
    runnerId: "",
    cause: "",
    disposition: "",
    runnerAmount: undefined as number | undefined,
    consumerAgreed: false,
    consumerRequested: false,
    needsHandoff: false,
    allocate: false,
    base: undefined as number | undefined,
    tip: undefined as number | undefined,
    full: false,
    goodwill: false,
    payer: "" as Party | "",
    amount: undefined as number | undefined,
  };
}
const form = reactive(newForm());
const pendingAmount = computed(() => props.order.finance?.pendingAllocation);
const closedAllocation = computed(
  () => props.order.status === "closed" && pendingAmount.value != null,
);
const originalLiability = computed(() => {
  const finance = props.order.finance;
  if (
    props.order.status === "completed" &&
    finance?.pendingAllocation != null &&
    finance.pendingRefundPayer != null &&
    finance.pendingRefundGoodwill != null
  )
    return {
      payer: finance.pendingRefundPayer,
      goodwill: finance.pendingRefundGoodwill,
    };
});
const needsProof = computed(
  () => action.value === "takeover" || action.value === "handoff-ready",
);
function chooseProof(e: Event) {
  photoId.value = "";
  file.value = (e.target as HTMLInputElement).files?.[0];
}
const twoPaid = computed(
  () =>
    new Set(
      props.order.trades?.filter((t) => t.status === "paid").map((t) => t.kind),
    ).size > 1,
);
const picked = computed(
  () =>
    !!props.order.pickedAt ||
    ["delivering", "delivered"].includes(props.order.status),
);
async function loadRunners() {
  const seq = ++searchSeq;
  searching.value = true;
  runnerError.value = "";
  try {
    const data = await parcel<Page<Runner>>(props.campus, "runners", {
      q: search.value.trim(),
      orderId: props.order.id,
    });
    if (seq === searchSeq) runners.value = data.list;
  } catch (e) {
    if (seq === searchSeq) runnerError.value = messageOf(e);
  } finally {
    if (seq === searchSeq) searching.value = false;
  }
}
watch(action, (value) => {
  Object.assign(form, newForm());
  file.value = undefined;
  photoId.value = "";
  failed.value = "";
  runners.value = [];
  search.value = "";
  runnerError.value = "";
  ++searchSeq;
  form.cause =
    props.order.status === "waiting"
      ? "unaccepted"
      : picked.value
        ? ""
        : "before_pickup";
  if (value === "assign") void loadRunners();
  if (value === "refund" && pendingAmount.value != null) {
    form.amount = pendingAmount.value;
    form.allocate = true;
    if (originalLiability.value) Object.assign(form, originalLiability.value);
  }
});
async function submit() {
  if (saving.value || !actions.value.includes(action.value)) return;
  const reason = form.reason.trim();
  const body: Record<string, unknown> = { action: action.value, reason };
  if (!reason) {
    failed.value = "请填写核实依据和处理说明";
    return;
  }
  switch (action.value) {
    case "assign":
      if (!form.runnerId) {
        failed.value = "请选择符合资格的接手人";
        return;
      }
      body.runnerId = form.runnerId;
      break;
    case "takeover":
      body.place = form.place.trim();
      break;
    case "terminate":
      Object.assign(body, {
        cause: form.cause,
        disposition: form.disposition.trim(),
        runnerAmount: form.runnerAmount ?? 0,
      });
      break;
    case "downgrade":
      Object.assign(body, {
        consumerAgreed: form.consumerAgreed,
        consumerRequested: form.consumerRequested,
      });
      break;
    case "plan":
      body.needsHandoff = form.needsHandoff;
      break;
    case "refund": {
      const pending = pendingAmount.value != null;
      const full = !closedAllocation.value && form.full;
      if (!closedAllocation.value) {
        body.full = full;
        const goodwill =
          pending && full
            ? false
            : (originalLiability.value?.goodwill ?? form.goodwill);
        body.goodwill = goodwill;
        if (!full || goodwill) {
          const payer = goodwill
            ? "platform"
            : (originalLiability.value?.payer ?? form.payer);
          if (!payer) {
            failed.value = "请选择退款承担方，或勾选平台关怀退款";
            return;
          }
          body.payer = payer;
          if (pending && !originalLiability.value) body.confirmLiability = true;
        }
      }
      if (full) break;
      const amount = pendingAmount.value ?? form.amount;
      if (amount == null || !Number.isSafeInteger(amount) || amount < 0) {
        failed.value = "请填写应退累计现金金额";
        return;
      }
      body.amount = amount;
      if (pending || (form.allocate && twoPaid.value)) {
        if (
          form.base == null ||
          form.tip == null ||
          form.base < 0 ||
          form.tip < 0 ||
          form.base + form.tip !== amount
        ) {
          failed.value = "两笔原交易的累计退款合计须等于应退累计金额";
          return;
        }
        body.allocations = { base: form.base, tip: form.tip };
      }
      break;
    }
  }
  if (needsProof.value && !file.value && !form.reference.trim()) {
    failed.value = "请上传实物交接照片，或填写可核实的凭据/情况说明";
    return;
  }
  saving.value = true;
  failed.value = "";
  try {
    if (needsProof.value) {
      if (file.value && !photoId.value)
        photoId.value = (
          await uploadHandoffPhoto(props.campus, props.order.id, file.value)
        ).id;
      if (photoId.value) body.photo = photoId.value;
      if (form.reference.trim()) body.reference = form.reference.trim();
    }
    await parcel(
      props.campus,
      "orders/" + encodeURIComponent(props.order.id) + "/action",
      {},
      "POST",
      body,
    );
    ElMessage.success("操作已记录");
    emit("changed");
  } catch (e) {
    failed.value = messageOf(e);
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section v-if="actions.length" class="parcel-block">
    <h3>运营处理</h3>
    <label class="parcel-field"
      >选择操作<select v-model="action" :disabled="saving">
        <option value="">请选择</option>
        <option v-for="key in actions" :key="key" :value="key">
          {{ labels[key] }}
        </option>
      </select></label
    >
    <form v-if="action" @submit.prevent="submit">
      <fieldset :disabled="saving">
        <div v-if="action === 'assign'">
          <div class="parcel-actions">
            <label class="parcel-field"
              >查找接手人<input
                v-model="search"
                placeholder="用户昵称或账号"
                @keydown.enter.prevent="loadRunners"
            /></label>
            <ElButton :loading="searching" @click="loadRunners">查找</ElButton>
          </div>
          <p v-if="runnerError" class="parcel-error">{{ runnerError }}</p>
          <label class="parcel-field"
            >符合资格且有名额的用户<select v-model="form.runnerId" required>
              <option value="">请选择</option>
              <option v-for="u in runners" :key="u.id" :value="u.id">
                {{ u.nickname || u.id }} · {{ u.id }}
              </option>
            </select></label
          >
          <p class="parcel-note">
            接手人确认后生效。已取件的订单还须实际交接包裹。
          </p>
        </div>
        <template v-if="action === 'takeover'">
          <p class="parcel-note">
            请在本人当面接到包裹后登记。需要继续配送时，请指派接手人并确认实物交接。最终配送人须重新送达并拍照。
          </p>
          <label class="parcel-field"
            >实际交接地点<input
              v-model.trim="form.place"
              required
              maxlength="200"
          /></label>
        </template>
        <div v-if="needsProof" class="parcel-grid">
          <label
            v-if="canParcel('POST', 'orders/:id/photos')"
            class="parcel-field"
            >实物交接照片<input
              type="file"
              accept="image/*"
              capture="environment"
              @change="chooseProof"
          /></label>
          <label class="parcel-field"
            >交接凭据编号或情况说明<input
              v-model.trim="form.reference"
              maxlength="240"
              :required="!file"
          /></label>
        </div>
        <div v-if="action === 'terminate'" class="parcel-grid">
          <label class="parcel-field"
            >终止原因归属<select v-model="form.cause" required>
              <option value="">请选择</option>
              <option v-if="order.status === 'waiting'" value="unaccepted">
                未接单
              </option>
              <option
                v-if="!picked && order.status !== 'waiting'"
                value="before_pickup"
              >
                已接单，未取件
              </option>
              <template v-if="picked"
                ><option value="consumer">已取件，消费者原因</option>
                <option value="provider">已取件，履约方原因</option></template
              >
            </select></label
          >
          <label v-if="picked" class="parcel-field"
            >核定代拿报酬（元）<ScaledInput
              required
              v-model="form.runnerAmount"
              label="核定代拿报酬"
          /></label>
          <label class="parcel-field"
            >实物去向或丢损核实结果<input
              v-model.trim="form.disposition"
              :required="picked"
              maxlength="240"
          /></label>
        </div>
        <div v-if="action === 'downgrade'">
          <label class="parcel-field"
            >变更情形<select v-model="form.consumerRequested">
              <option :value="false">履约方无法上楼，按楼下报价核算</option>
              <option :value="true">
                原本可送寝，消费者主动改楼下，维持原价
              </option>
            </select></label
          >
          <label
            ><input type="checkbox" v-model="form.consumerAgreed" required />
            已与双方核实，消费者同意楼下交接</label
          >
        </div>
        <label v-if="action === 'plan'"
          ><input type="checkbox" v-model="form.needsHandoff" />
          已确定需要实物接管</label
        >
        <div v-if="action === 'refund'">
          <p v-if="closedAllocation" class="parcel-note">
            订单已终止，请按终止时核定的金额补录两笔原交易的退款分配。
          </p>
          <p v-else-if="pendingAmount != null" class="parcel-note">
            <template v-if="form.full"
              >将退还全部实付金额，并按服务问题全退重新核算分成和优惠券。</template
            >
            <template v-else-if="originalLiability"
              >请按已核定的退款承担方补录两笔分配。</template
            >
            <template v-else
              >这笔历史退款缺少承担记录，请核实承担方或确认平台关怀后补录两笔分配。</template
            >
          </p>
          <div v-if="!closedAllocation" class="parcel-actions">
            <label
              ><input type="checkbox" v-model="form.full" />
              {{
                pendingAmount != null ? "改为服务问题全额退款" : "全额退款"
              }}</label
            >
            <label v-if="pendingAmount == null || !form.full"
              ><input
                type="checkbox"
                v-model="form.goodwill"
                :disabled="!!originalLiability"
              />
              履约正常，平台承担关怀退款</label
            >
          </div>
          <div class="parcel-grid">
            <label v-if="closedAllocation || !form.full" class="parcel-field"
              >应退累计现金金额（元）<ScaledInput
                label="应退累计金额"
                required
                :disabled="pendingAmount != null"
                v-model="form.amount"
            /></label>
            <label
              v-if="!closedAllocation && !form.goodwill && !form.full"
              class="parcel-field"
              >部分退款承担方<select
                v-model="form.payer"
                required
                :disabled="!!originalLiability"
              >
                <option value="" disabled>请选择承担方</option>
                <option v-for="p in parties" :key="p" :value="p">
                  {{ partyName[p] }}
                </option>
              </select></label
            >
          </div>
          <template
            v-if="
              closedAllocation ||
              (!form.full && (pendingAmount != null || twoPaid))
            "
            ><label v-if="pendingAmount == null"
              ><input type="checkbox" v-model="form.allocate" />
              已核实两笔原交易的退款分配</label
            >
            <div
              v-if="pendingAmount != null || form.allocate"
              class="parcel-grid"
            >
              <label class="parcel-field"
                >原服务费累计退款（元）<ScaledInput
                  required
                  label="原服务费累计退款"
                  v-model="form.base"
              /></label>
              <label class="parcel-field"
                >原加价累计退款（元）<ScaledInput
                  required
                  label="原加价累计退款"
                  v-model="form.tip"
              /></label>
            </div>
            <p v-else class="parcel-note">
              两笔原交易间的分配待核时，记录待核原因，待核定后再发起差额退款。
            </p>
          </template>
          <p class="parcel-note">
            连续退款按最终累计金额核算，系统只追加应退差额。
          </p>
        </div>
        <p v-if="action === 'confirm'" class="parcel-note">
          须核实消费者或授权代收人实际收到包裹，并在下方记录依据。
        </p>
        <label class="parcel-field"
          >核实依据与处理说明<textarea
            required
            v-model.trim="form.reason"
            maxlength="500"
          />
        </label>
        <p v-if="failed" role="alert" class="parcel-error">{{ failed }}</p>
        <div class="parcel-actions">
          <ElButton
            :loading="saving"
            native-type="submit"
            :type="
              ['refund', 'terminate'].includes(action) ? 'danger' : 'primary'
            "
            >确认{{ labels[action] }}</ElButton
          >
        </div>
      </fieldset>
    </form>
  </section>
</template>
<style scoped>
form {
  margin-top: 14px;
}
fieldset > * {
  margin-top: 10px;
}
</style>
