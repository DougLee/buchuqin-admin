<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import NightLoadError from '../../NightLoadError.vue';
import { ElMessage, ElMessageBox } from "element-plus";
import { api } from "../../../../api";
import { effectiveCampusId, hasPerm } from "../../../../session";
import AdminPagination from "../../../../shared/ui/AdminPagination.vue";
import ImageUploadField from "../../../../components/ImageUploadField.vue";
import ProductPickerField from "../../../../components/ProductPickerField.vue";
import type {
  NightCatalogRow,
  ProductPickerItem,
} from "../../../../types";
import { fenToYuan, yuanToFen } from "../../../../utils/money";
import { fmtDateTime } from '../../../../utils/datetime';

/**
 * 夜主档商品管理面板（IKSW1F）：Product 夜主档行（nightCatalog=true）的
 * 列表/创建/编辑/上下架。作为「夜宵店铺」页的 Tab 存在——registry 未给
 * 夜主档单列菜单，perms 归 night-stores / night-stores.write。
 * 售价为「统一夜宵售价」（分）：同校区同 SKU 统一执行（PRD B06）。
 */
const rows = ref<NightCatalogRow[]>([]);
const loading = ref(false);
const loadError = ref('');
const saving = ref(false);
const open = ref(false);
const editing = ref<NightCatalogRow | null>(null);
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);
const keyword = ref("");
const filters = reactive({ status: "", categoryId: "", stock: "", source: "" });
const sourceLabels: Record<NightCatalogRow["source"], string> = {
  campus: "校区导入",
  official: "官方导入",
  manual: "手动创建",
};
const categories = ref<Array<{ id: string; name: string }>>([]);
const canImportSelected = computed(() => hasPerm("POST /admin/night/catalog/import"));
const canSyncOnSale = computed(() => hasPerm("POST /admin/night/catalog/sync-on-sale"));
const canBatchStatus = computed(() => hasPerm("POST /admin/night/catalog/batch-status"));
let campusGeneration = 0;
function search() {
  if (page.value !== 1) page.value = 1;
  else void load();
}
function resetFilters() {
  keyword.value = "";
  Object.assign(filters, { status: "", categoryId: "", stock: "", source: "" });
  search();
}
const importOpen = ref(false),
  importLoading = ref(false);
const candidates = ref<ProductPickerItem[]>([]);
const candidateCategories = ref<Array<{ id: string; name: string }>>([]);
let candidateGeneration = 0;
const candidatePage = ref(1),
  candidateTotal = ref(0);
/** IKTWMM：导入弹窗换统一商品选择器（remote 勾选形态）——
 *  选中集用 {商品id:1} 勾选语义（组件 multiple+simple 约定），导入取键集 */
const importSelection = ref<Record<string, number>>({});
type ImportMode = "selected" | "on-sale";
const importing = ref<ImportMode | null>(null);
const candidateFilter = ref({ categoryId: "all", keyword: "" });
const loadingMoreCandidates = ref(false);
const selectedIds = computed(() => Object.keys(importSelection.value));
const hasMoreCandidates = computed(
  () => candidates.value.length < candidateTotal.value,
);
async function loadCandidates(opts?: { append?: boolean }) {
  const append = !!opts?.append;
  const campus = effectiveCampusId.value;
  if (!campus) return;
  const generation = ++candidateGeneration;
  const requestedPage = append ? candidatePage.value + 1 : 1;
  const current = () => generation === candidateGeneration && campus === effectiveCampusId.value && importOpen.value;
  if (!append) { importLoading.value = true; loadingMoreCandidates.value = false; }
  try {
    const r = await api.nightCampusCatalogCandidates(
      campus,
      candidateFilter.value.keyword, requestedPage, 50,
      candidateFilter.value.categoryId === "all" ? undefined : candidateFilter.value.categoryId,
    );
    if (!current()) return;
    if (r.source !== "campus") throw new Error("校区商品接口版本不匹配，请稍后重试。");
    const rows = r.items.map(({ alreadyAdded, ...product }) => {
      if (alreadyAdded) delete importSelection.value[product.id];
      return { ...product, disabledReason: alreadyAdded ? "已加入" : undefined };
    });
    candidates.value = append ? [...candidates.value, ...rows] : rows;
    candidateCategories.value = r.categories ?? [];
    candidateTotal.value = r.total;
    candidatePage.value = requestedPage;
  } catch (e) {
    if (!current()) return;
    notify(e instanceof Error ? e.message : "校区商品加载失败", "error");
    if (!append) { candidates.value = []; candidateTotal.value = 0; }
  } finally {
    if (current()) { importLoading.value = false; loadingMoreCandidates.value = false; }
  }
}
async function startImport() {
  candidateFilter.value = { categoryId: "all", keyword: "" };
  candidatePage.value = 1;
  importSelection.value = {};
  importOpen.value = true;
  await loadCandidates();
}
/** remote 模式：选择器防抖上抛类别/关键词，服务端过滤后重置首页 */
function onCandidateFilter(f: { categoryId: string; keyword: string }) {
  candidateFilter.value = f;
  candidatePage.value = 1;
  void loadCandidates();
}
async function onCandidateLoadMore() {
  if (loadingMoreCandidates.value || importLoading.value || !hasMoreCandidates.value) return;
  loadingMoreCandidates.value = true;
  await loadCandidates({ append: true });
}
async function importCatalog(mode: ImportMode) {
  const campus = effectiveCampusId.value;
  const generation = campusGeneration;
  if (!campus || !importOpen.value || importing.value) return;
  const ids = selectedIds.value;
  if (mode === "selected" && (!canImportSelected.value || !ids.length || ids.length > 100)) return;
  if (mode === "on-sale" && !canSyncOnSale.value) return;
  importing.value = mode;
  try {
    const r = mode === "on-sale"
      ? await api.syncOnSaleNightCampusCatalog(campus)
      : await api.importNightCampusCatalog(campus, ids);
    if (generation !== campusGeneration) return;
    importOpen.value = false;
    notify(`新增 ${r.importedCount} 种，跳过已加入的 ${r.skippedCount} 种。${r.importedCount ? "请确认夜宵售价后上架。" : ""}`);
    await load();
  } catch (e) {
    if (generation === campusGeneration) notify(e instanceof Error ? e.message : "导入失败", "error");
  } finally {
    if (generation === campusGeneration) importing.value = null;
  }
}

const form = reactive({
  categoryId: '',
  retailUnit: '件',
  name: "",
  price: 0,
  originalPrice: 0,
  subtitle: "",
  image: "",
  images: [] as string[],
  description: "",
  featured: false,
  featuredSort: 0,
  purchaseLimit: "none",
  purchaseLimitQty: 1,
  barcode: "",
  status: "on-sale" as "on-sale" | "off-sale",
});

type BarcodeLookup =
  | { state: "new" | "loading" }
  | { state: "error"; message: string }
  | { state: "matched"; categoryName: string; alreadyAdded: boolean };
const barcodeLookup = ref<BarcodeLookup>({ state: "new" });
const lookupAttempt = ref(0);
const enteredBarcode = computed(() => open.value && !editing.value ? form.barcode.trim() : "");
watch([effectiveCampusId, enteredBarcode, lookupAttempt], ([campus, barcode], _, onCleanup) => {
  if (!campus || !barcode) {
    barcodeLookup.value = { state: "new" };
    return;
  }
  barcodeLookup.value = { state: "loading" };
  let active = true;
  const timer = window.setTimeout(async () => {
    try {
      const result = await api.nightCampusCatalogCandidates(campus, barcode, 1, 1, undefined, barcode);
      if (!active) return;
      const item = result.items[0];
      if (result.source !== "campus" || (item && item.barcode !== barcode)) {
        throw new Error("校区条码查询版本不匹配，请稍后重试");
      }
      if (!item) {
        barcodeLookup.value = { state: "new" };
        return;
      }
      const category = result.categories.find(c => c.id === item.categoryId);
      if (!category) throw new Error("未能读取校区商品分类");
      barcodeLookup.value = { state: "matched", categoryName: category.name, alreadyAdded: item.alreadyAdded };
    } catch (error) {
      if (active) barcodeLookup.value = { state: "error", message: error instanceof Error ? error.message : "校区条码查询失败" };
    }
  }, 250);
  onCleanup(() => { active = false; window.clearTimeout(timer); });
}, { flush: "sync" });

const linkedEdit = computed(() => {
  const row = editing.value;
  if (!row) return false;
  return row.warehouseCategoryName === undefined ? !!row.warehouseProductId : row.warehouseCategoryName !== null;
});
const categoryConflict = computed(() => editing.value?.categoryNeedsReview === true);
const followsCampus = computed(() => linkedEdit.value || barcodeLookup.value.state === "matched");
const lookupBlocksSave = computed(() => barcodeLookup.value.state === "loading" || barcodeLookup.value.state === "error"
  || (barcodeLookup.value.state === "matched" && barcodeLookup.value.alreadyAdded));

function notify(message: string, type: "success" | "error" = "success") {
  ElMessage({ message, type, showClose: true });
}

/** ElTable 作用域槽 row 兜底断言（同 CouponPage asCoupon 模式）。 */
function asCatalog(row: unknown) {
  return row as NightCatalogRow;
}

let loadGeneration = 0;
const catalogTable = ref<{ clearSelection(): void } | null>(null);
const selectedCatalogIds = ref<string[]>([]);
type SaleStatus = "on-sale" | "off-sale";
const batchStatus = ref<SaleStatus | null>(null);
function selectCatalog(items: NightCatalogRow[]) {
  selectedCatalogIds.value = items.map(row => row.id);
}
async function load() {
  const generation = ++loadGeneration;
  catalogTable.value?.clearSelection();
  selectedCatalogIds.value = [];
  loadError.value = '';
  if (!effectiveCampusId.value) {
    rows.value = [];
    total.value = 0;
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const r = await api.nightCatalog(
      keyword.value.trim() || undefined,
      page.value,
      pageSize.value,
      filters,
    );
    if (generation === loadGeneration) {
      rows.value = r.items;
      total.value = r.total;
      categories.value = r.categories ?? [];
    }
  } catch (e) {
    if (generation === loadGeneration) loadError.value = e instanceof Error ? e.message : '夜主档加载失败';
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
}

function edit(row?: NightCatalogRow) {
  editing.value = row ?? null;
  Object.assign(form, {
    categoryId: row?.categoryId ?? '',
    retailUnit: row?.retailUnit || '件',
    name: row?.name ?? "",
    price: Number(fenToYuan(row?.price ?? 0)),
    originalPrice: Number(fenToYuan(row?.originalPrice ?? 0)),
    subtitle: row?.subtitle ?? "",
    image: row?.image ?? "",
    images: row && Array.isArray(row.images) ? [...row.images] : [],
    description: row?.description ?? "",
    featured: row?.featured ?? false,
    featuredSort: row?.featuredSort ?? 0,
    purchaseLimit: row?.purchaseLimit ?? "none",
    purchaseLimitQty: row?.purchaseLimitQty ?? 1,
    barcode: row?.barcode ?? "",
    status: row?.status === "off-sale" ? "off-sale" : "on-sale",
  });
  open.value = true;
}

async function save() {
  if (saving.value || lookupBlocksSave.value) return;
  if (!form.name.trim()) return notify("请填写商品名称", "error");
  if (!(form.price > 0)) return notify("夜宵售价必须大于 0", "error");
  if (!form.retailUnit.trim()) return notify('请填写零售单位', 'error');
  if (!followsCampus.value && !form.categoryId) return notify("请选择本校区商品分类", "error");
  const campus = effectiveCampusId.value;
  const category = followsCampus.value ? {} : { categoryId: form.categoryId };
  saving.value = true;
  try {
    const priceFen = yuanToFen(form.price);
    const originalFen = yuanToFen(form.originalPrice || 0);
    if (editing.value) {
      await api.updateNightCatalog(editing.value.id, {
        ...category,
        retailUnit: form.retailUnit.trim(),
        name: form.name.trim(),
        price: priceFen,
        originalPrice: originalFen,
        image: form.image,
        images: form.images.filter(Boolean),
        description: form.description.trim(),
        featured: form.featured,
        featuredSort: form.featuredSort,
        purchaseLimit: form.purchaseLimit,
        purchaseLimitQty: form.purchaseLimitQty,
        subtitle: form.subtitle.trim(),
        status: form.status,
      });
    } else {
      await api.createNightCatalog({
        ...category,
        retailUnit: form.retailUnit.trim(),
        name: form.name.trim(),
        price: priceFen,
        originalPrice: originalFen,
        image: form.image,
        images: form.images.filter(Boolean),
        description: form.description.trim(),
        featured: form.featured,
        featuredSort: form.featuredSort,
        purchaseLimit: form.purchaseLimit,
        purchaseLimitQty: form.purchaseLimitQty,
        subtitle: form.subtitle.trim(),
        barcode: form.barcode.trim() || undefined,
      });
    }
    if (campus !== effectiveCampusId.value) return;
    open.value = false;
    notify(editing.value ? "夜主档已更新" : "夜主档已创建");
    await load();
  } catch (e) {
    if (campus === effectiveCampusId.value) notify(e instanceof Error ? e.message : "保存失败", "error");
  } finally {
    saving.value = false;
  }
}

async function toggleStatus(row: NightCatalogRow) {
  if (batchStatus.value) return;
  try {
    await api.updateNightCatalog(row.id, {
      status: row.status === "on-sale" ? "off-sale" : "on-sale",
    });
    notify(row.status === "on-sale" ? "已下架（楼栋行不可再备货）" : "已上架");
    await load();
  } catch (e) {
    notify(e instanceof Error ? e.message : "操作失败", "error");
  }
}

async function changeSelectedStatus(status: SaleStatus) {
  const campus = effectiveCampusId.value;
  const ids = [...selectedCatalogIds.value];
  if (!campus || !ids.length || !canBatchStatus.value || batchStatus.value || loading.value || loadError.value) return;
  const generation = campusGeneration;
  const listGeneration = loadGeneration;
  const action = status === "on-sale" ? "上架" : "下架";
  batchStatus.value = status;
  try {
    await ElMessageBox.confirm(`确定在夜宵商品库${action}勾选的 ${ids.length} 种商品？`, `批量${action}`, {
      type: "warning", confirmButtonText: `确认${action}`, cancelButtonText: "取消",
    });
    if (generation !== campusGeneration || listGeneration !== loadGeneration || !canBatchStatus.value) return;
    const r = await api.batchNightCatalogStatus(campus, ids, status);
    if (generation !== campusGeneration) return;
    notify(`已${action} ${r.updatedCount} 种，跳过已是目标状态的 ${r.skippedCount} 种。`);
    await load();
  } catch (e) {
    if (generation === campusGeneration && e !== "cancel" && e !== "close")
      notify(e instanceof Error ? e.message : `批量${action}失败`, "error");
  } finally {
    if (generation === campusGeneration) batchStatus.value = null;
  }
}

watch([page, pageSize], load);
watch(importOpen, (visible) => {
  if (visible) return;
  candidateGeneration++;
  importLoading.value = false; loadingMoreCandidates.value = false;
});
watch(effectiveCampusId, () => {
  campusGeneration++;
  importing.value = null;
  batchStatus.value = null;
  candidateGeneration++;
  candidates.value = []; candidateCategories.value = []; candidateTotal.value = 0;
  importOpen.value = false;
  open.value = false;
  importSelection.value = {};
  categories.value = [];
  rows.value = [];
  total.value = 0;
  resetFilters();
}, { flush: "sync" });
onBeforeUnmount(() => { campusGeneration++; });
onMounted(load);

defineExpose({ reload: load });
</script>
<template>
  <div>
    <div v-if="!effectiveCampusId" class="empty-hint">请先在顶部选择校区。</div>
    <template v-else>
      <NightLoadError :message="loadError" :loading="loading" @retry="load" />
      <section
        class="admin-filter-panel admin-filter-panel--split"
        aria-label="夜主档筛选"
      >
        <div class="catalog-tip">
          从本校区选品，确认夜宵售价后上架供楼长备货。
          白天与夜宵共用校区实物仓库，各自设置售价和上下架状态。
        </div>
        <div class="catalog-search">
          <ElInput
            v-model="keyword"
            clearable
            placeholder="搜索商品名称 / 条码"
            @keyup.enter="
              page = 1;
              load();
            "
          /><ElButton
            @click="
              page = 1;
              load();
            "
            >查询</ElButton
          >
        </div>
      </section>
      <section
        class="admin-filter-panel catalog-filters"
        aria-label="夜宵商品条件筛选"
      >
        <ElSelect
          v-model="filters.status"
          placeholder="全部上架状态"
          clearable
          @change="search"
          ><ElOption label="在售" value="on-sale" /><ElOption
            label="已下架"
            value="off-sale"
        /></ElSelect>
        <ElSelect
          v-model="filters.categoryId"
          placeholder="全部分类"
          clearable
          filterable
          @change="search"
          ><ElOption
            v-for="c in categories"
            :key="c.id"
            :label="c.name"
            :value="c.id"
        /></ElSelect>
        <ElSelect
          v-model="filters.stock"
          placeholder="全部仓库库存"
          clearable
          @change="search"
          ><ElOption label="仓库有库存" value="available" /><ElOption
            label="仓库缺货"
            value="empty" /><ElOption label="未关联仓库" value="unlinked"
        /></ElSelect>
        <ElSelect
          v-model="filters.source"
          placeholder="全部商品来源"
          clearable
          @change="search"
          ><ElOption label="校区商品导入" value="campus" /><ElOption
            label="官方库导入"
            value="official"
          /><ElOption
            label="手动创建"
            value="manual"
        /></ElSelect>
        <ElButton @click="resetFilters">重置筛选</ElButton>
      </section>
      <section class="admin-table-panel" aria-label="夜主档列表">
        <div class="catalog-actions">
          <div v-if="canBatchStatus" class="catalog-batch">
            <span class="muted" aria-live="polite">本页已选 {{ selectedCatalogIds.length }} 种</span>
            <ElButton
              :disabled="!selectedCatalogIds.length || !!batchStatus || loading || !!loadError"
              :loading="batchStatus === 'on-sale'"
              @click="changeSelectedStatus('on-sale')"
            >批量上架</ElButton>
            <ElButton
              :disabled="!selectedCatalogIds.length || !!batchStatus || loading || !!loadError"
              :loading="batchStatus === 'off-sale'"
              @click="changeSelectedStatus('off-sale')"
            >批量下架</ElButton>
          </div>
          <ElButton
            v-if="canImportSelected || canSyncOnSale"
            type="primary"
            @click="startImport"
            >从校区商品导入</ElButton
          >
          <ElButton
            v-if="hasPerm('POST /admin/night/catalog')"
            type="primary"
            @click="edit()"
            >手动补充商品</ElButton
          >
        </div>
        <ElTable
          ref="catalogTable"
          v-loading="loading"
          :data="rows"
          row-key="id"
          empty-text="暂无夜主档商品——先建主档，再回各店铺配置楼栋商品"
          @selection-change="selectCatalog"
        >
          <ElTableColumn v-if="canBatchStatus" type="selection" width="48" />
          <ElTableColumn label="商品" min-width="240">
            <template #default="{ row }">
              <div class="catalog-name">
                <ElImage
                  v-if="row.image"
                  class="catalog-thumb"
                  :src="row.image"
                  fit="cover"
                  :preview-src-list="[row.image]"
                  preview-teleported
                  hide-on-click-modal
                />
                <div v-else class="catalog-thumb catalog-thumb--empty">
                  无图
                </div>
                <div class="catalog-name-text">
                  <span>{{ row.name }}</span>
                  <span v-if="row.subtitle" class="muted">{{
                    row.subtitle
                  }}</span>
                </div>
              </div>
            </template>
          </ElTableColumn>
          <ElTableColumn label="条码" width="140">
            <template #default="{ row }">{{ row.barcode || "—" }}</template>
          </ElTableColumn>
          <ElTableColumn prop="categoryName" label="分类" min-width="110" />
          <ElTableColumn label="来源" width="110"
            ><template #default="{ row }"
              ><ElTag :type="asCatalog(row).source === 'manual' ? 'info' : 'success'">{{
                sourceLabels[asCatalog(row).source]
              }}</ElTag></template
            ></ElTableColumn
          >
          <ElTableColumn label="共享仓库可用" width="125"
            ><template #default="{ row }">{{
              row.warehouseProductId ? row.warehouseAvailable : "未关联仓库"
            }}</template></ElTableColumn
          >
          <ElTableColumn label="夜宵预留" width="100"
            ><template #default="{ row }">{{
              row.warehouseReserved
            }}</template></ElTableColumn
          >
          <ElTableColumn label="统一夜宵售价" width="130">
            <template #default="{ row }">¥{{ fenToYuan(row.price) }}</template>
          </ElTableColumn>
          <ElTableColumn label="划线价" width="100">
            <template #default="{ row }">{{
              row.originalPrice ? `¥${fenToYuan(row.originalPrice)}` : "—"
            }}</template>
          </ElTableColumn>
          <ElTableColumn label="状态" width="100">
            <template #default="{ row }">
              <ElTag :type="row.status === 'on-sale' ? 'success' : 'info'">{{
                row.status === "on-sale" ? "在售" : "已下架"
              }}</ElTag>
            </template>
          </ElTableColumn>
          <ElTableColumn label="更新时间" min-width="150">
            <template #default="{ row }">{{
              fmtDateTime(row.updatedAt)
            }}</template>
          </ElTableColumn>
          <ElTableColumn label="操作" width="180" fixed="right">
            <template #default="{ row }">
              <ElButton
                v-if="hasPerm('PATCH /admin/night/catalog/:id')"
                link
                type="primary"
                @click="edit(asCatalog(row))"
                >编辑</ElButton
              >
              <ElButton
                v-if="hasPerm('PATCH /admin/night/catalog/:id')"
                link
                :type="row.status === 'on-sale' ? 'danger' : 'success'"
                :disabled="!!batchStatus"
                @click="toggleStatus(asCatalog(row))"
                >{{ row.status === "on-sale" ? "下架" : "上架" }}</ElButton
              >
            </template>
          </ElTableColumn>
        </ElTable>
        <AdminPagination
          v-model:page="page"
          v-model:page-size="pageSize"
          :total="total"
        />
      </section>
    </template>
    <ElDialog
      v-model="importOpen"
      title="从校区商品导入"
      width="min(780px, calc(100vw - 32px))"
      :close-on-click-modal="false"
      :close-on-press-escape="!importing"
      :show-close="!importing"
    >
      <ElAlert
        title="以校区日常售价作为初始价。导入后默认为下架，请确认夜宵售价后上架。"
        type="info"
        :closable="false"
      />
      <div style="margin-top: 14px">
        <ProductPickerField
          v-if="importOpen"
          v-model="importSelection"
          :items="candidates"
          :category-options="candidateCategories"
          :loading="importLoading"
          :loading-more="loadingMoreCandidates"
          :has-more="hasMoreCandidates"
          multiple
          simple
          remote
          meta="campus"
          @filter-change="onCandidateFilter"
          @load-more="onCandidateLoadMore"
        />
      </div>
      <template #footer>
        <div class="catalog-import-actions">
          <ElButton
            v-if="canSyncOnSale"
            class="sync-all"
            :loading="importing === 'on-sale'"
            :disabled="!!importing"
            @click="importCatalog('on-sale')"
          >一键同步全部在售校区商品</ElButton>
          <ElButton :disabled="!!importing" @click="importOpen = false">取消</ElButton>
          <ElButton
            v-if="canImportSelected"
            type="primary"
            :loading="importing === 'selected'"
            :disabled="!!importing || !selectedIds.length || selectedIds.length > 100"
            @click="importCatalog('selected')"
          >导入已选 {{ selectedIds.length }} 种</ElButton>
        </div>
      </template>
    </ElDialog>
    <ElDialog
      v-model="open"
      :title="editing ? '编辑夜主档商品' : '新建夜主档商品'"
      width="min(680px, calc(100vw - 32px))"
      align-center
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
    >
      <ElForm label-position="top">
        <ElRow :gutter="16">
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="商品名称">
              <ElInput v-model="form.name" maxlength="60" show-word-limit />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="条码（选填，同校区唯一）">
              <ElInput
                v-model="form.barcode"
                :disabled="!!editing"
                placeholder="扫码枪输入或手填"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="商品分类">
              <div v-if="linkedEdit && editing">
                {{ editing.categoryName }}
                <span v-if="categoryConflict" class="category-warning">待核对，校区分类为{{ editing.warehouseCategoryName }}</span>
                <span v-else class="muted">跟随校区商品</span>
              </div>
              <span v-else-if="barcodeLookup.state === 'loading'" class="muted">正在查询校区商品…</span>
              <div v-else-if="barcodeLookup.state === 'error'" class="category-warning">
                {{ barcodeLookup.message }}
                <ElButton link type="primary" @click="lookupAttempt++">重试</ElButton>
              </div>
              <div v-else-if="barcodeLookup.state === 'matched'">
                {{ barcodeLookup.categoryName }}
                <span class="muted">{{ barcodeLookup.alreadyAdded ? '此商品已加入夜宵商品库' : '跟随校区商品' }}</span>
              </div>
              <ElSelect v-else v-model="form.categoryId" filterable placeholder="请选择本校区分类" style="width:100%">
                <ElOption v-for="category in categories" :key="category.id" :value="category.id" :label="category.name" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12"><ElFormItem label="零售单位"><ElInput v-model="form.retailUnit" maxlength="20" placeholder="如：听、袋、份" /></ElFormItem></ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="统一夜宵售价（元）">
              <ElInputNumber v-model="form.price" :min="0.01" :precision="2" />
            </ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12">
            <ElFormItem label="划线价（元，0 = 不显示）">
              <ElInputNumber
                v-model="form.originalPrice"
                :min="0"
                :precision="2"
              />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="副标题（选填）">
              <ElInput v-model="form.subtitle" maxlength="60" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="商品图">
              <ImageUploadField v-model="form.image" />
            </ElFormItem>
          </ElCol>
          <ElCol :span="24">
            <ElFormItem label="商品介绍"><ElInput v-model="form.description" type="textarea" :rows="4" maxlength="2000" show-word-limit placeholder="介绍口味、规格与食用建议" /></ElFormItem>
            <ElFormItem label="详情图片（最多10张）"><div style="display: grid; gap: 12px; width: 100%"><div v-for="(_, index) in form.images" :key="index" style="display: flex; align-items: flex-start; gap: 8px"><ImageUploadField v-model="form.images[index]" /><ElButton @click="form.images.splice(index, 1)">移除</ElButton></div><ElButton :disabled="form.images.length >= 10" @click="form.images.push('')">添加详情图</ElButton></div></ElFormItem>
          </ElCol>
          <ElCol :xs="24" :sm="12"><ElFormItem label="首页推荐"><ElSwitch v-model="form.featured" /></ElFormItem></ElCol>
          <ElCol :xs="24" :sm="12"><ElFormItem label="购买周期"><ElSelect v-model="form.purchaseLimit"><ElOption label="不限购" value="none"/><ElOption label="每人终身" value="once"/><ElOption label="每周（周一起）" value="weekly"/><ElOption label="每月" value="monthly"/></ElSelect></ElFormItem></ElCol>
          <ElCol v-if="form.purchaseLimit !== 'none'" :xs="24" :sm="12"><ElFormItem label="周期内限购件数"><ElInputNumber v-model="form.purchaseLimitQty" :min="1" :max="9999" :precision="0"/></ElFormItem></ElCol>
          <ElCol v-if="form.featured" :xs="24" :sm="12"><ElFormItem label="推荐顺序（小值优先）"><ElInputNumber v-model="form.featuredSort" :min="0" :max="9999" :precision="0" /></ElFormItem></ElCol>
          <ElCol v-if="editing" :xs="24" :sm="12">
            <ElFormItem label="上下架状态">
              <ElSelect v-model="form.status">
                <ElOption label="在售" value="on-sale" />
                <ElOption label="已下架" value="off-sale" />
              </ElSelect>
            </ElFormItem>
          </ElCol>
        </ElRow>
      </ElForm>
      <template #footer>
        <ElButton :disabled="saving" @click="open = false">取消</ElButton>
        <ElButton type="primary" :loading="saving" :disabled="lookupBlocksSave" @click="save">保存</ElButton>
      </template>
    </ElDialog>
  </div>
</template>
<style scoped>
.empty-hint {
  padding: 48px;
  text-align: center;
  color: var(--muted);
}
.catalog-tip {
  flex: 1 1 320px;
  color: var(--muted);
  font-size: 12px;
  line-height: 1.7;
  align-self: center;
}
.catalog-search {
  display: flex;
  align-items: center;
  gap: 10px;
}
.catalog-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.catalog-filters .el-select {
  width: 170px;
}
.catalog-search :deep(.el-input) {
  flex: 1 1 220px;
}
.catalog-actions,
.catalog-import-actions,
.catalog-batch {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.catalog-actions, .catalog-import-actions {
  justify-content: flex-end;
}
.catalog-batch, .sync-all {
  margin-right: auto;
}
.catalog-actions :deep(.el-button + .el-button),
.catalog-import-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.catalog-actions {
  margin-bottom: 12px;
}
.catalog-name {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.catalog-thumb {
  width: 44px;
  height: 44px;
  flex: 0 0 44px;
  border-radius: 8px;
  border: 1px solid var(--line);
}
.catalog-thumb--empty {
  display: grid;
  place-items: center;
  font-size: 11px;
  color: var(--muted);
  border-style: dashed;
}
.catalog-name-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.muted {
  color: var(--muted);
  font-size: 12px;
}
.category-warning {
  color: var(--el-color-warning-dark-2);
}
@media (max-width: 760px) {
  .catalog-search {
    align-items: stretch;
    flex-direction: column;
  }
  .catalog-search :deep(.el-button) {
    min-height: 44px;
    margin: 0;
  }
}
</style>
