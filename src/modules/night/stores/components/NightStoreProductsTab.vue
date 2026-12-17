<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { api, fetchAllPages } from "../../../../api";
import { hasPerm } from "../../../../session";
import type { NightCatalogRow, NightStoreProductRow } from "../../../../types";
import { notify } from "../../../../utils/feedback";
import { fenToYuan } from "../../../../utils/money";

const props = defineProps<{
  storeId: string;
  products: NightStoreProductRow[];
}>();

const emit = defineEmits<{
  refresh: [];
}>();

/** ElTable 作用域槽 row 兜底断言（同 CouponPage asCoupon 模式）。 */
function asStoreProduct(row: unknown) {
  return row as NightStoreProductRow;
}

const productKeyword = ref("");
const productFilter = ref("");
const visibleProducts = computed(() =>
  props.products.filter(
    (p) =>
      p.catalogProduct.name
        .toLowerCase()
        .includes(productKeyword.value.trim().toLowerCase()) &&
      (!productFilter.value ||
        (productFilter.value === "available"
          ? p.stock > 0
          : productFilter.value === "empty"
            ? p.stock === 0
            : productFilter.value === "frozen"
              ? p.frozenStock > 0
              : productFilter.value === "stopped"
                ? !p.saleAllowed
                : !p.onShelf)),
  ),
);

/* ---------- 配商品 ---------- */
const attachOpen = ref(false);
const catalogRows = ref<NightCatalogRow[]>([]);
const catalogLoading = ref(false);
const attachChecked = ref<Record<string, boolean>>({});
const attachSaving = ref(false);

async function openAttach() {
  attachOpen.value = true;
  attachChecked.value = {};
  catalogLoading.value = true;
  try {
    catalogRows.value = await fetchAllPages(
      (q) => api.nightCatalog(undefined, q.page, q.pageSize),
      100,
    );
  } catch (e) {
    notify(e instanceof Error ? e.message : "夜主档加载失败", "error");
  } finally {
    catalogLoading.value = false;
  }
}

const attachedCatalogIds = computed(
  () => new Set(props.products.map((p) => p.catalogProductId)),
);
const attachSelected = computed(() =>
  Object.keys(attachChecked.value).filter((k) => attachChecked.value[k]),
);

async function submitAttach() {
  const ids = attachSelected.value;
  if (!ids.length) return notify("请至少勾选一个夜主档商品", "error");
  attachSaving.value = true;
  try {
    const r = await api.attachNightStoreProducts(props.storeId, ids);
    notify(
      `已配置 ${r.attached} 个商品${r.skipped ? `（跳过已有 ${r.skipped} 个）` : ""}`,
    );
    attachOpen.value = false;
    emit("refresh");
  } catch (e) {
    notify(e instanceof Error ? e.message : "配置失败", "error");
  } finally {
    attachSaving.value = false;
  }
}

/* ---------- 库存调整弹窗（delta 带方向 + 类型 + 原因） ---------- */
const adjustOpen = ref(false);
const adjustTarget = ref<{ id: string; name: string; stock: number } | null>(null);
const adjustForm = reactive({
  delta: 0,
  type: "adjust",
  reason: "",
});
const adjustSaving = ref(false);
const ADJUST_TYPES = [
  { value: "adjust", label: "后台调整（正数从共享仓调拨进店）" },
  { value: "returnOut", label: "退货出库（退回共享仓）" },
  { value: "loss", label: "报损（损耗核销，不回仓）" },
  { value: "stocktake", label: "盘点（按差异±，账面纠偏）" },
];

function openAdjust(id: string, name: string, stock: number) {
  adjustTarget.value = { id, name, stock };
  adjustForm.delta = 0;
  adjustForm.type = "adjust";
  adjustForm.reason = "";
  adjustOpen.value = true;
}

async function submitAdjust() {
  if (!adjustTarget.value) return;
  if (!adjustForm.delta) return notify("调整数量不能为 0", "error");
  if (
    adjustForm.delta > 0 &&
    (adjustForm.type === "returnOut" || adjustForm.type === "loss")
  )
    return notify(
      adjustForm.type === "returnOut"
        ? "退货出库仅支持调减（负数）"
        : "报损仅支持调减（负数）",
      "error",
    );
  if (!adjustForm.reason.trim()) return notify("请填写调整原因", "error");
  if (adjustTarget.value.stock + adjustForm.delta < 0)
    return notify("调整后库存不能为负数", "error");
  adjustSaving.value = true;
  try {
    await api.adjustNightStock(props.storeId, adjustTarget.value.id, {
      delta: Math.round(adjustForm.delta),
      type: adjustForm.type,
      reason: adjustForm.reason.trim(),
    });
    notify("库存已调整");
    adjustOpen.value = false;
    emit("refresh");
  } catch (e) {
    notify(e instanceof Error ? e.message : "调整失败", "error");
  } finally {
    adjustSaving.value = false;
  }
}

async function toggleSaleAllowed(row: NightStoreProductRow) {
  try {
    await api.updateNightStoreProduct(props.storeId, row.id, !row.saleAllowed);
    notify(
      row.saleAllowed ? "已强制停售（优先于楼长上架选择）" : "已恢复售卖许可",
    );
    emit("refresh");
  } catch (e) {
    notify(e instanceof Error ? e.message : "操作失败", "error");
  }
}
</script>

<template>
  <section class="detail-panel">
    <div class="panel-toolbar">
      <span class="muted">
        库存按历史入库货值占用额度；备货待收、待配送和损耗冻结另行占用，调价不重估旧库存。
      </span>
      <ElButton
        v-if="hasPerm('POST /admin/night/stores/:id/products')"
        type="primary"
        @click="openAttach"
        >配商品（从夜主档勾选）</ElButton
      >
    </div>
    <div style="display: flex; gap: 12px; flex-wrap: wrap; margin: 18px 0">
      <ElInput
        v-model="productKeyword"
        placeholder="搜索本楼商品名称"
        clearable
        style="width: 240px"
      /><ElSelect
        v-model="productFilter"
        placeholder="全部库存 / 售卖状态"
        clearable
        style="width: 220px"
        ><ElOption label="有可售库存" value="available" /><ElOption
          label="可售库存为0"
          value="empty" /><ElOption
          label="有冻结库存"
          value="frozen" /><ElOption
          label="校区已停售"
          value="stopped" /><ElOption
          label="楼长已下架"
          value="off" /></ElSelect
      ><ElButton
        @click="
          productKeyword = '';
          productFilter = '';
        "
        >重置筛选</ElButton
      >
    </div>
    <ElTable
      :data="visibleProducts"
      row-key="id"
      empty-text="没有符合筛选条件的商品，可调整条件或配置商品"
    >
      <ElTableColumn label="商品" min-width="200" prop="catalogProduct.name" />
      <ElTableColumn label="夜宵售价" width="110">
        <template #default="{ row }"
          >¥{{ fenToYuan(row.catalogProduct.price) }}</template
        >
      </ElTableColumn>
      <ElTableColumn label="可售" width="80" prop="stock" />
      <ElTableColumn label="冻结" width="80" prop="frozenStock" />
      <ElTableColumn label="历史货值" width="110"
        ><template #default="{ row }"
          >¥{{ fenToYuan(row.inventoryValue) }}</template
        ></ElTableColumn
      >
      <ElTableColumn label="楼长上架" width="100">
        <template #default="{ row }">
          <ElTag :type="row.onShelf ? 'success' : 'info'" size="small">{{
            row.onShelf ? "已上架" : "已下架"
          }}</ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn label="售卖许可" width="110">
        <template #default="{ row }">
          <ElTag :type="row.saleAllowed ? 'success' : 'danger'" size="small">{{
            row.saleAllowed ? "允许" : "强制停售"
          }}</ElTag>
        </template>
      </ElTableColumn>
      <ElTableColumn label="操作" width="200" fixed="right">
        <template #default="{ row }">
          <ElButton
            v-if="
              hasPerm('POST /admin/night/stores/:id/products/:productId/stock')
            "
            link
            type="primary"
            @click="
              openAdjust(
                asStoreProduct(row).id,
                asStoreProduct(row).catalogProduct.name,
                asStoreProduct(row).stock,
              )
            "
            >调整库存</ElButton
          >
          <ElButton
            v-if="hasPerm('PATCH /admin/night/stores/:id/products/:productId')"
            link
            :type="row.saleAllowed ? 'danger' : 'success'"
            @click="toggleSaleAllowed(asStoreProduct(row))"
            >{{ row.saleAllowed ? "强制停售" : "恢复售卖" }}</ElButton
          >
        </template>
      </ElTableColumn>
    </ElTable>

    <!-- 配商品 -->
    <ElDialog
      v-model="attachOpen"
      title="配商品（从夜主档勾选生成楼栋行）"
      width="min(640px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <p v-if="catalogLoading" class="form-hint">夜主档加载中…</p>
      <p v-else-if="!catalogRows.length" class="form-hint">
        夜主档池为空——先回「夜宵店铺 → 夜主档商品」建主档。
      </p>
      <template v-else>
        <div class="attach-list">
          <ElCheckbox
            v-for="c in catalogRows"
            :key="c.id"
            v-model="attachChecked[c.id]"
            :disabled="attachedCatalogIds.has(c.id) || c.status !== 'on-sale'"
          >
            <span class="attach-name">{{ c.name }}</span>
            <span class="muted">
              ¥{{ fenToYuan(c.price) }}
              {{
                attachedCatalogIds.has(c.id)
                  ? "· 已配置"
                  : c.status === "off-sale"
                    ? "· 主档已下架"
                    : ""
              }}
            </span>
          </ElCheckbox>
        </div>
        <p class="form-hint">
          新配楼栋行库存为 0，由楼长备货入库；初始上架状态由楼长控制。
        </p>
      </template>
      <template #footer>
        <ElButton @click="attachOpen = false">取消</ElButton>
        <ElButton
          v-if="hasPerm('POST /admin/night/stores/:id/products')"
          type="primary"
          :loading="attachSaving"
          :disabled="!attachSelected.length"
          @click="submitAttach"
          >确认配置（{{ attachSelected.length }}）</ElButton
        >
      </template>
    </ElDialog>

    <!-- 库存调整 -->
    <ElDialog
      v-model="adjustOpen"
      :title="`调整库存${adjustTarget ? `· ${adjustTarget.name}` : ''}`"
      width="min(520px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
    >
      <p v-if="adjustTarget" class="form-hint">
        当前库存 {{ adjustTarget.stock }}
      </p>
      <p class="form-hint">
        <!-- IKWL2G 库存守恒：调整与共享仓联动 -->
        正数「后台调整」= 从共享仓调拨进店（仓扣减，可用不足整笔拒绝）；「退货出库」= 退回共享仓（仓入库）；报损/盘点不动共享仓。货值占用押金额度。
      </p>
      <ElForm label-position="top">
        <ElRow :gutter="16">
          <ElCol :span="12">
            <ElFormItem label="调整数量（正=入，负=出）">
              <ElInputNumber v-model="adjustForm.delta" :precision="0" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="12">
            <ElFormItem label="调整类型">
              <ElSelect v-model="adjustForm.type">
                <ElOption
                  v-for="t in ADJUST_TYPES"
                  :key="t.value"
                  :label="t.label"
                  :value="t.value"
                />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="原因（留痕）">
              <ElInput
                v-model="adjustForm.reason"
                maxlength="200"
                show-word-limit
                placeholder="如：盘点差异修正 / 供应商退货 / 运输破损"
              />
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton @click="adjustOpen = false">取消</ElButton>
        <ElButton type="primary" :loading="adjustSaving" @click="submitAdjust"
          >确认调整</ElButton
        >
      </template>
    </ElDialog>
  </section>
</template>

<style scoped>
.detail-panel {
  background: #fff;
  border: 1px solid var(--line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 8px 24px #163f2b08;
  overflow: hidden;
}
.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.muted {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
}
.attach-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 6px;
  background: #fbfdfb;
}
.attach-list :deep(.el-checkbox) {
  display: flex;
  align-items: center;
  height: auto;
  margin-right: 0;
  padding: 7px 10px;
  border-radius: 8px;
}
.attach-list :deep(.el-checkbox__label) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex: 1;
}
.attach-name {
  font-weight: 600;
}
.form-hint {
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
  margin: 8px 0;
}
@media (max-width: 760px) {
  .detail-panel {
    border-radius: 14px;
    padding: 14px;
  }
}
</style>
