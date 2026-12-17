import { listQuery, nightFilterQuery, request, withQuery } from "./client";
import type {
  NightBuildingProductRow,
  NightCampusCandidate,
  NightCatalogRow,
  NightConfigRow,
  NightDepositRefundView,
  NightDepositTxnRow,
  NightInventoryReport,
  NightLiquidation,
  NightOpeningRequest,
  NightOrderDetail,
  NightOrderRow,
  NightSettleResult,
  NightSettlementBatch,
  NightStockRequest,
  NightStockTxnRow,
  NightStoreDetail,
  NightStoreProductRow,
  NightStoreRow,
  PagedResponse,
} from "../types";

export const nightApi = {
  nightOpeningRequests: (status = "pending") =>
    request<NightOpeningRequest[]>(
      `/admin/night/opening-requests?status=${encodeURIComponent(status)}`,
    ),
  nightReviewOpening: (id: string, approved: boolean, reason: string) =>
    request(`/admin/night/opening-requests/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ approved, reason }),
    }),
  /* ---------- 夜宵经营（IKSW1F /admin/night/*，与白天业务完全隔离） ---------- */
  nightCampusCatalogCandidates: (
    campusId: string,
    keyword: string,
    page: number,
    pageSize: number,
    categoryId?: string,
    barcode?: string,
  ) =>
    request<
      PagedResponse<NightCampusCandidate> & {
        source: "campus";
        categories: Array<{ id: string; name: string }>;
      }
    >(
      `/admin/night/catalog/candidates?source=campus&campus=${encodeURIComponent(campusId)}&keyword=${encodeURIComponent(keyword)}&page=${page}&pageSize=${pageSize}${categoryId ? `&categoryId=${encodeURIComponent(categoryId)}` : ""}${barcode ? `&barcode=${encodeURIComponent(barcode)}` : ""}`,
    ),
  importNightCampusCatalog: (campusId: string, productIds: string[]) =>
    request<{ importedCount: number; skippedCount: number }>("/admin/night/catalog/import", {
      method: "POST",
      body: JSON.stringify({ campusId, productIds, source: "campus" }),
    }),
  syncOnSaleNightCampusCatalog: (campusId: string) =>
    request<{ importedCount: number; skippedCount: number }>("/admin/night/catalog/sync-on-sale", {
      method: "POST",
      body: JSON.stringify({ campusId }),
    }),
  batchNightCatalogStatus: (
    campusId: string,
    productIds: string[],
    status: "on-sale" | "off-sale",
  ) =>
    request<{ updatedCount: number; skippedCount: number }>("/admin/night/catalog/batch-status", {
      method: "POST",
      body: JSON.stringify({ campusId, productIds, status }),
    }),
  nightStockRequests: (
    status = "",
    storeId = "",
    filters: { keyword?: string; from?: string; to?: string } = {},
  ) =>
    request<NightStockRequest[]>(
      `/admin/night/stock-orders?status=${encodeURIComponent(status)}&storeId=${encodeURIComponent(storeId)}&${nightFilterQuery(filters)}`,
    ),
  reviewNightStock: (id: string, approved: boolean, reason: string) =>
    request(`/admin/night/stock-orders/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ approved, reason }),
    }),
  shipNightStock: (id: string) =>
    request(`/admin/night/stock-orders/${id}/ship`, { method: "POST" }),
  cancelNightStock: (id: string, reason: string) =>
    request(`/admin/night/stock-orders/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  nightInventoryReports: (
    status = "",
    storeId = "",
    filters: { keyword?: string; from?: string; to?: string; kind?: string } = {},
  ) =>
    request<NightInventoryReport[]>(
      `/admin/night/inventory-reports?status=${encodeURIComponent(status)}&storeId=${encodeURIComponent(storeId)}&${nightFilterQuery(filters)}`,
    ),
  nightBuildingProducts: (
    filters: {
      storeId?: string;
      keyword?: string;
      stock?: string;
      saleAllowed?: string;
      onShelf?: string;
      categoryId?: string;
    } = {},
    page = 1,
    pageSize = 20,
  ) =>
    request<PagedResponse<NightBuildingProductRow>>(
      `/admin/night/store-products?page=${page}&pageSize=${pageSize}&${nightFilterQuery(filters)}`,
    ),
  reviewNightInventory: (
    id: string,
    approved: boolean,
    reason: string,
    liability?: { responsibility: "platform" | "manager"; compensationAmount: number },
  ) =>
    request(`/admin/night/inventory-reports/${id}/review`, {
      method: "POST",
      body: JSON.stringify({ approved, reason, ...liability }),
    }),
  /** 校区由通用 request 注入 ?campus=（campusScope 校验授权集）。
   *  店铺列表（status=open/paused/closed/suspended）。 */
  nightStores: (status?: string, page = 1, pageSize = 20, campusId?: string) =>
    request<PagedResponse<NightStoreRow>>(
      `/admin/night/stores${withQuery(
        status ? `status=${status}` : "",
        campusId ? `campus=${encodeURIComponent(campusId)}` : "",
        `page=${page}`,
        `pageSize=${pageSize}`,
      )}`,
    ),
  /** 店铺详情（含楼栋商品/押金流水近 50 条/佣金汇总）。 */
  nightStoreDetail: (id: string) =>
    request<NightStoreDetail>(`/admin/night/stores/${id}`),
  /** 建店（campusId 缺省由后端 campusScope 解析）。 */
  createNightStore: (data: {
    campusId?: string;
    buildingId: string;
    managerStaffId?: string;
    /** 佣金比例万分比（0~10000，显式 0 合法） */
    commissionRate: number;
  }) =>
    request<NightStoreRow>("/admin/night/stores", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  /** 编辑店铺（status 只收 closed/suspended，营业恢复走楼长开店）。 */
  updateNightStore: (
    id: string,
    data: {
      status?: "closed" | "suspended";
      /** 换楼长：Staff id；null/''=解绑（招募中） */
      managerStaffId?: string | null;
      expectedManagerStaffId?: string | null;
      commissionRate?: number;
    },
  ) =>
    request<NightStoreRow>(`/admin/night/stores/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 夜主档列表（keyword 过滤名称）。 */
  nightCatalog: (
    keyword?: string,
    page = 1,
    pageSize = 20,
    filters: { status?: string; categoryId?: string; stock?: string; source?: string } = {},
  ) =>
    request<PagedResponse<NightCatalogRow> & { categories: Array<{ id: string; name: string }> }>(
      `/admin/night/catalog${withQuery(
        keyword ? `keyword=${encodeURIComponent(keyword)}` : "",
        nightFilterQuery(filters),
        `page=${page}`,
        `pageSize=${pageSize}`,
      )}`,
    ),
  /** 创建夜主档商品（price=夜宵统一售价，分）。 */
  createNightCatalog: (data: {
    campusId?: string;
    name: string;
    price: number;
    originalPrice?: number;
    image?: string;
    images?: string[];
    description?: string;
    featured?: boolean;
    featuredSort?: number;
    purchaseLimit?: string;
    purchaseLimitQty?: number;
    subtitle?: string;
    barcode?: string;
    categoryId?: string;
    retailUnit?: string;
  }) =>
    request<NightCatalogRow>("/admin/night/catalog", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  /** 编辑夜主档（status=on-sale/off-sale）。 */
  updateNightCatalog: (
    id: string,
    data: {
      name?: string;
      price?: number;
      originalPrice?: number;
      image?: string;
      images?: string[];
      description?: string;
      featured?: boolean;
      featuredSort?: number;
      purchaseLimit?: string;
      purchaseLimitQty?: number;
      subtitle?: string;
      categoryId?: string;
      retailUnit?: string;
      status?: "on-sale" | "off-sale";
    },
  ) =>
    request<NightCatalogRow>(`/admin/night/catalog/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 配商品：夜主档勾选生成楼栋行（跳过已存在）。 */
  attachNightStoreProducts: (storeId: string, catalogProductIds: string[]) =>
    request<{ attached: number; skipped: number }>(
      `/admin/night/stores/${storeId}/products`,
      { method: "POST", body: JSON.stringify({ catalogProductIds }) },
    ),
  /** 楼栋商品强制停售/恢复（saleAllowed 优先于楼长 onShelf）。 */
  updateNightStoreProduct: (
    storeId: string,
    productId: string,
    saleAllowed: boolean,
  ) =>
    request<NightStoreProductRow>(
      `/admin/night/stores/${storeId}/products/${productId}`,
      { method: "PATCH", body: JSON.stringify({ saleAllowed }) },
    ),
  /** 库存调整（delta 带方向；type=adjust/returnOut/loss/stocktake）。 */
  adjustNightStock: (
    storeId: string,
    productId: string,
    data: { delta: number; type: string; reason: string },
  ) =>
    request<NightStockTxnRow>(
      `/admin/night/stores/${storeId}/products/${productId}/stock`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  /** 库存流水（近 200 条，对账）。 */
  nightStockTxns: (storeId: string, page = 1, pageSize = 20) =>
    request<PagedResponse<NightStockTxnRow>>(
      `/admin/night/stores/${storeId}/stock-txns${withQuery(
        `page=${page}`,
        `pageSize=${pageSize}`,
      )}`,
    ),
  /** 校区夜宵配置读取。 */
  nightConfig: () => request<NightConfigRow>("/admin/night/config"),
  /** 校区夜宵配置写入（confirm=true 强警告二次确认放行）。 */
  saveNightConfig: (data: {
    campusId?: string;
    nightEnabled: boolean;
    nightStartAt?: string | null;
    nightEndAt?: string | null;
    nightPayTimeout?: number | null;
    nightAcceptTimeout?: number | null;
    nightDeliveryFee?: number | null;
    nightDeliveryThreshold?: number;
    /** 楼长押金档位（分，IKWLHZ，默认 50000=500 元） */
    nightDeposit?: number;
    confirm?: boolean;
  }) =>
    request<NightConfigRow>("/admin/night/config", {
      method: "PUT",
      body: JSON.stringify(data),
    }),
  /** 夜宵订单列表（storeId/status/date=营业日 YYYY-MM-DD）。 */
  nightOrders: (filters: {
    keyword?: string;
    afterSaleStatus?: string;
    storeId?: string;
    status?: string;
    date?: string;
    page?: number;
    pageSize?: number;
  }) =>
    request<PagedResponse<NightOrderRow>>(
      `/admin/night/orders${withQuery(
        filters.keyword ? `keyword=${encodeURIComponent(filters.keyword)}` : "",
        filters.afterSaleStatus
          ? `afterSaleStatus=${encodeURIComponent(filters.afterSaleStatus)}`
          : "",
        filters.storeId ? `storeId=${filters.storeId}` : "",
        filters.status ? `status=${filters.status}` : "",
        filters.date ? `date=${filters.date}` : "",
        `page=${filters.page ?? 1}`,
        `pageSize=${filters.pageSize ?? 20}`,
      )}`,
    ),
  /** 夜宵订单详情（含佣金流水/楼长快照）。 */
  nightOrderDetail: (id: string) =>
    request<NightOrderDetail>(`/admin/night/orders/${id}`),
  /** 夜宵退款（productRefund 缺省=整单商品部分全额；分）。 */
  nightOrderRefund: (
    id: string,
    data: {
      productRefund?: number;
      refundDeliveryFee?: boolean;
      restock?: boolean;
      reason: string;
    },
  ) =>
    request<{
      id: string;
      refundId: string;
      refundStatus: string;
      refundAmount: number;
      message: string;
    }>(`/admin/night/orders/${id}/refund`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  nightRefundSync: (id: string) =>
    request<NightOrderDetail>(`/admin/night/orders/${id}/refund/sync`, {
      method: "POST",
    }),
  nightRejectAfterSale: (id: string, reason: string) =>
    request<NightOrderDetail>(`/admin/night/orders/${id}/after-sale/reject`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  /** 佣金周账单列表。 */
  nightSettlements: () =>
    request<NightSettlementBatch[]>("/admin/night/settlements"),
  /** 周账单出账（storeIds 缺省=本校区全部待结算店铺）。 */
  nightSettle: (storeIds?: string[]) =>
    request<NightSettleResult>("/admin/night/settlements/settle", {
      method: "POST",
      body: JSON.stringify(storeIds?.length ? { storeIds } : {}),
    }),
  /** 批次标记打款（财务线下打款留痕）。 */
  nightMarkBatchPaid: (batch: string, remark?: string) =>
    request<{ batch: string; txnCount: number; alreadyPaid?: boolean }>(
      `/admin/night/settlements/${batch}/pay`,
      { method: "POST", body: JSON.stringify({ remark: remark ?? "" }) },
    ),
  /** 押金判责扣除（后端校验不得扣到负数）。 */
  nightDeductDeposit: (storeId: string, amount: number, reason: string) =>
    request<{ txnId: string; deposit: number }>(
      `/admin/night/stores/${storeId}/deposit/deduct`,
      { method: "POST", body: JSON.stringify({ amount, reason }) },
    ),
  /** IKY6QE 追加：押金补录（线下收款补录/运营赠送，写 deposit 流水）。 */
  nightAddDeposit: (storeId: string, amount: number, reason: string) =>
    request<{ txnId: string; deposit: number }>(
      `/admin/night/stores/${storeId}/deposit/add`,
      { method: "POST", body: JSON.stringify({ amount, reason }) },
    ),
  /** 押金退还（amount 缺省=全额退当前余额；原路退款分配）。 */
  nightRefundDeposit: (
    storeId: string,
    requestId: string,
    amount?: number,
    reason?: string,
  ) =>
    request<NightDepositRefundView>(`/admin/night/stores/${storeId}/deposit/refund`, {
      method: "POST",
      body: JSON.stringify({
        requestId,
        ...(amount ? { amount } : {}),
        ...(reason ? { reason } : {}),
      }),
    }),
  nightDepositRefunds: (storeId: string, query: { page: number; pageSize: number }) =>
    request<PagedResponse<NightDepositRefundView>>(
      `/admin/night/stores/${storeId}/deposit-refunds${withQuery(listQuery(query))}`,
    ),
  nightDepositTransactions: (
    storeId: string,
    query: { page: number; pageSize: number },
    kind?: string,
  ) =>
    request<PagedResponse<NightDepositTxnRow>>(
      `/admin/night/stores/${storeId}/deposit-txns${withQuery(listQuery(query), kind ? `kind=${encodeURIComponent(kind)}` : "")}`,
    ),
  nightDepositRefundSync: (storeId: string, requestId: string) =>
    request<NightDepositRefundView>(
      `/admin/night/stores/${storeId}/deposit/refunds/${encodeURIComponent(requestId)}/sync`,
      { method: "POST" },
    ),
  /** 退出清算清单（剩余库存/未完订单/佣金余额/押金余额）。 */
  nightLiquidation: (storeId: string) =>
    request<NightLiquidation>(`/admin/night/stores/${storeId}/liquidation`),
};
