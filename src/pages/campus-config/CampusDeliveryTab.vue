<script setup lang="ts">
import { ref, watch } from "vue";
import { api } from "../../api";
import type { CampusConfigBundle } from "../../types";
import { notify } from "../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../utils/money";

const props = defineProps<{
  bundle: CampusConfigBundle;
  canEditDelivery: boolean;
  canManageCampus: boolean;
  receiptShowLocation: boolean;
  receiptShowQrcode: boolean;
}>();

const emit = defineEmits<{
  saved: [];
}>();

/** 打烊时间 30 分钟档（00:00~23:30）：下拉天然 24 小时制（原生 time 控件显示格式跟浏览器走）。 */
const TIME_OPTIONS = Array.from(
  { length: 48 },
  (_, i) =>
    `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

/* 闭店方式独立状态（道哥 2026-09-22 bug 修复）：不再从 start/end 反推——
   初始 00:00/00:00 相等会被回算成「24 小时营业」，导致「按时间打烊」选不上、
   时间输入框永远不出现。初始化从数据算一次，之后用户选什么就是什么。 */
const closeMode = ref<"always" | "on-time" | "now">("always");
const saving = ref(false);

const deliveryForm = ref({
  instant: 0,
  scheduled: 0,
  threshold: 0,
  closeStart: "00:00",
  closeEnd: "00:00",
  manualClosed: false,
  noManagerTip: "",
  // IKSN20：预约达营销文案 + 商品详情页「配送到寝」说明三段（空=前端默认）
  scheduledGiftText: "",
  deliveryStoryTitle: "",
  deliveryStoryMain: "",
  deliveryStoryDesc: "",
  // IKM55A 订单自动出库：开启后 paid 单 N 秒 Cron 自动出库（30s 扫描精度）
  autoOutbound: false,
  autoOutboundDelay: 60,
  // IKRSIZ #108：楼长销售额展示开关（关=配送端工作台不下发销售额）
  managerSalesVisible: true,
  // #110/#91：到店前退款是否退配送费（默认 false=不退）
  refundFeeBeforeArrive: false,
});

watch(closeMode, (mode) => {
  deliveryForm.value.manualClosed = mode === "now";
  if (mode === "always") {
    deliveryForm.value.closeStart = "00:00";
    deliveryForm.value.closeEnd = "00:00";
  }
});

watch(
  () => props.bundle,
  (b) => {
    const campus = b.campus as CampusConfigBundle["campus"] & {
      noManagerTip?: string;
      scheduledGiftText?: string;
      deliveryStoryTitle?: string;
      deliveryStoryMain?: string;
      deliveryStoryDesc?: string;
      autoOutboundEnabled?: boolean;
      autoOutboundDelaySeconds?: number;
      managerSalesVisible?: boolean;
    };
    deliveryForm.value = {
      instant: Number(fenToYuan(campus.deliveryFeeInstant)),
      scheduled: Number(fenToYuan(campus.deliveryFeeScheduled)),
      threshold: Number(fenToYuan(campus.deliveryThreshold)),
      closeStart: campus.closeStart,
      closeEnd: campus.closeEnd,
      manualClosed: campus.manualClosed,
      noManagerTip: campus.noManagerTip ?? "",
      scheduledGiftText: campus.scheduledGiftText ?? "",
      deliveryStoryTitle: campus.deliveryStoryTitle ?? "",
      deliveryStoryMain: campus.deliveryStoryMain ?? "",
      deliveryStoryDesc: campus.deliveryStoryDesc ?? "",
      autoOutbound: campus.autoOutboundEnabled ?? false,
      autoOutboundDelay: campus.autoOutboundDelaySeconds ?? 60,
      managerSalesVisible: campus.managerSalesVisible ?? true,
      // #110/#91：到店前退款退配送费（bundle.campus 已带该字段类型）
      refundFeeBeforeArrive: campus.refundDeliveryFeeBeforeArrive ?? false,
    };
    closeMode.value = campus.manualClosed
      ? "now"
      : campus.closeStart === campus.closeEnd
        ? "always"
        : "on-time";
  },
  { immediate: true },
);

async function saveDelivery() {
  if (!props.canEditDelivery || saving.value) return;
  saving.value = true;
  try {
    const payload = {
      deliveryFeeInstant: yuanToFen(deliveryForm.value.instant),
      deliveryFeeScheduled: yuanToFen(deliveryForm.value.scheduled),
      deliveryThreshold: yuanToFen(deliveryForm.value.threshold),
      closeStart: deliveryForm.value.closeStart,
      closeEnd: deliveryForm.value.closeEnd,
      manualClosed: deliveryForm.value.manualClosed,
      // IKM55A 订单自动出库：双链路 DTO 均收
      autoOutboundEnabled: deliveryForm.value.autoOutbound,
      autoOutboundDelaySeconds: deliveryForm.value.autoOutboundDelay,
      // IKRSIZ #108：楼长销售额展示开关（双链路 DTO 均收）
      managerSalesVisible: deliveryForm.value.managerSalesVisible,
      // IKRSJ2：小票库位打印开关（双链路 DTO 均收）
      receiptShowLocation: props.receiptShowLocation,
      // 小票二维码打印开关（双链路 DTO 均收）
      receiptShowQrcode: props.receiptShowQrcode,
      // #110/#91：到店前退款退配送费（双链路 DTO 均收，照 managerSalesVisible 先例）
      refundDeliveryFeeBeforeArrive: deliveryForm.value.refundFeeBeforeArrive,
      // IKSN20：预约达营销文案 + 商品详情页「配送到寝」说明三段（双链路 DTO 均收）
      scheduledGiftText: deliveryForm.value.scheduledGiftText.trim(),
      deliveryStoryTitle: deliveryForm.value.deliveryStoryTitle.trim(),
      deliveryStoryMain: deliveryForm.value.deliveryStoryMain.trim(),
      deliveryStoryDesc: deliveryForm.value.deliveryStoryDesc.trim(),
    };
    if (props.canManageCampus) {
      // 平台角色可保存任意选中校区（含打烊窗/手动闭店/无楼长提示 IKHMKR）
      await api.updateCampus(props.bundle.campus.id, {
        ...payload,
        noManagerTip: deliveryForm.value.noManagerTip.trim(),
      });
    } else {
      // 校区角色走本校区 delivery-config（无楼长提示一并带，服务端 DTO 均收）
      await api.updateDeliveryConfig({
        ...payload,
        noManagerTip: deliveryForm.value.noManagerTip.trim(),
      } as Parameters<typeof api.updateDeliveryConfig>[0]);
    }
    notify("配送与营业配置已保存");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "保存失败", true);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="cc-panel">
    <ElForm label-position="top" :disabled="!canEditDelivery">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="即时达配送费（元）">
            <ElInputNumber
              v-model="deliveryForm.instant"
              :min="0"
              :precision="2"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="预约达配送费（元）">
            <ElInputNumber
              v-model="deliveryForm.scheduled"
              :min="0"
              :precision="2"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="起送门槛（元）">
            <ElInputNumber
              v-model="deliveryForm.threshold"
              :min="0"
              :precision="2"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="闭店方式">
            <ElSelect v-model="closeMode">
              <ElOption label="24 小时营业" value="always" />
              <ElOption label="按时间打烊" value="on-time" />
              <ElOption label="立即闭店（手动）" value="now" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <template v-if="closeMode === 'on-time'">
          <!-- 原生 time 控件显示格式跟浏览器语言走（英文环境 12 小时制、属性不可控），
             改 30 分钟档下拉：天然 24 小时制，跨浏览器一致 -->
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="打烊开始">
              <ElSelect v-model="deliveryForm.closeStart" filterable>
                <ElOption
                  v-for="t in TIME_OPTIONS"
                  :key="t"
                  :label="t"
                  :value="t"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="8">
            <ElFormItem label="打烊结束">
              <ElSelect v-model="deliveryForm.closeEnd" filterable>
                <ElOption
                  v-for="t in TIME_OPTIONS"
                  :key="t"
                  :label="t"
                  :value="t"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
        </template>
        <ElCol :span="24">
          <ElFormItem label="无楼长提示（下单结算弹窗，空=默认文案）">
            <ElInput
              v-model.trim="deliveryForm.noManagerTip"
              type="textarea"
              :rows="2"
              maxlength="60"
              show-word-limit
              placeholder="默认：本楼栋正在招募楼长，暂时需要您到寝室楼下取货，感谢理解～"
            />
          </ElFormItem>
        </ElCol>
        <!-- IKSN20：预约达营销文案 + 商品详情页「配送到寝」说明三段
             （结算页卡片与商品详情底部，空=小程序端默认文案；
             详情页三段整块可改，不支持送上楼的校区换成自取说明防投诉） -->
        <ElCol :span="24">
          <ElFormItem label="预约达卡片营销文案（空=默认文案）">
            <ElInput
              v-model.trim="deliveryForm.scheduledGiftText"
              maxlength="40"
              show-word-limit
              placeholder="默认：赠送 2 元全品类优惠券"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :span="24">
          <ElFormItem label="商品页配送说明·标题（空=默认文案）">
            <ElInput
              v-model.trim="deliveryForm.deliveryStoryTitle"
              maxlength="20"
              show-word-limit
              placeholder="默认：今晚的快乐很简单"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :span="24">
          <ElFormItem label="商品页配送说明·主句（空=默认文案）">
            <ElInput
              v-model.trim="deliveryForm.deliveryStoryMain"
              maxlength="30"
              show-word-limit
              placeholder="默认：不用换鞋，不用下楼。"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :span="24">
          <ElFormItem label="商品页配送说明·流程说明（空=默认文案）">
            <ElInput
              v-model.trim="deliveryForm.deliveryStoryDesc"
              type="textarea"
              :rows="2"
              maxlength="80"
              show-word-limit
              placeholder="默认：下单后从你所在校区的校园仓出发，经配送员送到楼下，再由楼长送到你的寝室门口。"
            />
          </ElFormItem>
        </ElCol>
        <!-- IKM55A 订单自动出库：开关+延迟秒数，仅即时达/预约达已支付单，
             拣货中（人工介入）不抢跑；退款单天然跳过 -->
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="订单自动出库">
            <ElSwitch
              v-model="deliveryForm.autoOutbound"
              active-text="开启"
              inactive-text="关闭"
            />
          </ElFormItem>
        </ElCol>
        <ElCol v-if="deliveryForm.autoOutbound" :xs="24" :sm="12" :lg="8">
          <ElFormItem label="支付后自动出库（秒）">
            <ElInputNumber
              v-model="deliveryForm.autoOutboundDelay"
              :min="10"
              :max="600"
              :step="10"
              :precision="0"
            />
          </ElFormItem>
        </ElCol>
        <!-- IKRSIZ #108：楼长销售额展示开关（关=配送端工作台不显示销售额） -->
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="楼长销售额展示">
            <ElSwitch
              v-model="deliveryForm.managerSalesVisible"
              active-text="显示"
              inactive-text="隐藏"
            />
          </ElFormItem>
        </ElCol>
        <!-- #110/#91：到店前退款退配送费（默认到店前不退，开启后到店前也退） -->
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="到店前退款退配送费">
            <ElSwitch
              v-model="deliveryForm.refundFeeBeforeArrive"
              active-text="退"
              inactive-text="不退"
            />
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <ElButton
      v-if="canEditDelivery"
      type="primary"
      :loading="saving"
      @click="saveDelivery"
      >保存配送与营业配置</ElButton
    >
  </section>
</template>

<style scoped>
.cc-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.cc-panel :deep(.el-select),
.cc-panel :deep(.el-input-number) {
  width: 100%;
}
@media (max-width: 760px) {
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
}
</style>
