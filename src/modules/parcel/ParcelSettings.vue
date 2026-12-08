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
  parties,
  partyName,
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

const props = defineProps<{ campus: string }>();
const config = ref<Config>();
const loading = ref(true);
const saving = ref(false);
const error = ref("");
const stationId = ref("");
const section = ref<"campus" | "platform">("campus");

const settings = computed(() => config.value?.settings);
const platform = computed(() => config.value?.platform);
const canEditCampus = computed(() => canParcel("PUT", "config"));
const canEditPlatform = computed(
  () => !!config.value?.platformEditable && canParcel("PUT", "platform"),
);
const buildingNames = computed(
  () => new Map(config.value?.buildings.map((b) => [b.id, b.name])),
);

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

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Config>(props.campus, "config");
    const base: Settings = {
      open: true,
      stations: [],
      buildings: [],
      prices: {},
    };
    const s = Object.assign(base, data.settings);
    s.open = s.open !== false;
    s.stations ||= [];
    s.prices ||= {};
    data.buildings ||= [];
    for (const size of sizes) s.prices[size] ||= {};
    const saved = new Map((s.buildings || []).map((b) => [b.id, b]));
    s.buildings = data.buildings.map((b) => {
      const existing = saved.get(b.id);
      return existing
        ? {
            ...existing,
            freeAccess: existing.freeAccess ?? false,
            point: existing.point ?? "",
          }
        : {
            id: b.id,
            downstairs: false,
            room: false,
            point: "",
            freeAccess: false,
          };
    });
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
    config.value = data;
    stationId.value =
      s.stations.find((st) => st.id === stationId.value)?.id ||
      s.stations[0]?.id ||
      "";
  } catch (e) {
    error.value = messageOf(e);
  } finally {
    loading.value = false;
  }
}

function addStation() {
  const id = crypto.randomUUID();
  settings.value?.stations.push({
    id,
    name: "",
    enabled: true,
    needName: false,
    needPhone: false,
  });
  if (!stationId.value) stationId.value = id;
}

function removeStation(index: number) {
  if (!settings.value) return;
  const [removed] = settings.value.stations.splice(index, 1);
  if (removed && stationId.value === removed.id) {
    stationId.value = settings.value.stations[0]?.id || "";
  }
}

function ruleFor(size: Size, mode: Mode, party: Party): Split {
  return (
    platform.value?.splits[stationId.value]?.[size]?.[mode]?.[party] || {
      kind: "bps",
    }
  );
}

function editRule(size: Size, mode: Mode, party: Party, patch: Partial<Split>) {
  if (!platform.value || !stationId.value) return;
  const station = (platform.value.splits[stationId.value] ||= {});
  const bySize = (station[size] ||= {});
  const line = (bySize[mode] ||= {});
  line[party] = { ...ruleFor(size, mode, party), ...patch };
}

function ruleDisplayValue(size: Size, mode: Mode, party: Party): number | undefined {
  const r = ruleFor(size, mode, party);
  if (r.value == null) return undefined;
  return Number((r.value / 100).toFixed(2));
}

function setRuleDisplayValue(
  size: Size,
  mode: Mode,
  party: Party,
  val: number | undefined,
) {
  editRule(size, mode, party, {
    value:
      val == null || Number.isNaN(val) ? undefined : Math.round(val * 100),
  });
}

function changeRuleType(size: Size, mode: Mode, party: Party, kind: Split["kind"]) {
  editRule(size, mode, party, { kind, value: undefined });
}

const copyable = computed(() =>
  parties.every((p) => ruleFor("small", "downstairs", p).value != null),
);

function fillMissingRules() {
  for (const size of sizes) {
    for (const mode of modes) {
      for (const party of parties) {
        if (ruleFor(size, mode, party).value == null) {
          editRule(size, mode, party, ruleFor("small", "downstairs", party));
        }
      }
    }
  }
}

const priceRows = sizes.map((size) => ({ size }));

const splitRows = computed(() =>
  sizes.flatMap((size) => modes.map((mode) => ({ size, mode }))),
);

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
  saving.value = true;
  try {
    if (section.value === "campus") {
      const payload: Settings = {
        ...s,
        open: s.open !== false,
        openAt: undefined,
        closeAt: undefined,
        stations: s.stations.map(
          ({ openAt: _o, cutoffAt: _c, closeAt: _e, ...st }) => ({
            ...st,
            name: st.name.trim(),
            payee: (st.payee || "").trim() || st.name.trim(),
          }),
        ),
        buildings: s.buildings.map((b) => ({
          ...b,
          freeAccess: b.freeAccess ?? false,
          point: (b.point || "").trim() || (b.downstairs || b.room ? "楼下门口" : ""),
        })),
      };
      await parcel(props.campus, "config", {}, "PUT", { settings: payload });
    } else {
      await parcel(props.campus, "platform", {}, "PUT", { platform: p });
    }
    if (!stationId.value) stationId.value = s.stations[0]?.id || "";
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
          <ElFormItem label="代拿业务营业状态">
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
                <ElButton
                  link
                  type="danger"
                  @click="removeStation($index)"
                  >删除</ElButton
                >
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <ElDivider />

        <div class="ps-section">
          <div class="ps-section__head">
            <h3>楼栋配送</h3>
            <span class="ps-hint">勾选开放配送的楼栋；交接点留空默认「楼下门口」。</span>
          </div>
          <ElTable
            :data="settings.buildings"
            border
            empty-text="当前校区没有启用中的楼栋，请先在「楼栋管理」添加"
          >
            <ElTableColumn label="楼栋" min-width="140">
              <template #default="{ row }">
                <span class="ps-bname">{{
                  buildingNames.get(row.id) || row.id
                }}</span>
              </template>
            </ElTableColumn>
            <ElTableColumn label="送楼下" width="90" align="center">
              <template #default="{ row }">
                <ElCheckbox v-model="row.downstairs" />
              </template>
            </ElTableColumn>
            <ElTableColumn label="送寝室" width="90" align="center">
              <template #default="{ row }">
                <ElCheckbox v-model="row.room" />
              </template>
            </ElTableColumn>
            <ElTableColumn label="自由出入" width="100" align="center">
              <template #default="{ row }">
                <ElCheckbox
                  v-model="row.freeAccess"
                  :disabled="!row.room"
                />
              </template>
            </ElTableColumn>
            <ElTableColumn label="楼下交接点（选填）" min-width="200">
              <template #default="{ row }">
                <ElInput
                  v-model.trim="row.point"
                  :disabled="!row.downstairs && !row.room"
                  placeholder="留空默认：楼下门口"
                />
              </template>
            </ElTableColumn>
          </ElTable>
        </div>

        <ElDivider />

        <div class="ps-section">
          <div class="ps-section__head">
            <h3>配送服务费（元）</h3>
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
                    (v: number | undefined) => setPriceYuan(row.size as Size, mode, v)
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
          <ElFormItem label="开放快递代拿">
            <div class="ps-switch-row">
              <ElSwitch
                v-model="platform.enabled"
                active-text="已开放"
                inactive-text="已关闭"
              />
              <span class="ps-hint"
                >关闭后停止新下单，已生效订单仍继续履约；首次开放前请先保存左侧「校区营业设置」。</span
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
            <h3>站点分成</h3>
            <ElButton
              v-if="canEditPlatform && settings.stations.length"
              size="small"
              :disabled="!copyable || saving"
              @click="fillMissingRules"
              >用小件楼下规则填充本站空白项</ElButton
            >
          </div>
          <p v-if="!settings.stations.length" class="parcel-note">
            请先在左侧「校区营业设置」中添加并保存取件站点。
          </p>
          <template v-else>
            <ElRow :gutter="16">
              <ElCol :xs="24" :sm="12" :lg="8">
                <ElFormItem label="当前配置站点">
                  <ElSelect v-model="stationId" placeholder="请选择站点">
                    <ElOption
                      v-for="st in settings.stations"
                      :key="st.id"
                      :label="st.name || '未命名站点'"
                      :value="st.id"
                    />
                  </ElSelect>
                </ElFormItem>
              </ElCol>
            </ElRow>
            <p class="ps-hint" style="margin: 0 0 12px">
              固定金额按元填写，比例按优惠前服务费计算；每行四方分成合计须等于该档服务费。
            </p>
            <ElTable :data="splitRows" border>
              <ElTableColumn label="规格 / 报价" width="140">
                <template #default="{ row }">
                  <div class="ps-bname">
                    {{ sizeName[row.size as Size] }} ·
                    {{ modeName[row.mode as Mode] }}
                  </div>
                  <div class="ps-hint">
                    ¥{{ fenToYuan(settings.prices[row.size as Size]?.[row.mode as Mode]) }}
                  </div>
                </template>
              </ElTableColumn>
              <ElTableColumn
                v-for="p in parties"
                :key="p"
                :label="partyName[p]"
                min-width="165"
              >
                <template #default="{ row }">
                  <div class="ps-split-cell">
                    <ElSelect
                      size="small"
                      :model-value="ruleFor(row.size, row.mode, p).kind"
                      @update:model-value="
                        (kind: Split['kind']) =>
                          changeRuleType(row.size, row.mode, p, kind)
                      "
                    >
                      <ElOption label="比例（%）" value="bps" />
                      <ElOption label="固定（元）" value="fixed" />
                    </ElSelect>
                    <ElInputNumber
                      size="small"
                      :model-value="ruleDisplayValue(row.size, row.mode, p)"
                      :min="0"
                      :max="
                        ruleFor(row.size, row.mode, p).kind === 'bps'
                          ? 100
                          : undefined
                      "
                      :precision="2"
                      :controls="false"
                      :placeholder="
                        ruleFor(row.size, row.mode, p).kind === 'bps'
                          ? '百分比'
                          : '金额(元)'
                      "
                      @update:model-value="
                        (v: number | undefined) =>
                          setRuleDisplayValue(row.size, row.mode, p, v)
                      "
                    />
                  </div>
                </template>
              </ElTableColumn>
            </ElTable>
          </template>
        </div>

        <div class="ps-footer">
          <ElButton
            v-if="canEditPlatform"
            type="primary"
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
.ps-split-cell {
  display: flex;
  flex-direction: column;
  gap: 6px;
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
