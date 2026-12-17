/**
 * 夜宵经营（IKSW1F /admin/night/*）类型：与白天业务完全隔离。
 */
import type { ProductPickerItem } from "./catalog";

/** 夜宵店列表行（GET /admin/night/stores）。 */
export interface NightStoreRow {
  id: string;
  campusId: string;
  buildingId: string;
  buildingName: string;
  /** 楼长；null = 招募中 */
  manager: { id: string; name: string; staffNo: string } | null;
  /** open 营业中 / paused 暂停 / closed 打烊 / suspended 停业 */
  status: string;
  /** 押金余额（分） */
  deposit: number;
  /** 佣金比例（万分比，2000=20%） */
  commissionRate: number;
  /** 距下一押金档差额（分） */
  depositGapToNextTier: number;
  todayOrders: number;
  /** 今日销售额（分） */
  todaySales: number;
  openedAt: string | null;
  closedAt: string | null;
}

/** 店铺内楼栋商品行（NightProduct + 主档摘要）。 */
export interface NightStoreProductRow {
  frozenStock: number;
  inventoryValue: number;
  id: string;
  catalogProductId: string;
  stock: number;
  /** 楼长上架选择 */
  onShelf: boolean;
  /** 后台售卖许可（false=强制停售） */
  saleAllowed: boolean;
  catalogProduct: { id: string; name: string; price: number; status: string };
}

/** 押金流水行（deposit 缴纳 / deduct 判责扣除 / refund 退出退还）。 */
export interface NightDepositTxnRow {
  id: string;
  type: string;
  amount: number;
  payOrderNo: string | null;
  operatorId: string | null;
  remark: string;
  createdAt: string;
}

export interface NightDepositRefundView {
  requestId: string;
  requested: number;
  refunded: number;
  pending: number;
  failed: number;
  deposit: number;
  createdAt: string;
  allocations: {
    id: string;
    payOrderNo: string;
    amount: number;
    status: string;
    errorMessage: string;
    completedAt: string | null;
    outRefundNo: string;
  }[];
}

/** 店铺详情（GET /admin/night/stores/:id）。 */
export interface NightStoreDetail extends NightStoreRow {
  /** 详情带楼长电话（列表行无） */
  manager: { id: string; name: string; staffNo: string; phone?: string | null };
  createdAt: string;
  updatedAt: string;
  products: NightStoreProductRow[];
  depositTxns: NightDepositTxnRow[];
  /** 佣金汇总：type(commission/deliveryFee) × status(estimated/pending/settled) → 金额（分） */
  commissionSummary: Record<string, Record<string, number>>;
}

/** 夜主档商品行（Product nightCatalog=true）。 */
export interface NightCatalogRow {
  purchaseLimit?: string;
  purchaseLimitQty?: number;
  categoryId: string;
  categoryName: string;
  categoryNeedsReview: boolean;
  warehouseCategoryName: string | null;
  retailUnit: string;
  warehouseProductId: string | null;
  warehouseAvailable: number;
  warehouseReserved: number;
  source: "campus" | "official" | "manual";
  sourceProductId: string | null;
  id: string;
  name: string;
  subtitle: string;
  image: string;
  images?: string[] | null;
  description?: string | null;
  featured?: boolean;
  featuredSort?: number;
  /** 夜宵统一售价（分） */
  price: number;
  originalPrice: number;
  barcode: string | null;
  status: string;
  updatedAt: string;
}

export type NightCampusCandidate = ProductPickerItem & { alreadyAdded: boolean };

export interface NightStockRequest {
  id: string;
  storeId: string;
  buildingName: string;
  managerName: string;
  status: string;
  totalValue: number;
  heldValue: number;
  reason: string;
  createdAt: string;
  reviewedAt: string | null;
  shippedAt: string | null;
  receivedAt: string | null;
  items: Array<{
    catalogProductId: string;
    name: string;
    quantity: number;
    price: number;
    receivedQuantity?: number;
  }>;
}

export interface NightBuildingProductRow {
  id: string;
  storeId: string;
  buildingName: string;
  managerName: string;
  catalogProductId: string;
  name: string;
  image: string;
  barcode: string | null;
  categoryName: string;
  price: number;
  catalogStatus: string;
  stock: number;
  frozenStock: number;
  inventoryValue: number;
  onShelf: boolean;
  saleAllowed: boolean;
  purchasable: boolean;
}

export interface NightInventoryReport {
  responsibility?: "platform" | "manager" | null;
  compensationAmount?: number;
  depositTxnId?: string | null;
  id: string;
  storeId: string;
  buildingName: string;
  managerName: string;
  status: string;
  kind: string;
  heldValue: number;
  reason: string;
  reviewReason: string;
  photos: string[] | null;
  createdAt: string;
  reviewedAt: string | null;
  items: Array<{
    nightProductId: string;
    name: string;
    quantity: number;
    delta: number;
    value: number;
    bookQuantity: number;
    countedQuantity?: number;
  }>;
}

/** 夜宵库存流水行（stock 全量变动账本）。 */
export interface NightStockTxnRow {
  id: string;
  storeId: string;
  nightProductId: string;
  product?: { catalogProduct: { name: string } };
  refId?: string | null;
  refType?: string | null;
  type: string;
  delta: number;
  afterStock: number;
  operatorId: string | null;
  remark: string;
  createdAt: string;
}

/** 校区夜宵配置（GET/PUT /admin/night/config）。 */
export interface NightConfigRow {
  campusId: string;
  nightEnabled: boolean;
  nightStartAt: string | null;
  nightEndAt: string | null;
  /** 待支付超时（分钟）；null=回落默认 15 */
  nightPayTimeout: number | null;
  /** 接单超时（分钟）；null=一期记录不自动关单 */
  nightAcceptTimeout: number | null;
  /** 夜间配送费（分）；null=回落白天口径 */
  nightDeliveryFee: number | null;
  /** 新建楼栋采用的夜宵起送价（分）。 */
  nightDeliveryThreshold: number;
  /** 楼长押金档位（分，IKWLHZ，默认 50000=500 元） */
  nightDeposit: number;
  closeStart?: string | null;
  closeEnd?: string | null;
}

/** 夜宵订单商品行快照（items JSON）。 */
export interface NightOrderLine {
  unitGrossCost?: number;
  nightProductId: string;
  catalogProductId: string;
  name: string;
  image: string;
  /** 夜宵售价（分） */
  price: number;
  quantity: number;
}

/** 夜宵订单行（GET /admin/night/orders）。 */
export interface NightOrderRow {
  id: string;
  orderNo: string;
  status: string;
  statusText: string;
  items: NightOrderLine[];
  productAmount: number;
  couponDiscount: number;
  deliveryFee: number;
  payableAmount: number;
  commissionRate: number;
  address: {
    buildingId?: string;
    buildingName?: string;
    floor?: number;
    room?: string;
    contactName?: string;
    phone?: string;
  };
  remark: string;
  timeline: {
    key: string;
    title: string;
    time?: string;
    description?: string;
    requestedAmount?: number;
    requestedItems?: { productId: string; name: string; quantity: number }[];
    images?: string[];
    proof?: { images: string[]; remark?: string };
  }[];
  couponSnapshot: { name?: string; amount?: number; threshold?: number } | null;
  businessDate: string;
  timeoutAt: string | null;
  createdAt: string;
  paidAt: string | null;
  completedAt: string | null;
  cancelReason: string | null;
  afterSaleStatus: string | null;
  /** IKXW9K Q14：售后申请时间与超时/转交标记（requested 单）+ 处理人（楼长/后台） */
  afterSaleRequestedAt?: string | null;
  afterSaleOverdue?: boolean;
  afterSaleEscalated?: boolean;
  afterSaleOperatorName?: string | null;
  refund?: {
    id: string;
    kind: string;
    fullProductRefund: boolean;
    status: string;
    amount: number;
    productAmount: number;
    deliveryFeeAmount: number;
    restock: boolean;
    reason: string;
    message: string;
    createdAt: string;
    completedAt: string | null;
  } | null;
  store: { id: string; buildingName: string };
  user?: { id: string; nickname: string; phone: string } | null;
}

/** 夜宵订单详情（含佣金流水与楼长快照）。 */
export interface NightOrderDetail extends NightOrderRow {
  profit?: {
    cost: number;
    netProductRevenue: number;
    productGrossProfit: number;
    managerCommission: number;
    campusGrossProfit: number;
    estimated: boolean;
  } | null;
  manager: { id: string; name: string; staffNo: string } | null;
  commissionTxns: {
    id: string;
    type: string;
    base: number | null;
    rate: number | null;
    amount: number;
    status: string;
    settleBatch: string | null;
    remark: string;
    createdAt: string;
  }[];
}

/** 夜宵佣金周账单（GET /admin/night/settlements）。 */
export interface NightSettlementBatch {
  /** 财务人工打款登记，沿用既有流水留痕；不代表自动转账。 */
  markedPaid?: boolean;
  batch: string;
  txnCount: number;
  /** 批内商品佣金合计（分） */
  commissionTotal: number;
  /** 批内配送费合计（分） */
  deliveryFeeTotal: number;
  latestAt: string | null;
}

/** 出账结果（POST /admin/night/settlements/settle）。 */
export type NightSettleResult = NightSettlementBatch;

/** 退出清算清单（GET /admin/night/stores/:id/liquidation）。 */
export interface NightLiquidation {
  store: { id: string; buildingName: string; status: string };
  /** 押金余额（分） */
  deposit: number;
  stock: {
    items: { id: string; name: string; stock: number; price: number; value: number }[];
    totalValue: number;
  };
  openOrders: { status: string; count: number }[];
  /** 佣金余额：'type:status' → 金额（分） */
  commission: Record<string, number>;
  hints: string[];
}

export interface NightOpeningRequest {
  id: string;
  storeId: string;
  managerStaffId: string;
  buildingName: string;
  managerName: string;
  startAt: string;
  endAt: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  reviewReason: string;
  createdAt: string;
}
