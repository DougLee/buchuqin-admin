<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan, yuanToFen } from "../../utils/money";
import { canParcel, messageOf, modeName, modes, parcel, sizeName, sizes } from "./api";
import type { Config, DedicatedRunner, Mode, PickupField, Settings, Size, Station } from "./api";

const DEFAULT_PRICES: Record<Size, Record<Mode, number>> = {
  small: { downstairs: 200, room: 300 },
  medium: { downstairs: 300, room: 400 },
  large: { downstairs: 500, room: 600 },
};

const PRESET_FIELDS = [
  { key: "pickupCode", defaultLabel: "取件码", desc: "快递驿站/快递柜专用，支持截图 OCR 自动识别" },
  { key: "orderNo", defaultLabel: "订单号", desc: "零食店/外卖单号专用，后续可直接打通白天零食店订单" },
  { key: "pickupNote", defaultLabel: "取货备注", desc: "物品说明、货架号或特殊取货提示" },
] as const;
const PRESET_KEYS = new Set<string>(PRESET_FIELDS.map((p) => p.key));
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
const urgentFeeYuan = computed({
  get: () => Number(fenToYuan(settings.value?.urgentFee ?? 0)),
  set: (val: number | undefined) => {
    if (!settings.value) return;
    settings.value.urgentFee = val == null || Number.isNaN(val) ? 0 : Math.max(0, yuanToFen(val));
  },
});
const buildingLabel = (b: { name: string; gender?: string }) =>
  b.gender === "male" ? `${b.name}（男）` : b.gender === "female" ? `${b.name}（女）` : b.name;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Config>(props.campus, "config");
    const s: Settings = Object.assign(
      {
        open: true,
        acceptMinutes: 60,
        pickupMinutes: 45,
        buyerInterventionMinutes: 30,
        autoAssignMinutes: 0,
        urgentFee: 0,
        dedicatedRunners: [],
        limit: 5,
        stations: [],
        prices: {},
      },
      data.settings,
    );
    s.open = s.open !== false;
    s.acceptMinutes = s.acceptMinutes ?? 60;
    s.pickupMinutes = s.pickupMinutes ?? 45;
    s.buyerInterventionMinutes = s.buyerInterventionMinutes ?? 30;
    s.autoAssignMinutes = s.autoAssignMinutes ?? 0;
    s.urgentFee = s.urgentFee ?? 0;
    s.dedicatedRunners = Array.isArray(s.dedicatedRunners)
      ? s.dedicatedRunners.map((r) => ({
          userId: r.userId || "",
          phone: r.phone || "",
          name: r.name || "",
          gender: r.gender === "male" || r.gender === "female" ? r.gender : "",
          enabled: r.enabled !== false,
          buildingIds: Array.isArray(r.buildingIds) ? [...r.buildingIds] : [],
        }))
      : [];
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
const addDedicatedRunner = () => {
  if (!settings.value) return;
  (settings.value.dedicatedRunners ||= []).push({ userId: "", phone: "", name: "", gender: "", enabled: true, buildingIds: [] });
};
const removeDedicatedRunner = (index: number) => settings.value?.dedicatedRunners?.splice(index, 1);
const asRunner = (row: unknown) => row as DedicatedRunner;
const onRunnerPhoneEdit = (row: DedicatedRunner) => {
  // 手机号改动时清空旧 userId，保存时由后端按新手机号重新解析本校区用户
  row.userId = "";
  row.name = "";
};

/* ---------- 取件凭证字段配置弹窗（语义预设 + 自定义扩展） ---------- */
interface PresetDraft {
  key: string;
  defaultLabel: string;
  desc: string;
  enabled: boolean;
  label: string;
  required: boolean;
}
const fieldDialogOpen = ref(false);
const editingStation = ref<Station | null>(null);
const presetDrafts = ref<PresetDraft[]>([]);
const customDrafts = ref<PickupField[]>([]);

function openFieldDialog(st: Station) {
  editingStation.value = st;
  const current = st.fields?.length ? st.fields : defaultFields();
  const byKey = new Map(current.map((f) => [f.key, f]));
  presetDrafts.value = PRESET_FIELDS.map((p) => {
    const hit = byKey.get(p.key);
    return {
      key: p.key,
      defaultLabel: p.defaultLabel,
      desc: p.desc,
      enabled: !!hit,
      label: hit?.label || p.defaultLabel,
      required: hit ? hit.required !== false : p.key !== "pickupNote",
    };
  });
  customDrafts.value = current.filter((f) => !PRESET_KEYS.has(f.key)).map((f) => ({ ...f }));
  fieldDialogOpen.value = true;
}

function addCustomDraft() {
  customDrafts.value.push({ key: "custom_" + Math.random().toString(36).slice(2, 8), label: "", required: false });
}
function removeCustomDraft(index: number) {
  customDrafts.value.splice(index, 1);
}

function applyFieldDialog() {
  if (!editingStation.value) return;
  const result: PickupField[] = [];
  for (const p of presetDrafts.value) {
    if (!p.enabled) continue;
    result.push({ key: p.key, label: p.label.trim() || p.defaultLabel, required: p.required });
  }
  for (const c of customDrafts.value) {
    if (!c.label.trim()) continue;
    result.push({ key: c.key, label: c.label.trim(), required: c.required });
  }
  if (!result.length) {
    ElMessage.error("请至少启用或填写 1 项取件凭证字段");
    return;
  }
  editingStation.value.fields = result;
  fieldDialogOpen.value = false;
}

function fieldTagType(key: string): "success" | "primary" | "info" {
  if (key === "pickupCode") return "success";
  if (key === "orderNo") return "primary";
  return "info";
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
  const acceptMins = Math.max(5, Math.min(1440, Math.round(Number(s.acceptMinutes ?? 60))));
  const pickupMins = Math.max(5, Math.min(10080, Math.round(Number(s.pickupMinutes ?? 45))));
  const buyerInterventionMins = Math.max(5, Math.min(1440, Math.round(Number(s.buyerInterventionMinutes ?? 30))));
  const autoAssignMins = Math.max(0, Math.min(1440, Math.round(Number(s.autoAssignMinutes ?? 0))));
  if (pickupMins < buyerInterventionMins) {
    ElMessage.error("「接单后取件超时自动退回」时间不能小于「接单未取件用户可介入」时间");
    return;
  }
  if (autoAssignMins > 0 && autoAssignMins >= acceptMins) {
    ElMessage.error("专职自动接单超时时间必须小于「无人接单自动关闭」时间");
    return;
  }
  const runners = (s.dedicatedRunners || [])
    .map((r) => ({
      userId: (r.userId || "").trim(),
      phone: (r.phone || "").trim(),
      name: (r.name || "").trim(),
      gender: r.gender === "male" || r.gender === "female" ? r.gender : "",
      enabled: r.enabled !== false,
      buildingIds: Array.isArray(r.buildingIds) ? r.buildingIds : [],
    }))
    .filter((r) => !!r.userId || !!r.phone);
  for (const r of runners) {
    if (!r.userId && !/^1\d{10}$/.test(r.phone)) {
      ElMessage.error(`专职跑腿员手机号「${r.phone}」格式不正确`);
      return;
    }
  }
  saving.value = true;
  try {
    await parcel(props.campus, "config", {}, "PUT", {
      settings: {
        ...s,
        open: s.open !== false,
        acceptMinutes: acceptMins,
        pickupMinutes: pickupMins,
        buyerInterventionMinutes: buyerInterventionMins,
        autoAssignMinutes: autoAssignMins,
        urgentFee: Math.max(0, Math.min(10000, Math.round(Number(s.urgentFee ?? 0)))),
        dedicatedRunners: runners,
        limit: Math.max(1, Math.round(Number(s.limit ?? 5))),
        stations: s.stations.map((st) => ({
          ...st,
          name: st.name.trim(),
          payee: (st.payee || "").trim() || st.name.trim(),
          fields: (st.fields || [])
            .map((f, idx) => ({
              key: (f.key || "").trim() || `custom_${idx + 1}`,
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

watch(() => props.campus, load, { immediate: true });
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
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="跑腿服务营业状态">
              <ElSwitch v-model="settings.open" active-text="营业中" inactive-text="已打烊" />
              <div class="ps-hint">开启即可接单，关闭即打烊。</div>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="单人同时配送上限（单）">
              <ElInputNumber v-model="settings.limit" :min="1" :max="50" :step="1" :precision="0" style="width: 180px" />
              <div class="ps-hint">默认 5 单；进行中订单达上限后不可继续抢单。</div>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="无人接单自动关闭（分钟）">
              <ElInputNumber v-model="settings.acceptMinutes" :min="5" :max="1440" :step="5" :precision="0" style="width: 180px" />
              <div class="ps-hint">默认 60 分钟；超时无人接单将自动关闭并原路全额退款。</div>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="接单未取件用户可介入（分钟）">
              <ElInputNumber v-model="settings.buyerInterventionMinutes" :min="5" :max="1440" :step="5" :precision="0" style="width: 180px" />
              <div class="ps-hint">默认 30 分钟；接单后超该时长仍未拍照取件，下单人可取消或强制退回大厅。</div>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="接单后取件超时自动退回（分钟）">
              <ElInputNumber v-model="settings.pickupMinutes" :min="5" :max="10080" :step="5" :precision="0" style="width: 180px" />
              <div class="ps-hint">默认 45 分钟；接单后超该时长仍未拍照取件，系统自动退回大厅（须不小于用户可介入时间）。</div>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12" :lg="6">
            <ElFormItem label="加急配送费（元，0 为关闭）">
              <ElInputNumber v-model="urgentFeeYuan" :min="0" :max="100" :step="0.5" :precision="2" style="width: 180px" />
              <div class="ps-hint">每单固定加收，100% 归跑腿员收益，优惠券不抵扣加急费；填 0 时小程序隐藏加急开关。</div>
            </ElFormItem>
          </ElCol>
        </ElRow>
      </div>

      <ElDivider />
      <div class="ps-section">
        <div class="ps-section__head">
          <div>
            <h3>专职跑腿员兜底派单</h3>
            <span class="ps-hint">订单先发到大厅供同学抢单，超过设定时间无人接单时按楼栋性别自动派给启用的专职跑腿员（男栋派男、女栋派女；配置负责楼栋后，该专职仅接这些楼的送到寝室订单）。</span>
          </div>
          <ElButton v-if="canEditCampus" size="small" type="primary" plain @click="addDedicatedRunner">添加专职人员</ElButton>
        </div>
        <ElFormItem label="大厅超时自动派单时间（分钟，0 为关闭）" style="max-width: 360px">
          <ElInputNumber v-model="settings.autoAssignMinutes" :min="0" :max="1439" :step="5" :precision="0" style="width: 180px" />
          <div class="ps-hint">例如填 15：订单在大厅满 15 分钟无人抢单将自动指派给专职人员（须小于上方无人接单自动关闭时间）。</div>
        </ElFormItem>
        <ElTable :data="settings.dedicatedRunners || []" border empty-text="暂未配置校区专职跑腿员">
          <ElTableColumn label="专职账号手机号" min-width="220">
            <template #default="{ row }">
              <div class="ps-runner-cell">
                <ElInput
                  v-model.trim="asRunner(row).phone"
                  maxlength="20"
                  placeholder="输入该人员小程序绑定手机号"
                  @input="onRunnerPhoneEdit(asRunner(row))"
                />
                <ElTag v-if="asRunner(row).name" size="small" type="success" effect="light">{{ asRunner(row).name }}</ElTag>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="性别" width="120" align="center">
            <template #default="{ row }">
              <ElSelect v-model="asRunner(row).gender" placeholder="请选择" clearable style="width: 96px">
                <ElOption label="男" value="male" />
                <ElOption label="女" value="female" />
              </ElSelect>
            </template>
          </ElTableColumn>
          <ElTableColumn label="启用" width="84" align="center">
            <template #default="{ row }"><ElSwitch v-model="asRunner(row).enabled" /></template>
          </ElTableColumn>
          <ElTableColumn label="送到寝室可接楼栋（留空=全校同性别楼栋）" min-width="260">
            <template #default="{ row }">
              <ElSelect
                v-model="asRunner(row).buildingIds"
                multiple
                collapse-tags
                collapse-tags-tooltip
                clearable
                filterable
                placeholder="留空=按性别自动匹配全校楼栋"
                style="width: 100%"
              >
                <ElOption v-for="b in config.buildings" :key="b.id" :label="buildingLabel(b)" :value="b.id" />
              </ElSelect>
            </template>
          </ElTableColumn>
          <ElTableColumn label="操作" width="84" align="center">
            <template #default="{ $index }"><ElButton link type="danger" @click="removeDedicatedRunner($index)">删除</ElButton></template>
          </ElTableColumn>
        </ElTable>
      </div>

      <ElDivider />
      <div class="ps-section">
        <div class="ps-section__head">
          <div>
            <h3>取件站点与凭证字段</h3>
            <span class="ps-hint">按固定语义字段绑定系统能力（取件码支持 OCR、订单号可打通零食店），同时支持追加自定义字段。</span>
          </div>
          <ElButton v-if="canEditCampus" size="small" type="primary" plain @click="addStation">添加站点</ElButton>
        </div>
        <ElTable :data="settings.stations" border empty-text="暂未添加取件站点">
          <ElTableColumn label="站点名称" min-width="200">
            <template #default="{ row }"><ElInput v-model.trim="asStation(row).name" placeholder="如：菜鸟驿站 / 零食店" /></template>
          </ElTableColumn>
          <ElTableColumn label="状态" width="90" align="center">
            <template #default="{ row }"><ElSwitch v-model="asStation(row).enabled" /></template>
          </ElTableColumn>
          <ElTableColumn label="取件凭证" min-width="320">
            <template #default="{ row }">
              <div class="ps-field-summary">
                <ElTag
                  v-for="f in asStation(row).fields"
                  :key="f.key"
                  :type="fieldTagType(f.key)"
                  effect="light"
                >
                  {{ f.label }} · {{ f.required ? "必填" : "选填" }}
                </ElTag>
                <ElButton v-if="canEditCampus" link type="primary" size="small" @click="openFieldDialog(asStation(row))">配置凭证</ElButton>
              </div>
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
  </section>

  <ElDialog
    v-model="fieldDialogOpen"
    :title="`配置取件凭证 · ${editingStation?.name || '新站点'}`"
    width="min(620px, calc(100vw - 32px))"
    :close-on-click-modal="false"
  >
    <div class="pf-modal">
      <div class="pf-sec-title">标准语义字段（系统按固定标识绑定 OCR / 零食店打通能力）</div>
      <div v-for="p in presetDrafts" :key="p.key" class="pf-preset" :class="{ active: p.enabled }">
        <div class="pf-preset__top">
          <ElCheckbox v-model="p.enabled">
            <strong>{{ p.defaultLabel }}</strong>
            <span class="pf-key">{{ p.key }}</span>
          </ElCheckbox>
          <ElCheckbox v-if="p.enabled" v-model="p.required">设为必填</ElCheckbox>
        </div>
        <div class="pf-preset__desc">{{ p.desc }}</div>
        <div v-if="p.enabled" class="pf-preset__rename">
          <span>小程序显示名称：</span>
          <ElInput v-model.trim="p.label" size="small" maxlength="20" :placeholder="p.defaultLabel" style="width: 200px" />
        </div>
      </div>

      <ElDivider />
      <div class="pf-custom-head">
        <span class="pf-sec-title" style="margin: 0">自定义扩展字段（选填，用于特殊业务）</span>
        <ElButton size="small" type="primary" plain @click="addCustomDraft">+ 添加自定义字段</ElButton>
      </div>
      <p v-if="!customDrafts.length" class="ps-hint" style="margin: 8px 0 0">暂无自定义字段；如需收集「档口号」「取餐口」等可点击右上角添加。</p>
      <div v-else class="pf-custom-list">
        <div v-for="(c, idx) in customDrafts" :key="c.key" class="pf-custom-row">
          <ElInput v-model.trim="c.label" size="small" maxlength="20" placeholder="输入字段名称，如：档口号" style="flex: 1" />
          <ElCheckbox v-model="c.required">必填</ElCheckbox>
          <ElButton link type="danger" size="small" @click="removeCustomDraft(idx)">删除</ElButton>
        </div>
      </div>
    </div>
    <template #footer>
      <ElButton @click="fieldDialogOpen = false">取消</ElButton>
      <ElButton type="primary" @click="applyFieldDialog">应用到该站点</ElButton>
    </template>
  </ElDialog>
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
.ps-field-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.ps-runner-cell {
  display: flex;
  align-items: center;
  gap: 8px;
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
.pf-modal {
  display: grid;
  gap: 10px;
}
.pf-sec-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--text, #1e293b);
  margin-bottom: 4px;
}
.pf-preset {
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--line, #dce6df);
  background: #f9fbfa;
  transition: all 0.15s ease;
}
.pf-preset.active {
  background: #f2faf5;
  border-color: #a9dec0;
}
.pf-preset__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.pf-key {
  margin-left: 8px;
  padding: 1px 6px;
  border-radius: 4px;
  background: rgba(15, 23, 42, 0.06);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  color: var(--muted, #64748b);
}
.pf-preset__desc {
  margin-top: 4px;
  padding-left: 24px;
  font-size: 12px;
  color: var(--muted, #64748b);
}
.pf-preset__rename {
  margin-top: 10px;
  padding-left: 24px;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  color: var(--muted, #64748b);
}
.pf-custom-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.pf-custom-list {
  display: grid;
  gap: 8px;
  margin-top: 6px;
}
.pf-custom-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>
