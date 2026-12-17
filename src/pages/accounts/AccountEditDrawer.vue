<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "../../api";
import type { AccountGrant, AdminAccount, Campus, RbacRole } from "../../types";
import { notify } from "../../utils/feedback";

export type AccountCampusOption = Pick<Campus, "id" | "name" | "shortName"> & {
  organizationId?: string | null;
};

export interface AccountOrgOption {
  id: string;
  name: string;
  shortName?: string;
}

const props = defineProps<{
  modelValue: boolean;
  editingAccount: AdminAccount | null;
  roleOptions: RbacRole[];
  campusOptions: AccountCampusOption[];
  orgOptions: AccountOrgOption[];
}>();

const emit = defineEmits<{
  "update:modelValue": [open: boolean];
  saved: [];
}>();

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (open: boolean) => {
    if (!open && drawerSaving.value) return;
    emit("update:modelValue", open);
  },
});

const drawerSaving = ref(false);
const editingId = computed(() => props.editingAccount?.id ?? null);

const form = ref({
  username: "",
  password: "",
  nickname: "",
  status: "active" as "active" | "disabled",
  /** IKKRMP 账号层级与组织固定（平台/组织/校区；空=历史推导） */
  orgLevel: "" as "" | "platform" | "org" | "campus",
  organizationId: "",
});

/**
 * 角色只描述“能做什么”，每个账号只允许选择一个角色；
 * 数据边界由账号统一描述，提交时再按范围展开成 API grants。
 */
const selectedRoleCodes = ref<string[]>([]);
const selectedCampusIds = ref<string[]>([]);
const campusFilterOrgId = ref("");

const singleCampusRoleCodes = new Set([
  "campus-admin",
  "campus-operator",
  "campus-operations",
]);
const requiresSingleCampus = computed(() =>
  selectedRoleCodes.value.some((code) => singleCampusRoleCodes.has(code)),
);

function showDrawerError(message: string) {
  notify(message, "error");
}

function orgLabel(id?: string | null): string {
  if (!id) return "—";
  const hit = props.orgOptions.find((o) => o.id === id);
  return hit?.shortName || hit?.name || id;
}

function campusLabel(id?: string | null): string {
  if (!id) return "—";
  const hit = props.campusOptions.find((c) => c.id === id);
  return hit?.shortName || hit?.name || id;
}

const groupedCampuses = computed(() =>
  campusFilterOrgId.value
    ? props.campusOptions.filter(
        (c) => c.organizationId === campusFilterOrgId.value,
      )
    : [],
);

function inferCampusOrganization(campusIds: string[]): string {
  const organizationIds = new Set(
    props.campusOptions
      .filter((campus) => campusIds.includes(campus.id))
      .map((campus) => campus.organizationId)
      .filter((organizationId): organizationId is string =>
        Boolean(organizationId),
      ),
  );
  return organizationIds.size === 1 ? [...organizationIds][0] : "";
}

function changeCampusOrganization(organizationId: string) {
  campusFilterOrgId.value = organizationId;
  selectedCampusIds.value = organizationId
    ? selectedCampusIds.value.filter((campusId) =>
        props.campusOptions.some(
          (campus) =>
            campus.id === campusId && campus.organizationId === organizationId,
        ),
      )
    : [];
}

function initForm(row: AdminAccount | null) {
  if (!row) {
    form.value = {
      username: "",
      password: "",
      nickname: "",
      status: "active",
      orgLevel: "campus",
      organizationId: "",
    };
    selectedRoleCodes.value = [];
    selectedCampusIds.value = [];
    campusFilterOrgId.value = "";
    return;
  }
  form.value = {
    username: row.username,
    password: "",
    nickname: row.nickname,
    status: row.status,
    orgLevel:
      row.orgLevel ??
      (row.grants?.some((g) => g.scope === "platform") ? "platform" : "campus"),
    organizationId: row.organizationId ?? "",
  };
  selectedRoleCodes.value = [
    ...new Set((row.grants ?? []).map((g) => g.roleCode)),
  ].slice(0, 1);
  selectedCampusIds.value = [
    ...new Set(
      (row.grants ?? []).flatMap((g) => (g.campusId ? [g.campusId] : [])),
    ),
  ];
  campusFilterOrgId.value =
    row.organizationId ?? inferCampusOrganization(selectedCampusIds.value);
}

watch(
  () => [props.modelValue, props.editingAccount] as const,
  ([open, row]) => {
    if (open) initForm(row);
  },
  { immediate: true },
);

watch(
  () => props.campusOptions,
  () => {
    if (
      props.modelValue &&
      form.value.orgLevel === "campus" &&
      !campusFilterOrgId.value &&
      selectedCampusIds.value.length
    ) {
      campusFilterOrgId.value = inferCampusOrganization(selectedCampusIds.value);
    }
  },
);

/** 内置超管：不可编辑授权（后端通配全权限），下拉标「内置」 */
function roleOptionLabel(r: RbacRole): string {
  return r.builtin && r.code === "super-admin"
    ? "超级管理员(内置)"
    : `${r.name}${r.builtin ? "(内置)" : ""}`;
}

function roleNameOf(code: string): string {
  return props.roleOptions.find((r) => r.code === code)?.name ?? code;
}

function toggleRole(code: string) {
  const adding = !selectedRoleCodes.value.includes(code);
  selectedRoleCodes.value = adding ? [code] : [];
  if (adding && singleCampusRoleCodes.has(code)) {
    form.value.orgLevel = "campus";
    form.value.organizationId = "";
    selectedCampusIds.value = selectedCampusIds.value.slice(0, 1);
  }
}

function toggleCampus(id: string) {
  if (requiresSingleCampus.value) {
    selectedCampusIds.value = selectedCampusIds.value.includes(id) ? [] : [id];
    return;
  }
  selectedCampusIds.value = selectedCampusIds.value.includes(id)
    ? selectedCampusIds.value.filter((item) => item !== id)
    : [...selectedCampusIds.value, id];
}

function setOrgLevel(level: "platform" | "org" | "campus") {
  if (requiresSingleCampus.value && level !== "campus") {
    showDrawerError("校区管理员或校区运营只能绑定一个指定校区");
    return;
  }
  form.value.orgLevel = level;
  if (level !== "org") form.value.organizationId = "";
}

function validateGrants(): string | null {
  if (selectedRoleCodes.value.length !== 1) return "请选择一个角色";
  if (requiresSingleCampus.value && form.value.orgLevel !== "campus")
    return "校区管理员或校区运营的数据范围只能设置为指定校区";
  if (form.value.orgLevel === "campus" && !campusFilterOrgId.value)
    return "请先选择校区所属组织";
  if (form.value.orgLevel === "campus" && !selectedCampusIds.value.length)
    return "请选择该账号可以管理的校区";
  if (requiresSingleCampus.value && selectedCampusIds.value.length !== 1)
    return "校区管理员或校区运营只能管理一个校区";
  return null;
}

const authorizationSummary = computed(() => {
  const roles = selectedRoleCodes.value.map(roleNameOf);
  const roleText = roles.length ? roles.join("、") : "尚未选择角色";
  if (form.value.orgLevel === "platform")
    return `${roleText}，可在平台全部组织和校区生效`;
  if (form.value.orgLevel === "org")
    return `${roleText}，仅在 ${form.value.organizationId ? orgLabel(form.value.organizationId) : "所选组织"} 内生效`;
  if (!campusFilterOrgId.value)
    return `${roleText}，请先选择组织，再选择该组织下的校区`;
  const campuses = selectedCampusIds.value.map(campusLabel);
  return campuses.length
    ? `${roleText}，仅在 ${orgLabel(campusFilterOrgId.value)} 的 ${campuses.join("、")} 生效`
    : `${roleText}，已选择 ${orgLabel(campusFilterOrgId.value)}，请继续选择校区`;
});

async function submitDrawer() {
  if (!editingId.value) {
    if (!form.value.username.trim()) return showDrawerError("请输入账号名");
    if (form.value.password.length < 8)
      return showDrawerError("初始密码至少 8 位");
  } else if (form.value.password && form.value.password.length < 8) {
    return showDrawerError("重置密码至少 8 位");
  }
  if (form.value.orgLevel === "org" && !form.value.organizationId)
    return showDrawerError("组织级账号必须选择所属组织");
  const grantError = validateGrants();
  if (grantError) return showDrawerError(grantError);
  const scope = form.value.orgLevel === "campus" ? "campus" : "platform";
  const grantCampuses = scope === "campus" ? selectedCampusIds.value : [null];
  const grants: AccountGrant[] = selectedRoleCodes.value.flatMap((roleCode) =>
    grantCampuses.map((campusId) => ({
      roleCode,
      roleName: roleNameOf(roleCode),
      roleStatus: "active" as const,
      scope,
      campusId,
    })),
  );
  drawerSaving.value = true;
  try {
    if (editingId.value) {
      await api.updateAccount(editingId.value, {
        nickname: form.value.nickname.trim(),
        status: form.value.status,
        ...(form.value.password ? { password: form.value.password } : {}),
        orgLevel: form.value.orgLevel || null,
        organizationId:
          form.value.orgLevel === "org" ? form.value.organizationId : null,
        grants,
      });
      notify("账号已更新");
    } else {
      await api.createAccount({
        username: form.value.username.trim(),
        password: form.value.password,
        nickname: form.value.nickname.trim() || undefined,
        orgLevel: form.value.orgLevel || null,
        organizationId:
          form.value.orgLevel === "org" ? form.value.organizationId : null,
        grants,
      });
      notify("账号已创建");
    }
    emit("update:modelValue", false);
    emit("saved");
  } catch (e) {
    showDrawerError(e instanceof Error ? e.message : "保存失败");
  } finally {
    drawerSaving.value = false;
  }
}
</script>

<template>
  <ElDialog
    v-model="dialogOpen"
    class="account-dialog account-edit-dialog"
    :title="editingId ? `编辑账号 ${form.username}` : '新建账号'"
    width="min(760px, calc(100vw - 32px))"
    align-center
    destroy-on-close
    modal-class="account-dialog-overlay"
    :show-close="!drawerSaving"
    :close-on-click-modal="!drawerSaving"
    :close-on-press-escape="!drawerSaving"
  >
    <ElForm class="account-form" label-position="top">
      <ElRow :gutter="16">
        <ElCol :xs="24" :sm="12"
          ><ElFormItem label="账号">
            <ElInput
              v-model="form.username"
              :disabled="!!editingId"
              placeholder="3-20 位字母/数字/下划线"
            /> </ElFormItem
        ></ElCol>
        <ElCol :xs="24" :sm="12"
          ><ElFormItem
            :label="editingId ? '重置密码（留空不改）' : '初始密码'"
          >
            <ElInput
              v-model="form.password"
              type="password"
              show-password
              placeholder="至少 8 位"
              autocomplete="new-password"
            /> </ElFormItem
        ></ElCol>
        <ElCol :xs="24" :sm="12"
          ><ElFormItem label="昵称">
            <ElInput
              v-model="form.nickname"
              placeholder="如：仓储小王"
            /> </ElFormItem
        ></ElCol>
        <ElCol v-if="editingId" :xs="24" :sm="12"
          ><ElFormItem label="状态">
            <ElSelect v-model="form.status" class="full-width">
              <ElOption label="启用" value="active" />
              <ElOption label="停用（立即失去后台访问）" value="disabled" />
            </ElSelect> </ElFormItem
        ></ElCol>
      </ElRow>
    </ElForm>
    <section class="permission-builder" aria-labelledby="permission-heading">
      <div class="permission-heading">
        <div>
          <p class="step-kicker">权限设置</p>
          <h3 id="permission-heading">这个账号能做什么、能看哪里</h3>
        </div>
        <span class="selection-count">{{
          selectedRoleCodes.length
            ? `已选择：${roleNameOf(selectedRoleCodes[0])}`
            : "尚未选择角色"
        }}</span>
      </div>

      <fieldset class="permission-step">
        <legend><span>1</span>选择角色</legend>
        <p class="step-help">
          角色决定账号可使用的功能，每个账号只能选择一个角色。
        </p>
        <div class="role-choice-grid" role="radiogroup" aria-label="账号角色">
          <button
            v-for="r in roleOptions"
            :key="r.code"
            type="button"
            role="radio"
            class="role-choice"
            :class="{ selected: selectedRoleCodes.includes(r.code) }"
            :disabled="r.status === 'disabled'"
            :aria-checked="selectedRoleCodes.includes(r.code)"
            @click="toggleRole(r.code)"
          >
            <span class="choice-check" aria-hidden="true">
              <svg
                v-if="selectedRoleCodes.includes(r.code)"
                viewBox="0 0 24 24"
              >
                <path d="m5 12 4 4L19 6" />
              </svg>
            </span>
            <span class="choice-copy">
              <strong>{{ roleOptionLabel(r) }}</strong>
              <small>{{
                r.remark || (r.builtin ? "系统预设角色" : "自定义角色")
              }}</small>
            </span>
            <span v-if="r.status === 'disabled'" class="role-state"
              >已停用</span
            >
          </button>
        </div>
      </fieldset>

      <fieldset class="permission-step">
        <legend><span>2</span>设置数据范围</legend>
        <p class="step-help">
          {{
            requiresSingleCampus
              ? "校区管理员和校区运营只能绑定一个校区。"
              : "数据范围属于账号本身。"
          }}
        </p>
        <div
          class="scope-options"
          role="radiogroup"
          aria-label="账号数据范围"
        >
          <button
            type="button"
            role="radio"
            :disabled="requiresSingleCampus"
            :aria-checked="form.orgLevel === 'platform'"
            :class="{ selected: form.orgLevel === 'platform' }"
            @click="setOrgLevel('platform')"
          >
            <strong>整个平台</strong><small>访问所有组织和校区</small>
          </button>
          <button
            type="button"
            role="radio"
            :disabled="requiresSingleCampus"
            :aria-checked="form.orgLevel === 'org'"
            :class="{ selected: form.orgLevel === 'org' }"
            @click="setOrgLevel('org')"
          >
            <strong>整个组织</strong><small>访问某个组织下的全部校区</small>
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="form.orgLevel === 'campus'"
            :class="{ selected: form.orgLevel === 'campus' }"
            @click="setOrgLevel('campus')"
          >
            <strong>指定校区</strong
            ><small>{{
              requiresSingleCampus
                ? "先选组织，再选择一个校区"
                : "先选组织，再选择其中一个或多个校区"
            }}</small>
          </button>
        </div>

        <div v-if="form.orgLevel === 'org'" class="scope-detail">
          <label for="account-organization">选择组织</label>
          <ElSelect
            id="account-organization"
            v-model="form.organizationId"
            class="scope-select"
            placeholder="请选择组织"
          >
            <ElOption
              v-for="o in orgOptions"
              :key="o.id"
              :label="o.shortName || o.name"
              :value="o.id"
            />
          </ElSelect>
        </div>

        <div
          v-if="form.orgLevel === 'campus'"
          class="scope-detail campus-cascade"
        >
          <div class="cascade-step">
            <div class="cascade-step-heading">
              <span>1</span>
              <div>
                <strong>选择组织</strong><small>校区必须属于同一个组织</small>
              </div>
            </div>
            <ElSelect
              id="campus-org-filter"
              :model-value="campusFilterOrgId"
              class="campus-org-select"
              placeholder="请选择组织"
              aria-label="选择校区所属组织"
              @change="changeCampusOrganization"
            >
              <ElOption
                v-for="o in orgOptions"
                :key="o.id"
                :label="o.shortName || o.name"
                :value="o.id"
              />
            </ElSelect>
          </div>
          <div class="cascade-step" :class="{ disabled: !campusFilterOrgId }">
            <div class="campus-picker-toolbar">
              <div class="cascade-step-heading">
                <span>2</span>
                <div>
                  <strong>选择校区</strong
                  ><small>{{
                    campusFilterOrgId
                      ? `仅显示 ${orgLabel(campusFilterOrgId)} 的校区`
                      : "完成上一步后可选择"
                  }}</small>
                </div>
              </div>
            </div>
            <div v-if="campusFilterOrgId" class="campus-choice-grid">
              <button
                v-for="c in groupedCampuses"
                :key="c.id"
                type="button"
                :role="requiresSingleCampus ? 'radio' : undefined"
                class="campus-choice"
                :class="{ selected: selectedCampusIds.includes(c.id) }"
                :aria-checked="
                  requiresSingleCampus
                    ? selectedCampusIds.includes(c.id)
                    : undefined
                "
                :aria-pressed="
                  requiresSingleCampus
                    ? undefined
                    : selectedCampusIds.includes(c.id)
                "
                @click="toggleCampus(c.id)"
              >
                <span class="choice-check" aria-hidden="true">
                  <svg
                    v-if="selectedCampusIds.includes(c.id)"
                    viewBox="0 0 24 24"
                  >
                    <path d="m5 12 4 4L19 6" />
                  </svg>
                </span>
                <span
                  ><strong>{{ c.shortName || c.name }}</strong
                  ><small>{{ orgLabel(c.organizationId) }}</small></span
                >
              </button>
              <p v-if="!groupedCampuses.length" class="empty-choice">
                当前组织下没有可授权校区
              </p>
            </div>
            <div v-else class="campus-prerequisite">
              请先选择组织，再选择校区
            </div>
          </div>
        </div>
      </fieldset>

      <div class="authorization-summary" role="status">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 3 4 6v5c0 5 3.4 8.2 8 10 4.6-1.8 8-5 8-10V6l-8-3Zm-3 9 2 2 4-5"
          />
        </svg>
        <div>
          <strong>授权结果</strong>
          <p>{{ authorizationSummary }}</p>
        </div>
      </div>
    </section>
    <template #footer>
      <div class="account-dialog-actions">
        <ElButton :disabled="drawerSaving" @click="dialogOpen = false"
          >取消</ElButton
        >
        <ElButton
          type="primary"
          :loading="drawerSaving"
          @click="submitDrawer"
        >
          {{ editingId ? "保存修改" : "创建账号" }}
        </ElButton>
      </div>
    </template>
  </ElDialog>
</template>

<style scoped>
.full-width,
.scope-select {
  width: 100%;
}
.account-dialog-actions {
  display: flex;
  gap: 10px;
}
.account-dialog-actions :deep(.el-button) {
  min-height: 44px;
  flex: 1;
  border-radius: 10px;
  font-weight: 700;
}
.account-dialog-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.permission-builder {
  margin-top: 22px;
  border-top: 1px solid var(--line);
  padding-top: 20px;
}
.permission-heading,
.campus-picker-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.step-kicker {
  margin: 0 0 4px;
  color: var(--green);
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.08em;
}
.permission-heading h3 {
  margin: 0;
  color: #153628;
  font-size: 16px;
}
.selection-count {
  flex: 0 0 auto;
  border-radius: 999px;
  background: #edf7f2;
  padding: 6px 10px;
  color: #21644d;
  font-size: 11px;
  font-weight: 700;
}
.permission-step {
  margin: 20px 0 0;
  border: 0;
  padding: 0;
}
.permission-step legend {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  color: #153628;
  font-size: 13px;
  font-weight: 800;
}
.permission-step legend span {
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: 50%;
  background: #175c45;
  color: #fff;
  font-size: 11px;
}
.step-help {
  margin: 6px 0 10px 32px;
  color: #61736a;
  font-size: 12px;
  line-height: 1.55;
}
.role-choice-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.role-choice,
.campus-choice,
.scope-options button {
  cursor: pointer;
  transition:
    border-color 180ms ease,
    background-color 180ms ease,
    box-shadow 180ms ease;
}
.role-choice {
  display: flex;
  min-height: 64px;
  align-items: center;
  gap: 10px;
  border: 1px solid #d8e3dd;
  border-radius: 12px;
  background: #fff;
  padding: 10px 12px;
  text-align: left;
}
.role-choice:hover:not(:disabled),
.campus-choice:hover,
.scope-options button:hover {
  border-color: #82aa99;
  background: #f7fbf9;
}
.role-choice.selected,
.campus-choice.selected,
.scope-options button.selected {
  border-color: #247558;
  background: #f0f8f4;
  box-shadow: 0 0 0 2px #24755816;
}
.role-choice:focus-visible,
.campus-choice:focus-visible,
.scope-options button:focus-visible {
  outline: 3px solid #3b82f640;
  outline-offset: 2px;
}
.role-choice:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}
.choice-check {
  display: grid;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  place-items: center;
  border: 1.5px solid #a9bbb2;
  border-radius: 6px;
  background: #fff;
}
.selected > .choice-check {
  border-color: #247558;
  background: #247558;
}
.choice-check svg {
  width: 14px;
  fill: none;
  stroke: #fff;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 2.5;
}
.choice-copy,
.campus-choice > span:last-child {
  display: grid;
  min-width: 0;
  gap: 3px;
}
.choice-copy strong,
.campus-choice strong {
  overflow: hidden;
  color: #153628;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.choice-copy small,
.campus-choice small {
  overflow: hidden;
  color: #61736a;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.role-state {
  margin-left: auto;
  color: #9a5a35;
  font-size: 10px;
}
.scope-options {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.scope-options button {
  display: grid;
  min-height: 68px;
  gap: 4px;
  border: 1px solid #d8e3dd;
  border-radius: 12px;
  background: #fff;
  padding: 11px 12px;
  color: #153628;
  text-align: left;
}
.scope-options strong {
  font-size: 13px;
}
.scope-options small {
  color: #61736a;
  font-size: 10px;
  line-height: 1.45;
}
.scope-detail {
  margin-top: 10px;
  border: 1px solid #dfe9e4;
  border-radius: 12px;
  background: #f9fbfa;
  padding: 12px;
}
.scope-detail > label,
.campus-picker-toolbar > label {
  color: #354b40;
  font-size: 12px;
  font-weight: 700;
}
.scope-select {
  margin-top: 7px;
}
.campus-cascade {
  display: grid;
  gap: 12px;
  padding: 14px;
}
.cascade-step {
  border: 1px solid #dce7e1;
  border-radius: 11px;
  background: #fff;
  padding: 12px;
}
.cascade-step.disabled {
  border-style: dashed;
  background: #f6f8f7;
}
.cascade-step-heading {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}
.cascade-step-heading > span {
  display: grid;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  place-items: center;
  border-radius: 50%;
  background: #e6f1ec;
  color: #175c45;
  font-size: 11px;
  font-weight: 800;
}
.cascade-step-heading > div {
  display: grid;
  min-width: 0;
  gap: 2px;
}
.cascade-step-heading strong {
  color: #294a3c;
  font-size: 12px;
}
.cascade-step-heading small {
  color: #687970;
  font-size: 11px;
  line-height: 1.4;
}
.campus-org-select {
  width: 100%;
  margin-top: 10px;
}
.campus-prerequisite {
  margin-top: 10px;
  border-radius: 9px;
  background: #eef2f0;
  padding: 18px 12px;
  color: #687970;
  font-size: 12px;
  text-align: center;
}
.campus-choice-grid {
  display: grid;
  max-height: 210px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px;
  margin-top: 10px;
  overflow-y: auto;
}
.campus-choice {
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 9px;
  border: 1px solid #d8e3dd;
  border-radius: 10px;
  background: #fff;
  padding: 8px 10px;
  text-align: left;
}
.empty-choice {
  grid-column: 1 / -1;
  margin: 0;
  padding: 20px;
  color: #61736a;
  text-align: center;
  font-size: 12px;
}
.authorization-summary {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  border: 1px solid #bcd9cc;
  border-radius: 12px;
  background: #f0f8f4;
  padding: 12px 14px;
}
.authorization-summary > svg {
  width: 20px;
  flex: 0 0 20px;
  fill: none;
  stroke: #247558;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.8;
}
.authorization-summary strong {
  color: #174f3c;
  font-size: 12px;
}
.authorization-summary p {
  margin: 3px 0 0;
  color: #3f5d50;
  font-size: 12px;
  line-height: 1.55;
}
@media (max-width: 720px) {
  .role-choice-grid,
  .scope-options,
  .campus-choice-grid {
    grid-template-columns: 1fr;
  }
  .permission-heading,
  .campus-picker-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }
  .campus-picker-toolbar :deep(.el-button) {
    align-self: flex-end;
    min-height: 44px;
  }
  .step-help {
    margin-left: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .role-choice,
  .campus-choice,
  .scope-options button {
    transition: none;
  }
}
</style>
