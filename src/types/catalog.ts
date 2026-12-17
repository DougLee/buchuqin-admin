/**
 * 商品与营销目录类型：分类、商品、Banner、促销、优惠券、抽奖转盘。
 */

/** 商品类别（全局字典，2026-08-19 类别管理）。productCount 为关联商品数，image 为类别图（IK9RX0）。 */
export interface Category {
  id: string;
  name: string;
  sort: number;
  image: string;
  productCount?: number;
  /** 在小程序显示（IKC9M4 类目开关）：false = C 端全链路隐藏该类目及其商品 */
  hidden?: boolean;
}

/* 类别字典表格行（name/sort 全局字典 + 派生商品数 + 类别图 IK9RX0） */
export interface CategoryRow {
  id: string;
  name: string;
  sort: number;
  image: string;
  productCount: number;
}

export interface Product {
  id: string;
  barcode: string | null;
  campusId: string;
  categoryId: string;
  name: string;
  subtitle: string;
  /** 售价（分）：官方行=批发价格，校区行=实际售价（IKC1AC）。 */
  price: number;
  /** 建议零售价（分）。 */
  originalPrice: number;
  /** 进货价（分，IKC1AC）：总部专用，校区视角不可见。 */
  costPrice?: number;
  /** 批发价格（分，IKC1AC）：校区行为导入/拉取时的官方批发价快照。 */
  wholesalePrice?: number;
  /** 实际采购方式，与 sourceProductId（资料来源）无关。 */
  procurementMode?: "HQ" | "LOCAL" | null;
  /** IKQZY7 周期限购：none/once/weekly/monthly（校区行配置） */
  purchaseLimit?: "none" | "once" | "weekly" | "monthly";
  /** 校区本地进货价，分/零售单位。 */
  localPurchasePrice?: number | null;
  stock: number;
  lockedStock: number;
  sales: number;
  tag: string;
  image: string;
  /** 详情多图（IK9SNS）：COS URL 数组，顺序即详情页轮播顺序；空回退头图。 */
  images?: string[] | null;
  /** 库位（IK9U40）：区域代码+序号（如 冷A-03），拣货指引。 */
  location?: string;
  /** 库位编号（IKA0VG）：与区域拼接展示（零食区-001）；订单回查实时库位用。 */
  locationCode?: string;
  /** 单位属性（IKFOPU）：零售单位空 = 不显示单位文字；含量=件含零售数。 */
  retailUnit?: string;
  wholesaleUnit?: string;
  unitsPerCase?: number;
  /** 双成本快照（IKFOPQ）：支付时写入订单行（每零售单位，分）；仅订单 items 内出现。 */
  unitWholesaleCost?: number;
  unitPurchaseCost?: number;
  unitGrossCost?: number;
  costSource?: "HQ" | "LOCAL" | "LEGACY";
  /** 历史单毛利估算（IKFTK7 第三轮）：无快照行由 admin 接口补的当前每单位进货成本；有快照行不出现。 */
  currentUnitPurchaseCost?: number;
  weight: number;
  /** 商品介绍（IKAHAU）：纯文本 ≤2000 字，空串/null = 详情页不渲染。 */
  description?: string | null;
  status: string;
  skuNo: string;
  actualStock: number;
  availableStock: number;
  warehouse?: string;
  batchNo?: string;
  expiryDate?: string;
  warning?: boolean;
  /** 官方库来源（IKAJSO）：本校区行来自官方库哪个商品；自建/历史商品为空。 */
  sourceProductId?: string | null;
  /** 上游已更新（IKAJSO）：官方库资料晚于本校区同步时间，可一键拉取。 */
  upstreamChanged?: boolean;
  /** 多层商品目录归属（平台目录 / 组织目录 / 校区商品）。 */
  organizationId?: string | null;
  catalogScope?: "platform" | "org" | "campus" | null;
  /** 组织目录采购来源：平台供货或组织自主采购。 */
  supplyMode?: "platform" | "local" | null;
}

/** Fields consumed by shared product selectors; night catalog rows need no fabricated day fields. */
export type ProductPickerItem = Pick<Product, "id" | "name" | "image" | "price"> &
  Partial<
    Pick<
      Product,
      | "categoryId"
      | "barcode"
      | "originalPrice"
      | "procurementMode"
      | "localPurchasePrice"
      | "wholesalePrice"
      | "unitsPerCase"
      | "retailUnit"
      | "wholesaleUnit"
      | "availableStock"
      | "stock"
    >
  > & { disabledReason?: string };

/** 首页 Banner（IK9RX2）：后台管理视图，color 为预置主题键或自定义 hex。 */
export interface Banner {
  businessType?: "day" | "night";
  id: string;
  campusId: string;
  /** IKAJSL：总部视角列表的投放范围（空 campusId = 全部校区）。 */
  campusName?: string;
  title: string;
  subtitle: string;
  badge: string;
  color: string;
  image: string | null;
  /** 详情长图（IKC1AD）：点击 Banner 进详情页通铺展示；空 = 不可点。 */
  detailImage?: string | null;
  /** 旧版逐行文字详情（IK9SNN），保留兼容。 */
  content?: string | null;
  /** 展示位置（IKA57F）：home 首页轮播 / pay-success 支付成功页广告位。 */
  placement?: "home" | "pay-success";
  /** 点击跳转（IKE9YC）：none 无 / page 站内页面；配置后优先于图文详情。 */
  linkType?: "none" | "page";
  /** 站内页面路径（支持带参，如 pages/product/detail?id=xxx）。 */
  linkUrl?: string;
  sort: number;
  status: string;
}

/** 促销活动（ADR-0006 / IKAHFF）：type 区分秒杀/临期，price 为促销价（分）。 */
export interface Promotion {
  id: string;
  productId: string;
  type: "seckill" | "clearance";
  /** 促销价，单位：分 */
  price: number;
  startsAt: string;
  endsAt: string;
  /** active 生效 | disabled 运营停用 */
  status: string;
  createdAt: string;
  product?: {
    id: string;
    name: string;
    image: string;
    /** 商品现价，单位：分 */
    price: number;
    status: string;
  };
}

export interface Coupon {
  id: string;
  campusId: string;
  name: string;
  /** 券品种（IKDCVO）：platform 金额券下单抵扣 | partner 异业券到店展示暂不核销。 */
  kind: "platform" | "partner";
  /** 发放方式：manual 手动领取 | lottery 转盘 | signup 注册自动发。 */
  trigger: "manual" | "lottery" | "signup";
  /** 优惠说明（异业券到店权益等）。 */
  remark: string;
  /** 面额（分）。partner 券恒为 0。 */
  amount: number;
  /** 使用门槛（分）。partner 券恒为 0。 */
  threshold: number;
  /** 发放总量；null = 不限量（IKDEN2）。 */
  total: number | null;
  status: string;
  /** 过期时间；null = 长期有效（IKDCVO）。 */
  expiresAt: string | null;
  /** 支付后推荐（道哥 2026-09-08）：支付成功页领券卡展示。 */
  featuredAfterPay: boolean;
  issued: number;
  claimed: number;
  used: number;
  /** 剩余可发；null = 不限量（IKDEN2）。 */
  remain: number | null;
  /** IKSW1F：适用业务（day 白天券缺省 / night 夜宵券，双向隔离；创建后不可改）。 */
  businessType?: "day" | "night";
  nightProductIds?: string[];
}

/* IKRSJ0 #99：优惠券领取记录行（领取/核销流水；未核销时 usedAt/orderNo 为空） */
export interface CouponRecord {
  id: string;
  userId: string;
  userNickname: string;
  /** 列表口径脱敏手机号 */
  userPhone: string;
  couponId: string;
  couponName: string;
  /** claimed 已领取未使用 | used 已核销 */
  status: string;
  claimedAt: string;
  usedAt: string | null;
  orderNo: string | null;
}

/* ---------- 抽奖大转盘（IKD6FC） ---------- */
export interface WheelPrize {
  type: "coupon" | "partner" | "none";
  label: string;
  couponId?: string;
  bizTitle?: string;
  bizImage?: string;
  bizNote?: string;
  weight: number;
  /** GET /admin/wheel 附加读视图。 */
  couponName?: string;
  couponLeft?: number | null;
  weightPct?: number;
}

export interface WheelConfig {
  active: boolean;
  prizes: WheelPrize[];
}

export type WheelPrizeInput = WheelPrize;

/* 抽奖转盘奖位行（IKD6FC）：单例配置展开的 8 行视图 */
export interface WheelRow {
  /** 行键：奖位序号派生（单例配置无真实 id）。 */
  id: string;
  index: number;
  typeText: string;
  label: string;
  content: string;
  weight: number;
  weightPct: number;
  active: boolean;
}
