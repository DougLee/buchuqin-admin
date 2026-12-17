<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref, watch } from "vue";
import { api } from "../api";
import {
  effectiveCampusId,
  hasPerm,
  hasPlatformPerm,
  nightEnabled,
  switchableCampuses,
} from "../session";
import type { CampusConfigBundle } from "../types";
import { notify } from "../utils/feedback";
import CampusDeliveryTab from "./campus-config/CampusDeliveryTab.vue";
import CampusNoticesTab from "./campus-config/CampusNoticesTab.vue";
import CampusProfileTab from "./campus-config/CampusProfileTab.vue";
import CampusSalaryTab from "./campus-config/CampusSalaryTab.vue";
import CampusSlotsTab from "./campus-config/CampusSlotsTab.vue";

const PrinterPage = defineAsyncComponent(
  () => import("../modules/settings/printers/pages/PrinterPage.vue"),
);
const NightConfigPanel = defineAsyncComponent(
  () => import("../modules/night/stores/pages/NightConfigPanel.vue"),
);
const HomeBannerPage = defineAsyncComponent(
  () => import("../modules/marketing/banners/pages/HomeBannerPage.vue"),
);
const PayAdPage = defineAsyncComponent(
  () => import("../modules/marketing/banners/pages/PayAdPage.vue"),
);
const WheelPage = defineAsyncComponent(
  () => import("../modules/marketing/wheel/pages/WheelPage.vue"),
);

/**
 * 校区配置聚合页（IKHM1O 道哥 2026-09-21 定版全收）：
 * 顶部校区选择器（平台角色）+ Tab 分区，把原散在 6 处的校区维度配置收进一菜单。
 * - 参数类 Tab（档案/配送营业/楼长结算/送达时段/公告）走聚合接口，支持 ?campus=
 * - 内容类 Tab（群码/打印机/Banner/抽奖）组合各业务模块的独立页面——多校区授权
 *   账号经页内选择器切换（IKJA7Y：?campus= 授权集内即可写，顶栏切换器已移除）
 * - Tab 与写入操作按当前有效接口权限过滤，跨校区写入另校验该操作的平台授权。
 */
const isPlatform = computed(() => hasPlatformPerm("GET /admin/campus-config"));
const canManageCampus = computed(() =>
  hasPlatformPerm("PATCH /admin/campuses/:id"),
);
/** IKJA7Y：所选校区在授权集内（或平台角色）即可写 */
const campusWritable = computed(
  () =>
    isPlatform.value ||
    switchableCampuses.value.includes(bundle.value?.campus.id ?? ""),
);
const canEditProfile = computed(() => hasPerm("PATCH /admin/campuses/:id"));
const canEditDelivery = computed(
  () =>
    canManageCampus.value ||
    (campusWritable.value && hasPerm("PATCH /admin/delivery-config")),
);
function canWrite(pattern: string) {
  return hasPerm(pattern) && (campusWritable.value || hasPlatformPerm(pattern));
}

const TABS = computed(() => {
  const list: Array<{ key: string; label: string }> = [
    { key: "profile", label: "基础档案" },
    { key: "delivery", label: "配送与营业" },
    { key: "salary", label: "楼长结算" },
    ...(nightEnabled.value && hasPerm("GET /admin/night/config")
      ? [{ key: "night-config", label: "夜宵店设置" }]
      : []),
    { key: "slots", label: "送达时段" },
    { key: "notices", label: "公告" },
  ];
  // IKQXSD 统一（道哥 2026-10-27）：进群入口全部切校区售后福利群码，
  // 微信群码（楼栋群/校级大群）已无前端消费方——Tab 隐藏（数据/页面保留）
  if (hasPerm("GET /admin/printers"))
    list.push({ key: "printers", label: "打印机" });
  if (hasPerm("GET /admin/banners"))
    list.push(
      { key: "banners", label: "Banner" },
      { key: "pay-ads", label: "支付广告位" },
    );
  if (hasPerm("GET /admin/wheel"))
    list.push({ key: "wheel", label: "抽奖转盘" });
  return list;
});

const activeTab = ref("profile");
const selectedCampus = effectiveCampusId;
const bundle = ref<CampusConfigBundle | null>(null);
const loading = ref(false);

const receiptShowLocation = ref(true);
const receiptShowQrcode = ref(true);

watch(bundle, (b) => {
  if (!b) return;
  receiptShowLocation.value =
    (b.campus as { receiptShowLocation?: boolean }).receiptShowLocation ?? true;
  receiptShowQrcode.value =
    (b.campus as { receiptShowQrcode?: boolean }).receiptShowQrcode ?? true;
});

watch(nightEnabled, (enabled) => {
  if (!enabled && activeTab.value === "night-config") {
    activeTab.value = "profile";
  }
});

let loadSequence = 0;
async function load() {
  const sequence = ++loadSequence;
  if (!selectedCampus.value) {
    bundle.value = null;
    loading.value = false;
    return;
  }
  loading.value = true;
  bundle.value = null;
  try {
    const result = await api.campusConfig(selectedCampus.value || undefined);
    if (sequence !== loadSequence) return;
    bundle.value = result;
  } catch (error) {
    if (sequence === loadSequence)
      notify(error instanceof Error ? error.message : "加载失败", true);
  } finally {
    if (sequence === loadSequence) loading.value = false;
  }
}

onMounted(load);
watch(selectedCampus, () => {
  activeTab.value = "profile";
  void load();
});

/** IKRSJ2：小票库位打印开关即时保存（打印机 Tab，无独立保存按钮）。
 *  双链路同 saveDelivery——平台/组织角色走 updateCampus 全量 DTO（全字段
 *  可选），校区角色走本校区 delivery-config；失败回显旧值。 */
async function saveReceiptLocation(value: boolean | string | number) {
  const next = value === true;
  const prev = receiptShowLocation.value;
  receiptShowLocation.value = next;
  try {
    if (canManageCampus.value && bundle.value) {
      await api.updateCampus(bundle.value.campus.id, {
        receiptShowLocation: next,
      });
    } else {
      await api.updateDeliveryConfig({
        receiptShowLocation: next,
      } as Parameters<typeof api.updateDeliveryConfig>[0]);
    }
    notify(next ? "库位已开启打印" : "库位已关闭打印");
  } catch (error) {
    receiptShowLocation.value = prev;
    notify(error instanceof Error ? error.message : "保存失败", true);
  }
}

/** 小票二维码打印开关即时保存（打印机 Tab），逻辑同 saveReceiptLocation */
async function saveReceiptQrcode(value: boolean | string | number) {
  const next = value === true;
  const prev = receiptShowQrcode.value;
  receiptShowQrcode.value = next;
  try {
    if (canManageCampus.value && bundle.value) {
      await api.updateCampus(bundle.value.campus.id, {
        receiptShowQrcode: next,
      });
    } else {
      await api.updateDeliveryConfig({
        receiptShowQrcode: next,
      } as Parameters<typeof api.updateDeliveryConfig>[0]);
    }
    notify(next ? "二维码已开启打印" : "二维码已关闭打印");
  } catch (error) {
    receiptShowQrcode.value = prev;
    notify(error instanceof Error ? error.message : "保存失败", true);
  }
}
</script>

<template>
  <div class="workspace">
    <div class="page-head">
      <div>
        <p class="eyebrow">CAMPUS SETTINGS</p>
        <h1>校区配置</h1>
        <p>档案、配送营业、结算、时段、公告与营销内容——一个校区的全部配置。</p>
      </div>
    </div>
    <nav class="cc-tabs single-line-tabs" aria-label="配置分区">
      <ElButton
        v-for="t in TABS"
        :key="t.key"
        text
        :class="{ active: activeTab === t.key }"
        @click="activeTab = t.key"
      >
        {{ t.label }}
      </ElButton>
    </nav>

    <p v-if="!selectedCampus" class="form-hint">请先在顶部选择校区</p>
    <p v-else-if="loading" class="form-hint">加载中…</p>

    <!-- 基础档案 -->
    <CampusProfileTab
      v-else-if="activeTab === 'profile' && bundle"
      :bundle="bundle"
      :can-edit-profile="canEditProfile"
      @saved="load"
    />

    <!-- 配送与营业 -->
    <CampusDeliveryTab
      v-else-if="activeTab === 'delivery' && bundle"
      :bundle="bundle"
      :can-edit-delivery="canEditDelivery"
      :can-manage-campus="canManageCampus"
      :receipt-show-location="receiptShowLocation"
      :receipt-show-qrcode="receiptShowQrcode"
      @saved="load"
    />

    <!-- 楼长结算 -->
    <CampusSalaryTab
      v-else-if="activeTab === 'salary' && bundle"
      :bundle="bundle"
      :can-edit-profile="canEditProfile"
      @saved="load"
    />

    <!-- 送达时段 -->
    <CampusSlotsTab
      v-else-if="activeTab === 'slots' && bundle"
      :bundle="bundle"
      :can-create="canWrite('POST /admin/delivery-slots')"
      :can-update="canWrite('PATCH /admin/delivery-slots/:id')"
      :can-delete="canWrite('DELETE /admin/delivery-slots/:id')"
      @saved="load"
    />

    <!-- 夜宵店设置 -->
    <section v-else-if="activeTab === 'night-config'" class="cc-panel">
      <NightConfigPanel />
    </section>

    <!-- 公告 -->
    <CampusNoticesTab
      v-else-if="activeTab === 'notices' && bundle"
      :bundle="bundle"
      :can-create="canWrite('POST /admin/notices')"
      :can-update="canWrite('PATCH /admin/notices/:id')"
      :can-delete="canWrite('DELETE /admin/notices/:id')"
      @saved="load"
    />

    <!-- 内容类 Tab：组合独立业务模块（按顶部当前校区） -->
    <template v-else-if="activeTab === 'printers'">
      <PrinterPage />
      <!-- IKRSJ2：小票打印开关挪到打印机 Tab（道哥 2026-11-04）——
           即时保存，无独立按钮；布局对齐配送营业 Tab（label 上/开关下两列） -->
      <ElCard
        v-if="canWrite('PATCH /admin/delivery-config') || canManageCampus"
        class="cc-card"
        style="margin-top: 16px"
      >
        <template #header><b>小票打印设置</b></template>
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <div class="receipt-switch__label">小票打印库位</div>
            <ElSwitch
              :model-value="receiptShowLocation"
              active-text="打印"
              inactive-text="不打印"
              @change="saveReceiptLocation($event as boolean | string | number)"
            />
            <div class="muted receipt-switch__tip">
              开=小票显示每件商品的库位（如【库位:A-12】）；关=全联不打库位行。即时生效，下一单起按新设置打印。
            </div>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <div class="receipt-switch__label">小票打印二维码</div>
            <ElSwitch
              :model-value="receiptShowQrcode"
              active-text="打印"
              inactive-text="不打印"
              @change="saveReceiptQrcode($event as boolean | string | number)"
            />
            <div class="muted receipt-switch__tip">
              开=票尾打印二维码（骑手扫码到店/核验订单码源）；关=不打二维码及文案行。即时生效，下一单起按新设置打印。
            </div>
          </ElCol>
        </ElRow>
      </ElCard>
    </template>
    <template v-else-if="activeTab === 'banners'">
      <HomeBannerPage />
    </template>
    <template v-else-if="activeTab === 'pay-ads'">
      <PayAdPage />
    </template>
    <template v-else-if="activeTab === 'wheel'">
      <WheelPage embedded />
    </template>
  </div>
</template>

<style scoped>
.cc-tabs {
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
.cc-tabs button {
  flex: 0 0 auto;
  border-radius: 10px;
  min-height: 40px;
  padding: 8px 16px;
  cursor: pointer;
  font-size: 14px;
}
.cc-tabs button.active {
  background: #07883b;
  border-color: #07883b;
  color: #fff;
}
.cc-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
@media (max-width: 760px) {
  .cc-tabs {
    border-radius: 14px;
  }
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
}
.receipt-switch__label {
  font-weight: 700;
  margin-bottom: 10px;
}
.receipt-switch__tip {
  margin-top: 10px;
  font-size: 12px;
  line-height: 1.6;
}
</style>
