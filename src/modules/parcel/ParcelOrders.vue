<script setup lang="ts">
import { ref, watch } from "vue";
import AdminPagination from "../../shared/ui/AdminPagination.vue";
import { fmtDateTime } from "../../utils/datetime";
import { fenToYuan } from "../../utils/money";
import { messageOf, modeName, parcel, sizeName, statusName } from "./api";
import type { ParcelOrder, Page } from "./api";
import ParcelDetail from "./ParcelDetail.vue";

const props = defineProps<{ campus: string }>();
const keyword = ref(""),
  search = ref("");
const status = ref(""),
  issue = ref(""),
  page = ref(1),
  pageSize = ref(20);
const rows = ref<ParcelOrder[]>([]),
  total = ref(0),
  loading = ref(true),
  error = ref("");
const selected = ref("");
let sequence = 0;
async function load() {
  const seq = ++sequence;
  loading.value = true;
  error.value = "";
  try {
    const data = await parcel<Page<ParcelOrder>>(props.campus, "orders", {
      q: search.value,
      status: status.value,
      issue: issue.value,
      page: page.value,
      pageSize: pageSize.value,
    });
    if (seq === sequence) {
      rows.value = data.list;
      total.value = data.total;
    }
  } catch (e) {
    if (seq === sequence) error.value = messageOf(e);
  } finally {
    if (seq === sequence) loading.value = false;
  }
}
watch([status, issue, search, pageSize], () => {
  page.value = 1;
});
watch([status, issue, search, page, pageSize], load, { immediate: true });
</script>
<template>
  <section class="parcel-block">
    <div class="parcel-actions">
      <label class="parcel-field"
        >订单编号<input
          type="search"
          v-model.trim="keyword"
          @keydown.enter="search = keyword"
      /></label>
      <ElButton @click="search = keyword">搜索</ElButton>
      <label class="parcel-field"
        >履约状态<select v-model="status">
          <option value="">全部状态</option>
          <option v-for="(name, key) in statusName" :key="key" :value="key">
            {{ name }}
          </option>
        </select></label
      >
      <label class="parcel-field"
        >异常处理<select v-model="issue">
          <option value="">全部订单</option>
          <option value="open">待核实 / 待处理</option>
        </select></label
      >
      <ElButton @click="load">刷新</ElButton>
    </div>
    <p v-if="error" role="alert" class="parcel-error">{{ error }}</p>
    <p v-else-if="loading" class="parcel-empty">加载订单中…</p>
    <p v-else-if="!rows.length" class="parcel-empty">
      当前筛选条件下没有订单。
    </p>
    <div v-else class="parcel-table-wrap">
      <table class="parcel-table">
        <thead>
          <tr>
            <th>订单 / 提交时间</th>
            <th>取件与配送</th>
            <th>状态</th>
            <th>服务费 / 加价</th>
            <th>保管人</th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.id">
            <td>
              {{ row.orderNo || row.id
              }}<small>{{ fmtDateTime(row.createdAt) }}</small>
            </td>
            <td>
              {{ row.stationName || row.stationId }} →
              {{ row.buildingName || row.buildingId
              }}<small
                >{{ sizeName[row.size] }} · {{ modeName[row.mode] }}</small
              >
            </td>
            <td>
              {{ statusName[row.status] || row.status
              }}<small v-if="row.issueStatus === 'open'" class="parcel-error"
                >异常待处理</small
              >
            </td>
            <td>¥{{ fenToYuan(row.fee) }} / ¥{{ fenToYuan(row.tip) }}</td>
            <td>{{ row.custodianName || row.custodianId || "—" }}</td>
            <td>
              <ElButton link type="primary" @click="selected = row.id"
                >查看订单</ElButton
              >
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <AdminPagination
      v-if="!loading && !error && total"
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
    />
  </section>
  <ParcelDetail
    v-if="selected"
    :key="selected"
    :id="selected"
    :campus="campus"
    @close="selected = ''"
    @changed="load"
  />
</template>
<style scoped>
td small {
  display: block;
  margin-top: 4px;
  color: var(--muted);
}
</style>
