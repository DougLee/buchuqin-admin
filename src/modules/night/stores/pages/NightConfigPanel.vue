<script setup lang="ts">
import { onMounted, reactive, ref, watch } from "vue";
import NightLoadError from '../../NightLoadError.vue';
import { ElMessage, ElMessageBox } from "element-plus";
import { api } from "../../../../api";
import { effectiveCampusId, hasPerm } from "../../../../session";
import { NIGHT_TIME_OPTIONS } from "../../night-shared";
import { fenToYuan, yuanToFen } from "../../../../utils/money";

/**
 * 校区夜宵配置面板（IKSW1F，道哥 2026-11-05：独立 Tab 内嵌形态）：
 * 夜宵开关 + 场次时间 + 待支付/接单超时 + 夜间配送费。
 * 互斥缓冲：夜宵开始早于校区闭店开始 → 后端 400 提示 confirm=true 强警告，
 * 前端识别后弹二次确认再带 confirm 重试。
 * Tab 激活即挂载本组件 → onMounted 自动加载当前校区配置。
 */
const loading = ref(false);
const saving = ref(false);
const loaded = ref(false);
const loadError = ref('');
const loadedCampus = ref('');
let generation = 0;
const form = reactive({
  nightEnabled: false,
  start: "22:00",
  end: "02:00",
  payTimeout: 15,
  acceptTimeout: 60,
  /** 元；null = 回落白天口径 */
  deliveryFeeMode: "custom" as "custom" | "default" | "free",
  deliveryFee: 2,
  deliveryThreshold: 0,
  /** IKWLHZ 楼长押金档位（元，默认 500）；缴纳按此档递增 */
  depositTier: 500,
});

function notify(message: string, type: "success" | "error" = "success") {
  ElMessage({ message, type, showClose: true });
}

async function load() {
  const current = ++generation;
  const campus = effectiveCampusId.value;
  loaded.value = false;
  loadedCampus.value = '';
  loadError.value = '';
  if (!effectiveCampusId.value || !hasPerm("GET /admin/night/config")) return;
  loading.value = true;
  try {
    const cfg = await api.nightConfig();
    if (current !== generation || campus !== effectiveCampusId.value) return;
    form.nightEnabled = cfg.nightEnabled;
    form.start = cfg.nightStartAt ?? "22:00";
    form.end = cfg.nightEndAt ?? "02:00";
    form.payTimeout = cfg.nightPayTimeout ?? 15;
    form.acceptTimeout = cfg.nightAcceptTimeout ?? 60;
    form.deliveryThreshold = Number(fenToYuan(cfg.nightDeliveryThreshold ?? 0));
    if (cfg.nightDeliveryFee === null || cfg.nightDeliveryFee === undefined) {
      form.deliveryFeeMode = "default";
    } else if (cfg.nightDeliveryFee === 0) {
      form.deliveryFeeMode = "free";
    } else {
      form.deliveryFeeMode = "custom";
      form.deliveryFee = Number(fenToYuan(cfg.nightDeliveryFee));
    }
    form.depositTier = Number(fenToYuan(cfg.nightDeposit ?? 50000));
    loadedCampus.value = campus;
    loaded.value = true;
  } catch (e) {
    if (current === generation) loadError.value = e instanceof Error ? e.message : '配置加载失败';
  } finally {
    if (current === generation) loading.value = false;
  }
}
onMounted(load);
watch(effectiveCampusId, load);

async function save(confirm = false, targetCampus = effectiveCampusId.value) {
  if (!targetCampus || targetCampus !== effectiveCampusId.value || loadedCampus.value !== targetCampus || !loaded.value || (saving.value && !confirm)) return;
  if (form.nightEnabled && form.start === form.end) {
    notify("夜宵开始与结束时刻不能相同", "error");
    return;
  }
  const threshold = yuanToFen(form.deliveryThreshold);
  if (form.deliveryThreshold == null || !Number.isInteger(threshold) || threshold < 0 || threshold > 2147483647) {
    notify("请输入有效的夜宵起送价", "error");
    return;
  }
  saving.value = true;
  try {
    await api.saveNightConfig({
      campusId: targetCampus,
      nightEnabled: form.nightEnabled,
      nightStartAt: form.start,
      nightEndAt: form.end,
      nightPayTimeout: form.payTimeout,
      nightAcceptTimeout: form.acceptTimeout,
      nightDeliveryThreshold: threshold,
      nightDeliveryFee:
        form.deliveryFeeMode === "custom"
          ? yuanToFen(form.deliveryFee)
          : form.deliveryFeeMode === "free"
            ? 0
            : null,
      nightDeposit: yuanToFen(form.depositTier),
      ...(confirm ? { confirm: true } : {}),
    });
    if (targetCampus === effectiveCampusId.value) notify("夜宵店设置已保存");
  } catch (e) {
    const message = e instanceof Error ? e.message : "保存失败";
    if (!confirm && message.includes("confirm=true")) {
      // 互斥缓冲强警告（PRD V1.5 A02）：夜宵开始早于校区闭店时刻 → 二次确认
      try {
        await ElMessageBox.confirm(
          message.replace("，请先确认打烊安排或传 confirm=true 强制保存", ""),
          "与校区闭店时间冲突",
          {
            type: "warning",
            confirmButtonText: "仍要保存（留痕）",
            cancelButtonText: "回去检查",
          },
        );
        if (targetCampus === effectiveCampusId.value) await save(true, targetCampus);
      } catch {
        /* 用户取消，停留面板 */
      }
    } else {
      notify(message, "error");
    }
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <div class="night-config-panel">
    <NightLoadError :message="loadError" :loading="loading" @retry="load" />
    <p v-if="!effectiveCampusId" class="config-hint">请先在顶部选择校区。</p>
    <p
      v-else-if="!hasPerm('GET /admin/night/config')"
      class="config-hint"
    >
      当前账号无夜宵配置权限（需授权「夜宵经营」相关节点）。
    </p>
    <ElForm v-else label-position="top" :disabled="loading || !loaded || !!loadError">
      <p class="form-hint">本校区已开通夜宵服务。开通状态由组织管理员在校区管理中维护。</p>
      <template v-if="form.nightEnabled">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="场次开始（HH:mm）">
              <ElSelect v-model="form.start" filterable>
                <ElOption v-for="t in NIGHT_TIME_OPTIONS" :key="t" :label="t" :value="t" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="场次结束（HH:mm，跨零点属前一营业日）">
              <ElSelect v-model="form.end" filterable>
                <ElOption v-for="t in NIGHT_TIME_OPTIONS" :key="t" :label="t" :value="t" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="待支付超时（分钟，超时自动关单）">
              <ElInputNumber v-model="form.payTimeout" :min="1" :max="120" :precision="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="接单超时（分钟，一期仅记录不自动关单）">
              <ElInputNumber v-model="form.acceptTimeout" :min="1" :max="240" :precision="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="夜间配送费">
              <ElSelect v-model="form.deliveryFeeMode">
                <ElOption label="自定义金额" value="custom" />
                <ElOption label="回落白天即时送口径" value="default" />
                <ElOption label="免费（0 元）" value="free" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol v-if="form.deliveryFeeMode === 'custom'" :xs="24" :sm="12">
            <ElFormItem label="夜间配送费（元）">
              <ElInputNumber v-model="form.deliveryFee" :min="0.01" :max="50" :precision="2" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="新建楼栋默认夜宵起送价（元）">
              <ElInputNumber v-model="form.deliveryThreshold" :min="0" :max="21474836.47" :precision="2" :step="1" />
              <span class="form-hint">0 元表示无门槛。新建楼栋采用此金额，楼长可在本楼夜宵店单独调整。</span>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <!-- IKWLHZ 楼长押金档位（默认 500 元）：缴纳按此档递增，余额低于一档自动闭店 -->
            <ElFormItem label="楼长押金档位（元）">
              <ElInputNumber
                v-model="form.depositTier"
                :min="100"
                :max="50000"
                :precision="0"
                :step="100"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
        <p class="config-hint">
          若夜宵开始时刻早于校区闭店开始时刻，保存时会出现强警告——确认后放行并留审计痕。
        </p>
      </template>
        <ElButton
          v-if="hasPerm('PUT /admin/night/config')"
          type="primary"
          :loading="saving"
          @click="save(false)"
          >保存夜宵店设置</ElButton
        >
    </ElForm>
  </div>
</template>
<style scoped>
.night-config-panel {
  max-width: 720px;
}
.config-hint {
  margin: 0 0 8px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.el-select,
.el-input-number {
  width: 100%;
}
</style>
