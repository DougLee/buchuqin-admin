<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { api } from "../api";
import { hasPerm } from "../session";
import { fenToYuan } from "../utils/money";
import type { ProductPickerItem } from "../types";
/**
 * 商品选择器（IKGQ6Q，2026-09-18 道哥拍板组件化）：类别下拉 + 模糊搜索 +
 * 行式卡片列表，四处统一——
 * - 单选（multiple 缺省）：采购入库 / 盘点 / 新建促销，点行回填商品 id；
 * - 多选（multiple）：订货单编辑器，行内直接填件数（v-model = {商品id: 件数}）。
 * 候选集 items 由调用方给（全量 / 在售 / 批次可订）；类别内部拉 adminCategories
 * 并缓存，items 自带 category 名（订货单快照）时优先聚合，接口失败降级只剩搜索。
 * 视觉沿用 IKG7B9 已验收样式（36px 筛选行、行式卡片、绿系选中）+ 加载骨架。
 */
const props = defineProps<{
  items: ProductPickerItem[];
  categoryOptions?: Array<{ id: string; name: string }>;
  stockLabel?: string;
  loading?: boolean;
  multiple?: boolean;
  /** 多选行件数输入禁用（订货单非草稿态只读） */
  disabled?: boolean;
  /** IKH0EK 推荐位模式：隐藏多选行件数输入（纯勾选，无件数语义） */
  simple?: boolean;
  /** IKH15V 单选行补显成本价（口径见 costOf，未录/无成本权限不显示）：
   *  定促销价对照毛利用（道哥 2026-09-19 拍板，2026-10-16 升级 LOCAL 口径） */
  showCost?: boolean;
  /** 服务端过滤模式：本地 filtered 不再裁剪，搜索词上抛 filter-change */
  remote?: boolean;
  /** remote 分页：还有更多（显示「加载更多」） */
  hasMore?: boolean;
  /** remote 分页：加载中 */
  loadingMore?: boolean;
  /** 校区商品导入展示条码、日常售价与共享仓可用量。 */
  meta?: "campus";
  modelValue: string | Record<string, number>;
}>();
const emit = defineEmits<{
  "update:modelValue": [value: string | Record<string, number>];
  /** remote 模式：类别/关键词变化（防抖后）通知调用方做服务端过滤 */
  "filter-change": [filter: { categoryId: string; keyword: string }];
  /** remote 分页：请求下一页（调用方 append） */
  "load-more": [];
}>();

/** 服务端过滤模式（道哥 2026-09-22 推荐位候选池）：商品总量超过本地候选集
 *  pageSize 后，本地过滤会永远搜不到池外商品——remote 模式把类别/关键词
 *  上抛由调用方服务端查询，组件只渲染传入的 items。 */


const catId = ref("all");
const keyword = ref("");
const adminCats = ref<{ id: string; name: string }[]>([]);
onMounted(async () => {
  if (props.categoryOptions !== undefined || !hasPerm("GET /admin/categories")) return;
  try {
    adminCats.value = (await api.adminCategories()).map((c) => ({
      id: c.id,
      name: c.name,
    }));
  } catch {
    adminCats.value = []; // 类别接口失败：降级只剩搜索，不阻塞选品
  }
});
/** 类别源：items 自带 category 名（订货单快照）则聚合（批次子集口径），
 *  否则用全量类别字典。 */
const categories = computed(() => {
  const seen = new Map<string, string>();
  for (const p of props.items) {
    const c = (p as { category?: { name?: string } }).category;
    if (p.categoryId && c?.name) seen.set(p.categoryId, c.name);
  }
  const base = props.categoryOptions ?? (seen.size
    ? [...seen.entries()].map(([id, name]) => ({ id, name }))
    : adminCats.value);
  return [{ id: "all", name: "全部类别" }, ...base];
});
const filtered = computed(() => {
  if (props.remote) return props.items; // remote：过滤已上抛服务端
  const kw = keyword.value.trim().toLowerCase();
  return props.items.filter((p) => {
    if (catId.value !== "all" && p.categoryId !== catId.value) return false;
    if (!kw) return true;
    return (
      p.name.toLowerCase().includes(kw) || (p.barcode ?? "").includes(kw)
    );
  });
});
let filterTimer: ReturnType<typeof setTimeout> | undefined;
watch([catId, keyword], ([cat, kw]) => {
  if (!props.remote) return;
  if (filterTimer) clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    emit("filter-change", { categoryId: cat, keyword: kw.trim() });
  }, 300);
});

onUnmounted(() => { if (filterTimer) clearTimeout(filterTimer); });

function selectOne(id: string) {
  emit("update:modelValue", id);
}
function qtyOf(id: string): number {
  if (typeof props.modelValue !== "object" || props.modelValue === null) return 0;
  return (props.modelValue as Record<string, number>)[id] ?? 0;
}
function setQty(id: string, q: number) {
  const next = { ...(props.modelValue as Record<string, number>) };
  // 键=选中语义：qty 归零即删键（消费方 Object.keys 即选中集，取消选中才彻底）
  if (q > 0) next[id] = q;
  else delete next[id];
  emit("update:modelValue", next);
}
/** simple 模式（无件数输入）：点行即选中/取消——件数输入原本就是多选的选中途径 */
function togglePick(id: string) {
  setQty(id, qtyOf(id) > 0 ? 0 : 1);
}
/** IKH15V 成本口径（与后端支付快照一致，2026-10-16 秒杀定价补显升级）：
 *  LOCAL=自主采购取 localPurchasePrice（未录回落批发价快照），其余一律取
 *  wholesalePrice。无成本读权限（RBAC 输出层已裁剪）或未录时返回 null 不显示。 */
function costOf(p: ProductPickerItem): number | null {
  if (p.procurementMode === "LOCAL")
    return p.localPurchasePrice ?? p.wholesalePrice ?? null;
  return p.wholesalePrice ?? null;
}
/** 行内成本片段（含前导「 · 」分隔），无成本返回空串。 */
function costText(p: ProductPickerItem): string {
  const c = costOf(p);
  return c == null ? "" : ` · 成本¥${fenToYuan(c)}`;
}
function unitText(p: ProductPickerItem): string {
  // 快照行 unitsPerCase 可能缺省（订货单旧快照），缺省视为无件概念
  const per = p.unitsPerCase ?? 1;
  return per > 1 ? ` · 1 件=${per}${p.retailUnit || "个"}` : "";
}
function campusMetaText(p: ProductPickerItem): string {
  return `条码 ${p.barcode || "无"} · 日常售价 ¥${fenToYuan(p.price)} · 共享仓可用 ${p.availableStock ?? 0}`;
}
</script>

<template>
  <div class="product-picker">
    <ElForm class="pp-bar" label-position="top">
      <ElRow :gutter="8">
        <ElCol :xs="24" :sm="8"><ElFormItem><ElSelect v-model="catId" class="pp-cat-select" placeholder="选择分类"><ElOption v-for="c in categories" :key="c.id" :label="c.name" :value="c.id" /></ElSelect></ElFormItem></ElCol>
        <ElCol :xs="24" :sm="16"><ElFormItem><ElInput v-model="keyword" class="pp-search" clearable placeholder="搜索商品名 / 条码" /></ElFormItem></ElCol>
      </ElRow>
    </ElForm>
    <div class="pp-list">
      <!-- 加载骨架（IKGNQ 道哥反馈）：候选集未就绪给脉冲占位，不裸空白 -->
      <template v-if="loading">
        <div v-for="i in 4" :key="`sk-${i}`" class="pp-item pp-item--skeleton">
          <span class="pp-item__ph skeleton-block"></span>
          <span class="skeleton-line"></span>
          <span class="skeleton-line skeleton-line--short"></span>
        </div>
      </template>
      <template v-else-if="!multiple">
        <button
          v-for="p in filtered"
          :key="p.id"
          type="button"
          class="pp-item"
          :class="{ active: modelValue === p.id }"
          @click="selectOne(p.id)"
        >
          <img v-if="p.image" :src="p.image" alt="" />
          <span v-else class="pp-item__ph"></span>
          <span class="pp-item__name">{{ p.name }}</span>
          <span class="pp-item__meta"
            >现价 ¥{{ fenToYuan(p.price)
            }}<template v-if="showCost">{{ costText(p) }}</template
            > · {{ stockLabel || '可售' }} {{ p.availableStock ?? p.stock ?? 0 }}</span
          >
        </button>
        <div v-if="!filtered.length" class="pp-empty">
          没有匹配的商品——换个类别或关键词试试。
        </div>
        <button
          v-if="remote && hasMore"
          type="button"
          class="pp-more"
          :disabled="loadingMore"
          @click="emit('load-more')"
        >
          {{ loadingMore ? "加载中…" : "加载更多" }}
        </button>
      </template>
      <template v-else>
        <component
          :is="simple ? 'button' : 'div'"
          v-for="p in filtered"
          :key="p.id"
          :type="simple ? 'button' : undefined"
          :disabled="simple ? Boolean(p.disabledReason) : undefined"
          :aria-pressed="simple ? qtyOf(p.id) > 0 : undefined"
          class="pp-item pp-item--multi"
          :class="{ active: simple && qtyOf(p.id) > 0 }"
          @click="simple && togglePick(p.id)"
        >
          <img v-if="p.image" :src="p.image" alt="" />
          <span v-else class="pp-item__ph"></span>
          <span class="pp-item__main">
            <span class="pp-item__name">{{ p.name }}</span>
            <span v-if="meta === 'campus'" class="pp-item__meta">{{
              campusMetaText(p)
            }}</span>
            <span v-else class="pp-item__meta"
              >单价 {{ fenToYuan(p.price) }}/{{ p.wholesaleUnit || "件"
              }}{{ unitText(p) }}</span
            >
          </span>
          <span v-if="simple && p.disabledReason" class="pp-item__disabled-reason">
            {{ p.disabledReason }}
          </span>
          <span v-else-if="!simple" class="pp-item__qty">
            <ElInputNumber
              :model-value="qtyOf(p.id)"
              :min="0"
              :step="1"
              :precision="0"
              :disabled="disabled"
              @change="setQty(p.id, Number($event) || 0)"
            /><span>件</span>
          </span>
        </component>
        <div v-if="!filtered.length" class="pp-empty">
          没有匹配的商品——换个类别或关键词试试。
        </div>
        <button
          v-if="remote && hasMore"
          type="button"
          class="pp-more"
          :disabled="loadingMore"
          @click="emit('load-more')"
        >
          {{ loadingMore ? "加载中…" : "加载更多" }}
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.product-picker {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.pp-bar {
  width: 100%;
}
.pp-bar :deep(.el-form-item) { margin-bottom: 0; }
.pp-cat-select,
.pp-search { width: 100%; }
.pp-list {
  height: 224px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-right: 2px;
}
.pp-item {
  display: flex;
  align-items: center;
  gap: 10px;
  border: 1px solid var(--line);
  background: #fff;
  text-align: left;
  padding: 8px 10px;
  border-radius: 10px;
  cursor: pointer;
  font-size: 13px;
  color: #1d2b24;
}
button.pp-item {
  width: 100%;
}
.pp-item:hover:not(:disabled) {
  border-color: var(--brand);
}
.pp-item:disabled {
  cursor: default;
}
.pp-item.active {
  border-color: var(--brand);
  background: #eaf8e8;
}
.pp-item.active .pp-item__name {
  color: #07883b;
  font-weight: 600;
}
.pp-item img,
.pp-item__ph {
  width: 36px;
  height: 36px;
  flex: none;
  border-radius: 8px;
  object-fit: cover;
  background: #f1f6f2;
}
.pp-item__name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pp-item--multi .pp-item__name {
  font-weight: 500;
}
.pp-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.pp-item__main .pp-item__meta {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pp-item__meta {
  flex: none;
  font-size: 12px;
  color: var(--muted);
}
.pp-item__disabled-reason {
  flex: none;
  padding: 2px 8px;
  border-radius: 4px;
  background: #eef3ef;
  color: var(--muted);
  font-size: 12px;
}
.pp-item__qty {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--muted);
}
.pp-item__qty :deep(.el-input-number) { width: 112px; }
.pp-item--skeleton {
  pointer-events: none;
}
.pp-item--skeleton .pp-item__ph {
  animation: pulse 1.5s infinite;
}
.skeleton-line {
  flex: 1;
  height: 14px;
  border-radius: 5px;
  background: linear-gradient(90deg, #eef2ef, #fafbfa, #eef2ef);
  background-size: 200%;
  animation: pulse 1.5s infinite;
}
.skeleton-line--short {
  flex: 0 0 88px;
}
.pp-more {
  border: 1px solid var(--line);
  background: #fff;
  border-radius: 8px;
  padding: 8px 0;
  font-size: 12px;
  color: var(--muted);
  cursor: pointer;
}
.pp-more:hover:not(:disabled) {
  border-color: var(--brand);
  color: var(--brand);
}
.pp-empty {
  padding: 18px 0;
  text-align: center;
  font-size: 12px;
  color: #8a988e;
}
</style>
