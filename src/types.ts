/**
 * 管理后台领域类型 —— 字段以 buchuqin-api /api/v1 实测响应为准
 * （2026-08-17 curl，契约见 buchuqin-api/docs/MILESTONE_API.md）。
 * 金额契约：全部金额字段为整数「分」，展示经 utils/money.fenToYuan、
 * 表单提交经 yuanToFen，禁止在业务代码裸除/乘 100。
 */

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

export interface Campus {
  id: string;
  /** IKFOPY：campus=普通校区；hq=总部仓（中转仓储，用户端屏蔽） */
  type?: string;
  name: string;
  shortName: string;
  warehouseName: string;
  address: string;
  status: string;
  createdAt: string;
  buildings: number;
  rooms: number;
  users: number;
  /** IKKRMM（ADR-0001 多租户基线）：所属组织 id；空=平台层（伪校区）或未分配 */
  organizationId?: string | null;
}

/** 组织（IKKRMM 基线只读）：列表行为平台聚合口径，微信敏感凭据后端只回布尔位。 */
export interface AdminOrganization {
  nightEnabled: boolean;
  parcelEnabled?: boolean;
  id: string;
  name: string;
  shortName: string;
  status: string;
  createdAt: string;
  campusCount: number;
  userCount: number;
  /** IKKRMS：微信配置位（敏感凭据 wxSecret/mchApiV3Key/privateKey 只回
   *  「已配置」布尔，明文永不回读——编辑传值=覆盖、显式 null=清除） */
  wxAppId: string | null;
  deliveryWxAppId: string | null;
  deliveryNotifyTemplateId: string | null;
  mchId: string | null;
  serialNo: string | null;
  notifyDomain: string | null;
  /** 微信支付公钥 PEM（2024+ 新商户回调验签；非敏感可回读，空串=清除） */
  wxPayPublicKey: string | null;
  hasWxSecret: boolean;
  hasDeliveryWxSecret: boolean;
  hasMchApiV3Key: boolean;
  hasPrivateKey: boolean;
  /** IKP34J：派单服务号四件套+二维码（非敏感可回读）；AppSecret 敏感只回 hasGzhSecret */
  gzhAppId: string | null;
  gzhToken: string | null;
  gzhTemplateId: string | null;
  gzhQrcodeUrl: string | null;
  hasGzhSecret: boolean;
}

/** 开通组织一条龙结果（IKKRMS）：幂等——created=false 表示已有、返回现状。 */
export interface OrganizationBootstrapResult {
  organization: AdminOrganization;
  created: { admin: boolean; campus: boolean };
  admin: { id: string; username: string; nickname: string; status: string };
  campus: { id: string; name: string; shortName: string; status: string };
}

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
  procurementMode?: 'HQ' | 'LOCAL' | null;
  /** IKQZY7 周期限购：none/once/weekly/monthly（校区行配置） */
  purchaseLimit?: 'none' | 'once' | 'weekly' | 'monthly';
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
  costSource?: 'HQ' | 'LOCAL' | 'LEGACY';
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

export type ManagerDuty = "day" | "night" | "both";
export interface Staff {
  id: string;
  campusId: string;
  name: string;
  role: string;
  roleText: string;
  staffNo: string;
  buildingId: string | null;
  building: string | null;
  dayDuty?: boolean;
  dutyReviewPending?: boolean;
  nightStores?: { id: string; buildingId: string; building: { name: string } }[];
  status: string;
  completedToday: number;
  onTimeRate: number;
  proofRate?: number;
  income?: number;
  online: boolean;
  buildingRef?: Building;
  /** IKP0AP：联系电话（11 位手机号或座机），空=未录入。 */
  phone?: string | null;
}

/** IKP0AP：员工创建/编辑入参（phone 可选，null=清空未录入）。 */
export interface StaffWriteBody {
  campusId: string;
  name: string;
  staffNo: string;
  role: string;
  status: string;
  phone?: string | null;
  buildingId?: string | null;
  dayDuty?: boolean;
  nightStoreId?: string | null;
  expectedNightStoreId?: string | null;
  expectedDayDuty?: boolean;
  expectedDayBuildingId?: string | null;
  confirmDuties?: boolean;
}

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

/** 楼长招募报名（IKEAGE）：C 端报名 → 后台联系面试/补录身份证 → 审批通过创建实习楼长 */
export interface RecruitingApplication {
  id: string;
  campusId: string;
  /** 后端列表附带（跨校区视角辨识） */
  campusName?: string;
  buildingId: string;
  buildingName: string;
  name: string;
  phone: string;
  /** 报名备注（候选人自我介绍） */
  note: string;
  /** @deprecated RBAC V1 列表脱敏恒空；原文经 idcard 端点按权限单查。 */
  staffRemark?: string | null;
  /** pending 待联系 | interviewing 面试中 | approved 已通过 | rejected 已拒绝 */
  status: "pending" | "interviewing" | "approved" | "rejected";
  /** 拒绝原因（C 端进度页可见） */
  rejectReason: string;
  /** RBAC V1：列表脱敏——身份证/备注不再随列表下发，hasIdCard=true 表示已录；
   *  原文经 GET /admin/recruit-applications/:id/idcard 按权限单查。 */
  hasIdCard?: boolean;
  /** @deprecated 列表已脱敏恒空；仅 PATCH 响应等历史口径保留可选。 */
  idCardNo?: string | null;
  /** @deprecated 同上。 */
  idCardImages?: string[] | null;
  /** approved 时附带：创建的实习楼长工号（骑手小程序登录凭证） */
  staffNo?: string;
  createdAt: string;
  updatedAt?: string;
}

/** 校区打印机（IKBW0Q）：一校区一台小票机（芯烨云终端）。 */
export interface Printer {
  id: string;
  campusId: string;
  /** 归属校区（IKC1AF：列表/编辑页展示）。 */
  campusName?: string;
  name: string;
  sn: string;
  /** 预留列（IKC3FF：芯烨云无按台密钥，恒为空串）。 */
  key: string;
  /** 小票联数（IKCZOX）：1=单联无联名；2=商家联+骑手联；3=再加用户联。 */
  copies: number;
  /** 联间发送间隔秒数（IKFFHO）：0=连续出纸（单次 POST 拼联）；1-10 逐联推送。 */
  copiesGapSeconds: number;
  status: string;
  createdAt: string;
  updatedAt: string;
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

export interface Building {
  id: string;
  name: string;
  floors: number;
  hasElevator: boolean;
  gender: string;
  roomsCount?: number;
  staffName?: string | null;
  dayManager?: { id: string; name: string } | null;
  status?: string;
}

export interface Room {
  id: string;
  floor: number;
  roomNo: string;
  qrToken: string;
}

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

/** 月度账单（BmBill 物化）。 */
export interface Settlement {
  id: string;
  staffId: string;
  staffName: string;
  staffNo?: string;
  roleText: string;
  period: string;
  /** 底薪（分）。 */
  baseSalary: number;
  /** 提成合计（分）。 */
  commissionTotal: number;
  /** 调整项（分）。 */
  adjustment: number;
  /** 应结（分）。 */
  payable: number;
  status: "pending-review" | "confirmed" | "paid";
  confirmedAt?: string | null;
  paidAt?: string | null;
}

/** 提成规则（维度 null=通配）。 */
export interface CommissionRule {
  id: string;
  campusId: string;
  buildingId: string | null;
  floor: number | null;
  weightFrom: number | null;
  weightTo: number | null;
  mode: "instant" | "scheduled" | null;
  /** 提成单价（分/单）。 */
  price: number;
  version: number;
  status: "active" | "disabled";
  effectiveAt: string;
  createdAt: string;
}

export interface LeaveStaff {
  id: string;
  name: string;
  role: string;
  roleText: string;
  staffNo: string;
  building: string | null;
  buildingId: string | null;
}

export interface LeaveRequest {
  id: string;
  staffId: string;
  startAt: string;
  endAt: string;
  reason: string;
  /** 请假期间调配方式（IK9U4B）：self=自己联系代班，platform=平台派单。 */
  dispatchMode?: string;
  /** 自己调配指定的代班楼长（IKA57Y）：id + 姓名快照。 */
  substituteStaffId?: string | null;
  substituteName?: string | null;
  status: string;
  statusText: string;
  createdAt: string;
  staff: LeaveStaff;
}

export interface DispatchStaff {
  id: string;
  name: string;
  roleText: string;
  staffNo: string;
}

export interface DispatchInvitation {
  id: string;
  staffId: string;
  buildingId: string | null;
  building: string | null;
  startAt: string;
  endAt: string;
  /** 调配奖励（分）。 */
  reward: number;
  status: string;
  statusText: string;
  createdAt: string;
  staff?: DispatchStaff;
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

/* ---------- RBAC V1（2026-09-19）：授权上下文/角色/权限目录 ---------- */

/** 账号角色授权（GET /admin/accounts 列表行内嵌）：一账号可挂多角色。 */
export interface AccountGrant {
  roleCode: string;
  roleName: string;
  roleStatus: string;
  scope: "platform" | "campus";
  /** scope=campus 时的归属校区（platform 为 null/空）。 */
  campusId?: string | null;
}

/** 后台账号（RBAC V1 改造后列表行）：role 为旧档案字段仅展示，真实授权看 grants。 */
export interface AdminAccount {
  id: string;
  username: string;
  nickname: string;
  role: string;
  campusId: string;
  status: "active" | "disabled";
  /** IKKRMP：账号层级（平台/组织/校区；null=历史账号按推导） */
  orgLevel?: "platform" | "org" | "campus" | null;
  /** IKKRMP：org 级账号固定组织 */
  organizationId?: string | null;
  createdAt: string;
  grants: AccountGrant[];
  /** 校区名（campusId 当前登录校区）。 */
  campusName?: string;
  /** 多校区授权的校区名全集（平台视角附）。 */
  campusNames?: string[];
}

/** RBAC 角色（GET /admin/rbac/roles 行，蛋词体系）。 */
export interface RbacRole {
  id: string;
  code: string;
  name: string;
  remark: string;
  status: "active" | "disabled";
  builtin: boolean;
  accountCount: number;
  /** 勾选的菜单 code 混合集（目录+菜单+按钮；perms 由后端按菜单行推导）。 */
  menuCodes: string[];
}

/**
 * RBAC 菜单全量树行（GET /admin/rbac/menus，登录可读）。
 * 注意：此处 parentId 为**行 id**（原始行），与 permmenu.menus 的
 * parentId=父节点 code 不同；含 type=2 按钮行与 perms 串。
 */
export interface RbacMenuRow {
  id: string;
  code: string;
  /** 父行 id（根为 null）。 */
  parentId: string | null;
  name: string;
  /** 0=目录 1=菜单 2=按钮。 */
  type: 0 | 1 | 2;
  path?: string;
  viewPath?: string;
  keepAlive?: boolean;
  icon?: string;
  /** 按钮行绑定的 URL 模式串（如 'PATCH /admin/products/:id'）。 */
  perms?: string[];
  orderNum?: number;
  isShow?: boolean;
}

/** RBAC 权限目录（GET /admin/rbac/permissions 行；蛋词体系下权限目录已并入菜单树，此类型仅旧页兜底）。 */
export interface AdminPermission {
  id: string;
  code: string;
  name: string;
  group: string;
  scope: "platform" | "campus";
  sort: number;
  remark: string;
}

/** 业务 capability（GET /admin/rbac/capabilities 行，IKKRMR/IKKRMY）：
 *  高风险域（订单动作/成本读写）的稳定业务能力标识 + 当前账号持有情况。
 *  判权语义=URL 模式集 ANY-of（持任一模式即持有）；服务端输出裁剪为唯一
 *  闸门，前端只做列/区块隐藏（与服务端同源字典，不自行推导）。 */
export interface AdminCapability {
  /** 稳定业务能力标识（域.动作；跨端契约锚点）。 */
  code: string;
  name: string;
  remark: string;
  /** 授权锚点：URL 模式集（'METHOD /admin/…'）。 */
  patterns: string[];
  /** 当前账号是否持有（超管恒真）。 */
  granted: boolean;
}

/** 招募证件资料（GET /admin/recruit-applications/:id/idcard，照片为 5 分钟签名 URL）。 */
export interface RecruitIdcard {
  id: string;
  name: string;
  /** 无 GET /admin/recruit-applications/:id/idcard 权限时后端置空。 */
  idCardNo: string;
  idCardImages: string[];
  /** 无 PATCH /admin/recruit-applications/:id 权限时后端置空。 */
  staffRemark: string;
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

export interface AfterSale {
  id: string;
  userId: string;
  orderId: string;
  type: string;
  description: string;
  images: string[];
  status: string;
  createdAt: string;
  order?: Order;
}

/**
 * 售后列表扁平化视图行（IK97FJ）：typeText 为类型中文文案
 * （映射表见售后领域字典，未命中 fallback 原值）。
 */
export interface AfterSaleRow {
  id: string;
  userId: string;
  orderId: string;
  type: string;
  typeText: string;
  description: string;
  images: string[];
  status: string;
  /** IKB5PA：状态中文（待处理/已取消），列表状态列用。 */
  statusText?: string;
  createdAt: string;
  order?: Order;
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

export interface BarcodeLookup {
  found: boolean;
  exists?: boolean;
  /** product-database 本校区库内 | official-library 官方库命中（IKAJSO 导入入口）| open-food-facts | manual */
  source?: string;
  product: Partial<Product>;
}

/* ---------- 表格通用行（各板块行类型的并集） ---------- */

export type AdminRow =
  | Product
  | Order
  | Staff
  | Coupon
  | Banner
  | Promotion
  | Printer
  | Building
  | Room
  | InventoryTxn
  | Settlement
  | CommissionRule
  | LeaveRequest
  | DispatchInvitation
  | AuditLog
  | AdminUser
  | AfterSale
  | Campus
  | WechatGroup
  /* IKEAGE：楼长招募报名行 */
  | RecruitingApplication
  /* 扁平化视图行 */
  | LeaveRow
  | DispatchRow
  | RuleRow
  | AfterSaleRow
  | CategoryRow
  | WheelRow;

/* 类别字典表格行（name/sort 全局字典 + 派生商品数 + 类别图 IK9RX0） */
export interface CategoryRow {
  id: string;
  name: string;
  sort: number;
  image: string;
  productCount: number;
}

/* ---------- 调配与请假 / 提成规则的扁平化视图行 ---------- */

export interface LeaveRow {
  id: string;
  staffName: string;
  staffNo: string;
  building: string;
  buildingId: string | null;
  startAt: string;
  endAt: string;
  reason: string;
  /** 调配方式文案（IK9U4B）。 */
  dispatchModeText: string;
  /** 代班楼长姓名（IKA57Y），未指定为 —。 */
  substituteText: string;
  status: string;
  statusText: string;
}

export interface DispatchRow {
  id: string;
  staffName: string;
  roleText: string;
  building: string;
  startAt: string;
  endAt: string;
  /** 调配奖励（分）。 */
  reward: number;
  status: string;
  statusText: string;
}

export interface RuleRow extends CommissionRule {
  buildingName: string | null;
  weightRange: string;
  modeText: string;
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

/* ---------- 寝室批量导入（IKD6FH） ---------- */

/** 导入结果：合法行照常入库，行级错误（楼层非法/寝室号空）收集进 errors。 */
export interface RoomImportResult {
  total: number;
  imported: number;
  skipped: number;
  errors: string[];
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


/* ---------- 营销地图（IKD6FI）：楼栋×楼层×寝室下单聚合 ---------- */

export interface MarketingMapRoom {
  room: string;
  orders: number;
  /** 金额（分）。 */
  amount: number;
  users: number;
}

export interface MarketingMapFloor {
  floor: number;
  orders: number;
  /** 金额（分）。 */
  amount: number;
  rooms: MarketingMapRoom[];
}

export interface MarketingMapData {
  building: { id: string; name: string };
  days: number;
  totals: {
    orders: number;
    /** 金额（分）。 */
    amount: number;
  };
  floors: MarketingMapFloor[];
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

/* ---------- IKHM1O/IKHM1P 校区配置聚合页 ---------- */
export interface CampusConfigCampus {
  id: string;
  name: string;
  shortName: string;
  warehouseName: string;
  address?: string | null;
  status: string;
  type: string;
  deliveryFeeInstant: number;
  deliveryFeeScheduled: number;
  deliveryThreshold: number;
  closeStart: string;
  closeEnd: string;
  manualClosed: boolean;
  buildingManagerBaseSalary: number;
  /** #110/#91：到店前退款是否退配送费（默认 false=不退），售后审核预选用 */
  refundDeliveryFeeBeforeArrive?: boolean;
}
export interface DeliverySlotRow {
  id: string;
  campusId: string;
  label: string;
  available: boolean;
  capacity: number;
}
export interface NoticeRow {
  businessType?: "day" | "night";
  id: string;
  campusId: string;
  content: string;
  startsAt: string;
  endsAt: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}
export interface CampusConfigBundle {
  nightAccess: import("./session").NightAccess;
  campus: CampusConfigCampus;
  slots: DeliverySlotRow[];
  notices: NoticeRow[];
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

/* ---------- 夜宵经营（IKSW1F /admin/night/*）：与白天业务完全隔离 ---------- */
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
  allocations: { id: string; payOrderNo: string; amount: number; status: string; errorMessage: string; completedAt: string | null; outRefundNo: string }[];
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
  source: 'campus' | 'official' | 'manual';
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
  id: string; storeId: string; buildingName: string; managerName: string; status: string;
  totalValue: number; heldValue: number; reason: string; createdAt: string;
  reviewedAt: string | null; shippedAt: string | null; receivedAt: string | null;
  items: Array<{ catalogProductId: string; name: string; quantity: number; price: number; receivedQuantity?: number }>;
}

export interface NightBuildingProductRow {
  id: string; storeId: string; buildingName: string; managerName: string; catalogProductId: string;
  name: string; image: string; barcode: string | null; categoryName: string; price: number; catalogStatus: string;
  stock: number; frozenStock: number; inventoryValue: number; onShelf: boolean; saleAllowed: boolean; purchasable: boolean;
}
export interface NightInventoryReport {
  responsibility?: "platform" | "manager" | null; compensationAmount?: number; depositTxnId?: string | null;
  id: string; storeId: string; buildingName: string; managerName: string; status: string; kind: string;
  heldValue: number; reason: string; reviewReason: string; photos: string[] | null; createdAt: string; reviewedAt: string | null;
  items: Array<{ nightProductId: string; name: string; quantity: number; delta: number; value: number; bookQuantity: number; countedQuantity?: number }>;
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
  timeline: { key: string; title: string; time?: string; description?: string; requestedAmount?: number; requestedItems?: { productId: string; name: string; quantity: number }[]; images?: string[]; proof?: { images: string[]; remark?: string } }[];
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
refund?: { id: string; kind: string; fullProductRefund: boolean; status: string; amount: number; productAmount: number; deliveryFeeAmount: number; restock: boolean; reason: string; message: string; createdAt: string; completedAt: string | null } | null;
  store: { id: string; buildingName: string };
  user?: { id: string; nickname: string; phone: string } | null;
}
/** 夜宵订单详情（含佣金流水与楼长快照）。 */
export interface NightOrderDetail extends NightOrderRow {
  profit?: { cost: number; netProductRevenue: number; productGrossProfit: number; managerCommission: number; campusGrossProfit: number; estimated: boolean } | null;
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
export interface NightSettleResult extends NightSettlementBatch {}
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

/** Fields consumed by shared product selectors; night catalog rows need no fabricated day fields. */
export type ProductPickerItem = Pick<Product, 'id' | 'name' | 'image' | 'price'> & Partial<Pick<Product, 'categoryId' | 'barcode' | 'originalPrice' | 'procurementMode' | 'localPurchasePrice' | 'wholesalePrice' | 'unitsPerCase' | 'retailUnit' | 'wholesaleUnit' | 'availableStock' | 'stock'>> & { disabledReason?: string };

export interface NightOpeningRequest { id: string; storeId: string; managerStaffId: string; buildingName: string; managerName: string; startAt: string; endAt: string; reason: string; status: 'pending' | 'approved' | 'rejected'; reviewReason: string; createdAt: string; }
