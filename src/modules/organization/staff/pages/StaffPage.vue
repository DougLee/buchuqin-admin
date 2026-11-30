<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import { api, fetchAllPages } from "../../../../api";
import { ROLE_OPTIONS, STAFF_STATUS_LABEL } from "../../../../dicts/staff";
import { STAFF_STATUS_TABS } from "../../../../dicts/status-tab";
import { effectiveCampusId, hasPerm, hasPlatformPerm, sessionUser } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { Building, Campus, ManagerDuty, NightStoreRow, Staff, StaffWriteBody } from "../../../../types";
import { DUTY_LABELS, managerDuty } from "../duties";

const rows = ref<Staff[]>([]),
  campuses = ref<Campus[]>([]),
  buildings = ref<Building[]>([]);
const loading = ref(false),
  saving = ref(false),
  open = ref(false),
  editing = ref<Staff | null>(null);
const page = ref(1),
  pageSize = ref(20),
  total = ref(0),
  keyword = ref(""),
  status = ref("all"),
  role = ref(""),
  dutyFilter = ref<ManagerDuty | "">(""),
  pendingOnly = ref(false);
const form = reactive({
  campusId: "",
  name: "",
  staffNo: "",
  phone: "",
  role: "building-manager",
  status: "online",
  buildingId: "",
  duty: "" as ManagerDuty | "",
});
const reassigning = ref(false);
const isManager = computed(() =>
  ["building-manager", "intern-building-manager"].includes(form.role),
);
const formal = computed(() => form.role === "building-manager");
const otherCampusNightWrite = ref(false);
const canAssignNight = computed(() => form.campusId === effectiveCampusId.value
  ? hasPerm("GET /admin/night/stores") && (form.campusId === sessionUser.value?.campusId
    ? hasPerm("PATCH /admin/night/stores/:id") : hasPlatformPerm("PATCH /admin/night/stores/:id"))
  : otherCampusNightWrite.value);
const stores = ref<NightStoreRow[]>([]);
const storeLoading = ref(false);
const storeError = ref("");
const storeRetry = ref(0);
const selectedBuilding = computed(() => buildings.value.find(b => b.id === form.buildingId));
const buildingStore = computed(() => stores.value.find(s => s.buildingId === form.buildingId));
const currentStoreInBuilding = computed(() => editing.value?.campusId === form.campusId
  ? editing.value?.nightStores?.find(s => s.buildingId === form.buildingId) : undefined);
const dayManager = computed(() => selectedBuilding.value?.dayManager);
const nightStoreId = computed(() => buildingStore.value?.id ?? currentStoreInBuilding.value?.id);

function assignedBuildingId(row: Staff) {
  return row.buildingId ?? row.nightStores?.[0]?.buildingId ?? "";
}
function needsReassignment(row: Staff) {
  const night = row.nightStores ?? [];
  return row.role === "building-manager" && (night.length > 1 ||
    (row.dayDuty !== false && night.some(s => s.buildingId !== row.buildingId)));
}
const showLegacyAssignment = computed(() => formal.value && editing.value && needsReassignment(editing.value)
  && editing.value.campusId === form.campusId && !reassigning.value);

function dutyUnavailable(duty: ManagerDuty) {
  if (!form.buildingId) return "请先选择负责楼栋";
  if (duty !== "night" && dayManager.value && dayManager.value.id !== editing.value?.id)
    return `本栋白天负责人是${dayManager.value.name}`;
  if (duty === "day")
    return editing.value?.nightStores?.length && !canAssignNight.value ? "交接原夜店需要夜店管理权限" : "";
  if (buildingStore.value?.manager && buildingStore.value.manager.id !== editing.value?.id)
    return `本栋夜店负责人是${buildingStore.value.manager.name}`;
  if (currentStoreInBuilding.value) return "";
  if (!canAssignNight.value) return "分配夜店需要夜店管理权限";
  if (storeLoading.value) return "正在加载本栋夜店";
  if (storeError.value) return storeError.value;
  return buildingStore.value ? "" : "本栋尚未建夜店";
}
const dutyHints = computed(() => form.buildingId
  ? [...new Set([dutyUnavailable("day"), dutyUnavailable("night")].filter(Boolean))] : []);

function changeBuilding() {
  form.duty = "";
}
function beginReassignment() {
  reassigning.value = true;
  changeBuilding();
}
let listGeneration = 0;
function notify(message: string, type: "success" | "error" = "success") {
  ElMessage({ message, type, showClose: true });
}
function asStaff(row: unknown) {
  return row as Staff;
}
async function load() {
  const generation = ++listGeneration;
  loading.value = true;
  try {
    const result = await api.staff(
      {
        page: page.value,
        pageSize: pageSize.value,
        keyword: keyword.value.trim() || undefined,
        role: role.value || undefined,
        duty: dutyFilter.value || undefined,
        dutyReview: pendingOnly.value ? "pending" : undefined,
      },
      status.value === "all" ? undefined : status.value,
    );
    if (generation !== listGeneration) return;
    rows.value = result.items;
    total.value = result.total;
  } catch (error) {
    if (generation === listGeneration) notify(error instanceof Error ? error.message : "员工加载失败", "error");
  } finally {
    if (generation === listGeneration) loading.value = false;
  }
}
async function loadCampuses() {
  campuses.value = await api.campuses({ page: 1, pageSize: 1000 });
}
watch([open, () => form.campusId, formal], async ([visible, campusId, manager], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  otherCampusNightWrite.value = false;
  if (!visible || !manager || !campusId || campusId === effectiveCampusId.value) return;
  try {
    const me = await api.rbacPermmenu(campusId);
    const writeGrants = campusId === me.account?.campusId ? me.perms : me.platformPerms ?? [];
    if (active) otherCampusNightWrite.value = !!me.nightAccess?.enabled &&
      (me.super || (me.perms.includes("GET /admin/night/stores") && writeGrants.includes("PATCH /admin/night/stores/:id")));
  } catch (error) {
    if (active) notify(error instanceof Error ? error.message : "校区权限加载失败", "error");
  }
}, { flush: "sync" });
watch([open, () => form.campusId, isManager], async ([visible, campusId, needed], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  buildings.value = [];
  if (!visible || !campusId || !needed) return;
  try {
    const options = await fetchAllPages(q => api.buildings({ ...q, campusId }));
    if (active) buildings.value = options;
  } catch (error) {
    if (active) notify(error instanceof Error ? error.message : "楼栋加载失败", "error");
  }
});
watch([open, () => form.campusId, formal, canAssignNight, storeRetry], async ([visible, campusId, needed, writable], _, onCleanup) => {
  let active = true;
  onCleanup(() => { active = false; });
  stores.value = [];
  storeError.value = "";
  storeLoading.value = false;
  if (!visible || !campusId || !needed || !writable) return;
  storeLoading.value = true;
  try {
    const options = await fetchAllPages(q => api.nightStores(undefined, q.page, q.pageSize, campusId));
    if (active) stores.value = options.filter(s => s.campusId === campusId);
  } catch (error) {
    if (active) storeError.value = error instanceof Error ? error.message : "夜店加载失败";
  } finally {
    if (active) storeLoading.value = false;
  }
});
function changeCampus() {
  form.buildingId = "";
  changeBuilding();
}
function showForm(row?: Staff) {
  if (saving.value) return;
  editing.value = row ?? null;
  reassigning.value = false;
  Object.assign(form, {
    campusId: row?.campusId ?? effectiveCampusId.value,
    name: row?.name ?? "",
    staffNo: row?.staffNo ?? "",
    phone: row?.phone ?? "",
    role: row?.role ?? "building-manager",
    status: row?.status ?? "online",
    buildingId: row ? assignedBuildingId(row) : "",
    duty: row?.role === "building-manager" ? managerDuty(row) : "",
  });
  open.value = true;
}
async function save() {
  if (saving.value) return;
  if (!form.campusId || !form.name.trim() || !form.staffNo.trim())
    return notify("请完整填写所属校区、姓名和工号", "error");
  // IKP0AP：联系电话新建必填（道哥共识：保证新员工可被联系），编辑补录可选；
  // 格式 11 位手机号或座机；清空=未录入（提交 null）
  const phone = form.phone.trim();
  if (!editing.value && !phone)
    return notify("请填写联系电话（用于订单异常时联系配送员）", "error");
  if (phone && !/^[0-9-]{3,20}$/.test(phone)) return notify("联系电话格式不正确", "error");
  const original = editing.value;
  const originalStores = original?.nightStores ?? [];
  const oldStoreId = originalStores[0]?.id ?? "";
  const needsNewAssignment = !original || original.campusId !== form.campusId || original.role !== form.role;
  const assignmentChanged = needsNewAssignment || reassigning.value ||
    (isManager.value && form.buildingId !== assignedBuildingId(original)) ||
    (formal.value && form.duty !== managerDuty(original));
  if (assignmentChanged && originalStores.length > 1)
    return notify("该员工负责多家夜店，请先在夜店详情逐店交接", "error");
  if (assignmentChanged && isManager.value && !form.buildingId)
    return notify("请选择负责楼栋", "error");
  if (assignmentChanged && formal.value) {
    if (!form.duty) return notify("请选择业务范围", "error");
    const reason = dutyUnavailable(form.duty);
    if (reason) return notify(reason, "error");
  }
  const dayDuty = !formal.value || form.duty !== "night";
  const needsStore = formal.value && (form.duty === "night" || form.duty === "both");
  const storeId = assignmentChanged ? (needsStore ? nightStoreId.value : "") : oldStoreId;
  const storeChanged = storeId !== oldStoreId;
  if (storeChanged && !canAssignNight.value)
    return notify("变更夜店负责人需要夜店管理权限", "error");
  saving.value = true;
  try {
    const body: StaffWriteBody = {
      campusId: form.campusId,
      name: form.name.trim(),
      staffNo: form.staffNo.trim(),
      phone: phone || null,
      role: form.role,
      status: form.status,
    };
    if (assignmentChanged && isManager.value) {
      const dayBuildingId = dayDuty ? form.buildingId : null;
      if (needsNewAssignment || dayBuildingId !== original?.buildingId)
        body.buildingId = dayBuildingId;
      if (formal.value && (needsNewAssignment || (original?.dayDuty !== false) !== dayDuty))
        body.dayDuty = dayDuty;
    }
    if (assignmentChanged && original?.role === "building-manager") {
      body.expectedDayDuty = original.dayDuty !== false;
      body.expectedDayBuildingId = original.buildingId;
      body.expectedNightStoreId = oldStoreId || null;
    }
    if (storeChanged) {
      body.nightStoreId = storeId || null;
      if (original) body.expectedNightStoreId = oldStoreId || null;
      if (oldStoreId) {
        try {
          await ElMessageBox.confirm(`确认交接「${originalStores[0].building.name}」夜店？后续夜店任务和提醒将按新分工发送。`, "夜店交接", { type: "warning", confirmButtonText: "确认交接" });
        } catch { return; }
        if (!open.value) return;
      }
    }
    editing.value
      ? await api.updateStaff(editing.value.id, body)
      : await api.createStaff(body);
    open.value = false;
    notify(editing.value ? "员工账号已更新" : "员工账号已创建");
    await load();
  } catch (error) {
    notify(error instanceof Error ? error.message : "保存失败", "error");
  } finally {
    saving.value = false;
  }
}
async function confirmDuties(row: Staff) {
  if (!row.dutyReviewPending || saving.value) return;
  if (needsReassignment(row)) {
    showForm(row);
    return;
  }
  const stores = row.nightStores ?? [];
  const day = row.dayDuty === false ? "无白天职责" : `白天负责${row.building || "待分配楼栋"}`;
  const night = stores.map(s => s.building.name).join("、");
  const scope = effectiveCampusId.value;
  saving.value = true;
  try {
    await ElMessageBox.confirm(`${row.name}：${day}，夜店负责${night || "待分配门店"}。请核对后确认。`, "核对楼长职责", {
      confirmButtonText: "确认分工", cancelButtonText: "取消",
    });
    if (scope !== effectiveCampusId.value) return;
    const body: Partial<StaffWriteBody> = {
      confirmDuties: true,
      expectedDayDuty: row.dayDuty !== false,
      expectedDayBuildingId: row.buildingId ?? null,
      expectedNightStoreId: stores[0]?.id ?? null,
    };
    await api.updateStaff(row.id, body);
    notify("楼长职责已核对");
    await load();
  } catch (error) {
    if (error !== "cancel" && error !== "close")
      notify(error instanceof Error ? error.message : "核对失败", "error");
  } finally {
    saving.value = false;
  }
}
async function remove(row: Staff) {
  try {
    await ElMessageBox.confirm(`确认删除员工「${row.name}」？`, "删除员工", {
      type: "warning",
      confirmButtonText: "确认删除",
      cancelButtonText: "取消",
    });
    await api.deleteStaff(row.id);
    notify("员工账号已删除");
    await load();
  } catch (error) {
    if (error !== "cancel" && error !== "close")
      notify(error instanceof Error ? error.message : "删除失败", "error");
  }
}
watch([page, pageSize], load);
watch([status, role, dutyFilter, pendingOnly], () => {
  if (page.value === 1) void load();
  else page.value = 1;
});
watch(effectiveCampusId, () => {
  open.value = false;
  rows.value = [];
  if (page.value === 1) void load();
  else page.value = 1;
});
onMounted(async () => {
  await Promise.all([load(), loadCampuses()]);
});
</script>
<template>
  <AdminPageShell
    title="履约人员"
    eyebrow="TEAM PERFORMANCE"
    description="楼长与配送员账号状态、绩效和服务范围。"
  >
    <template #actions
      ><ElButton
        v-if="hasPerm('POST /admin/staff')"
        type="primary"
        @click="showForm()"
        >新增员工</ElButton
      ></template
    >
    <section
      class="admin-filter-panel admin-filter-panel--split"
      aria-label="履约人员筛选"
    >
      <ElTabs v-model="status" class="staff-tabs"
        ><ElTabPane
          v-for="tab in STAFF_STATUS_TABS"
          :key="tab.key"
          :label="tab.label"
          :name="tab.key"
      /></ElTabs>
      <ElForm
        class="admin-filter-form staff-filters"
        label-position="top"
        @submit.prevent="
          page = 1;
          load();
        "
        ><ElRow :gutter="12" align="bottom"
          ><ElCol :xs="24" :sm="6"
            ><ElInput
              v-model="keyword"
              clearable
              placeholder="搜索姓名或工号" /></ElCol
          ><ElCol :xs="24" :sm="5"
            ><ElSelect v-model="role" clearable placeholder="全部角色"
              ><ElOption
                v-for="item in ROLE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value" /></ElSelect></ElCol
          ><ElCol :xs="24" :sm="6"
            ><ElSelect v-model="dutyFilter" clearable placeholder="全部楼长职责">
              <ElOption v-for="(label, value) in DUTY_LABELS" :key="value" :label="label" :value="value" />
            </ElSelect></ElCol
          ><ElCol :xs="16" :sm="5">
            <ElCheckbox v-model="pendingOnly">职责待核对</ElCheckbox>
          </ElCol><ElCol :xs="8" :sm="2"
            ><ElFormItem label=" "
              ><ElButton native-type="submit" type="primary"
                >查询</ElButton
              ></ElFormItem
            ></ElCol
          ></ElRow
        ></ElForm
      >
    </section>
    <section class="admin-table-panel" aria-label="履约人员列表">
      <ElTable v-loading="loading" :data="rows" row-key="id"
        ><ElTableColumn prop="staffNo" label="工号" width="130" /><ElTableColumn
          prop="name"
          label="姓名"
          min-width="120"
        /><ElTableColumn
          label="电话"
          width="130"
          ><template #default="{ row }">{{
            asStaff(row).phone || "—"
          }}</template></ElTableColumn
        ><ElTableColumn
          prop="roleText"
          label="角色"
          min-width="130"
        /><ElTableColumn
          label="业务范围"
          min-width="140"
        ><template #default="{ row }">
            <template v-if="row.role === 'building-manager'">{{ DUTY_LABELS[managerDuty(asStaff(row))] }}</template>
            <template v-else-if="row.role === 'intern-building-manager'">仅白天店</template>
            <template v-else>配送</template>
            <ElTag v-if="row.dutyReviewPending" type="warning" size="small">待核对</ElTag>
          </template></ElTableColumn
        ><ElTableColumn label="服务范围" min-width="180">
          <template #default="{ row }">
            <template v-if="row.role === 'building-manager'">
              <div v-if="row.dayDuty !== false">白天 · {{ row.buildingId ? row.building : '待分配楼栋' }}</div>
              <div v-for="store in asStaff(row).nightStores" :key="store.id">夜店 · {{ store.building.name }}</div>
              <div v-if="row.dayDuty === false && !row.nightStores?.length">夜店待分配</div>
            </template>
            <template v-else>{{ row.building }}</template>
          </template>
        </ElTableColumn
        ><ElTableColumn
          prop="completedToday"
          label="今日完成"
          width="100"
        /><ElTableColumn
          prop="onTimeRate"
          label="准时率"
          width="100"
        /><ElTableColumn label="状态" width="110"
          ><template #default="{ row }"
            ><ElTag>{{
              STAFF_STATUS_LABEL[row.status] ?? row.status
            }}</ElTag></template
          ></ElTableColumn
        ><ElTableColumn label="操作" width="190" fixed="right"
          ><template #default="{ row }"
            ><ElButton
              v-if="hasPerm('PATCH /admin/staff/:id')"
              link
              type="primary"
              @click="showForm(asStaff(row))"
              >编辑</ElButton
            ><ElButton v-if="row.dutyReviewPending && hasPerm('PATCH /admin/staff/:id')" link type="primary" :disabled="saving" @click="confirmDuties(asStaff(row))">核对分工</ElButton
            ><ElButton
              v-if="hasPerm('DELETE /admin/staff/:id')"
              link
              type="danger"
              @click="remove(asStaff(row))"
              >删除</ElButton
            ></template
          ></ElTableColumn
        ></ElTable
      >
      <AdminPagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total="total"
      />
    </section>
    <ElDialog
      v-model="open"
      :title="editing ? '编辑员工账号' : '新增员工账号'"
      width="min(680px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
      ><ElForm label-position="top" :disabled="saving"
        ><ElRow :gutter="16"
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="所属校区"
              ><ElSelect v-model="form.campusId" filterable @change="changeCampus"
                ><ElOption
                  v-for="item in campuses"
                  :key="item.id"
                  :label="item.name"
                  :value="item.id" /></ElSelect></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="姓名"
              ><ElInput v-model="form.name" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="工号"
              ><ElInput v-model="form.staffNo" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="联系电话"
              ><ElInput
                v-model="form.phone"
                maxlength="20"
                placeholder="手机号或座机，可留空" /></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="角色"
              ><ElSelect v-model="form.role"
                ><ElOption
                  v-for="item in ROLE_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value" /></ElSelect></ElFormItem></ElCol
          ><ElCol :xs="24" :sm="12"
            ><ElFormItem label="状态"
              ><ElSelect v-model="form.status"
                ><ElOption label="在线" value="online" /><ElOption
                  label="暂停"
                  value="paused" /><ElOption
                  label="离线"
                  value="offline" /></ElSelect></ElFormItem></ElCol
          >
          <ElCol v-if="showLegacyAssignment && editing" :span="24">
            <ElFormItem label="当前分工">
              <div>
                <div>白天 · {{ editing.dayDuty === false ? '无' : editing.building || '待分配楼栋' }}</div>
                <div>夜店 · {{ editing.nightStores?.map(s => s.building.name).join('、') }}</div>
                <span v-if="(editing.nightStores?.length ?? 0) > 1">该楼长负责多家夜店，请先在夜店详情逐店交接。</span>
                <ElButton v-else link type="primary" @click="beginReassignment">调整分工</ElButton>
              </div>
            </ElFormItem>
          </ElCol>
          <template v-else-if="isManager">
            <ElCol :span="24">
              <ElFormItem label="负责楼栋">
                <ElSelect v-model="form.buildingId" filterable clearable placeholder="请选择负责楼栋" @change="changeBuilding">
                  <ElOption v-for="item in buildings" :key="item.id" :label="item.name" :value="item.id" />
                </ElSelect>
              </ElFormItem>
            </ElCol>
            <ElCol v-if="formal" :span="24">
              <ElFormItem label="业务范围">
                <ElRadioGroup v-model="form.duty">
                  <ElRadioButton v-for="(label, value) in DUTY_LABELS" :key="value" :value="value"
                    :disabled="!!dutyUnavailable(value)">{{ label }}</ElRadioButton>
                </ElRadioGroup>
                <div v-if="form.buildingId" class="duty-hints" aria-live="polite">
                  <div v-for="hint in dutyHints" :key="hint">{{ hint }}</div>
                  <ElButton v-if="storeError" link type="primary" @click="storeRetry++">重新加载夜店</ElButton>
                  <div v-if="(form.duty === 'night' || form.duty === 'both') && nightStoreId">
                    负责夜店 · {{ buildingStore?.buildingName || currentStoreInBuilding?.building.name }}
                  </div>
                </div>
              </ElFormItem>
            </ElCol>
          </template></ElRow></ElForm
      ><template #footer
        ><ElButton :disabled="saving" @click="open = false">取消</ElButton
        ><ElButton type="primary" :loading="saving" @click="save"
          >保存</ElButton
        ></template
      ></ElDialog
    >
  </AdminPageShell>
</template>
<style scoped>
.duty-hints {
  flex-basis: 100%;
  color: var(--el-text-color-secondary);
  font-size: var(--el-font-size-small);
  line-height: 1.6;
}
.staff-tabs {
  flex: 1 1 auto;
  min-width: 0;
}
.staff-filters {
  flex-basis: 840px !important;
}
.el-select {
  width: 100%;
}
@media (max-width: 1280px) {
  .staff-filters {
    flex-basis: auto !important;
  }
}
</style>
