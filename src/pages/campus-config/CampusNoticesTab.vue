<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { ElMessageBox } from "element-plus";
import { api } from "../../api";
import { nightEnabled } from "../../session";
import type { CampusConfigBundle, NoticeRow } from "../../types";
import { notify } from "../../utils/feedback";

const props = defineProps<{
  bundle: CampusConfigBundle;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
}>();

const emit = defineEmits<{
  saved: [];
}>();

const noticeBusinessType = ref<"day" | "night">("day");
watch(nightEnabled, (enabled) => {
  if (!enabled) noticeBusinessType.value = "day";
});

const notices = computed<NoticeRow[]>(() =>
  (props.bundle.notices ?? []).filter(
    (row) => (row.businessType || "day") === noticeBusinessType.value,
  ),
);

/** datetime-local 值（本地时区，提交转 ISO） */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const noticeForm = ref({
  content: "",
  startsAt: localInput(new Date()),
  endsAt: localInput(new Date(Date.now() + 7 * 86400_000)),
});

const asNotice = (row: unknown) => row as NoticeRow;

function noticeState(n: NoticeRow) {
  const now = Date.now();
  if (n.status === "disabled") return { text: "已停用", tone: "muted" };
  if (new Date(n.startsAt).getTime() > now)
    return { text: "未开始", tone: "info" };
  if (new Date(n.endsAt).getTime() <= now)
    return { text: "已结束", tone: "muted" };
  return { text: "生效中", tone: "ok" };
}

async function addNotice() {
  if (!props.canCreate) return;
  if (!noticeForm.value.content.trim()) return;
  try {
    await api.createNotice({
      campusId: props.bundle.campus.id,
      businessType: noticeBusinessType.value,
      content: noticeForm.value.content.trim(),
      startsAt: new Date(noticeForm.value.startsAt).toISOString(),
      endsAt: new Date(noticeForm.value.endsAt).toISOString(),
    });
    noticeForm.value.content = "";
    notify("公告已发布");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "发布失败", true);
  }
}

async function toggleNotice(n: NoticeRow) {
  if (!props.canUpdate) return;
  try {
    await api.updateNotice(n.id, {
      status: n.status === "active" ? "disabled" : "active",
    });
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "更新失败", true);
  }
}

async function removeNotice(n: NoticeRow) {
  if (!props.canDelete) return;
  try {
    await ElMessageBox.confirm(
      `删除公告「${n.content.slice(0, 20)}…」？`,
      "删除公告",
      {
        type: "warning",
        confirmButtonText: "确认删除",
        cancelButtonText: "取消",
      },
    );
  } catch {
    return;
  }
  try {
    await api.deleteNotice(n.id);
    notify("公告已删除");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "删除失败", true);
  }
}
</script>

<template>
  <section class="cc-panel">
    <ElSegmented
      v-if="nightEnabled"
      v-model="noticeBusinessType"
      :options="[
        { label: '白天店公告', value: 'day' },
        { label: '夜宵店公告', value: 'night' },
      ]"
      aria-label="公告店铺"
    />
    <ElForm v-if="canCreate" label-position="top">
      <ElRow :gutter="16" align="bottom">
        <ElCol :span="24">
          <ElFormItem label="公告内容">
            <ElInput
              v-model="noticeForm.content"
              type="textarea"
              :rows="2"
              maxlength="200"
              placeholder="小程序首页跑马灯显示，多条自动用「｜」拼接"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="10">
          <ElFormItem label="生效起">
            <ElDatePicker
              v-model="noticeForm.startsAt"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm"
              placeholder="选择开始时间"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="10">
          <ElFormItem label="生效止">
            <ElDatePicker
              v-model="noticeForm.endsAt"
              type="datetime"
              value-format="YYYY-MM-DDTHH:mm"
              placeholder="选择结束时间"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="4">
          <ElFormItem label=" ">
            <ElButton type="primary" @click="addNotice">发布公告</ElButton>
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <ElTable
      :data="notices"
      row-key="id"
      empty-text="暂无公告——发布后小程序首页顶部跑马灯显示"
    >
      <ElTableColumn
        prop="content"
        label="内容"
        min-width="280"
        show-overflow-tooltip
      />
      <ElTableColumn label="生效窗" min-width="280">
        <template #default="{ row }">
          {{
            new Date(row.startsAt).toLocaleString("zh-CN", {
              hour12: false,
            })
          }}
          ~
          {{
            new Date(row.endsAt).toLocaleString("zh-CN", { hour12: false })
          }}
        </template>
      </ElTableColumn>
      <ElTableColumn label="状态" width="100">
        <template #default="{ row }">
          <ElTag
            :type="
              noticeState(asNotice(row)).tone === 'ok' ? 'success' : 'info'
            "
            >{{ noticeState(asNotice(row)).text }}</ElTag
          >
        </template>
      </ElTableColumn>
      <ElTableColumn label="操作" fixed="right" width="180">
        <template #default="{ row }">
          <ElButton
            v-if="canUpdate"
            size="small"
            @click="toggleNotice(asNotice(row))"
            >{{ row.status === "active" ? "停用" : "启用" }}</ElButton
          >
          <ElButton
            v-if="canDelete"
            size="small"
            type="danger"
            plain
            @click="removeNotice(asNotice(row))"
            >删除</ElButton
          >
        </template>
      </ElTableColumn>
    </ElTable>
  </section>
</template>

<style scoped>
.cc-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.cc-panel :deep(.el-date-editor) {
  width: 100%;
}
@media (max-width: 760px) {
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
}
</style>
