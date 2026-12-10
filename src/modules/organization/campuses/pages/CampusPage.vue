<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api } from "../../../../api";
import {
  isSuper,
  loadRbac,
  accountOrganizationId,
  accountOrgLevel,
  hasPerm,
} from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import type { AdminOrganization, Campus } from "../../../../types";
import { fenToYuan, yuanToFen } from "../../../../utils/money";
import { canParcel, parcel, messageOf as parcelMsg } from "../../../parcel/api";
import type { Config as ParcelConfig, Party, Split } from "../../../parcel/api";
type CampusRow = Campus & {
  nightEnabled?: boolean;
  nightAccess?: import("../../../../session").NightAccess;
  parcelEnabled?: boolean;
  parcelAccess?: import("../../../../session").ParcelAccess;
  deliveryFeeInstant?: number;
  deliveryFeeScheduled?: number;
  deliveryThreshold?: number;
  buildingManagerBaseSalary?: number;
};
const rows = ref<CampusRow[]>([]),
  organizations = ref<AdminOrganization[]>([]),
  loading = ref(false),
  saving = ref(false),
  open = ref(false),
  keyword = ref(""),
  editing = ref<CampusRow | null>(null);
const form = reactive({
  organizationId: "",
  name: "",
  shortName: "",
  warehouseName: "",
  address: "",
  status: "active" as "active" | "inactive",
  instant: 4,
  scheduled: 2,
  threshold: 10,
  baseSalary: 0,
});
const enrolling = ref("");
const parcelEnrolling = ref("");
const showNightEnrollment = computed(() => rows.value.some(row => row.nightAccess?.authorized));
const canEnrollNight = computed(() => hasPerm("PATCH /admin/campuses/:id") && (isSuper.value || accountOrgLevel.value === "org"));
const showParcelEnrollment = computed(() => rows.value.some(row => row.parcelAccess?.authorized));
const canEnrollParcel = computed(() => hasPerm("PATCH /admin/campuses/:id") && (isSuper.value || accountOrgLevel.value === "org"));
const canConfigParcelSplit = computed(() => isSuper.value || canParcel("PUT", "platform"));

async function enrollParcel(row: CampusRow) {
  if (!row.parcelAccess?.authorized || !canEnrollParcel.value || parcelEnrolling.value) return;
  const enabled = !row.parcelEnabled;
  if (!enabled) {
    try { await ElMessageBox.confirm("关闭后停止新下单，已有生效订单、收货及周账结算继续处理。", "关闭跑腿服务", { type: "warning" }); }
    catch { return; }
  }
  parcelEnrolling.value = row.id;
  try {
    await api.updateCampus(row.id, { parcelEnabled: enabled });
    await Promise.all([load(), loadRbac()]);
    notify(enabled ? "本校区已开通跑腿服务，可配置站点、服务费与分成" : "本校区已关闭跑腿服务");
  } catch (error) { notify(error instanceof Error ? error.message : "跑腿开通状态更新失败", "error"); }
  finally { parcelEnrolling.value = ""; }
}

const splitOpen = ref(false);
const splitLoading = ref(false);
const splitSaving = ref(false);
const splitCampus = ref<CampusRow | null>(null);
const splitForm = reactive({ runner: 70, campus: 20, platform: 10, campusCouponPct: 70, platformCouponPct: 30, enabled: true });
const splitTotal = computed(() => Number(((splitForm.runner || 0) + (splitForm.campus || 0) + (splitForm.platform || 0)).toFixed(2)));
const splitValid = computed(() => Math.round(splitTotal.value * 100) === 10000);
function setCampusCoupon(v: number | undefined) {
  const n = Math.min(100, Math.max(0, Number(v ?? 0)));
  splitForm.campusCouponPct = Number(n.toFixed(2));
  splitForm.platformCouponPct = Number((100 - splitForm.campusCouponPct).toFixed(2));
}
function setPlatformCoupon(v: number | undefined) {
  const n = Math.min(100, Math.max(0, Number(v ?? 0)));
  splitForm.platformCouponPct = Number(n.toFixed(2));
  splitForm.campusCouponPct = Number((100 - splitForm.platformCouponPct).toFixed(2));
}
async function openParcelSplit(row: CampusRow) {
  splitCampus.value = row;
  splitOpen.value = true;
  splitLoading.value = true;
  try {
    const data = await parcel<ParcelConfig>(row.id, "config");
    const p = data.platform || { enabled: !!row.parcelEnabled, campusCouponBps: 7000, platformCouponBps: 3000 };
    const src = p.defaultSplit;
    splitForm.enabled = p.enabled ?? !!row.parcelEnabled;
    splitForm.campusCouponPct = Number(((p.campusCouponBps ?? 7000) / 100).toFixed(2));
    splitForm.platformCouponPct = Number((100 - splitForm.campusCouponPct).toFixed(2));
    splitForm.runner = src?.runner?.kind === "bps" ? Number(((src.runner.value ?? 7000) / 100).toFixed(2)) : 70;
    splitForm.campus = src?.campus?.kind === "bps" ? Number(((src.campus.value ?? 2000) / 100).toFixed(2)) : 20;
    splitForm.platform = src?.platform?.kind === "bps" ? Number(((src.platform.value ?? 1000) / 100).toFixed(2)) : 10;
  } catch (e) {
    notify(parcelMsg(e), "error");
    splitOpen.value = false;
  } finally {
    splitLoading.value = false;
  }
}
async function saveParcelSplit() {
  if (!splitCampus.value || splitSaving.value) return;
  if (!splitValid.value) { notify(`分成比例合计须为 100%，当前为 ${splitTotal.value}%`, "error"); return; }
  splitSaving.value = true;
  try {
    const unified: Record<Party, Split> = {
      runner: { kind: "bps", value: Math.round((splitForm.runner || 0) * 100) },
      station: { kind: "bps", value: 0 },
      campus: { kind: "bps", value: Math.round((splitForm.campus || 0) * 100) },
      platform: { kind: "bps", value: Math.round((splitForm.platform || 0) * 100) },
    };
    const campusBps = Math.round(splitForm.campusCouponPct * 100);
    await parcel(splitCampus.value.id, "platform", {}, "PUT", {
      platform: { enabled: splitCampus.value.parcelEnabled === true, campusCouponBps: campusBps, platformCouponBps: 10000 - campusBps, defaultSplit: unified, splits: {} },
    });
    notify("跑腿分成与优惠比例已保存");
    splitOpen.value = false;
  } catch (e) {
    notify(parcelMsg(e), "error");
  } finally {
    splitSaving.value = false;
  }
}
async function enrollNight(row: CampusRow) {
  if (!row.nightAccess?.authorized || !canEnrollNight.value || enrolling.value) return;
  const enabled = !row.nightEnabled;
  if (!enabled) {
    try { await ElMessageBox.confirm("关闭后停止新增夜宵经营，已有订单、收货及账务继续处理。", "关闭夜宵服务", { type: "warning" }); }
    catch { return; }
  }
  enrolling.value = row.id;
  try {
    await api.updateCampus(row.id, { nightEnabled: enabled });
    await Promise.all([load(), loadRbac()]);
    notify(enabled ? "本校区已开通夜宵服务，可配置营业时间和店铺" : "本校区已关闭夜宵服务");
  } catch (error) { notify(error instanceof Error ? error.message : "开通状态更新失败", "error"); }
  finally { enrolling.value = ""; }
}
const isPlatformAccount = computed(() => accountOrgLevel.value === "platform");
function asCampus(row: unknown) {
  return row as CampusRow;
}
function notify(message: string, type: "success" | "error" = "success") {
  ElMessage({ message, type, showClose: true });
}
function orgName(id: string | null | undefined) {
  return organizations.value.find((o) => o.id === id)?.name || "—";
}
async function load() {
  loading.value = true;
  try {
    const [campuses, orgs] = await Promise.all([
      api.campuses({
        page: 1,
        pageSize: 1000,
        keyword: keyword.value.trim() || undefined,
      }),
      api.organizations().catch(() => []),
    ]);
    rows.value = campuses;
    organizations.value = orgs;
  } catch (error) {
    notify(error instanceof Error ? error.message : "校区加载失败", "error");
  } finally {
    loading.value = false;
  }
}
function edit(row?: CampusRow) {
  editing.value = row ?? null;
  Object.assign(form, {
    organizationId:
      row?.organizationId ?? accountOrganizationId.value ?? "",
    name: row?.name ?? "",
    shortName: row?.shortName ?? "",
    warehouseName: row?.warehouseName ?? "",
    address: row?.address ?? "",
    status: (row?.status as "active" | "inactive") ?? "active",
    instant: Number(fenToYuan(row?.deliveryFeeInstant ?? 400)),
    scheduled: Number(fenToYuan(row?.deliveryFeeScheduled ?? 200)),
    threshold: Number(fenToYuan(row?.deliveryThreshold ?? 1000)),
    baseSalary: Number(fenToYuan(row?.buildingManagerBaseSalary ?? 0)),
  });
  open.value = true;
}
async function save() {
  if (!form.name.trim() || !form.shortName.trim()) {
    notify("请填写校区全称与简称", "error");
    return;
  }
  if (!form.organizationId) {
    notify("请选择校区所属组织", "error");
    return;
  }
  saving.value = true;
  try {
    const base = {
      organizationId: form.organizationId,
      name: form.name.trim(),
      shortName: form.shortName.trim(),
      warehouseName:
        form.warehouseName.trim() || `${form.shortName.trim()}校园仓`,
      address: form.address.trim(),
      deliveryFeeInstant: yuanToFen(form.instant),
      deliveryFeeScheduled: yuanToFen(form.scheduled),
      deliveryThreshold: yuanToFen(form.threshold),
      buildingManagerBaseSalary: yuanToFen(form.baseSalary),
    };
    editing.value
      ? await api.updateCampus(editing.value.id, {
          ...base,
          status: form.status,
        })
      : await api.createCampus(base);
    open.value = false;
    notify(editing.value ? "校区已更新" : "校区已创建");
    await load();
  } catch (error) {
    notify(error instanceof Error ? error.message : "保存失败", "error");
  } finally {
    saving.value = false;
  }
}
onMounted(load);
</script>
<template>
  <AdminPageShell
    title="校区管理"
    eyebrow="CAMPUS DIRECTORY"
    description="平台查看授权范围内全部校区；组织管理员管理本组织全部校区，不受顶部校区切换影响。"
    ><template #actions
      ><ElButton
        v-if="hasPerm('POST /admin/campuses')"
        type="primary"
        @click="edit()"
        >新建校区</ElButton
      ></template
    >
    <section class="admin-filter-panel" aria-label="校区筛选">
      <ElForm
        class="admin-filter-form"
        label-position="top"
        @submit.prevent="load"
        ><ElRow :gutter="12" align="bottom"
          ><ElCol :xs="24" :sm="18"
            ><ElFormItem label="搜索校区"
              ><ElInput
                v-model="keyword"
                clearable
                placeholder="搜索校区名称"
                @keyup.enter="load" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="6"
            ><ElFormItem label=" "
              ><ElButton native-type="submit" type="primary" :loading="loading"
                >查询</ElButton
              ></ElFormItem
            ></ElCol
          ></ElRow
        ></ElForm
      >
    </section>
    <section class="admin-table-panel" aria-label="校区列表">
      <ElTable v-loading="loading" :data="rows" row-key="id"
        ><ElTableColumn
          prop="name"
          label="校区"
          min-width="180"
        /><ElTableColumn
          prop="shortName"
          label="简称"
          width="120"
        /><ElTableColumn label="类型" width="110"
          ><template #default="{ row }">{{
            row.type === "hq" ? "总部仓" : "运营校区"
          }}</template></ElTableColumn
        ><ElTableColumn label="所属组织" min-width="160"
          ><template #default="{ row }">{{
            orgName(row.organizationId)
          }}</template></ElTableColumn
        ><ElTableColumn
          prop="warehouseName"
          label="仓库"
          min-width="180"
        /><ElTableColumn label="状态" width="100"
          ><template #default="{ row }"
            ><ElTag :type="row.status === 'active' ? 'success' : 'info'">{{
              row.status === "active" ? "在营" : "停用"
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn
          prop="buildings"
          label="楼栋"
          width="90"
        /><ElTableColumn prop="users" label="用户" width="90" /><ElTableColumn v-if="showNightEnrollment" label="夜宵服务" min-width="150"><template #default="{ row }"><template v-if="row.nightAccess?.authorized && row.type !== 'hq'"><ElTag :type="row.nightEnabled ? 'success' : 'info'">{{ row.nightEnabled ? '已开通' : '未开通' }}</ElTag><ElButton v-if="canEnrollNight" link :loading="enrolling === row.id" :disabled="!!enrolling" @click="enrollNight(asCampus(row))">{{ row.nightEnabled ? '关闭' : '开通' }}</ElButton></template><span v-else>—</span></template></ElTableColumn><ElTableColumn v-if="showParcelEnrollment" label="跑腿服务" min-width="200"><template #default="{ row }"><template v-if="row.parcelAccess?.authorized && row.type !== 'hq'"><ElTag :type="row.parcelEnabled ? 'success' : 'info'">{{ row.parcelEnabled ? '已开通' : '未开通' }}</ElTag><ElButton v-if="canEnrollParcel" link :loading="parcelEnrolling === row.id" :disabled="!!parcelEnrolling" @click="enrollParcel(asCampus(row))">{{ row.parcelEnabled ? '关闭' : '开通' }}</ElButton><ElButton v-if="row.parcelEnabled && canConfigParcelSplit" link type="primary" @click="openParcelSplit(asCampus(row))">分成配置</ElButton></template><span v-else>—</span></template></ElTableColumn><ElTableColumn
          label="操作"
          width="100"
          ><template #default="{ row }"
            ><ElButton
              v-if="hasPerm('PATCH /admin/campuses/:id')"
              size="small"
              type="primary"
              @click="edit(asCampus(row))"
              >编辑</ElButton
            ></template
          ></ElTableColumn
        ></ElTable
      >
    </section>
    <ElDialog
      v-model="open"
      :title="editing ? '编辑校区' : '新建校区'"
      width="min(720px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      ><ElForm label-position="top"
        ><ElRow :gutter="16"
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="所属组织" required
              ><ElSelect
                v-model="form.organizationId"
                :disabled="!isPlatformAccount"
                placeholder="请选择所属组织"
                filterable
                ><ElOption
                  v-for="organization in organizations"
                  :key="organization.id"
                  :label="organization.name"
                  :value="organization.id"
                  :disabled="organization.status !== 'active'" /></ElSelect
              ></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="校区全称"
              ><ElInput v-model="form.name" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="简称"
              ><ElInput v-model="form.shortName" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="仓库名"
              ><ElInput v-model="form.warehouseName" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="仓库地址"
              ><ElInput v-model="form.address" /></ElFormItem></ElCol
          ><ElCol v-if="editing" :xs="24" :sm="12" :lg="8"
            ><ElFormItem label="状态"
              ><ElSelect v-model="form.status"
                ><ElOption label="在营" value="active" /><ElOption
                  label="停用"
                  value="inactive" /></ElSelect></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12" :lg="8"
            ><ElFormItem label="即时达配送费（元）"
              ><ElInputNumber
                v-model="form.instant"
                :min="0"
                :precision="2" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12" :lg="8"
            ><ElFormItem label="预约达配送费（元）"
              ><ElInputNumber
                v-model="form.scheduled"
                :min="0"
                :precision="2" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12" :lg="8"
            ><ElFormItem label="起送门槛（元）"
              ><ElInputNumber
                v-model="form.threshold"
                :min="0"
                :precision="2" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12" :lg="8"
            ><ElFormItem label="楼长月度底薪（元）"
              ><ElInputNumber
                v-model="form.baseSalary"
                :min="0"
                :precision="2" /></ElFormItem></ElCol></ElRow></ElForm
      ><template #footer
        ><ElButton @click="open = false">取消</ElButton
        ><ElButton type="primary" :loading="saving" @click="save"
          >保存</ElButton
        ></template
      ></ElDialog>
    <ElDialog v-model="splitOpen" :title="`跑腿分成配置 · ${splitCampus?.name || ''}`" width="min(560px, calc(100vw - 32px))" :close-on-click-modal="false">
      <ElForm v-loading="splitLoading" label-position="top" :disabled="splitSaving">
        <p style="margin: 0 0 12px; font-size: 13px; color: var(--muted, #64748b)">按优惠前服务费比例分成（驿站不参与分成），三方合计须等于 100%。</p>
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="8"><ElFormItem label="跑腿员（%）"><ElInputNumber v-model="splitForm.runner" :min="0" :max="100" :precision="2" :step="5" /></ElFormItem></ElCol>
          <ElCol :xs="24" :sm="8"><ElFormItem label="校方运营（%）"><ElInputNumber v-model="splitForm.campus" :min="0" :max="100" :precision="2" :step="5" /></ElFormItem></ElCol>
          <ElCol :xs="24" :sm="8"><ElFormItem label="平台（%）"><ElInputNumber v-model="splitForm.platform" :min="0" :max="100" :precision="2" :step="5" /></ElFormItem></ElCol>
        </ElRow>
        <div style="margin-bottom: 14px">
          <ElTag :type="splitValid ? 'success' : 'danger'" effect="light">合计 {{ splitTotal }}%{{ splitValid ? "" : "（须等于 100%）" }}</ElTag>
        </div>
        <ElDivider />
        <p style="margin: 0 0 12px; font-size: 13px; color: var(--muted, #64748b)">跑腿优惠券补贴承担比例（合计 100%）：</p>
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12"><ElFormItem label="校方承担优惠（%）"><ElInputNumber :model-value="splitForm.campusCouponPct" :min="0" :max="100" :precision="2" :step="5" @update:model-value="setCampusCoupon" /></ElFormItem></ElCol>
          <ElCol :xs="24" :sm="12"><ElFormItem label="平台承担优惠（%）"><ElInputNumber :model-value="splitForm.platformCouponPct" :min="0" :max="100" :precision="2" :step="5" @update:model-value="setPlatformCoupon" /></ElFormItem></ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton @click="splitOpen = false">取消</ElButton>
        <ElButton type="primary" :disabled="!splitValid" :loading="splitSaving" @click="saveParcelSplit">保存分成配置</ElButton>
      </template>
    </ElDialog>
  </AdminPageShell>
</template>
<style scoped>
:deep(.el-select),
:deep(.el-input-number) {
  width: 100%;
}
</style>
