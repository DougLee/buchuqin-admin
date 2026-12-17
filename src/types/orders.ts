/**
 * 订单、退款与转单留痕类型。
 */
import type { Product } from "./catalog";

export interface OrderAddress {
  buildingName: string;
  room: string;
  floor: number;
  contactName: string;
  phone: string;
}

export interface OrderItem {
  product: Partial<Product>;
  quantity: number;
}

/** IKP0AP：配送链路人员（接单骑手 / 楼长）。 */
export interface OrderDeliveryMember {
  name: string;
  phone: string;
  staffNo: string;
}

export interface OrderDeliveryChain {
  rider: OrderDeliveryMember | null;
  manager: OrderDeliveryMember | null;
}

export interface Order {
  id: string;
  orderNo: string;
  userId: string;
  campusId: string;
  /** 当日分拣序号（IKRSIV #87：出库时落库，小票票头同款；历史单可能为空）。 */
  dailySeq?: number | null;
  /** IKAJSL：跨校区列表的校区列（单校区视角冗余）。 */
  campusName?: string;
  status: string;
  statusText: string;
  createdAt: string;
  paidAt: string | null;
  deliveryMode: string;
  /** 预约达送达时段（如「明天 12:00-13:00」）；即时达为空 */
  deliverySlot?: string | null;
  remark: string;
  totalQuantity: number;
  /** 实付金额（分）。 */
  payableAmount: number;
  /** 商品金额（分）。 */
  productAmount?: number;
  /** 运费（分）。 */
  deliveryFee?: number;
  /** 优惠金额（分）。 */
  discount?: number;
  estimatedArrival: string;
  /** IKA57P：配送单号概念已下线（做多单合并配送时再启用），后台仅显订单号。 */
  packageNo?: string;
  userPhone?: string;
  address?: OrderAddress;
  items?: OrderItem[];
  /** 履约凭证快照（IKA57U）：交接拍照 / 送达凭证由履约端写入 package JSON。 */
  package?: {
    lastMileMode?: "building-manager" | "customer-pickup";
    handoverProof?: { images?: string[]; time?: string };
    proof?: { images?: string[]; location?: string; remark?: string; time?: string };
    /** 历史前端字段，仅用于兼容旧数据。新送达凭证由 API 写入 proof。 */
    deliveredProof?: { images?: string[]; remark?: string; time?: string };
  } | null;
  /** IKP0AP：配送链路（骑手/楼长姓名+电话），未接单或自提场景对应角色为 null。 */
  deliveryChain?: OrderDeliveryChain | null;
  /** IKRQR7：转单留痕（详情端点返回，新→旧） */
  transferLogs?: Array<{
    id: string;
    staffName: string;
    staffNo: string;
    fromStatus: string;
    createdAt: string;
  }>;
}

/** 退款申请（IKHZKA Refund 统一主表）：售后+未发货退款共用。 */
export interface RefundApplication {
  id: string;
  orderId: string;
  orderNo: string;
  campusId: string;
  /** IKJ9XQ 对账配套：校区展示名 */
  campusName?: string;
  campusShortName?: string;
  orderStatus: string;
  userName: string;
  userPhone: string;
  source: string;
  type: string | null;
  description: string;
  images: string[];
  reason: string;
  amount: number;
  payableAmount: number;
  deliveryFee: number;
  /** 退配送费开关（#110/#91）：批准时审核勾选，true=本笔退款含配送费 */
  refundDeliveryFee?: boolean;
  status: string;
  statusText: string;
  beforeStatus: string;
  auditBy: string | null;
  auditAt: string | null;
  auditRemark: string;
  refundError: string;
  rejectCount: number;
  wxRefundId: string | null;
  createdAt: string;
  orderCreatedAt: string;
  /** v2 部分退款：商品行（整单退为空） */
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    unitPrice: number;
    quantity: number;
    amount: number;
  }>;
}

/** 转单记录（IKRQR7，仅超管） */
export interface TransferLogRow {
  id: string;
  orderNo: string;
  campusId: string;
  amount: number;
  staffName: string;
  staffNo: string;
  fromStatus: string;
  createdAt: string;
}

export interface TransferLogPage {
  items: TransferLogRow[];
  total: number;
  page: number;
  pageSize: number;
}
