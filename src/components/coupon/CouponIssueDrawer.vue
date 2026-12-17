<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { api, fetchAllPages } from "../../api";
import type { AdminUser } from "../../types";

export type CouponIssueMode = "users" | "phones" | "rooms";

export interface CouponIssuePayload {
  userIds?: string[];
  phones?: string[];
  buildingId?: string;
  floor?: number;
  roomNos?: string[];
  count?: number;
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    couponName: string;
    couponMeta: string;
    submitIssue: (payload: CouponIssuePayload) => Promise<void>;
    buildings?: Array<{ id: string; name: string }>;
    campusKey?: string;
    defaultMode?: CouponIssueMode;
    modeOrder?: CouponIssueMode[];
    defaultCount?: number | null;
    maxCount?: number;
    countUnitText?: string;
    canSubmit?: boolean;
  }>(),
  {
    buildings: undefined,
    campusKey: "",
    defaultMode: "users",
    modeOrder: () => ["users", "phones", "rooms"],
    defaultCount: null,
    maxCount: undefined,
    countUnitText: "张 / 每人",
    canSubmit: true,
  },
);

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
  (e: "issued"): void;
}>();

const MODE_LABELS: Record<CouponIssueMode, string> = {
  users: "按用户",
  phones: "按手机号",
  rooms: "按寝室",
};

const modeOptions = computed(() =>
  props.modeOrder.map((value) => ({ label: MODE_LABELS[value], value })),
);

const open = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v),
});

const issueMode = ref<CouponIssueMode>(props.defaultMode);
const issuePhones = ref("");
const issueBuildingId = ref("");
const issueFloor = ref<number | null>(null);
const issueRoomNos = ref("");
const issueCountInput = ref<number | null>(props.defaultCount);
const issueUserSearch = ref("");
const users = ref<AdminUser[]>([]);
const usersTotal = ref(0);
const usersLoaded = ref(false);
const usersLoading = ref(false);
const issueChecked = ref<Record<string, boolean>>({});
const selectedUsersMap = ref<Record<string, AdminUser>>({});
const issueError = ref("");
const issuing = ref(false);
const fallbackBuildings = ref<Array<{ id: string; name: string }>>([]);

let userSearchSeq = 0;
let userSearchTimer: ReturnType<typeof setTimeout> | undefined;

const buildingList = computed(() =>
  props.buildings?.length ? props.buildings : fallbackBuildings.value,
);

function parseTokenList(text: string): string[] {
  return [
    ...new Set(
      text
        .split(/[\s,，;；]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

const issuePhoneList = computed(() => parseTokenList(issuePhones.value));
const issueRoomNoList = computed(() => parseTokenList(issueRoomNos.value));

const selectedUserIds = computed(() =>
  Object.keys(issueChecked.value).filter((id) => issueChecked.value[id]),
);
const selectedUsers = computed(() =>
  selectedUserIds.value
    .map((id) => selectedUsersMap.value[id])
    .filter((u): u is AdminUser => Boolean(u)),
);

const issueReady = computed(() => {
  if (issueMode.value === "users") return selectedUserIds.value.length > 0;
  if (issueMode.value === "phones") return issuePhoneList.value.length > 0;
  return !!issueBuildingId.value;
});

function clearSearchTimer() {
  if (userSearchTimer !== undefined) {
    clearTimeout(userSearchTimer);
    userSearchTimer = undefined;
  }
}

async function searchIssueUsers(keywordText = issueUserSearch.value) {
  const seq = ++userSearchSeq;
  usersLoading.value = true;
  issueError.value = "";
  try {
    const res = await api.adminUsers(
      {
        page: 1,
        pageSize: 50,
        keyword: keywordText.trim() || undefined,
      },
      true,
    );
    if (seq !== userSearchSeq) return;
    users.value = res.items ?? [];
    usersTotal.value = res.total ?? users.value.length;
    usersLoaded.value = true;
    for (const u of users.value) {
      if (issueChecked.value[u.id]) selectedUsersMap.value[u.id] = u;
    }
  } catch {
    if (seq === userSearchSeq) {
      issueError.value = "用户列表加载失败，可改用「按手机号」或「按寝室」方式发放";
    }
  } finally {
    if (seq === userSearchSeq) usersLoading.value = false;
  }
}

function toggleIssueUser(user: AdminUser, checked: boolean) {
  if (checked) {
    issueChecked.value[user.id] = true;
    selectedUsersMap.value[user.id] = user;
  } else {
    delete issueChecked.value[user.id];
    delete selectedUsersMap.value[user.id];
  }
}

function userLabel(u: AdminUser) {
  return u.nickname || u.id;
}

function userSub(u: AdminUser) {
  return u.phone || u.phoneMasked || u.id;
}

function resetState() {
  clearSearchTimer();
  userSearchSeq += 1;
  issueMode.value = props.defaultMode;
  issuePhones.value = "";
  issueBuildingId.value = "";
  issueFloor.value = null;
  issueRoomNos.value = "";
  issueCountInput.value = props.defaultCount;
  issueUserSearch.value = "";
  users.value = [];
  usersTotal.value = 0;
  usersLoaded.value = false;
  usersLoading.value = false;
  issueChecked.value = {};
  selectedUsersMap.value = {};
  issueError.value = "";
}

async function ensureBuildings() {
  if (buildingList.value.length) return;
  try {
    const list = await fetchAllPages(api.buildings);
    fallbackBuildings.value = list.map((b) => ({ id: b.id, name: b.name }));
  } catch {
    // 懒加载失败不阻断用户/手机号发放模式
  }
}

async function confirmIssue() {
  if (issuing.value) return;
  issueError.value = "";
  const body: CouponIssuePayload = {};
  if (issueMode.value === "users") {
    const ids = selectedUserIds.value;
    if (!ids.length) {
      issueError.value = "请先勾选至少一名用户";
      return;
    }
    body.userIds = ids;
  } else if (issueMode.value === "phones") {
    if (!issuePhoneList.value.length) {
      issueError.value = "请输入至少一个手机号";
      return;
    }
    body.phones = issuePhoneList.value;
  } else {
    if (!issueBuildingId.value) {
      issueError.value = "请选择楼栋";
      return;
    }
    body.buildingId = issueBuildingId.value;
    if (issueFloor.value != null) body.floor = Math.round(issueFloor.value);
    if (issueRoomNoList.value.length) body.roomNos = issueRoomNoList.value;
  }
  if (issueCountInput.value != null && issueCountInput.value >= 1) {
    body.count = Math.round(issueCountInput.value);
  }
  issuing.value = true;
  try {
    await props.submitIssue(body);
    open.value = false;
    emit("issued");
  } catch (e) {
    issueError.value = e instanceof Error ? e.message : "发放失败";
  } finally {
    issuing.value = false;
  }
}

watch(
  () => props.modelValue,
  (isOpen) => {
    if (isOpen) {
      resetState();
      void ensureBuildings();
      if (issueMode.value === "users") {
        void searchIssueUsers("");
      }
    } else {
      clearSearchTimer();
    }
  },
);

watch(issueMode, (mode) => {
  issueError.value = "";
  if (mode === "users" && props.modelValue && !usersLoaded.value) {
    void searchIssueUsers(issueUserSearch.value);
  }
});

watch(issueUserSearch, (val) => {
  if (!props.modelValue || issueMode.value !== "users") return;
  clearSearchTimer();
  userSearchTimer = setTimeout(() => {
    void searchIssueUsers(val);
  }, 300);
});

watch(
  () => props.campusKey,
  () => {
    userSearchSeq += 1;
    fallbackBuildings.value = [];
    usersLoaded.value = false;
    users.value = [];
    usersTotal.value = 0;
    issueChecked.value = {};
    selectedUsersMap.value = {};
  },
);

onBeforeUnmount(() => {
  clearSearchTimer();
  userSearchSeq += 1;
});
</script>

<template>
  <ElDialog
    v-model="open"
    title="定向发放"
    width="min(620px, calc(100vw - 32px))"
    align-center
    :close-on-click-modal="false"
  >
    <div class="issue-head">
      <p class="issue-coupon-name">{{ couponName }}</p>
      <p class="issue-coupon-meta">{{ couponMeta }}</p>
    </div>

    <div class="issue-step">
      <div class="issue-step-head">
        <span class="issue-step-no">1</span>
        <span class="issue-step-title">选择发放方式</span>
      </div>
      <ElSegmented v-model="issueMode" class="issue-modes" :options="modeOptions" />
    </div>

    <div class="issue-step">
      <div class="issue-step-head">
        <span class="issue-step-no">2</span>
        <span class="issue-step-title">圈定目标</span>
        <span
          v-if="issueMode === 'users'"
          class="issue-chip"
          :class="{ 'issue-chip--on': selectedUserIds.length > 0 }"
        >
          已选 {{ selectedUserIds.length }} 人
        </span>
        <span
          v-else-if="issueMode === 'phones'"
          class="issue-chip"
          :class="{ 'issue-chip--on': issuePhoneList.length > 0 }"
        >
          已识别 {{ issuePhoneList.length }} 个号码
        </span>
      </div>

      <template v-if="issueMode === 'users'">
        <ElInput
          v-model="issueUserSearch"
          clearable
          aria-label="搜索用户"
          placeholder="输入昵称 / 手机号搜索用户"
        />
        <div v-if="selectedUsers.length" class="issue-selected-tags">
          <ElTag
            v-for="user in selectedUsers"
            :key="user.id"
            size="small"
            closable
            @close="toggleIssueUser(user, false)"
          >
            {{ userLabel(user) }}
          </ElTag>
        </div>
        <p v-if="usersLoading" class="issue-empty">
          <span class="issue-spinner" aria-hidden="true"></span>
          正在加载用户列表…
        </p>
        <template v-else>
          <div v-if="users.length" class="issue-user-list">
            <ElCheckbox
              v-for="user in users"
              :key="user.id"
              :model-value="!!issueChecked[user.id]"
              @change="(val) => toggleIssueUser(user, Boolean(val))"
            >
              <span class="issue-user-name">{{ userLabel(user) }}</span>
              <span class="issue-user-sub">{{ userSub(user) }}</span>
            </ElCheckbox>
          </div>
          <p v-else class="issue-empty">
            {{
              issueUserSearch
                ? "没有匹配的用户，换个关键词试试。"
                : "暂无可选用户。"
            }}
          </p>
          <p v-if="usersTotal > users.length" class="issue-user-hint">
            当前显示前 {{ users.length }} 位（共 {{ usersTotal }} 位），可输入昵称或手机号精确搜索
          </p>
        </template>
      </template>

      <template v-else-if="issueMode === 'phones'">
        <ElInput
          v-model="issuePhones"
          type="textarea"
          :rows="5"
          aria-label="手机号列表"
          placeholder="每行一个或逗号分隔&#10;13800000001&#10;13800000002"
        />
      </template>

      <template v-else>
        <div class="issue-room-row">
          <ElSelect v-model="issueBuildingId" clearable filterable placeholder="选择楼栋">
            <ElOption v-for="b in buildingList" :key="b.id" :label="b.name" :value="b.id" />
          </ElSelect>
          <ElInputNumber
            v-model="issueFloor"
            :min="1"
            :precision="0"
            aria-label="楼层（选填）"
            placeholder="楼层（选填，如 6）"
          />
        </div>
        <ElInput
          v-model="issueRoomNos"
          type="textarea"
          :rows="2"
          aria-label="寝室号（选填）"
          placeholder="寝室号（选填，收窄范围）&#10;612, 613&#10;701"
        />
      </template>
    </div>

    <div class="issue-step">
      <div class="issue-step-head">
        <span class="issue-step-no">3</span>
        <span class="issue-step-title">发放张数（每人）</span>
      </div>
      <div class="issue-count-row">
        <ElInputNumber
          v-model="issueCountInput"
          :min="1"
          :max="maxCount"
          :precision="0"
          aria-label="发放张数（每人）"
          placeholder="默认 1"
        />
        <span class="issue-unit">{{ countUnitText }}</span>
      </div>
    </div>

    <slot
      name="extra"
      :mode="issueMode"
      :phone-count="issuePhoneList.length"
      :user-count="selectedUserIds.length"
      :count="Math.max(1, Math.round(issueCountInput ?? 1))"
    />

    <p v-if="issueError" class="issue-error">{{ issueError }}</p>

    <template #footer>
      <div class="issue-footer">
        <p v-if="issueReady" class="issue-summary">
          <template v-if="issueMode === 'users'">
            将向 {{ selectedUserIds.length }} 人 × {{ issueCountInput ?? 1 }} 张发放
          </template>
          <template v-else-if="issueMode === 'phones'">
            将向 {{ issuePhoneList.length }} 个号码 × {{ issueCountInput ?? 1 }} 张发放
          </template>
          <template v-else>
            将按楼栋 / 寝室地址匹配 × {{ issueCountInput ?? 1 }} 张发放
          </template>
        </p>
        <p v-else class="issue-summary issue-summary--muted">请先完成上方「圈定目标」</p>
        <span class="issue-footer-actions">
          <ElButton :disabled="issuing" @click="open = false">取消</ElButton>
          <ElButton
            v-if="canSubmit"
            type="primary"
            :loading="issuing"
            :disabled="!issueReady"
            @click="confirmIssue"
          >
            确认发放
          </ElButton>
        </span>
      </div>
    </template>
  </ElDialog>
</template>

<style scoped>
.issue-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 12px;
  flex-wrap: wrap;
  margin-bottom: 4px;
}
.issue-coupon-name {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
}
.issue-coupon-meta {
  margin: 0;
  color: var(--muted);
  font-size: 12px;
}
.issue-step {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 0;
}
.issue-step + .issue-step {
  border-top: 1px dashed var(--line);
}
.issue-step-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.issue-step-no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex: 0 0 18px;
  border-radius: 50%;
  background: var(--green);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
}
.issue-step-title {
  font-size: 13px;
  font-weight: 600;
}
.issue-chip {
  margin-left: auto;
  padding: 2px 10px;
  border-radius: 999px;
  background: #f0f4f1;
  color: var(--muted);
  font-size: 12px;
  transition:
    background-color 0.2s,
    color 0.2s;
}
.issue-chip--on {
  background: rgba(21, 156, 85, 0.12);
  color: var(--green);
  font-weight: 600;
}
.issue-modes {
  width: 100%;
}
.issue-modes :deep(.el-segmented__item) {
  flex: 1;
}
.issue-selected-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  max-height: 76px;
  overflow-y: auto;
}
.issue-user-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  max-height: 264px;
  margin-top: 8px;
  padding: 6px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fbfdfb;
}
.issue-user-list :deep(.el-checkbox) {
  display: flex;
  align-items: center;
  height: auto;
  margin-right: 0;
  padding: 7px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.2s;
}
.issue-user-list :deep(.el-checkbox:hover) {
  background: #eef4f0;
}
.issue-user-list :deep(.el-checkbox.is-checked) {
  background: rgba(21, 156, 85, 0.08);
}
.issue-user-list :deep(.el-checkbox__label) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex: 1 1 auto;
  width: 100%;
  min-width: 0;
}
.issue-user-name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.issue-user-sub {
  flex: 0 0 auto;
  color: var(--muted);
  font-size: 12px;
}
.issue-user-hint {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--muted);
}
.issue-spinner {
  display: inline-block;
  width: 14px;
  height: 14px;
  margin-right: 6px;
  border: 2px solid var(--line);
  border-top-color: var(--brand);
  border-radius: 50%;
  vertical-align: -2px;
  animation: issue-spin 0.8s linear infinite;
}
@keyframes issue-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .issue-spinner {
    animation: none;
  }
}
.issue-empty {
  margin: 6px 0 0;
  padding: 18px 0;
  text-align: center;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}
.issue-room-row,
.issue-count-row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
}
.issue-room-row :deep(.el-select) {
  flex: 1 1 auto;
}
.issue-room-row :deep(.el-input-number),
.issue-count-row :deep(.el-input-number) {
  flex: 0 0 160px;
  width: 160px;
}
.issue-unit {
  color: var(--muted);
  font-size: 12px;
}
.issue-error {
  margin: 10px 0 0;
  padding: 8px 12px;
  border-radius: 8px;
  border-left: 3px solid var(--el-color-danger, #f56c6c);
  background: rgba(245, 108, 108, 0.08);
  color: #b32318;
  font-size: 12px;
  line-height: 1.6;
}
.issue-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px 12px;
  flex-wrap: wrap;
}
.issue-footer-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.issue-summary {
  margin: 0;
  color: var(--green);
  font-size: 13px;
  font-weight: 600;
}
.issue-summary--muted {
  color: var(--muted);
  font-weight: 400;
}
@media (max-width: 760px) {
  .issue-room-row {
    flex-wrap: wrap;
  }
  .issue-room-row :deep(.el-select),
  .issue-room-row :deep(.el-input-number) {
    flex: 1 1 100%;
    width: 100%;
  }
  .issue-footer-actions {
    width: 100%;
    margin-left: 0;
  }
  .issue-footer-actions :deep(.el-button) {
    flex: 1;
  }
}
</style>
