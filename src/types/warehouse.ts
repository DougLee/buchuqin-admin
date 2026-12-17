/**
 * 仓储、盘点、订货批次、发货单与采购管理类型。
 */
import type { Product } from "./catalog";

export interface InventoryTxn {
  id: string;
  productId: string;
  type: string;
  quantity?: number;
  delta?: number;
  reason: string;
  operator: string;
  /** 操作人人话化（IKDHKE）：AdminAccount 昵称/账号名，miss 回退 operator 原值 */
  operatorName?: string;
  createdAt: string;
  product?: { id: string; name: string };
}

/* ---------- 盘点校准（IKD6FJ） ---------- */

/** 盘点校准结果：delta = 实际-账面差额；账实相符（delta=0）时 applied=false 不落流水。 */
export interface StocktakeResult {
  productId: string;
  before: number;
  countedQty: number;
  delta: number;
  applied: boolean;
}

/* ---------- 库存盘点统计（#85）：盘点原因枚举化 + 按原因聚合 ---------- */
/** 盘点原因四选一（后端 400 门控非法值）。 */
export type StocktakeReason = "线下销售" | "赠送" | "货损" | "丢损";

/** 某原因下的商品明细行。 */
export interface StocktakeStatProduct {
  productId: string;
  productName: string;
  /** 核减数量合计 */
  qty: number;
  /** 成本合计（分） */
  cost: number;
}

/** 按原因聚合的统计分组（GET /admin/inventory/stocktake-stats 行）。 */
export interface StocktakeStatGroup {
  reason: StocktakeReason;
  /** 流水条数 */
  count: number;
  /** 核减数量合计 */
  totalQty: number;
  /** 成本合计（分） */
  totalCost: number;
  products: StocktakeStatProduct[];
}

/** ===== 订货批次（IKFOQ0，2026-09-15 grilling 定版）===== */

/** 订货批次：阶段由时间窗推导，closedAt 非空=总部手动提前关闭。
 *  商品范围恒等官方库在售全集（IKFOQ0 第二轮），不落快照不区分。 */
export interface RestockBatch {
  id: string;
  name: string;
  startAt: string;
  endAt: string;
  closedAt: string | null;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  phase: "upcoming" | "open" | "ended" | "closed";
  orderTotal?: number;
  orderConfirmed?: number;
  /** IKFOQ2：最远进度统计（shipped 含 received） */
  orderShipped?: number;
  orderReceived?: number;
}

/** 批次可订商品（官方库行，含换算口径）。 */
export interface RestockBatchProduct {
  productId: string;
  product: Pick<
    Product,
    | "id"
    | "name"
    | "price"
    | "image"
    | "retailUnit"
    | "wholesaleUnit"
    | "unitsPerCase"
    | "costPrice"
    | "status"
  >;
}

/** 订货行：cases 件 × unitsPerCase 快照 = 零售单位数。 */
export interface RestockOrderLine {
  id?: string;
  productId: string;
  cases: number;
  unitsPerCase: number;
  remark?: string;
  product?: Pick<
    Product,
    "id" | "name" | "image" | "retailUnit" | "wholesaleUnit" | "unitsPerCase"
  >;
}

/** 订货单：一批次一校区一张；draft→submitted→confirmed→shipped→received（终态）。 */
export interface RestockOrder {
  id: string;
  batchId: string;
  batchName?: string;
  batchPhase?: RestockBatch["phase"];
  campusId: string;
  campusName?: string;
  campusShortName?: string;
  status:
    | "submitted"
    | "confirmed"
    | "rejected"
    | "shipped"
    | "received";
  totalCases?: number;
  totalUnits?: number;
  itemCount?: number;
  submitByName?: string;
  submittedAt: string | null;
  auditByName?: string;
  auditNote?: string;
  auditAt: string | null;
  /** IKFOQ2：发货/到货时间摘要（未发货为 null） */
  shippedAt?: string | null;
  receivedAt?: string | null;
  updatedAt?: string;
  items?: RestockOrderLine[];
  /** IKFOQ2：发货/到货摘要（详情接口 include 下发） */
  shipment?: {
    id: string;
    shippedAt?: string | null;
    receivedAt?: string | null;
    note?: string;
  } | null;
}

/* ---------- 发货单（IKFOQ2，2026-09-15 grilling 定版） ---------- */
export interface RestockShipmentLine {
  productId: string;
  name: string;
  image: string;
  retailUnit?: string;
  wholesaleUnit?: string;
  cases: number;
  unitsPerCase: number;
  /** 进货价快照（分/件）：批次采购实际价优先，回退 costPrice */
  costPerCase: number;
  /** 批发价快照（分/件）：发货时实时价（毛利②数据源） */
  wholesalePerCase: number;
}

export interface RestockShipmentDetail {
  id: string;
  orderId: string;
  orderStatus: RestockOrder["status"];
  batchId: string;
  batchName: string;
  campusName: string;
  campusShortName: string;
  note: string;
  shippedByName: string;
  shippedAt: string;
  receivedByName: string;
  receivedAt: string | null;
  totalCases: number;
  totalUnits: number;
  /** IKFOPR 单据毛利（每件价口径）：批发金额/进货金额，gross=差 */
  wholesaleTotal: number;
  costTotal: number;
  items: RestockShipmentLine[];
}

/* ---------- 采购单（IKFOQ1，2026-09-15 grilling 定版） ---------- */
/** 状态由 已收/应收 推导：closedAt→closed；已收 0→pending；≥应收→completed；否则 partial。 */
export type PurchasePhase = "pending" | "partial" | "completed" | "closed";

export interface PurchaseOrderRow {
  id: string;
  batchId: string;
  batchName: string;
  batchPhase?: RestockBatch["phase"];
  supplierName: string;
  phase: PurchasePhase;
  lineCount: number;
  requiredCases: number;
  receivedCases: number;
  badCases: number;
  /** 采购总额（分）= Σ 应收×单价 */
  totalCost: number;
  /** 已收金额（分）= Σ 已收×单价 */
  receivedCost: number;
  closedAt: string | null;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  productId: string;
  name: string;
  image: string;
  retailUnit?: string;
  wholesaleUnit?: string;
  requiredCases: number;
  receivedCases: number;
  badCases: number;
  /** 单价快照（分），生成时预填 costPrice 可改（IQ7） */
  unitCost: number;
  lastNote: string;
  unitsPerCase: number;
}

export interface PurchaseOrderDetail {
  id: string;
  batchId: string;
  batchName: string;
  batchPhase?: RestockBatch["phase"];
  supplierName: string;
  phase: PurchasePhase;
  closedAt: string | null;
  closedNote: string;
  closedByName: string;
  createdByName: string;
  createdAt: string;
  items: PurchaseOrderLine[];
}

/** 批次详情毛利聚合（IQ8）：批发价合计−全部采购单已收金额 */
export interface BatchMarginSummary {
  wholesaleTotal: number;
  purchaseReceivedTotal?: number;
  grossEstimate?: number;
}

/* ---------- 采购台账（#97）：纯登记台账，不动库存不落流水 ---------- */
export interface PurchaseRecordRow {
  id: string;
  productName: string;
  /** 入库数量 */
  qty: number;
  /** 采购价（分） */
  price: number;
  /** 商品过期时间；null = 未登记 */
  expiresAt: string | null;
  /** 入库日期（YYYY-MM-DD） */
  purchasedAt: string;
  remark: string;
  /** ≤30 天到期 */
  expiring: boolean;
  /** 已过期 */
  expired: boolean;
  createdByName?: string;
  createdAt: string;
}

/** 手动新增采购台账入参（price 分制，expiresAt 可空）。 */
export interface PurchaseRecordCreateInput {
  productName: string;
  qty: number;
  price: number;
  expiresAt?: string | null;
  /** 入库日期（YYYY-MM-DD，必填） */
  purchasedAt: string;
  remark?: string;
}
