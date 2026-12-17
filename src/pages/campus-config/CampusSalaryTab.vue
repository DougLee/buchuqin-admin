<script setup lang="ts">
import { ref, watch } from "vue";
import { api } from "../../api";
import type { CampusConfigBundle } from "../../types";
import { notify } from "../../utils/feedback";
import { fenToYuan, yuanToFen } from "../../utils/money";

const props = defineProps<{
  bundle: CampusConfigBundle;
  canEditProfile: boolean;
}>();

const emit = defineEmits<{
  saved: [];
}>();

const saving = ref(false);
const salaryForm = ref({
  baseSalary: 0,
  // #110 前置：提成方式——per-order=按单固定（配送费直取）/ rate=按销售额比例
  commissionMode: "per-order" as "per-order" | "rate",
  /** 提成比例（百分数显示，如 5 = 5%），保存换算万分比（×100） */
  commissionRatePercent: 0,
});

watch(
  () => props.bundle,
  (b) => {
    const campus = b.campus as CampusConfigBundle["campus"] & {
      managerCommissionMode?: string;
      managerCommissionRate?: number;
    };
    salaryForm.value = {
      baseSalary: Number(fenToYuan(campus.buildingManagerBaseSalary)),
      commissionMode:
        campus.managerCommissionMode === "rate" ? "rate" : "per-order",
      commissionRatePercent: (campus.managerCommissionRate ?? 0) / 100,
    };
  },
  { immediate: true },
);

async function saveSalary() {
  if (!props.canEditProfile || saving.value) return;
  saving.value = true;
  try {
    await api.updateCampus(props.bundle.campus.id, {
      buildingManagerBaseSalary: yuanToFen(salaryForm.value.baseSalary),
      // #110 前置：提成方式 + 比例（万分比，前端百分数 ×100；per-order 存而不用）
      managerCommissionMode: salaryForm.value.commissionMode,
      managerCommissionRate: Math.round(
        salaryForm.value.commissionRatePercent * 100,
      ),
    });
    notify("楼长结算配置已保存");
    emit("saved");
  } catch (error) {
    notify(error instanceof Error ? error.message : "保存失败", true);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section class="cc-panel">
    <ElForm label-position="top">
      <ElRow>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="楼长月度底薪（元，0 = 无底薪纯提成）">
            <ElInputNumber
              v-model.number="salaryForm.baseSalary"
              :min="0"
              :step="1"
              :disabled="!canEditProfile"
            />
          </ElFormItem>
        </ElCol>
        <ElCol :xs="24" :sm="12" :lg="8">
          <ElFormItem label="提成方式">
            <ElSelect
              v-model="salaryForm.commissionMode"
              :disabled="!canEditProfile"
            >
              <ElOption label="按单固定（配送费直取）" value="per-order" />
              <ElOption label="按销售额比例" value="rate" />
            </ElSelect>
          </ElFormItem>
        </ElCol>
        <ElCol
          v-if="salaryForm.commissionMode === 'rate'"
          :xs="24"
          :sm="12"
          :lg="8"
        >
          <ElFormItem label="提成比例（%，按销售额）">
            <ElInputNumber
              v-model="salaryForm.commissionRatePercent"
              :min="0"
              :max="100"
              :precision="1"
              :step="0.5"
              :disabled="!canEditProfile"
            />
          </ElFormItem>
        </ElCol>
      </ElRow>
    </ElForm>
    <p v-if="!canEditProfile" class="form-hint">当前账号没有楼长底薪修改权限</p>
    <ElButton
      v-if="canEditProfile"
      type="primary"
      :loading="saving"
      @click="saveSalary"
    >
      保存结算配置</ElButton
    >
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
