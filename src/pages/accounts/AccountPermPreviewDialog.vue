<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api } from "../../api";
import type { RbacMe } from "../../session";
import type { AdminAccount } from "../../types";
import { notify } from "../../utils/feedback";

const props = defineProps<{
  modelValue: boolean;
  account: AdminAccount | null;
  scopeLabel: string;
}>();

const emit = defineEmits<{
  "update:modelValue": [open: boolean];
}>();

const dialogOpen = computed({
  get: () => props.modelValue,
  set: (open: boolean) => emit("update:modelValue", open),
});

const previewLoading = ref(false);
const previewMe = ref<RbacMe | null>(null);
let loadGeneration = 0;

async function loadPreview(row: AdminAccount) {
  const gen = ++loadGeneration;
  previewLoading.value = true;
  previewMe.value = null;
  try {
    const res = await api.rbacPreview(row.id);
    if (gen !== loadGeneration) return;
    previewMe.value = res;
  } catch (e) {
    if (gen === loadGeneration) {
      notify(e instanceof Error ? e.message : "预览加载失败", true);
      emit("update:modelValue", false);
    }
  } finally {
    if (gen === loadGeneration) previewLoading.value = false;
  }
}

watch(
  () => [props.modelValue, props.account] as const,
  ([open, row]) => {
    if (open && row) {
      void loadPreview(row);
    } else if (!open) {
      loadGeneration++;
      previewMe.value = null;
    }
  },
  { immediate: true },
);

/** URL 模式串按接口域分块（'PATCH /admin/products/:id' → 'products'；超管通配归全部）。 */
const previewGroups = computed(() => {
  const me = previewMe.value;
  if (!me) return [];
  if (me.super) return [{ group: "全部权限（超管通配 *）", perms: ["*"] }];
  const byGroup = new Map<string, string[]>();
  for (const p of me.perms ?? []) {
    const seg = /\/admin\/([^/:]+)/.exec(p)?.[1] ?? "其他";
    if (!byGroup.has(seg)) byGroup.set(seg, []);
    byGroup.get(seg)!.push(p);
  }
  return [...byGroup.entries()].map(([group, perms]) => ({ group, perms }));
});
</script>

<template>
  <ElDialog
    v-model="dialogOpen"
    class="account-dialog permission-preview-dialog"
    :title="`有效权限 · ${account?.username ?? ''}`"
    width="min(680px, calc(100vw - 32px))"
    align-center
    destroy-on-close
    modal-class="account-dialog-overlay"
  >
    <div v-loading="previewLoading" class="permission-preview-body">
      <template v-if="previewMe">
        <p class="drawer-sec">账号数据范围</p>
        <div class="preview-perms">
          <ElTag type="success">{{ account ? scopeLabel : "—" }}</ElTag>
        </div>
        <p class="drawer-sec">生效角色</p>
        <div class="preview-roles">
          <div v-for="r in previewMe.roles" :key="r.id" class="preview-role">
            <ElTag :type="r.status === 'active' ? 'info' : 'warning'">{{
              r.name
            }}</ElTag>
            <small>
              {{ r.builtin ? "系统内置角色" : "自定义角色" }}
              {{ r.status === "active" ? "" : "· 已停用" }}
            </small>
          </div>
          <ElEmpty
            v-if="!previewMe.roles.length"
            description="未挂任何角色（无后台权限）"
            :image-size="72"
          />
        </div>
        <p class="drawer-sec">可见菜单</p>
        <div class="preview-perms">
          <ElTag
            v-for="m in previewMe.menus ?? []"
            :key="m.code"
            type="info"
            >{{ m.name }}</ElTag
          >
          <span v-if="!(previewMe.menus ?? []).length" class="muted"
            >无可见菜单</span
          >
        </div>
        <p class="drawer-sec">有效权限（URL 模式）</p>
        <div
          v-for="group in previewGroups"
          :key="group.group"
          class="preview-group"
        >
          <h3>{{ group.group }}</h3>
          <div class="preview-perms">
            <ElTag
              v-for="permission in group.perms"
              :key="permission"
              type="info"
            >
              {{ permission }}
            </ElTag>
          </div>
        </div>
      </template>
    </div>
  </ElDialog>
</template>

<style scoped>
.permission-preview-body {
  min-height: 120px;
}
.drawer-sec {
  margin: 18px 0 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.preview-roles {
  display: grid;
  gap: 8px;
}
.preview-role {
  display: flex;
  align-items: center;
  gap: 8px;
}
.preview-role small {
  color: var(--muted);
}
.preview-group {
  margin-bottom: 12px;
}
.preview-group h3 {
  margin: 0 0 6px;
  font-size: 12px;
  color: var(--green);
}
.preview-perms {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
</style>
