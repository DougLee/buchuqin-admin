/**
 * 组织、校区、楼栋寝室、履约团队、请假调配、结算提成与打印机类型。
 */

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

/* ---------- 寝室批量导入（IKD6FH） ---------- */

/** 导入结果：合法行照常入库，行级错误（楼层非法/寝室号空）收集进 errors。 */
export interface RoomImportResult {
  total: number;
  imported: number;
  skipped: number;
  errors: string[];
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
