<script setup lang="ts">
import { computed, ref } from "vue";
import { ElMessageBox } from "element-plus";
import { api } from "../../api";
import type { CampusConfigBundle, DeliverySlotRow } from "../../types";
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

const TIME_OPTIONS = Array.from(
  { length: 48 },
  (_, i) =>
    `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
);

const slots = computed<DeliverySlotRow[]>(() => props.bundle.slots ?? []);
// IKSN20（道哥 2026-11-03）：时段改下拉拼接——自由输入格式校验不过，
// 被误以为功能不可用；开始/结束各选一个 30 分钟档，拼 HH:mm-HH:mm
const slotForm = ref({ start: "", end: "", capacity: 100 });
const asSlot = (row: unknown) => row as DeliverySlotRow;

async function addSlot() {
  if (!props.canCreate) return;
  const { start, end } = slotForm.value;
  if (!start || !end) return;
  if (start >= end) {
    notify("结束时间须晚于开始时间", true);
    return;
  }
  try {
    await api.createSlot({
      campusId: props.bundle.campus.id,
      label: `${start}-${end}`,
      capacity: slotForm.value.capacity,
    });
    slotForm.value = { start: "", end: "", capacity: 100 };
    notify("时段已创建");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "创建失败", true);
  }
}

async function toggleSlot(row: DeliverySlotRow) {
  if (!props.canUpdate) return;
  try {
    await api.updateSlot(row.id, { available: !row.available });
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "更新失败", true);
  }
}

async function removeSlot(row: DeliverySlotRow) {
  if (!props.canDelete) return;
  try {
    await ElMessageBox.confirm(`删除时段「${row.label}」？`, "删除送达时段", {
      type: "warning",
      confirmButtonText: "确认删除",
      cancelButtonText: "取消",
    });
  } catch {
    return;
  }
  try {
    await api.deleteSlot(row.id);
    notify("时段已删除");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "删除失败", true);
  }
}
</script>

<template>
  <section class="cc-panel">
    <ElForm v-if="canCreate" label-position="top">
      <ElRow :gutter="16" align="bottom">
        <ElCol :xs="12" :sm="6" :lg="5">
          <ElFormItem label="开始时间">
            <ElSelect
              v-model="slotForm.start"
              filterable
              placeholder="如 12:00"
            >
              <ElOption
                v-for="t in TIME_OPTIONS"
                :key="t"
                :label="t"
                :value="t"
              />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="12" :sm="6" :lg="5">
          <ElFormItem label="结束时间">
            <ElSelect v-model="slotForm.end" filterable placeholder="如 14:00">
              <ElOption
                v-for="t in TIME_OPTIONS"
                :key="t"
                :label="t"
                :value="t"
              />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="8" :lg="6">
          <ElFormItem label="容量">
            <ElInputNumber
              v-model="slotForm.capacity"
              :min="0"
              placeholder="容量"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="4" :lg="4">
          <ElFormItem label=" ">
            <ElButton type="primary" @click="addSlot">新增时段</ElButton>
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <ElTable
      :data="slots"
      row-key="id"
      empty-text="暂无送达时段（预约达下单需要）"
    >
      <ElTableColumn prop="label" label="时段" min-width="160" />
      <ElTableColumn prop="capacity" label="容量" width="100" />
      <ElTableColumn label="状态" width="100">
        <template #default="{ row }">
          <ElTag :type="row.available ? 'success' : 'info'">{{
            row.available ? "可用" : "停用"
          }}</ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn label="操作" fixed="right" width="180">
        <template #default="{ row }">
          <ElButton
            v-if="canUpdate"
            size="small"
            @click="toggleSlot(asSlot(row))"
            >{{ row.available ? "停用" : "启用" }}</ElButton
          >
          <ElButton
            v-if="canDelete"
            size="small"
            type="danger"
            plain
            @click="removeSlot(asSlot(row))"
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
.cc-panel :deep(.el-select),
.cc-panel :deep(.el-input-number) {
  width: 100%;
}
@media (max-width: 760px) {
  .cc-panel {
    padding: 14px;
    border-radius: 14px;
  }
}
</style>
