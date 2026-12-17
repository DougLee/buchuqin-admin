/**
 * 通用与分析看板类型：分页契约、审计日志、看板、日报、作战地图、用户与群码。
 * 金额契约：全部金额字段为整数「分」，展示经 utils/money.fenToYuan、
 * 表单提交经 yuanToFen，禁止在业务代码裸除/乘 100。
 */
import type { Campus, ManagerDuty } from "./organization";

/** 服务端分页参数。 */
export interface PageQuery {
  page: number;
  pageSize: number;
}

/**
 * 列表请求参数（IK8W5X 契约）：page/pageSize 分页透传；
 * keyword 随请求发送；未实现服务端过滤的旧接口由对应领域页兜底。
 */
export interface ListQuery extends PageQuery {
  keyword?: string;
  /** 楼栋筛选（IKAJSW 用户列表）。 */
  buildingId?: string;
  /** 校区筛选（IKAJSL：hq 跨校区视角选单校区；校区角色后端忽略）。 */
  campusId?: string;
  /** 逗号状态过滤（IKB3K9 商品状态 Tab；订单走独立 status 路径参数）。 */
  status?: string;
  /** 分类筛选（IKD6FG：商品库/库存列表）。 */
  categoryId?: string;
  /** 配送方式筛选（IKD6FG：订单列表，instant/scheduled）。 */
  deliveryMode?: string;
  /** 角色筛选（IKD6FG：履约人员列表）。 */
  role?: string;
  duty?: ManagerDuty;
  dutyReview?: "pending";
  /** 创建时间起止（IKJ9XQ 对账：订单列表，YYYY-MM-DD，北京时间日界）。 */
  start?: string;
  end?: string;
  /** 列排序字段（IKRSJ1 #93：商品列表 price/wholesalePrice）。 */
  sortBy?: string;
  /** 排序方向（IKRSJ1 #93：asc/desc，缺省 desc）。 */
  sortDir?: string;
}

/** 列表统一分页响应（IK8W5X 契约：所有列表接口返回该结构）。 */
export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface AuditLog {
  id: string;
  campusId: string;
  operator: string;
  action: string;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

/** C 端用户（IKAJSW 聚合列表；手机/openid 脱敏口径同后端）。 */
export interface AdminUser {
  id: string;
  nickname: string;
  openidMasked: string;
  phoneMasked: string;
  /** IKKKC2：明文手机号（仅定向发券抽屉 plainPhone=1 请求时下发） */
  phone?: string;
  buildingName: string;
  room: string;
  createdAt: string;
  orderCount: number;
  /** 累计消费（分，有效支付单）。 */
  totalSpend: number;
}

/** C 端用户统计（IKAJSW）。 */
export interface UserStats {
  total: number;
  todayNew: number;
  monthActive: number;
  avgOrders: number;
  /** 企微绑定率（预留，接入企微 API 后供数）。 */
  wechatWorkBindRate: number | null;
}

/** 用户订单流水（IKAJSW 详情抽屉）。 */
export interface UserOrderRow {
  id: string;
  orderNo: string;
  status: string;
  statusText: string;
  /** 实付（分）。 */
  payableAmount: number;
  createdAt: string;
}

/** 微信群码（IKAJSY：buildingId 空 = 校级大群）。 */
export interface WechatGroup {
  id: string;
  campusId: string;
  buildingId: string;
  buildingName: string;
  image: string;
  updatedAt: string;
}

/* ---------- 看板 ---------- */

export interface TrendPoint {
  date: string;
  orders: number;
  /** 支付金额（分）。 */
  paidAmount: number;
  newUsers: number;
}

export interface DashboardActivity {
  time: string;
  text: string;
  type: string;
  /** IKAJSS：直达路由用（order/promotion/product/staff/...）。 */
  entityType?: string;
  orderNo?: string;
}

/** 水位节点下钻（IKAJSS）：作业人数 + 平均停留分钟（自支付起算）。 */
export interface FulfillmentNodeDetail {
  staff: number;
  avgMinutes: number | null;
}

/** 超时单（IKAJSS Top5）：工作台直达处理。 */
export interface TimeoutOrder {
  id: string;
  orderNo: string;
  overtimeMinutes: number;
}

export interface HotBuilding {
  name: string;
  orders: number;
  /** 成交金额（分）。 */
  revenue: number;
  completionRate: number;
  onTimeRate: number;
}

export interface DashboardKpis {
  /** 今日支付金额（分）。 */
  revenue: number;
  /** 今日优惠券消耗（分）：今日已支付有效单的订单优惠抵扣。 */
  coupon: number;
  orders: number;
  paidUsers: number;
  newUsers: number;
  /** 今日退款金额（分）。 */
  refundedAmount: number;
  fulfillmentRate: number;
  exceptions: number;
  onTimeRate: number;
}

/** hq 跨校区汇总看板（IKAJSL）：每校区今日概览 + 总部合计。 */
export interface HqDashboardData {
  campusRows: Array<{
    campusId: string;
    name: string;
    shortName: string;
    status: string;
    buildings: number;
    revenue: number;
    /** 今日优惠券消耗（分）：订单优惠抵扣（IKJ9YP） */
    coupon: number;
    /** 今日毛利（分）：商品金额 − 行级批发成本快照，未扣券（IKISZ2） */
    margin: number;
    /** 今日综合毛利（分）：实付 − 行级批发成本快照，扣券（口径同校区日报） */
    profit: number;
    orders: number;
    newUsers: number;
    exceptions: number;
  }>;
  kpis: {
    revenue: number;
    margin: number;
    /** 今日优惠券消耗（分）：订单优惠抵扣合计（IKJ9YP） */
    coupon: number;
    profit: number;
    orders: number;
    newUsers: number;
    exceptions: number;
    campuses: number;
  };
  caliber: Record<string, string>;
}

export interface DashboardData {
  campus: Campus;
  updatedAt: string;
  kpis: DashboardKpis;
  caliber: Record<string, string>;
  trend: TrendPoint[];
  activities: DashboardActivity[];
  fulfillment: Record<string, number>;
  /** IKAJSS：水位节点下钻数据。 */
  fulfillmentDetail: Record<string, FulfillmentNodeDetail>;
  timeoutOrders: TimeoutOrder[];
  hotBuildings: HotBuilding[];
  /* IKRSJ0 #82：总览五指标（根级，金额分）。后端按需下发，未部署时为 undefined——
     页面一律 `?? 0` 兜底展示，绝不裸读。 */
  /** 历史总销售额（分） */
  totalSales?: number;
  /** 当日配送费（分） */
  todayDeliveryFee?: number;
  /** 存货成本（分） */
  stockCost?: number;
  /** 盘点成本（分） */
  stocktakeCost?: number;
  /** 预计销售额（分） */
  forecastSales?: number;
}

/* ---------- 总部经营日报（IKFOPR，2026-09-15 grilling 定版） ---------- */
export interface HqDailyRow {
  date: string;
  campusId: string;
  campusName: string;
  campusShortName: string;
  shipments: number;
  /** 批发销售额（分）=Σ 件数×每件批发价快照 */
  wholesaleTotal: number;
  /** 进货成本（分）=Σ 件数×每件进货价快照 */
  costTotal: number;
  gross: number;
  /** 毛利率万分比整数（/100=百分比） */
  marginRate: number;
}

export interface HqDailyReport {
  totals: {
    shipments: number;
    wholesaleTotal: number;
    costTotal: number;
    gross: number;
    marginRate: number;
  };
  rows: HqDailyRow[];
}

/** 校区经营日报行（IKFOPS）：行=日期×校区（校区角色查询天然单校区） */
export interface CampusDailyRow {
  date: string;
  campusId: string;
  campusName: string;
  campusShortName: string;
  orders: number;
  /** 销售额（分）=Σ payableAmount 实付 */
  salesTotal: number;
  /** 退款合计（分）=当日支付且已退款（IKLEDG，不进销售额） */
  refundedTotal: number;
  /** 商品金额合计（分）=Σ productAmount（IKISZ2 毛利未扣券口径） */
  productTotal: number;
  /** 批发成本（分）=Σ 行数量×unitWholesaleCost 快照（缺快照按 0） */
  costTotal: number;
  /** 毛利（分）=商品金额−成本，未扣券（IKISZ2） */
  marginTotal: number;
  /** 综合毛利（分）=实付−成本，扣券+配送费无成本收入 */
  gross: number;
  /** 毛利率万分比（/100=百分比）=毛利/商品金额（IKISZ2+） */
  marginRawRate: number;
  /** 综合毛利率万分比（/100=百分比）=综合毛利/实付 */
  marginRate: number;
}

/** 行为分析汇总（IKRGLV，仅超管）：漏斗+交易段+热度榜 */
export interface AnalyticsSummary {
  range: { start: string; end: string };
  funnel: Array<{ event: string; hits: number; users: number }>;
  trade: { orders: number; amount: number };
  topProducts: Array<{
    productId: string;
    name: string;
    views: number;
    carts: number;
  }>;
  topKeywords: Array<{ keyword: string; hits: number }>;
}

export interface CampusDailyReport {
  totals: {
    orders: number;
    salesTotal: number;
    /** 退款合计（分）（IKLEDG） */
    refundedTotal: number;
    costTotal: number;
    /** 商品金额合计（分）=Σ productAmount（IKISZ2） */
    productTotal: number;
    /** 毛利合计（分）=商品金额−成本，未扣券（IKISZ2） */
    marginTotal: number;
    /** 配送费合计（分，#84b 暴露）：交付配送员，不进综合毛利 */
    deliveryTotal?: number;
    gross: number;
    /** 毛利率万分比（/100=百分比）=毛利合计/商品金额合计（IKISZ2+） */
    marginRawRate: number;
    /** 综合毛利率万分比（/100=百分比）=综合毛利/实付 */
    marginRate: number;
    /* IKRSJ0 #84b：优惠金额合计（分）——学生实付中的优惠抵扣合计；后端未部署时缺省 undefined */
    discountTotal?: number;
  };
  rows: CampusDailyRow[];
}

/* IKRSJ0 #116/#81b：楼栋经营榜行（salesTotal 降序，端点一次回全部楼栋） */
export interface BuildingRankItem {
  buildingId: string;
  buildingName: string;
  orders: number;
  /** 范围内销售额（分，含手续费口径同销售总额） */
  salesTotal: number;
}

export interface BuildingRankReport {
  items: BuildingRankItem[];
}

/** 营销作战地图（IKFOQ3）：寝室格子三色=ordered 已下单/registered 注册未下单/fresh 未开发 */
export interface BattleRoomCell {
  roomId: string;
  roomNo: string;
  status: "ordered" | "registered" | "fresh";
  userCount: number;
  orderCount: number;
}

export interface BattleFloor {
  floor: number;
  total: number;
  ordered: number;
  registered: number;
  fresh: number;
  /** 覆盖率万分比（已下单÷总格子） */
  coverageRate: number;
  rooms: BattleRoomCell[];
}

export interface BattleMapBuilding {
  building: { id: string; name: string };
  floors: BattleFloor[];
}

export interface BattleRoomUser {
  userId: string;
  nickname: string;
  phone: string;
  registeredAt: string;
  orderCount: number;
  totalAmount: number;
  recentCount: number;
  highFrequency: boolean;
}

export interface BattleRoomDetail {
  room: { id: string; roomNo: string; floor: number };
  orderCount: number;
  users: BattleRoomUser[];
}
