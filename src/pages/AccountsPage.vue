<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { api } from "../api";
import { isSuper } from "../session";
import AdminPagination from "../shared/ui/AdminPagination.vue";
import type { AdminAccount, RbacRole } from "../types";
import { fmtDateTime } from "../utils/datetime";
import { notify } from "../utils/feedback";
import AccountEditDrawer, {
  type AccountCampusOption,
  type AccountOrgOption,
} from "./accounts/AccountEditDrawer.vue";
import AccountPermPreviewDialog from "./accounts/AccountPermPreviewDialog.vue";

/**
 * 账号管理（RBAC V1，2026-09-19）：
 * - 列表/新建/编辑将角色（功能权限）与账号数据范围分开展示；
 * - 行内「预览权限」调 /admin/rbac/accounts/:id/preview 展示有效角色+权限码；
 * - 写操作按钮由 rbac.accounts.write 门控（路由层已挡只读用户，此处双保险）。
 */
const PAGE_SIZES = [10, 20, 50];
const rows = ref<AdminAccount[]>([]);
const loading = ref(true);
const loadError = ref("");
const keyword = ref("");
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);

/** 删除确认弹窗目标账号（道哥 2026-10-10：弃两击改统一弹窗） */
const deleteTarget = ref<AdminAccount | null>(null);
const deleteSaving = ref(false);
const deleteDialogOpen = computed({
  get: () => deleteTarget.value !== null,
  set: (open: boolean) => {
    if (!open && !deleteSaving.value) deleteTarget.value = null;
  },
});

/* ---------- 下拉数据：全量角色 + 组织 + 校区 ---------- */
const roleOptions = ref<RbacRole[]>([]);
const campusOptions = ref<AccountCampusOption[]>([]);
/** IKKRMP 组织化：组织列表（账号层级与校区分组过滤共用） */
const orgOptions = ref<AccountOrgOption[]>([]);
const optionsLoaded = ref(false);
let optionsPromise: Promise<void> | null = null;

async function ensureOptions() {
  if (optionsLoaded.value) return;
  if (optionsPromise) return optionsPromise;
  optionsPromise = (async () => {
    try {
      const [rolesRaw, campuses] = await Promise.all([
        isSuper.value ? api.rbacRoles() : Promise.resolve([]),
        api.adminCampuses("filter"),
      ]);
      // 超级管理员为系统内置唯一身份（道哥 2026-09-22）：授权下拉不显示、不可选
      roleOptions.value = rolesRaw.filter((r) => r.code !== "super-admin");
      campusOptions.value = campuses as AccountCampusOption[];
      optionsLoaded.value = true;
      api
        .organizations()
        .then((list) => (orgOptions.value = list))
        .catch(() => {});
    } catch {
      /* 表单打开时再兜底提示 */
    } finally {
      optionsPromise = null;
    }
  })();
  return optionsPromise;
}

function orgLabel(id?: string | null): string {
  if (!id) return "—";
  const hit = orgOptions.value.find((o) => o.id === id);
  return hit?.shortName || hit?.name || id;
}

function campusLabel(id?: string | null): string {
  if (!id) return "—";
  const hit = campusOptions.value.find((c) => c.id === id);
  return hit?.shortName || hit?.name || id;
}

function accountRoleNames(row: AdminAccount): string[] {
  return [
    ...new Set(
      (row.grants ?? []).map((grant) => grant.roleName || grant.roleCode),
    ),
  ];
}

function accountScopeLabel(row: AdminAccount): string {
  if (row.orgLevel === "platform") return "整个平台";
  if (row.orgLevel === "org")
    return `整个组织 · ${orgLabel(row.organizationId)}`;
  if (row.orgLevel === "campus") {
    const campuses = [
      ...new Set(
        (row.grants ?? []).flatMap((grant) =>
          grant.campusId ? [campusLabel(grant.campusId)] : [],
        ),
      ),
    ];
    return campuses.length ? `指定校区 · ${campuses.join("、")}` : "指定校区";
  }
  // 兼容尚未迁移 orgLevel 的历史账号，仅用于展示，不参与权限判定。
  return (row.grants ?? []).some((grant) => grant.scope === "platform")
    ? "整个平台（历史账号）"
    : "指定校区（历史账号）";
}

async function load() {
  loading.value = true;
  loadError.value = "";
  try {
    const res = await api.adminAccounts({
      page: page.value,
      pageSize: pageSize.value,
      keyword: keyword.value.trim() || undefined,
    });
    rows.value = res.items;
    total.value = res.total;
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : "加载失败";
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
  void ensureOptions();
});

function search() {
  page.value = 1;
  void load();
}

function changePage(nextPage: number) {
  page.value = nextPage;
  void load();
}

function changePageSize(nextPageSize: number) {
  pageSize.value = nextPageSize;
  page.value = 1;
  void load();
}

/* ---------- 新建/编辑弹窗 ---------- */
const drawerOpen = ref(false);
const editingAccount = ref<AdminAccount | null>(null);

function openCreate() {
  editingAccount.value = null;
  drawerOpen.value = true;
  if (!optionsLoaded.value) void ensureOptions();
}

function openEdit(row: AdminAccount) {
  editingAccount.value = row;
  drawerOpen.value = true;
  if (!optionsLoaded.value) void ensureOptions();
}

/* ---------- 有效权限预览弹窗 ---------- */
const previewOpen = ref(false);
const previewAccount = ref<AdminAccount | null>(null);

function openPreview(row: AdminAccount) {
  previewAccount.value = row;
  previewOpen.value = true;
}

/* ---------- 删除（确认弹窗；后端 403 人话 toast） ---------- */
function removeRow(row: AdminAccount) {
  deleteTarget.value = row;
}

/** Element Plus 表格槽位暴露 DefaultRow；运行时校验身份字段后再收窄。 */
function accountRow(row: unknown): AdminAccount {
  if (
    !row ||
    typeof row !== "object" ||
    typeof (row as { id?: unknown }).id !== "string" ||
    typeof (row as { username?: unknown }).username !== "string"
  ) {
    throw new TypeError("账号列表返回了无效的行数据");
  }
  return row as AdminAccount;
}

async function confirmDelete() {
  const row = deleteTarget.value;
  if (!row) return;
  deleteSaving.value = true;
  try {
    await api.deleteAccount(row.id);
    deleteTarget.value = null;
    notify("账号已删除");
    await load();
  } catch (e) {
    deleteTarget.value = null;
    notify(e instanceof Error ? e.message : "删除失败", true);
  } finally {
    deleteSaving.value = false;
  }
}
</script>

<template>
  <div class="workspace rbac-workspace">
    <!-- 用 div 不用 header：.shell header 是顶栏专用元素选择器，会误染白卡 -->
    <div class="page-head">
      <div>
        <h1>账号管理</h1>
        <p>
          后台账号与角色授权（角色决定功能，账号范围决定可见数据）；
          停用账号立即失去后台访问。
        </p>
      </div>
      <div class="head-actions">
        <ElButton v-if="isSuper" type="primary" @click="openCreate">
          新建账号
        </ElButton>
      </div>
    </div>

    <div class="data-panel">
      <div class="panel-head toolbar">
        <ElInput
          v-model="keyword"
          class="account-search"
          clearable
          aria-label="搜索账号"
          placeholder="搜索账号 / 昵称..."
          @keyup.enter="search"
          @clear="search"
        >
          <template #append>
            <ElButton @click="search">搜索</ElButton>
          </template>
        </ElInput>
      </div>
      <ElAlert
        v-if="loadError"
        class="load-alert"
        type="error"
        show-icon
        :closable="false"
      >
        <template #title>
          {{ loadError }}
          <ElButton link type="primary" @click="load">重试</ElButton>
        </template>
      </ElAlert>
      <ElTable
        v-if="!loadError"
        v-loading="loading"
        :data="rows"
        row-key="id"
        empty-text="暂无账号"
        class="account-table"
      >
        <ElTableColumn prop="username" label="账号" min-width="150">
          <template #default="{ row }"
            ><strong>{{ row.username }}</strong></template
          >
        </ElTableColumn>
        <ElTableColumn prop="nickname" label="昵称" min-width="130">
          <template #default="{ row }">{{ row.nickname || "—" }}</template>
        </ElTableColumn>
        <ElTableColumn label="角色授权" min-width="240">
          <template #default="{ row }">
            <div class="grant-badges">
              <ElTag
                v-for="roleName in accountRoleNames(accountRow(row))"
                :key="roleName"
                type="info"
                effect="light"
              >
                {{ roleName }}
              </ElTag>
              <span v-if="!(row.grants ?? []).length" class="muted"
                >未授权</span
              >
            </div>
          </template>
        </ElTableColumn>
        <ElTableColumn label="数据范围" min-width="220">
          <template #default="{ row }">
            <span>{{ accountScopeLabel(accountRow(row)) }}</span>
          </template>
        </ElTableColumn>
        <ElTableColumn prop="status" label="状态" width="90">
          <template #default="{ row }">
            <ElTag :type="row.status === 'active' ? 'success' : 'warning'">
              {{ row.status === "active" ? "启用" : "停用" }}
            </ElTag>
          </template>
        </ElTableColumn>
        <ElTableColumn prop="createdAt" label="创建时间" min-width="170">
          <template #default="{ row }">{{
            fmtDateTime(row.createdAt)
          }}</template>
        </ElTableColumn>
        <ElTableColumn label="操作" fixed="right" width="250">
          <template #default="{ row }">
            <div class="row-actions">
              <ElButton size="small" plain @click="openPreview(accountRow(row))"
                >预览权限</ElButton
              >
              <template v-if="isSuper && row.username !== 'admin'">
                <ElButton
                  size="small"
                  type="primary"
                  plain
                  @click="openEdit(accountRow(row))"
                  >编辑</ElButton
                >
                <ElButton
                  size="small"
                  type="danger"
                  plain
                  @click="removeRow(accountRow(row))"
                  >删除</ElButton
                >
              </template>
            </div>
          </template>
        </ElTableColumn>
      </ElTable>
      <AdminPagination
        v-if="!loadError"
        :page="page"
        :page-size="pageSize"
        :page-sizes="PAGE_SIZES"
        :total="total"
        @update:page="changePage"
        @update:page-size="changePageSize"
      />
    </div>

    <AccountEditDrawer
      v-model="drawerOpen"
      :editing-account="editingAccount"
      :role-options="roleOptions"
      :campus-options="campusOptions"
      :org-options="orgOptions"
      @saved="load"
    />

    <AccountPermPreviewDialog
      v-model="previewOpen"
      :account="previewAccount"
      :scope-label="previewAccount ? accountScopeLabel(previewAccount) : '—'"
    />

    <!-- 删除确认弹窗（与角色管理同款） -->
    <ElDialog
      v-model="deleteDialogOpen"
      class="account-dialog delete-account-dialog"
      title="删除账号"
      width="min(420px, 92vw)"
      align-center
      modal-class="account-dialog-overlay"
      :show-close="!deleteSaving"
      :close-on-click-modal="!deleteSaving"
      :close-on-press-escape="!deleteSaving"
    >
      <p class="delete-copy">
        确认删除账号「{{ deleteTarget?.username }}」？删除后该账号立即无法登录，
        已授角色与数据边界一并失效。
      </p>
      <template #footer>
        <ElButton :disabled="deleteSaving" @click="deleteDialogOpen = false"
          >取消</ElButton
        >
        <ElButton type="danger" :loading="deleteSaving" @click="confirmDelete"
          >确认删除</ElButton
        >
      </template>
    </ElDialog>
  </div>
</template>

<style scoped>
/* 样式对齐 FeaturedPage：全局 .workspace/.page-head/.data-panel/table/.btn 不重写，
   scoped 只留本页私有（行内提示条含错误态 / 授权徽章 / 删除弹框）。 */
.toolbar {
  padding: 14px 16px;
  display: flex;
  gap: 10px;
}
.account-search {
  width: min(420px, 100%);
}
.load-alert {
  margin: 0 14px 12px;
  width: auto;
}
.account-table {
  width: 100%;
}
.row-actions {
  display: flex;
  flex-wrap: nowrap;
  align-items: center;
  gap: 8px;
}
.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.delete-copy {
  margin: 0;
  color: #4c5c53;
  font-size: 14px;
  line-height: 1.7;
}
.grant-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

:deep(.account-table .el-table__cell) {
  padding-block: 12px;
}

/* Element Plus 保留行为与可访问性，视觉延续旧版居中弹框。 */
:global(.account-dialog-overlay) {
  background: #061d1680;
  backdrop-filter: blur(3px);
}
:global(.account-dialog.el-dialog) {
  display: flex;
  max-height: min(90vh, 900px);
  flex-direction: column;
  overflow: hidden;
  border-radius: 18px;
  box-shadow: 0 24px 70px #062e2340;
}
:global(.account-dialog .el-dialog__header) {
  min-height: 72px;
  margin: 0;
  padding: 24px 26px 16px;
  border-bottom: 1px solid var(--line);
}
:global(.account-dialog .el-dialog__title) {
  color: #153628;
  font-size: 18px;
  font-weight: 750;
  letter-spacing: -0.3px;
}
:global(.account-dialog .el-dialog__headerbtn) {
  top: 18px;
  right: 20px;
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: #f0f4f1;
}
:global(.account-dialog .el-dialog__headerbtn:hover) {
  background: #e3ece6;
}
:global(.account-dialog .el-dialog__headerbtn .el-dialog__close) {
  color: #52645a;
  font-size: 20px;
}
:global(.account-dialog .el-dialog__body) {
  min-height: 0;
  overflow-y: auto;
  padding: 22px 26px 8px;
  scrollbar-color: #c2d4c9 transparent;
  scrollbar-width: thin;
}
:global(.account-dialog .el-dialog__footer) {
  padding: 14px 26px 26px;
  border-top: 1px solid var(--line);
  background: #fff;
  box-shadow: 0 -10px 24px #163f2b0a;
}
:global(.permission-preview-dialog .el-dialog__body) {
  padding-bottom: 26px;
}
:global(.delete-account-dialog .el-dialog__header) {
  min-height: 64px;
  padding-top: 20px;
}
:global(.delete-account-dialog .el-dialog__body) {
  padding: 18px 26px 8px;
}
</style>
