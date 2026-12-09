<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan, yuanToFen } from "../../utils/money";
import {
  canParcel,
  messageOf,
  modeName,
  modes,
  parcel,
  sizeName,
  sizes,
} from "./api";
import type {
  Config,
  Platform,
  Settings,
  Split,
  Mode,
  Party,
  Size,
} from "./api";

const DEFAULT_PRICES: Record<Size, Record<Mode, number>> = {
  small: { downstairs: 200, room: 300 },
  medium: { downstairs: 300, room: 400 },
  large: { downstairs: 500, room: 600 },
};

const props = defineProps<{ campus: string }>();
const config = ref<Config>();
const loading = ref(true);
const saving = ref(false);
const error = ref("");
const section = ref<"campus" | "platform">("campus");

/** 三方统一分成比例（百分数，驿站固定 0%） */
const splitPercent = ref({
  runner: 70,
  campus: 20,
  platform: 10,
});

const settings = computed(() => config.value?.settings);
const platform = computed(() => config.value?.platform);
const canEditCampus = computed(() => canParcel("PUT", "config"));
const canEditPlatform = computed(
  () => !!config.value?.platformEditable && canParcel("PUT", "platform"),
);

const splitTotal = computed(() =>
  Number(
    (
      (splitPercent.value.runner || 0) +
      (splitPercent.value.campus || 0) +
      (splitPercent.value.platform || 0)
    ).toFixed(2),
  ),
);
const splitValid = computed(() => Math.round(splitTotal.value * 100) === 10000);

const campusCouponPercent = computed({
  get: () =>
    platform.value?.campusCouponBps != null
      ? Number((platform.value.campusCouponBps / 100).toFixed(2))
      : 70,
  set: (v: number | undefined) => {
    if (!platform.value) return;
    const clamped = Math.min(100, Math.max(0, Number(v ?? 0)));
    const bps = Math.round(clamped * 100);
    platform.value.campusCouponBps = bps;
    platform.value.platformCouponBps = 10000 - bps;
  },
});

const platformCouponPercent = computed({
  get: () =>
    platform.value?.platformCouponBps != null
      ? Number((platform.value.platformCouponBps / 100).toFixed(2))
      : 30,
  set: (v: number | undefined) => {
    if (!platform.value) return;
    const clamped = Math.min(100, Math.max(0, Number(v ?? 0)));
    const bps = Math.round(clamped * 100);
    platform.value.platformCouponBps = bps;
    platform.value.campusCouponBps = 10000 - bps;
  },
});

function priceYuan(size: Size, mode: Mode): number | undefined {
  const fen = settings.value?.prices?.[size]?.[mode];
  return fen == null ? undefined : Number(fenToYuan(fen));
}

function setPriceYuan(size: Size, mode: Mode, val: number | undefined) {
  if (!settings.value) return;
  const row = (settings.value.prices[size] ||= {});
  row[mode] = val == null || Number.isNaN(val) ? undefined : yuanToFen(val);
}

function readInitialSplit(p: Platform, stations: Settings["stations"]) {
  const source =
    p.defaultSplit ||
    stations
      .map((st) => p.splits?.[st.id]?.small?.downstairs)
      .find((row) => row && row.runner?.kind === "bps");
  if (
    source &&
    source.runner?.kind === "bps" &&
    source.campus?.kind === "bps" &&
    source.platform?.kind === "bps"
  ) {
    const runner = Number(((source.runner.value ?? 7000) / 100).toFixed(2));
    const campus = Number(((source.campus.value ?? 2000) / 100).toFixed(2));
    const plat = Number(((source.platform.value ?? 1000) / 100).toFixed(2));
    // 历史有驿站分成时归入代拿或保持原值展示，便于运营一眼看到合计差额
    splitPercent.value = { runner, campus, platform: plat };
    return;
  }
  splitPercent.value = { runner: 70, campus: 20, platform: 10 };
}

function buildUnifiedSplit(): Record<Party, Split> {
  return {
    runner: {
      kind: "bps",
      value: Math.round((splitPercent.value.runner || 0) * 100),
    },
    station: { kind: "bps", value: 0 },
    campus: {
      kind: "bps",
      value: Math.round((splitPercent.value.campus || 0) * 100),
    },
    platform: {
      kind: "bps",
      value: Math.round((splitPercent.value.platform || 0) * 100),
    },
  };
}

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Config>(props.campus, "config");
    const base: Settings = {
      open: true,
      limit: 5,
      stations: [],
      buildings: [],
      prices: {},
    };
    const s = Object.assign(base, data.settings);
    s.open = s.open !== false;
    s.limit = s.limit ?? 5;
    s.stations ||= [];
    s.prices ||= {};
    for (const size of sizes) {
      const row = (s.prices[size] ||= {});
      for (const mode of modes) {
        if (row[mode] == null) row[mode] = DEFAULT_PRICES[size][mode];
      }
    }
    const p: Platform = {
      enabled: false,
      campusCouponBps: 7000,
      platformCouponBps: 3000,
      splits: {},
    };
    data.settings = s;
    data.platform = Object.assign(p, data.platform);
    data.platform.splits ||= {};
    if (
      data.platform.campusCouponBps == null &&
      data.platform.platformCouponBps == null
    ) {
      data.platform.campusCouponBps = 7000;
      data.platform.platformCouponBps = 3000;
    }
    readInitialSplit(data.platform, s.stations);
    config.value = data;
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    loading.value = false;
  }
}

function addStation() {
  settings.value?.stations.push({
    id: crypto.randomUUID(),
    name: "",
    enabled: true,
    needName: false,
    needPhone: false,
  });
}

function removeStation(index: number) {
  settings.value?.stations.splice(index, 1);
}

const priceRows = sizes.map((size) => ({ size }));

async function save() {
  if (!config.value || saving.value) return;
  const s = config.value.settings;
  const p = config.value.platform;
  if (
    (section.value === "campus" && !canEditCampus.value) ||
    (section.value === "platform" && !canEditPlatform.value)
  ) {
    return;
  }
  if (section.value === "platform" && !splitValid.value) {
    ElMessage.error(`分成比例合计须为 100%，当前为 ${splitTotal.value}%`);
    return;
  }
  saving.value = true;
  try {
    if (section.value === "campus") {
      const payload: Settings = {
        ...s,
        open: s.open !== false,
        limit: Math.max(1, Math.round(Number(s.limit ?? 5))),
        openAt: undefined,
        closeAt: undefined,
        stations: s.stations.map(
          ({ openAt: _o, cutoffAt: _c, closeAt: _e, ...st }) => ({
            ...st,
            name: st.name.trim(),
            payee: (st.payee || "").trim() || st.name.trim(),
          }),
        ),
      };
      await parcel(props.campus, "config", {}, "PUT", { settings: payload });
    } else {
      const unified = buildUnifiedSplit();
      const splits: Platform["splits"] = {};
      for (const st of s.stations) {
        splits[st.id] = {};
        for (const size of sizes) {
          splits[st.id][size] = {};
          for (const mode of modes) {
            splits[st.id][size]![mode] = { ...unified };
          }
        }
      }
      await parcel(props.campus, "platform", {}, "PUT", {
        platform: {
          ...p,
          defaultSplit: unified,
          splits,
        },
      });
    }
    ElMessage.success("已保存");
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="cc-panel parcel-settings">
    <p v-if="loading" class="parcel-empty">正在读取营业配置…</p>
    <div v-else-if="error" class="parcel-error-box">
      <p class="parcel-error">{{ error }}</p>
      <ElButton @click="load">重试</ElButton>
    </div>
    <template v-else-if="config && settings && platform">
      <div class="ps-subtabs">
        <ElRadioGroup v-model="section">
          <ElRadioButton value="campus">校区营业设置</ElRadioButton>
          <ElRadioButton value="platform">平台开关与分成</ElRadioButton>
        </ElRadioGroup>
      </div>

      <!-- 校区营业设置 -->
      <ElForm
        v-if="section === 'campus'"
        label-position="top"
        :disabled="!canEditCampus || saving"
        @submit.prevent="save"
      >
        <div class="ps-section">
          <div class="ps-section__head">
            <h3>营业状态</h3>
          </div>
          <ElFormItem label="跑腿服务营业状态">
            <div class="ps-switch-row">
              <ElSwitch
                v-model="settings.open"
                active-text="营业中"
                inactive-text="已打烊"
              />
              <span class="ps-hint"
                >开启即可接单，关闭即打烊；无需设置营业时间。</span
              >
            </div>
          </ElFormItem>
          <ElFormItem label="单人同时配送上限（单）">
            <div class="ps-switch-row">
              <ElInputNumber
                v-model="settings.limit"
                :min="1"
                :max="50"
                :step="1"
                :precision="0"
              />
              <span class="ps-hint"
                >默认 5 单；跑腿员同时进行中的订单达到上限后不可继续抢单，完成一单后可继续接单。</span
              >
            </div>
          </ElFormItem>
        </div>

        <ElDivider />

        <div class="ps-section">
          <div class="ps-section__head">
            <h3>取件站点</h3>
            <ElButton
              v-if="canEditCampus"
              size="small"
              type="primary"
              plain
              @click="addStation"
              >添加站点</ElButton
            >
          </div>
          <ElTable
            :data="settings.stations"
            border
            empty-text="暂未添加取件站点，请点击右上角「添加站点」"
          >
            <ElTableColumn label="站点名称" min-width="200">
              <template #default="{ row }">
                <ElInput
                  v-model.trim="row.name"
                  placeholder="如：东门菜鸟驿站"
                />
              </template>
            </ElTableColumn>
            <ElTableColumn label="状态" width="110" align="center">
              <template #default="{ row }">
                <ElSwitch v-model="row.enabled" />
              </template>
            </ElTableColumn>
            <ElTableColumn label="取件核验要求" min-width="220">
              <template #default="{ row }">
                <div class="ps-checks">
                  <ElCheckbox v-model="row.needName">需预留姓名</ElCheckbox>
                  <ElCheckbox v-model="row.needPhone">需预留手机号</ElCheckbox>
                </div>
              </template>
            </ElTableColumn>
            <ElTableColumn label="操作" width="84" align="center">
              <template #default="{ $index }">
                <ElButton link type="danger" @click="removeStation($index)"
                  >删除</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <ElDivider />

        <div class="ps-section">
          <div class="ps-section__head">
            <h3>配送服务费（元）</h3>
            <span class="ps-hint"
              >已预填参考价格（可随时调整）；本校区「楼栋管理」中所有启用楼栋默认开放送楼下与送寝室。</span
            >
          </div>
          <ElTable :data="priceRows" border>
            <ElTableColumn label="包裹规格" width="120">
              <template #default="{ row }">
                <span class="ps-bname">{{ sizeName[row.size as Size] }}</span>
              </template>
            </ElTableColumn>
            <ElTableColumn
              v-for="mode in modes"
              :key="mode"
              :label="modeName[mode] + '（元）'"
              min-width="160"
            >
              <template #default="{ row }">
                <ElInputNumber
                  :model-value="priceYuan(row.size as Size, mode)"
                  :min="0"
                  :precision="2"
                  :step="0.5"
                  placeholder="请输入金额"
                  @update:model-value="
                    (v: number | undefined) =>
                      setPriceYuan(row.size as Size, mode, v)
                  "
                />
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <div class="ps-footer">
          <ElButton
            v-if="canEditCampus"
            type="primary"
            :loading="saving"
            @click="save"
            >保存校区配置</ElButton
          >
        </div>
      </ElForm>

      <!-- 平台开关与分成 -->
      <ElForm
        v-else
        label-position="top"
        :disabled="!canEditPlatform || saving"
        @submit.prevent="save"
      >
        <div class="ps-section">
          <div class="ps-section__head">
            <h3>校区业务开关</h3>
          </div>
          <ElFormItem label="开放跑腿服务">
            <div class="ps-switch-row">
              <ElSwitch
                v-model="platform.enabled"
                active-text="已开放"
                inactive-text="已关闭"
              />
              <span class="ps-hint"
                >关闭后停止新下单，已生效订单仍继续履约；首次开放前请先保存左侧「校区营业设置」（取件站点与服务费）。</span
              >
            </div>
          </ElFormItem>
          <ElRow :gutter="16">
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="校方承担优惠（%）">
                <ElInputNumber
                  v-model="campusCouponPercent"
                  :min="0"
                  :max="100"
                  :precision="2"
                  :step="5"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="平台承担优惠（%）">
                <ElInputNumber
                  v-model="platformCouponPercent"
                  :min="0"
                  :max="100"
                  :precision="2"
                  :step="5"
                />
              </ElFormItem>
            </ElCol>
          </ElRow>
        </div>

        <ElDivider />

        <div class="ps-section">
          <div class="ps-section__head">
            <h3>订单分成比例（%）</h3>
            <span :class="['ps-total', { 'ps-total--err': !splitValid }]">
              合计：{{ splitTotal }}%{{
                splitValid ? "" : "（须等于 100%）"
              }}
            </span>
          </div>
          <p class="ps-hint" style="margin: 0 0 14px">
            全校区所有站点与规格统一按优惠前服务费比例分成（驿站不参与分成），后续新增站点自动沿用。
          </p>
          <ElRow :gutter="16">
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="跑腿员（%）">
                <ElInputNumber
                  v-model="splitPercent.runner"
                  :min="0"
                  :max="100"
                  :precision="2"
                  :step="5"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="校方运营（%）">
                <ElInputNumber
                  v-model="splitPercent.campus"
                  :min="0"
                  :max="100"
                  :precision="2"
                  :step="5"
                />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="平台（%）">
                <ElInputNumber
                  v-model="splitPercent.platform"
                  :min="0"
                  :max="100"
                  :precision="2"
                  :step="5"
                />
              </ElFormItem>
            </ElCol>
          </ElRow>
        </div>

        <div class="ps-footer">
          <ElButton
            v-if="canEditPlatform"
            type="primary"
            :disabled="!splitValid"
            :loading="saving"
            @click="save"
            >保存平台配置</ElButton
          >
        </div>
      </ElForm>
    </template>
  </section>
</template>

<style scoped>
.cc-panel {
  background: #fff;
  border: 1px solid var(--line, #dce6df);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.cc-panel :deep(.el-select),
.cc-panel :deep(.el-input-number) {
  width: 100%;
}
.ps-subtabs {
  margin-bottom: 18px;
}
.ps-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.ps-section__head h3 {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  color: var(--text, #1e293b);
}
.ps-switch-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.ps-hint {
  font-size: 12px;
  color: var(--muted, #64748b);
  line-height: 1.5;
}
.ps-checks {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}
.ps-bname {
  font-weight: 600;
  color: var(--text, #1e293b);
}
.ps-total {
  font-size: 13px;
  font-weight: 600;
  color: #07883b;
}
.ps-total--err {
  color: #dc2626;
}
.ps-footer {
  margin-top: 20px;
}
@media (max-width: 760px) {
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
}
</style>
