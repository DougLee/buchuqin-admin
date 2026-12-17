import { listQuery, request, withQuery } from "./client";
import type {
  BatchMarginSummary,
  InventoryTxn,
  ListQuery,
  PagedResponse,
  Product,
  PurchaseOrderDetail,
  PurchaseOrderRow,
  PurchaseRecordCreateInput,
  PurchaseRecordRow,
  RestockBatch,
  RestockBatchProduct,
  RestockOrder,
  RestockShipmentDetail,
  StocktakeReason,
  StocktakeResult,
  StocktakeStatGroup,
} from "../types";

export const warehouseApi = {
  inventory: (query?: ListQuery) =>
    request<PagedResponse<Product>>(
      `/admin/inventory${withQuery(listQuery(query))}`,
    ),
  inventoryTxns: (
    productId?: string,
    query?: ListQuery & { productName?: string; type?: string; operator?: string },
  ) =>
    request<PagedResponse<InventoryTxn>>(
      `/admin/inventory/txns${withQuery(
        listQuery(query),
        productId && `productId=${encodeURIComponent(productId)}`,
        query?.productName && `productName=${encodeURIComponent(query.productName)}`,
        query?.type && `type=${encodeURIComponent(query.type)}`,
        query?.operator && `operator=${encodeURIComponent(query.operator)}`,
      )}`,
    ),
  stockIn: (
    data: { productId: string; quantity: number; reason: string },
    // IKFOPY：平台视角入库须指定仓库（校区/总部仓），走 campusScope 序列化
    campus?: string,
  ) =>
    request<InventoryTxn>(
      `/admin/inventory/stock-in${withQuery(campus ? `campus=${encodeURIComponent(campus)}` : "")}`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
  /** 盘点（IKD6FJ，原「盘点校准」）：提交实际清点数量，后端自动算差额落账（账实相符不落流水）。
   *  #85：reason 收敛为四选一枚举（线下销售/赠送/货损/丢损），非法值后端 400。 */
  stocktake: (
    data: {
      productId: string;
      countedQty: number;
      reason: StocktakeReason;
    },
    // IKFOPY：平台视角盘点须指定仓库（校区/总部仓）
    campus?: string,
  ) =>
    request<StocktakeResult>(
      `/admin/inventory/stocktake${withQuery(campus ? `campus=${encodeURIComponent(campus)}` : "")}`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
  /** 盘点统计（#85）：按原因聚合的核减/成本汇总，products 为该原因商品明细。 */
  stocktakeStats: (start?: string, end?: string, campus?: string) =>
    // #85 修正（ego 实测）：接口返回 {items:[...]} 包裹而非裸数组——
    // 此前按数组声明导致 .some 对对象调用抛错（道哥 2026-10-31）
    request<{ items: StocktakeStatGroup[] }>(
      `/admin/inventory/stocktake-stats${withQuery(
        start ? `start=${encodeURIComponent(start)}` : undefined,
        end ? `end=${encodeURIComponent(end)}` : undefined,
        campus ? `campus=${encodeURIComponent(campus)}` : undefined,
      )}`,
    ),
  /* ---------- 采购台账（#97）：纯登记台账，不动库存不落流水 ---------- */
  purchases: (query: {
    start?: string;
    end?: string;
    campus?: string;
    keyword?: string;
    page: number;
    pageSize: number;
  }) =>
    request<PagedResponse<PurchaseRecordRow>>(
      `/admin/purchases${withQuery(
        query.start ? `start=${encodeURIComponent(query.start)}` : undefined,
        query.end ? `end=${encodeURIComponent(query.end)}` : undefined,
        query.campus ? `campus=${encodeURIComponent(query.campus)}` : undefined,
        query.keyword ? `keyword=${encodeURIComponent(query.keyword)}` : undefined,
        `page=${query.page}`,
        `pageSize=${query.pageSize}`,
      )}`,
    ),
  createPurchase: (data: PurchaseRecordCreateInput, campus?: string) =>
    request<PurchaseRecordRow>(
      `/admin/purchases${withQuery(campus ? `campus=${encodeURIComponent(campus)}` : "")}`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
  /** ===== 订货批次（IKFOQ0）：独立「订货管理」板块 ===== */
  /** 批次列表：phase 由时间窗推导；校区角色附带本校区单况统计。 */
  restockBatches: () => request<RestockBatch[]>("/admin/restock/batches"),
  /** 建批次（hq/admin）：商品范围恒等官方库在售全集，不勾选（IKFOQ0 第二轮）。 */
  createRestockBatch: (data: { name: string; startAt: string; endAt: string }) =>
    request<RestockBatch>("/admin/restock/batches", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  /** 改批次：只改名称与窗口。 */
  updateRestockBatch: (
    id: string,
    data: { name?: string; startAt?: string; endAt?: string },
  ) =>
    request<RestockBatch>(`/admin/restock/batches/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 手动提前关闭（幂等）。 */
  closeRestockBatch: (id: string) =>
    request<RestockBatch>(`/admin/restock/batches/${id}/close`, {
      method: "POST",
      body: "{}",
    }),
  /** 批次详情：可订商品 + 订货单 + 毛利聚合（IKFOQ1 IQ8，总部=全校区 / 校区=本校区）。 */
  restockBatchDetail: (id: string) =>
    request<
      RestockBatch & {
        items: RestockBatchProduct[];
        orders: RestockOrder[];
      } & BatchMarginSummary
    >(`/admin/restock/batches/${id}`),
  /** 校区提交本批次订货单（IKJCJF 多单制：填完即提交，每次一张新单）。 */
  saveRestockOrder: (
    batchId: string,
    items: { productId: string; cases: number; remark?: string }[],
  ) =>
    request<RestockOrder>(`/admin/restock/batches/${batchId}/order`, {
      method: "PUT",
      body: JSON.stringify({ items }),
    }),
  /** 校区删除待审核订货单（IKJCJF：审核前可删，物理删除）。 */
  deleteRestockOrder: (orderId: string) =>
    request<{ id: string; deleted: boolean }>(
      `/admin/restock/orders/${orderId}`,
      { method: "DELETE", body: "{}" },
    ),
  /* ---------- 采购单（IKFOQ1） ---------- */
  purchaseOrders: () =>
    request<PurchaseOrderRow[]>("/admin/purchase/orders"),
  purchaseOrderDetail: (id: string) =>
    request<PurchaseOrderDetail>(`/admin/purchase/orders/${id}`),
  /** 一键聚合生成（IQ2）：行单价预填 costPrice 可改；应收以后端聚合为准 */
  createPurchaseOrder: (
    batchId: string,
    body: { supplierName: string; lines: { productId: string; unitCost: number }[] },
  ) =>
    request<{ id: string }>(
      `/admin/restock/batches/${batchId}/purchase-order`,
      { method: "POST", body: JSON.stringify(body) },
    ),
  /** 验收入库（IQ3/IQ4）：快捷全收+坏品出库；receiveCases=0 的行忽略 */
  receivePurchaseOrder: (
    id: string,
    lines: { productId: string; receiveCases: number; badCases: number; note?: string }[],
  ) =>
    request<{ id: string; phase: string }>(
      `/admin/purchase/orders/${id}/receive`,
      { method: "POST", body: JSON.stringify({ lines }) },
    ),
  closePurchaseOrder: (id: string, note?: string) =>
    request<{ id: string; phase: string }>(
      `/admin/purchase/orders/${id}/close`,
      { method: "POST", body: JSON.stringify(note ? { note } : {}) },
    ),
  reopenPurchaseOrder: (id: string) =>
    request<{ id: string }>(`/admin/purchase/orders/${id}/reopen`, {
      method: "POST",
      body: "{}",
    }),
  restockOrders: (query?: { batchId?: string; status?: string }) =>
    request<RestockOrder[]>(
      `/admin/restock/orders${withQuery(
        query?.batchId ? `batchId=${encodeURIComponent(query.batchId)}` : undefined,
        query?.status ? `status=${encodeURIComponent(query.status)}` : undefined,
      )}`,
    ),
  restockOrderDetail: (id: string) =>
    request<RestockOrder>(`/admin/restock/orders/${id}`),
  /** 总部审核（IKJC1R：不锁库存）：confirm/reject/revoke（撤销回待审核）。 */
  auditRestockOrder: (
    id: string,
    action: "confirm" | "reject" | "revoke",
    note?: string,
  ) =>
    request<{ id: string; status: string }>(
      `/admin/restock/orders/${id}/audit`,
      {
        method: "POST",
        body: JSON.stringify({ action, ...(note ? { note } : {}) }),
      },
    ),
  /** 分拨发货（IKFOQ2）：整单发，锁定转实扣，库存不足后端拦截报缺货数量。 */
  shipRestockOrder: (id: string, note?: string) =>
    request<{ id: string; status: string }>(
      `/admin/restock/orders/${id}/ship`,
      { method: "POST", body: JSON.stringify(note ? { note } : {}) },
    ),
  /** 校区确认到货：按发货数全额入账（收货校区本人操作）。 */
  confirmRestockReceipt: (id: string) =>
    request<{ id: string; status: string }>(
      `/admin/restock/orders/${id}/receipt`,
      { method: "POST", body: "{}" },
    ),
  /** 发货单详情：行快照价+发货/收货信息。 */
  restockShipmentDetail: (id: string) =>
    request<RestockShipmentDetail>(`/admin/restock/orders/${id}/shipment`),
  /* ---------- 库位管理（IKA0VG） ---------- */
  adminLocations: () =>
    request<Array<{ id: string; name: string; note: string; sort: number; createdAt: string }>>(
      "/admin/locations",
    ),
  createLocation: (data: { name: string; note?: string; sort?: number }) =>
    request<{ id: string }>("/admin/locations", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateLocation: (
    id: string,
    data: { name?: string; note?: string; sort?: number },
  ) =>
    request<{ id: string }>(`/admin/locations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteLocation: (id: string) =>
    request<{ id: string }>(`/admin/locations/${id}`, {
      method: "DELETE",
    }),
};
