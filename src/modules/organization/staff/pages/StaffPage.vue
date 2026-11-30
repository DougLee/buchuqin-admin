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
  duty: "day" as ManagerDuty,
  nightStoreId: "",
});
const isManager = computed(() =>
  ["building-manager", "intern-building-manager"].includes(form.role),
);
const formal = computed(() => form.role === "building-manager");
const needsDayBuilding = computed(() => isManager.value && (!formal.value || form.duty !== "night"));
const needsNightStore = computed(() => formal.value && form.duty !== "day");
const otherCampusNightWrite = ref(false);
const canAssignNight = computed(() => form.campusId === effectiveCampusId.value
  ? hasPerm("GET /admin/night/stores") && (form.campusId === sessionUser.value?.campusId
    ? hasPerm("PATCH /admin/night/stores/:id") : hasPlatformPerm("PATCH /admin/night/stores/:id"))
  : otherCampusNightWrite.value);
const stores = ref<NightStoreRow[]>([]);
const storeLoading = ref(false);
const storeError = ref("");
const storeRetry = ref(0);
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
watch([open, () => form.campusId, needsDayBuilding], async ([visible, campusId, needed], _, onCleanup) => {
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
watch([open, () => form.campusId, needsNightStore, canAssignNight, storeRetry], async ([visible, campusId, needed, writable], _, onCleanup) => {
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
  form.nightStoreId = "";
}
function showForm(row?: Staff) {
  if (saving.value) return;
  editing.value = row ?? null;
  Object.assign(form, {
    campusId: row?.campusId ?? effectiveCampusId.value,
    name: row?.name ?? "",
    staffNo: row?.staffNo ?? "",
    phone: row?.phone ?? "",
    role: row?.role ?? "building-manager",
    status: row?.status ?? "online",
    buildingId: row?.buildingId ?? "",
    duty: row ? managerDuty(row) : "day",
    nightStoreId: row?.nightStores?.[0]?.id ?? "",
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
  const storeId = needsNightStore.value ? form.nightStoreId : "";
  const storeChanged = storeId !== oldStoreId;
  const needsNewAssignment = !original || original.campusId !== form.campusId || original.role !== form.role;
  if (needsDayBuilding.value && !form.buildingId && (needsNewAssignment || original?.dayDuty === false))
    return notify("请选择白天负责楼栋", "error");
  if (needsNightStore.value && !storeId && (needsNewAssignment || original?.dayDuty !== false || oldStoreId))
    return notify("请选择负责的夜店", "error");
  if (storeChanged && !canAssignNight.value)
    return notify("变更夜店负责人需要夜店管理权限", "error");
  if (storeChanged && originalStores.length > 1)
    return notify("该员工负责多家夜店，请先在夜店详情逐店交接", "error");
  if (storeChanged && storeId && !stores.value.some(store => store.id === storeId && (!store.manager || store.manager.id === original?.id)))
    return notify("请选择本校区可绑定的夜店", "error");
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
    if (needsDayBuilding.value && (needsNewAssignment || (form.buildingId || null) !== original?.buildingId))
      body.buildingId = form.buildingId || null;
    if (formal.value && (needsNewAssignment || (original?.dayDuty !== false) !== needsDayBuilding.value))
      body.dayDuty = needsDayBuilding.value;
    if (formal.value && !needsDayBuilding.value && (needsNewAssignment || original?.dayDuty !== false))
      body.buildingId = null;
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
          label="负责业务"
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
      ><ElForm label-position="top"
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
          ><ElCol v-if="formal" :span="24">
            <ElFormItem label="负责业务">
              <ElRadioGroup v-model="form.duty">
                <ElRadioButton v-for="(label, value) in DUTY_LABELS" :key="value" :label="value"
                  :disabled="!canAssignNight && ((value !== 'day') !== !!editing?.nightStores?.length)">{{ label }}</ElRadioButton>
              </ElRadioGroup>
            </ElFormItem>
          </ElCol
          ><ElCol v-if="needsDayBuilding" :xs="24" :sm="12"
            ><ElFormItem label="白天负责楼栋"
              ><ElSelect v-model="form.buildingId" clearable
                ><ElOption
                  v-for="item in buildings"
                  :key="item.id"
                  :label="item.name"
                  :value="
                    item.id
                  " /></ElSelect></ElFormItem></ElCol>
          <ElCol v-if="needsNightStore" :xs="24" :sm="12">
            <ElFormItem label="负责夜店">
              <template v-if="!canAssignNight || (editing?.nightStores?.length ?? 0) > 1">
                {{ editing?.nightStores?.map(s => s.building.name).join('、') || '待分配' }}
              </template>
              <template v-else>
                <ElSelect v-model="form.nightStoreId" filterable :loading="storeLoading" placeholder="请选择夜店" no-data-text="本校区暂无夜店，可先在夜店管理中建店">
                  <ElOption v-for="store in stores" :key="store.id" :value="store.id"
                    :label="store.manager && store.manager.id !== editing?.id ? store.buildingName + '（' + store.manager.name + '负责）' : store.buildingName"
                    :disabled="!!store.manager && store.manager.id !== editing?.id" />
                </ElSelect>
                <div v-if="storeError" role="alert">{{ storeError }} <ElButton link @click="storeRetry++">重试</ElButton></div>
              </template>
            </ElFormItem>
          </ElCol></ElRow></ElForm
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
