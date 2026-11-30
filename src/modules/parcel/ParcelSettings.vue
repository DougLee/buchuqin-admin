<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { ElMessage } from "element-plus";
import { fenToYuan, yuanToFen } from "../../utils/money";
import ScaledInput from "./ScaledInput.vue";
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
const loading = ref(true),
  saving = ref(false),
  error = ref(""),
  stationId = ref("");
const section = ref<"campus" | "platform">("campus");
const tipsText = ref("");
const settings = computed(() => config.value?.settings);
const platform = computed(() => config.value?.platform);
const canEditCampus = computed(() => canParcel("PUT", "config"));
const canEditPlatform = computed(
  () => !!config.value?.platformEditable && canParcel("PUT", "platform"),
);
const buildingNames = computed(
  () => new Map(config.value?.buildings.map((b) => [b.id, b.name])),
);
const durationFields = [
  ["pickupMinutes", "接单后取件时限（分钟）"],
  ["responseMinutes", "异常首次响应（分钟）"],
  ["planMinutes", "确定处置方案（分钟）"],
  ["handoffMinutes", "确定接管后交接（分钟）"],
  ["limit", "每人同时可接单数"],
] as const;

async function load() {
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Config>(props.campus, "config");
    const base: Settings = {
      openAt: "",
      closeAt: "",
      primaryContact: "",
      backupContact: "",
      tips: [],
      stations: [],
      buildings: [],
      prices: {},
    };
    const s = Object.assign(base, data.settings);
    s.stations ||= [];
    s.prices ||= {};
    s.tips ||= [];
    data.buildings ||= [];
    for (const size of sizes) s.prices[size] ||= {};
    const saved = new Map((s.buildings || []).map((b) => [b.id, b]));
    s.buildings = data.buildings.map(
      (b) =>
        saved.get(b.id) || {
          id: b.id,
          downstairs: false,
          room: false,
          point: "",
          requirement: "",
          freeAccess: false,
        },
    );
    const p: Platform = { enabled: false, splits: {} };
    data.settings = s;
    data.platform = Object.assign(p, data.platform);
    data.platform.splits ||= {};
    s.limit ??= 3;
    tipsText.value = s.tips.map((v) => fenToYuan(v)).join("，");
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
  settings.value?.stations.push({
    id: crypto.randomUUID(),
    name: "",
    enabled: false,
    payee: "",
    openAt: "",
    cutoffAt: "",
    closeAt: "",
  });
}
function ruleFor(size: Size, mode: Mode, party: Party): Split {
  return (
    platform.value?.splits[stationId.value]?.[size]?.[mode]?.[party] || {
      kind: "fixed",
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
const copyable = computed(() =>
  parties.every((p) => ruleFor("small", "downstairs", p).value != null),
);
function fillMissingRules() {
  for (const size of sizes)
    for (const mode of modes)
      for (const party of parties) {
        if (ruleFor(size, mode, party).value == null)
          editRule(size, mode, party, ruleFor("small", "downstairs", party));
      }
}
function changeRuleType(size: Size, mode: Mode, party: Party, e: Event) {
  editRule(size, mode, party, {
    kind: (e.target as HTMLSelectElement).value as Split["kind"],
    value: undefined,
  });
}
async function save() {
  if (!config.value || saving.value) return;
  const s = config.value.settings,
    p = config.value.platform;
  if (
    (section.value === "campus" && !canEditCampus.value) ||
    (section.value === "platform" && !canEditPlatform.value)
  )
    return;
  saving.value = true;
  try {
    if (section.value === "campus") {
      const values = tipsText.value.split(/[,，、\s]+/).filter(Boolean);
      if (values.some((v) => !/^\d+(\.\d{1,2})?$/.test(v) || yuanToFen(v) <= 0))
        throw new Error("每个加价金额须大于零，最多两位小数");
      s.tips = [...new Set(values.map(yuanToFen))];
      await parcel(props.campus, "config", {}, "PUT", { settings: s });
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
  <p v-if="loading" class="parcel-empty">正在读取营业配置…</p>
  <div v-else-if="error" class="parcel-block">
    <p class="parcel-error">{{ error }}</p>
    <ElButton @click="load">重试</ElButton>
  </div>
  <form v-else-if="config && settings && platform" @submit.prevent="save">
    <div class="parcel-actions">
      <ElRadioGroup v-model="section">
        <ElRadioButton value="campus">校区营业设置</ElRadioButton>
        <ElRadioButton value="platform">平台开关与分成</ElRadioButton>
      </ElRadioGroup>
    </div>
    <fieldset v-if="section === 'campus'" :disabled="!canEditCampus || saving">
      <section class="parcel-block">
        <h2>营业与值班</h2>
        <div class="parcel-grid">
          <label class="parcel-field"
            >营业开始<input v-model="settings.openAt" type="time"
          /></label>
          <label class="parcel-field"
            >营业结束<input v-model="settings.closeAt" type="time"
          /></label>
          <label
            v-for="[key, label] in durationFields"
            :key="key"
            class="parcel-field"
            >{{ label
            }}<input type="number" v-model.number="settings[key]" min="1"
          /></label>
          <label class="parcel-field"
            >可选加价（元，逗号分隔）<input
              v-model="tipsText"
              placeholder="如 1，2，3"
          /></label>
          <label class="parcel-field"
            >主要值班联系人<input v-model.trim="settings.primaryContact"
          /></label>
          <label class="parcel-field"
            >备用值班联系人<input v-model.trim="settings.backupContact"
          /></label>
        </div>
      </section>
      <section class="parcel-block">
        <h2>取件站点</h2>
        <div
          v-for="(station, i) in settings.stations"
          :key="station.id"
          class="parcel-station"
        >
          <div class="parcel-grid">
            <label class="parcel-field"
              >站点 {{ i + 1 }} 名称<input v-model.trim="station.name" required
            /></label>
            <label class="parcel-field"
              >驿站收款主体<input v-model.trim="station.payee"
            /></label>
            <label class="parcel-field"
              >开始取件<input v-model="station.openAt" type="time"
            /></label>
            <label class="parcel-field"
              >停止接新单<input v-model="station.cutoffAt" type="time"
            /></label>
            <label class="parcel-field"
              >停止取件<input v-model="station.closeAt" type="time"
            /></label>
          </div>
          <div class="parcel-actions">
            <label
              ><input type="checkbox" v-model="station.enabled" />
              开放该站点</label
            >
            <label
              ><input type="checkbox" v-model="station.needName" />
              取件要求预留姓名</label
            >
            <label
              ><input type="checkbox" v-model="station.needPhone" />
              取件要求预留手机号</label
            >
          </div>
        </div>
        <ElButton v-if="canEditCampus" native-type="button" @click="addStation"
          >添加站点</ElButton
        >
      </section>
      <section class="parcel-block">
        <h2>楼栋配送</h2>
        <p v-if="!settings.buildings.length" class="parcel-note">
          当前校区没有可配置的楼栋。
        </p>
        <div v-for="b in settings.buildings" :key="b.id" class="parcel-station">
          <h4>{{ buildingNames.get(b.id) || b.id }}</h4>
          <div class="parcel-actions">
            <label
              ><input v-model="b.downstairs" type="checkbox" /> 送楼下</label
            >
            <label><input v-model="b.room" type="checkbox" /> 送寝室</label
            ><label
              ><input v-model="b.freeAccess" type="checkbox" />
              允许本校区用户自由出入</label
            >
          </div>
          <div class="parcel-grid">
            <label class="parcel-field"
              >楼下交接点<input v-model.trim="b.point"
            /></label>
            <label class="parcel-field"
              >上楼要求<input v-model.trim="b.requirement"
            /></label>
          </div>
        </div>
      </section>
      <section class="parcel-block">
        <h2>配送服务费</h2>
        <div class="parcel-table-wrap">
          <table class="parcel-table">
            <thead>
              <tr>
                <th>规格</th>
                <th v-for="mode in modes" :key="mode">
                  {{ modeName[mode] }}（元）
                </th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="size in sizes" :key="size">
                <th>{{ sizeName[size] }}</th>
                <td v-for="mode in modes" :key="mode">
                  <ScaledInput
                    :label="sizeName[size] + modeName[mode] + '服务费'"
                    :model-value="settings.prices[size]?.[mode]"
                    @update:model-value="
                      (value) => {
                        if (settings)
                          (settings.prices[size] ||= {})[mode] = value;
                      }
                    "
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </fieldset>
    <div v-else>
      <section class="parcel-block">
        <h2>校区业务开关</h2>
        <fieldset :disabled="!canEditPlatform || saving">
          <label
            ><input type="checkbox" v-model="platform.enabled" />
            开放快递代拿</label
          >
          <p class="parcel-note">关闭后停止新下单，已生效的订单仍需处理。</p>
          <div class="parcel-grid">
            <label class="parcel-field"
              >校方承担优惠（%）<ScaledInput
                label="校方承担优惠百分比"
                percent
                v-model="platform.campusCouponBps"
            /></label>
            <label class="parcel-field"
              >平台承担优惠（%）<ScaledInput
                label="平台承担优惠百分比"
                percent
                v-model="platform.platformCouponBps"
            /></label>
          </div>
        </fieldset>
      </section>
      <section class="parcel-block">
        <h2>站点分成</h2>
        <p v-if="!settings.stations.length" class="parcel-note">
          请先保存取件站点。
        </p>
        <template v-else>
          <label class="parcel-field"
            >取件站点<select aria-label="取件站点" v-model="stationId">
              <option v-for="s in settings.stations" :key="s.id" :value="s.id">
                {{ s.name }}
              </option>
            </select></label
          >
          <p class="parcel-note">
            固定金额按元填写，比例按优惠前服务费计算。每行四方分成合计应等于该档服务费。
          </p>
          <fieldset :disabled="!canEditPlatform || saving">
            <ElButton
              v-if="canEditPlatform"
              :disabled="!copyable || saving"
              @click="fillMissingRules"
              >用小件楼下规则填充本站空白项</ElButton
            >
            <div class="parcel-table-wrap">
              <table class="parcel-table split-table">
                <thead>
                  <tr>
                    <th>报价</th>
                    <th v-for="p in parties" :key="p">{{ partyName[p] }}</th>
                  </tr>
                </thead>
                <tbody>
                  <template v-for="size in sizes" :key="size"
                    ><tr v-for="mode in modes" :key="mode">
                      <th>
                        {{ sizeName[size] }} · {{ modeName[mode]
                        }}<small
                          >¥{{
                            fenToYuan(settings.prices[size]?.[mode])
                          }}</small
                        >
                      </th>
                      <td v-for="p in parties" :key="p">
                        <select
                          :aria-label="partyName[p] + '分成方式'"
                          :value="ruleFor(size, mode, p).kind"
                          @change="changeRuleType(size, mode, p, $event)"
                        >
                          <option value="fixed">固定金额（元）</option>
                          <option value="bps">比例（%）</option>
                        </select>
                        <ScaledInput
                          :label="
                            sizeName[size] +
                            modeName[mode] +
                            partyName[p] +
                            '分成'
                          "
                          :model-value="ruleFor(size, mode, p).value"
                          :percent="ruleFor(size, mode, p).kind === 'bps'"
                          @update:model-value="
                            (value) => editRule(size, mode, p, { value })
                          "
                        />
                      </td></tr
                  ></template>
                </tbody>
              </table>
            </div>
          </fieldset>
        </template>
      </section>
    </div>
    <ElButton
      v-if="section === 'campus' ? canEditCampus : canEditPlatform"
      native-type="submit"
      type="primary"
      :loading="saving"
      >保存{{ section === "campus" ? "校区配置" : "平台配置" }}</ElButton
    >
  </form>
</template>
<style scoped>
.parcel-station {
  border-top: 1px solid var(--line);
  padding: 14px 0;
}
.parcel-station > label {
  display: inline-block;
  margin-top: 10px;
}
.split-table {
  min-width: 680px;
}
.split-table small {
  display: block;
  margin-top: 6px;
}
.split-table select {
  margin-bottom: 5px;
}
</style>
