<script setup lang="ts">
import { api } from "../../../../api";
import { usePagedList } from "../../../../composables/usePagedList";
import { effectiveCampusId } from "../../../../session";
import AdminPageShell from "../../../../shared/ui/AdminPageShell.vue";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import type { AuditLog } from "../../../../types";
import { fmtDateTime } from "../../../../utils/datetime";

type AuditRow = AuditLog & {
  operatorName?: string;
  actionText?: string;
  entityText?: string;
};
const { rows, page, pageSize, total, loading, keyword, load } =
  usePagedList<AuditRow>({
    watchSources: [effectiveCampusId],
    resetPageOnWatch: false,
    errorMessage: "审计日志加载失败",
    fetcher: (q) =>
      api.audits({
        page: q.page,
        pageSize: q.pageSize,
        keyword: q.keyword,
        campusId: effectiveCampusId.value || undefined,
      }),
  });
</script>
<template>
  <AdminPageShell
    title="审计日志"
    eyebrow="AUDIT TRAIL"
    description="追踪关键状态、金额与权限变更。"
  >
    <section class="admin-filter-panel" aria-label="审计日志筛选">
      <ElForm class="admin-filter-form" label-position="top"
        ><ElRow :gutter="12" align="bottom"
          ><ElCol :xs="24" :sm="18"
            ><ElInput
              v-model="keyword"
              clearable
              placeholder="搜索操作人、动作或对象" /></ElCol
          ><ElCol :xs="24" :sm="6"
            ><ElFormItem label=" "
              ><ElButton :loading="loading" @click="load"
                >刷新</ElButton
              ></ElFormItem
            ></ElCol
          ></ElRow
        ></ElForm
      >
    </section>
    <section class="admin-table-panel" aria-label="审计日志列表">
      <ElTable
        v-loading="loading"
        :data="rows"
        row-key="id"
        empty-text="暂无审计记录"
      >
        <ElTableColumn label="时间" width="180"
          ><template #default="{ row }">{{
            fmtDateTime(row.createdAt)
          }}</template></ElTableColumn
        >
        <ElTableColumn label="操作人" min-width="150"
          ><template #default="{ row }">{{
            row.operatorName || row.operator || "—"
          }}</template></ElTableColumn
        >
        <ElTableColumn label="动作" min-width="180"
          ><template #default="{ row }">{{
            row.actionText || row.action || "—"
          }}</template></ElTableColumn
        >
        <ElTableColumn label="对象" min-width="180"
          ><template #default="{ row }">{{
            row.entityText || row.entityType || "—"
          }}</template></ElTableColumn
        >
        <ElTableColumn
          prop="entityId"
          label="对象 ID"
          min-width="240"
          show-overflow-tooltip
        /> </ElTable
      ><AdminPagination
        v-model:page="page"
        v-model:page-size="pageSize"
        :total="total"
      />
    </section>
  </AdminPageShell>
</template>
