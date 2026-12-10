<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan, yuanToFen } from "../../utils/money";
import { canParcel, messageOf, modeName, modes, parcel, sizeName, sizes } from "./api";
import type { Config, Mode, PickupField, Settings, Size, Station } from "./api";

const DEFAULT_PRICES: Record<Size, Record<Mode, number>> = {
  small: { downstairs: 200, room: 300 },
  medium: { downstairs: 300, room: 400 },
  large: { downstairs: 500, room: 600 },
};
const defaultFields = (): PickupField[] => [{ key: "pickupCode", label: "取件码", required: true }];

const props = defineProps<{ campus: string }>();
const config = ref<Config>();
const loading = ref(true);
const saving = ref(false);
const error = ref("");

const settings = computed(() => config.value?.settings);
const canEditCampus = computed(() => canParcel("PUT", "config"));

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
    s.stations = (s.stations || []).map((st) => ({
      ...st,
      fields: Array.isArray(st.fields) && st.fields.length ? st.fields.map((f) => ({ ...f })) : defaultFields(),
    }));
    s.prices ||= {};
    for (const size of sizes) {
      const row = (s.prices[size] ||= {});
      for (const mode of modes) if (row[mode] == null) row[mode] = DEFAULT_PRICES[size][mode];
    }
    config.value = { ...data, settings: s };
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    loading.value = false;
  }
}

const addStation = () => settings.value?.stations.push({ id: crypto.randomUUID(), name: "", enabled: true, fields: defaultFields() });
const removeStation = (index: number) => settings.value?.stations.splice(index, 1);
const asStation = (row: unknown) => row as Station;
function addField(st: Station) {
  (st.fields ||= []).push({ key: "f_" + Math.random().toString(36).slice(2, 8), label: "", required: false });
}
function removeField(st: Station, index: number) {
  if (!st.fields || st.fields.length <= 1) {
    ElMessage.warning("每个取件点至少保留 1 项取件凭证字段");
    return;
  }
  st.fields.splice(index, 1);
}
const priceRows = sizes.map((size) => ({ size }));

async function save() {
  if (!config.value || saving.value || !canEditCampus.value) return;
  const s = config.value.settings;
  for (const st of s.stations) {
    if (!st.name.trim()) { ElMessage.error("请填写所有取件站点名称"); return; }
    const validFields = (st.fields || []).filter((f) => f.label.trim());
    if (!validFields.length) { ElMessage.error(`站点「${st.name}」至少需要 1 个有效取件凭证字段`); return; }
  }
  saving.value = true;
  try {
    await parcel(props.campus, "config", {}, "PUT", {
      settings: {
        ...s,
        open: s.open !== false,
        limit: Math.max(1, Math.round(Number(s.limit ?? 5))),
        stations: s.stations.map((st) => ({
          ...st,
          name: st.name.trim(),
          payee: (st.payee || "").trim() || st.name.trim(),
          fields: (st.fields || [])
            .map((f, idx) => ({
              key: (f.key || "").trim() || `f_${idx + 1}`,
              label: f.label.trim(),
              required: f.required !== false,
            }))
            .filter((f) => !!f.label),
        })),
      },
    });
    ElMessage.success("校区配置已保存");
    await load();
  } catch (e) {
    ElMessage.error(messageOf(e));
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>
<template>
  <section v-loading="loading" class="cc-panel">
    <ElAlert v-if="error" :title="error" type="error" show-icon :closable="false">
      <template #default><ElButton size="small" style="margin-top: 8px" @click="load">重试</ElButton></template>
    </ElAlert>
    <ElForm v-else-if="config && settings" label-position="top" :disabled="!canEditCampus || saving" @submit.prevent="save">
      <div class="ps-section">
        <div class="ps-section__head">
          <h3>基础营业</h3>
          <span class="ps-hint">校区开通开关与分成比例请前往「组织管理 → 校区管理」配置。</span>
        </div>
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
          <div>
            <h3>取件站点与凭证字段</h3>
            <span class="ps-hint">不同取件点可自定义下单时需要填写的凭证项（如驿站填「取件码」，零食店填「订单号」「商品备注」）。</span>
          </div>
          <ElButton v-if="canEditCampus" size="small" type="primary" plain @click="addStation">添加站点</ElButton>
        </div>
        <ElTable :data="settings.stations" border empty-text="暂未添加取件站点">
          <ElTableColumn label="站点名称" min-width="190">
            <template #default="{ row }"><ElInput v-model.trim="asStation(row).name" placeholder="如：菜鸟驿站 / 零食店" /></template>
          </ElTableColumn>
          <ElTableColumn label="状态" width="90" align="center">
            <template #default="{ row }"><ElSwitch v-model="asStation(row).enabled" /></template>
          </ElTableColumn>
          <ElTableColumn label="取件凭证字段（可自定义增删与是否必填）" min-width="340">
            <template #default="{ row }">
              <div class="ps-fields">
                <div v-for="(f, fi) in asStation(row).fields" :key="f.key || fi" class="ps-field-row">
                  <ElInput v-model.trim="f.label" size="small" placeholder="如：取件码 / 订单号" style="width: 160px" />
                  <ElCheckbox v-model="f.required">必填</ElCheckbox>
                  <ElButton v-if="(asStation(row).fields?.length || 0) > 1" link type="danger" size="small" @click="removeField(asStation(row), fi)">移除</ElButton>
                </div>
                <ElButton v-if="canEditCampus" link type="primary" size="small" @click="addField(asStation(row))">+ 添加字段</ElButton>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="操作" width="80" align="center">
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
  align-items: flex-start;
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
.ps-fields {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}
.ps-field-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.ps-hint {
  margin-top: 4px;
  font-size: 12px;
  color: var(--muted, #64748b);
  line-height: 1.5;
}
.ps-footer {
  margin-top: 20px;
}
</style>
