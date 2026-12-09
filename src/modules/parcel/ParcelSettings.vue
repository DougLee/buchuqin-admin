<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan, yuanToFen } from "../../utils/money";
import { canParcel, messageOf, modeName, modes, parcel, sizeName, sizes } from "./api";
import type { Config, Mode, Party, Platform, Settings, Size, Split } from "./api";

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
const splitPercent = ref({ runner: 70, campus: 20, platform: 10 });

const settings = computed(() => config.value?.settings);
const platform = computed(() => config.value?.platform);
const canEditCampus = computed(() => canParcel("PUT", "config"));
const canEditPlatform = computed(() => !!config.value?.platformEditable && canParcel("PUT", "platform"));
const splitTotal = computed(() => Number(((splitPercent.value.runner || 0) + (splitPercent.value.campus || 0) + (splitPercent.value.platform || 0)).toFixed(2)));
const splitValid = computed(() => Math.round(splitTotal.value * 100) === 10000);

const makeCouponPct = (key: "campusCouponBps" | "platformCouponBps", fallback: number) =>
  computed({
    get: () => (platform.value?.[key] != null ? Number((platform.value[key]! / 100).toFixed(2)) : fallback),
    set: (v: number | undefined) => {
      if (!platform.value) return;
      const bps = Math.round(Math.min(100, Math.max(0, Number(v ?? 0))) * 100);
      platform.value[key] = bps;
      platform.value[key === "campusCouponBps" ? "platformCouponBps" : "campusCouponBps"] = 10000 - bps;
    },
  });
const campusCouponPercent = makeCouponPct("campusCouponBps", 70);
const platformCouponPercent = makeCouponPct("platformCouponBps", 30);

const priceYuan = (size: Size, mode: Mode) => {
  const fen = settings.value?.prices?.[size]?.[mode];
  return fen == null ? undefined : Number(fenToYuan(fen));
};
const setPriceYuan = (size: Size, mode: Mode, val: number | undefined) => {
  if (!settings.value) return;
  (settings.value.prices[size] ||= {})[mode] = val == null || Number.isNaN(val) ? undefined : yuanToFen(val);
};

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Config>(props.campus, "config");
    const s: Settings = Object.assign({ open: true, limit: 5, stations: [], prices: {} }, data.settings);
    s.open = s.open !== false;
    s.limit = s.limit ?? 5;
    s.stations ||= [];
    s.prices ||= {};
    for (const size of sizes) {
      const row = (s.prices[size] ||= {});
      for (const mode of modes) if (row[mode] == null) row[mode] = DEFAULT_PRICES[size][mode];
    }
    const p: Platform = Object.assign({ enabled: false, campusCouponBps: 7000, platformCouponBps: 3000 }, data.platform);
    const src = p.defaultSplit || s.stations.map((st) => p.splits?.[st.id]?.small?.downstairs).find((r) => r?.runner?.kind === "bps");
    splitPercent.value =
      src?.runner?.kind === "bps" && src.campus?.kind === "bps" && src.platform?.kind === "bps"
        ? {
            runner: Number(((src.runner.value ?? 7000) / 100).toFixed(2)),
            campus: Number(((src.campus.value ?? 2000) / 100).toFixed(2)),
            platform: Number(((src.platform.value ?? 1000) / 100).toFixed(2)),
          }
        : { runner: 70, campus: 20, platform: 10 };
    config.value = { ...data, settings: s, platform: p };
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    loading.value = false;
  }
}

const addStation = () => settings.value?.stations.push({ id: crypto.randomUUID(), name: "", enabled: true, needName: false, needPhone: false });
const removeStation = (index: number) => settings.value?.stations.splice(index, 1);
const priceRows = sizes.map((size) => ({ size }));

async function save() {
  if (!config.value || saving.value) return;
  if ((section.value === "campus" && !canEditCampus.value) || (section.value === "platform" && !canEditPlatform.value)) return;
  if (section.value === "platform" && !splitValid.value) {
    ElMessage.error(`分成比例合计须为 100%，当前为 ${splitTotal.value}%`);
    return;
  }
  saving.value = true;
  try {
    if (section.value === "campus") {
      const s = config.value.settings;
      await parcel(props.campus, "config", {}, "PUT", {
        settings: {
          ...s,
          open: s.open !== false,
          limit: Math.max(1, Math.round(Number(s.limit ?? 5))),
          stations: s.stations.map((st) => ({ ...st, name: st.name.trim(), payee: (st.payee || "").trim() || st.name.trim() })),
        },
      });
    } else {
      const unified: Record<Party, Split> = {
        runner: { kind: "bps", value: Math.round((splitPercent.value.runner || 0) * 100) },
        station: { kind: "bps", value: 0 },
        campus: { kind: "bps", value: Math.round((splitPercent.value.campus || 0) * 100) },
        platform: { kind: "bps", value: Math.round((splitPercent.value.platform || 0) * 100) },
      };
      await parcel(props.campus, "platform", {}, "PUT", {
        platform: { ...config.value.platform, defaultSplit: unified, splits: {} },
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
  <nav class="parcel-cc-tabs single-line-tabs" aria-label="跑腿配置分区">
    <ElButton text :class="{ active: section === 'campus' }" @click="section = 'campus'">校区营业设置</ElButton>
    <ElButton text :class="{ active: section === 'platform' }" @click="section = 'platform'">平台开关与分成</ElButton>
  </nav>

  <section v-loading="loading" class="cc-panel">
    <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false">
      <template #default><ElButton size="small" style="margin-top: 8px" @click="load">重试</ElButton></template>
    </ElAlert>
    <template v-else-if="config && settings && platform">
      <ElForm v-if="section === 'campus'" label-position="top" :disabled="!canEditCampus || saving" @submit.prevent="save">
        <div class="ps-section">
          <div class="ps-section__head"><h3>基础营业</h3></div>
          <ElRow :gutter="20">
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="跑腿服务营业状态">
                <ElSwitch v-model="settings.open" active-text="营业中" inactive-text="已打烊" />
                <div class="ps-hint">开启即可接单，关闭即打烊。</div>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="12" :lg="8">
              <ElFormItem label="单人同时配送上限（单）">
                <ElInputNumber v-model="settings.limit" :min="1" :max="50" :step="1" :precision="0" style="width: 180px" />
                <div class="ps-hint">默认 5 单；进行中订单达上限后不可继续抢单。</div>
              </ElFormItem>
            </ElCol>
          </ElRow>
        </div>

        <ElDivider />
        <div class="ps-section">
          <div class="ps-section__head">
            <h3>取件站点</h3>
            <ElButton v-if="canEditCampus" size="small" type="primary" plain @click="addStation">添加站点</ElButton>
          </div>
          <ElTable :data="settings.stations" border empty-text="暂未添加取件站点">
            <ElTableColumn label="站点名称" min-width="200">
              <template #default="{ row }"><ElInput v-model.trim="row.name" placeholder="如：东门菜鸟驿站" /></template>
            </ElTableColumn>
            <ElTableColumn label="状态" width="110" align="center">
              <template #default="{ row }"><ElSwitch v-model="row.enabled" /></template>
            </ElTableColumn>
            <ElTableColumn label="取件核验要求" min-width="220">
              <template #default="{ row }">
                <div class="ps-checks"><ElCheckbox v-model="row.needName">需预留姓名</ElCheckbox><ElCheckbox v-model="row.needPhone">需预留手机号</ElCheckbox></div>
              </template>
            </ElTableColumn>
            <ElTableColumn label="操作" width="84" align="center">
              <template #default="{ $index }"><ElButton link type="danger" @click="removeStation($index)">删除</ElButton></template>
            </ElTableColumn>
          </ElTable>
        </div>

        <ElDivider />
        <div class="ps-section">
          <div class="ps-section__head">
            <h3>配送服务费（元）</h3>
            <span class="ps-hint">本校区「楼栋管理」中所有启用楼栋默认开放送楼下与送寝室。</span>
          </div>
          <ElTable :data="priceRows" border>
            <ElTableColumn label="包裹规格" width="120"><template #default="{ row }"><strong>{{ sizeName[row.size as Size] }}</strong></template></ElTableColumn>
            <ElTableColumn v-for="mode in modes" :key="mode" :label="modeName[mode] + '（元）'" min-width="180">
              <template #default="{ row }">
                <ElInputNumber
                  :model-value="priceYuan(row.size as Size, mode)"
                  :min="0"
                  :precision="2"
                  :step="0.5"
                  style="width: 160px"
                  @update:model-value="(v: number | undefined) => setPriceYuan(row.size as Size, mode, v)"
                />
              </template>
            </ElTableColumn>
          </ElTable>
        </div>
        <div class="ps-footer"><ElButton v-if="canEditCampus" type="primary" :loading="saving" @click="save">保存校区配置</ElButton></div>
      </ElForm>

      <ElForm v-else label-position="top" :disabled="!canEditPlatform || saving" @submit.prevent="save">
        <div class="ps-section">
          <div class="ps-section__head"><h3>校区业务开关与优惠补贴</h3></div>
          <ElRow :gutter="20">
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="开放跑腿服务">
                <ElSwitch v-model="platform.enabled" active-text="已开放" inactive-text="已关闭" />
                <div class="ps-hint">关闭后停止新下单，已生效订单继续履约。</div>
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="校方承担优惠（%）">
                <ElInputNumber v-model="campusCouponPercent" :min="0" :max="100" :precision="2" :step="5" style="width: 180px" />
              </ElFormItem>
            </ElCol>
            <ElCol :xs="24" :sm="8">
              <ElFormItem label="平台承担优惠（%）">
                <ElInputNumber v-model="platformCouponPercent" :min="0" :max="100" :precision="2" :step="5" style="width: 180px" />
              </ElFormItem>
            </ElCol>
          </ElRow>
        </div>

        <ElDivider />
        <div class="ps-section">
          <div class="ps-section__head">
            <h3>订单分成比例（%）</h3>
            <ElTag :type="splitValid ? 'success' : 'danger'" effect="light">合计 {{ splitTotal }}%{{ splitValid ? "" : "（须等于 100%）" }}</ElTag>
          </div>
          <p class="ps-hint" style="margin: 0 0 14px">全校区所有站点与规格统一按优惠前服务费比例分成（驿站不参与分成）。</p>
          <ElRow :gutter="20">
            <ElCol :xs="24" :sm="8"><ElFormItem label="跑腿员（%）"><ElInputNumber v-model="splitPercent.runner" :min="0" :max="100" :precision="2" :step="5" style="width: 180px" /></ElFormItem></ElCol>
            <ElCol :xs="24" :sm="8"><ElFormItem label="校方运营（%）"><ElInputNumber v-model="splitPercent.campus" :min="0" :max="100" :precision="2" :step="5" style="width: 180px" /></ElFormItem></ElCol>
            <ElCol :xs="24" :sm="8"><ElFormItem label="平台（%）"><ElInputNumber v-model="splitPercent.platform" :min="0" :max="100" :precision="2" :step="5" style="width: 180px" /></ElFormItem></ElCol>
          </ElRow>
        </div>
        <div class="ps-footer"><ElButton v-if="canEditPlatform" type="primary" :disabled="!splitValid" :loading="saving" @click="save">保存平台配置</ElButton></div>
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
.ps-checks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.ps-hint {
  margin-top: 6px;
  font-size: 12px;
  color: var(--muted, #64748b);
  line-height: 1.5;
}
.ps-footer {
  margin-top: 20px;
}
</style>
