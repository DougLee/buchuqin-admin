import { listQuery, request, requestSession, withQuery, type ApiResult } from "./client";
import type {
  AdminOrganization,
  AdminUser,
  AnalyticsSummary,
  AuditLog,
  BattleMapBuilding,
  BattleRoomDetail,
  Building,
  BuildingRankReport,
  Campus,
  CampusDailyReport,
  CommissionRule,
  DashboardData,
  DispatchInvitation,
  HqDailyReport,
  HqDashboardData,
  LeaveRequest,
  ListQuery,
  PagedResponse,
  Printer,
  RecruitIdcard,
  RecruitingApplication,
  Room,
  RoomImportResult,
  Settlement,
  Staff,
  StaffWriteBody,
  UserOrderRow,
  UserStats,
  WechatGroup,
} from "../types";

export const organizationApi = {
  /** IKAJSL：hq 不带 campus = 跨校区汇总；带 campus = 单校区明细 */
  dashboard: (
    campusId?: string,
    options?: { skipActiveCampus?: boolean },
  ) =>
    request<DashboardData | HqDashboardData>(
      `/admin/dashboard${withQuery(campusId ? `campus=${encodeURIComponent(campusId)}` : "")}`,
      { skipActiveCampus: options?.skipActiveCampus },
    ),
  /** 总部经营日报（IKFOPR）：receivedAt 落日×校区聚合；start/end YYYY-MM-DD，缺省昨日。 */
  hqDailyReport: (start?: string, end?: string, campusId?: string) =>
    request<HqDailyReport>(
      `/admin/reports/hq-daily${withQuery(
        start ? `start=${start}` : undefined,
        end ? `end=${end}` : undefined,
        campusId ? `campusId=${encodeURIComponent(campusId)}` : undefined,
      )}`,
    ),
  /** 校区经营日报（IKFOPS）：hq 可选校区；校区角色本校区+楼栋筛选 */
  campusDailyReport: (
    start?: string,
    end?: string,
    campusId?: string,
    buildingId?: string,
  ) =>
    request<CampusDailyReport>(
      `/admin/reports/campus-daily${withQuery(
        start ? `start=${start}` : undefined,
        end ? `end=${end}` : undefined,
        campusId ? `campusId=${encodeURIComponent(campusId)}` : undefined,
        buildingId ? `buildingId=${encodeURIComponent(buildingId)}` : undefined,
      )}`,
    ),
  /** 楼栋经营榜（IKRSJ0 #116/#81b）：范围订单数/销售额排行（salesTotal 降序，
   *  一次回全部楼栋）；start/end YYYY-MM-DD，hq 可选校区。 */
  buildingRank: (start?: string, end?: string, campusId?: string) =>
    request<BuildingRankReport>(
      `/admin/building-rank${withQuery(
        start ? `start=${start}` : undefined,
        end ? `end=${end}` : undefined,
        campusId ? `campusId=${encodeURIComponent(campusId)}` : undefined,
      )}`,
    ),
  /** 行为分析汇总（IKRGLV，仅超管）：漏斗+商品热度+搜索词 */
  analyticsSummary: (start?: string, end?: string) =>
    request<AnalyticsSummary>(
      `/admin/analytics/summary${withQuery(
        start ? `start=${start}` : undefined,
        end ? `end=${end}` : undefined,
      )}`,
    ),
  /** 营销作战地图（IKFOQ3）：整栋楼层格子（三色）+汇总；平台账号带校区聚焦（IKISDN） */
  battleMapBuilding: (buildingId: string, campus?: string) =>
    request<BattleMapBuilding>(
      `/admin/battle-map/buildings/${buildingId}${withQuery(
        campus ? `campus=${encodeURIComponent(campus)}` : undefined,
      )}`,
    ),
  /** 营销作战地图：寝室详情（注册用户列表+统计） */
  battleMapRoom: (roomId: string, campus?: string) =>
    request<BattleRoomDetail>(
      `/admin/battle-map/rooms/${roomId}${withQuery(
        campus ? `campus=${encodeURIComponent(campus)}` : undefined,
      )}`,
    ),
  /** IKB5PA：status 过滤（online/paused/offline，状态 Tab 用）。 */
  staff: (query?: ListQuery, status?: string) =>
    request<PagedResponse<Staff>>(
      `/admin/staff${withQuery(
        status ? `status=${status}` : "",
        listQuery(query),
      )}`,
    ),
  /** IKP0AP：phone 可选（11 位手机号或座机），null=清空未录入。 */
  createStaff: (data: StaffWriteBody) =>
    request<Staff>("/admin/staff", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateStaff: (id: string, data: Partial<StaffWriteBody>) =>
    request<Staff>(`/admin/staff/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteStaff: (id: string) =>
    request<Staff>(`/admin/staff/${id}`, { method: "DELETE" }),
  /** IKB5PA：status 过滤（pending-review/confirmed/paid，状态 Tab 用）。 */
  settlements: (month?: string, query?: ListQuery, status?: string) =>
    request<PagedResponse<Settlement>>(
      `/admin/settlements${withQuery(
        month ? `month=${month}` : "",
        status ? `status=${status}` : "",
        listQuery(query),
      )}`,
    ),
  confirmSettlement: (id: string) =>
    request<Settlement>(`/admin/settlements/${id}/confirm`, {
      method: "POST",
    }),
  paySettlement: (id: string) =>
    request<Settlement>(`/admin/settlements/${id}/pay`, { method: "POST" }),
  /** IKB5PA：status 过滤（pending/approved/rejected/cancelled，状态 Tab 用）。 */
  leaveRequests: (query?: ListQuery, status?: string) =>
    request<PagedResponse<LeaveRequest>>(
      `/admin/leave-requests${withQuery(
        status ? `status=${status}` : "",
        listQuery(query),
      )}`,
    ),
  /** IKB5PA：status 过滤（invited/accepted/rejected/cancelled，状态 Tab 用）。 */
  dispatchInvitations: (query?: ListQuery, status?: string) =>
    request<PagedResponse<DispatchInvitation>>(
      `/admin/dispatch-invitations${withQuery(
        status ? `status=${status}` : "",
        listQuery(query),
      )}`,
    ),
  createDispatchInvitation: (data: {
    targetStaffId: string;
    buildingId: string;
    startAt: string;
    endAt: string;
    /** 调配奖励（分）。 */
    reward?: number;
  }) =>
    request<DispatchInvitation>("/admin/dispatch-invitations", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  cancelDispatchInvitation: (id: string) =>
    request<DispatchInvitation>(`/admin/dispatch-invitations/${id}/cancel`, {
      method: "POST",
    }),
  commissionRules: (query?: ListQuery) =>
    request<PagedResponse<CommissionRule>>(
      `/admin/commission-rules${withQuery(listQuery(query))}`,
    ),
  createCommissionRule: (data: {
    buildingId?: string;
    floor?: number;
    weightFrom?: number;
    weightTo?: number;
    mode?: "instant" | "scheduled";
    /** 提成单价（分/单）。 */
    price: number;
    effectiveAt?: string;
  }) =>
    request<CommissionRule>("/admin/commission-rules", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  /** price 为整数分。 */
  updateCommissionRule: (
    id: string,
    data: { status?: "active" | "disabled"; price?: number },
  ) =>
    request<CommissionRule>(`/admin/commission-rules/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 校区列表（IKAJSL）：后端返回全量数组（非分页信封），keyword 过滤。 */
  campuses: (query?: ListQuery) =>
    request<Campus[]>(
      `/admin/campuses${withQuery(listQuery(query))}`,
    ),
  /** 组织列表（IKKRMM 基线，平台权限）：每组织含校区数/用户数聚合。 */
  organizations: () =>
    request<AdminOrganization[]>("/admin/organizations"),
  /* ---------- 组织维护 + 开通（IKKRMS，超管） ---------- */
  /** 新建组织：name/shortName/wxAppId 必填唯一（登记后 AppID→组织映射即生效）。 */
  createOrganization: (data: {
    nightEnabled?: boolean;
    parcelEnabled?: boolean;
    name: string;
    shortName: string;
    wxAppId: string;
    wxSecret?: string;
    deliveryWxAppId?: string;
    deliveryWxSecret?: string;
    deliveryNotifyTemplateId?: string;
    mchId?: string;
    mchApiV3Key?: string;
    serialNo?: string;
    privateKey?: string;
    notifyDomain?: string;
    /** 微信支付公钥 PEM（2024+ 新商户回调验签；非敏感可回读） */
    wxPayPublicKey?: string;
    /** IKP34J 派单服务号：四件套+二维码（非敏感可回读） */
    gzhAppId?: string;
    gzhToken?: string;
    gzhTemplateId?: string;
    gzhQrcodeUrl?: string;
    /** 服务号 AppSecret（敏感只写） */
    gzhSecret?: string;
  }) =>
    request<AdminOrganization>("/admin/organizations", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  /** 编辑组织/微信配置：未传不动；敏感凭据传值=覆盖、显式 null=清除。 */
  updateOrganization: (
    id: string,
    data: Partial<{
      nightEnabled: boolean;
      parcelEnabled: boolean;
      name: string;
      shortName: string;
      wxAppId: string | null;
      wxSecret: string | null;
      deliveryWxAppId: string | null;
      deliveryWxSecret: string | null;
      deliveryNotifyTemplateId: string | null;
      mchId: string | null;
      mchApiV3Key: string | null;
      serialNo: string | null;
      privateKey: string | null;
      notifyDomain: string | null;
      /** 微信支付公钥 PEM（非敏感，空串=清除） */
      wxPayPublicKey: string | null;
      /** IKP34J 派单服务号：四件套+二维码（非敏感，null=清除） */
      gzhAppId: string | null;
      gzhToken: string | null;
      gzhTemplateId: string | null;
      gzhQrcodeUrl: string | null;
      /** 服务号 AppSecret（敏感：传值=覆盖、null=清除、不传=不动） */
      gzhSecret: string | null;
    }>,
  ) =>
    request<AdminOrganization>(`/admin/organizations/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 组织启停。 */
  setOrganizationStatus: (id: string, status: "active" | "disabled") =>
    request<AdminOrganization>(`/admin/organizations/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    }),
  /** 校区本体增改（IKAJSL）：仅 hq；新校区接入入口。 */
  createCampus: (data: {
    organizationId?: string;
    name: string;
    shortName: string;
    warehouseName: string;
    address?: string;
    deliveryFeeInstant?: number;
    deliveryFeeScheduled?: number;
    deliveryThreshold?: number;
    /** 楼长月度底薪（IKDOIU，分）：0 = 无底薪。 */
    buildingManagerBaseSalary?: number;
  }) =>
    request<Campus>("/admin/campuses", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateCampus: (
    id: string,
    data: Partial<{
      nightEnabled: boolean;
      parcelEnabled: boolean;
      organizationId: string;
      name: string;
      shortName: string;
      warehouseName: string;
      address: string;
      status: "active" | "inactive";
      deliveryFeeInstant: number;
      deliveryFeeScheduled: number;
      deliveryThreshold: number;
      buildingManagerBaseSalary?: number;
      /** IKHMF1：客服电话（校区自定义） */
      servicePhone?: string;
      /** IKKTWM：客服微信二维码（COS 图，空=回落拨号） */
      serviceQrcode?: string;
      /** IKQXSD：售后福利群二维码（空=小程序售后页不渲染） */
      afterSalesGroupQrcode?: string;
      /** IKHMKR：无楼长提示（校区自定义，空=回落默认） */
      noManagerTip?: string;
      /** IKRSJ3 #114：群二维码弹窗文案（空=回落默认文案） */
      groupQrcodeTip?: string;
      /** IKS0W7：栏目标签文案（分类页侧栏+首页栏目，空=小程序回落默认） */
      seckillLabel?: string;
      featuredLabel?: string;
      homeFeaturedLabel?: string;
      clearanceLabel?: string;
      /** IKRSIZ #108：楼长销售额展示开关（关=配送端不下发销售额） */
      managerSalesVisible?: boolean;
      /** IKRSJ2：小票库位打印开关（关=小票全联不打库位行） */
      receiptShowLocation?: boolean;
      /** 小票二维码打印开关（关=不打票尾二维码及文案行） */
      receiptShowQrcode?: boolean;
      /** IKM55A：订单自动出库（校区级开关+延迟秒数） */
      autoOutboundEnabled?: boolean;
      autoOutboundDelaySeconds?: number;
      /** #110/#91：到店前退款是否退配送费（默认 false=不退） */
      refundDeliveryFeeBeforeArrive?: boolean;
      /** #88/#89：企微在线客服链接（空=小程序用旧客服弹层） */
      serviceKfUrl?: string;
      /** IKRSIY #195：企微企业 ID（拉起在线客服必填） */
      serviceKfCorpId?: string;
      /** #88/#89：用户可见配送员联系方式（骑手/楼长姓名电话+一键拨打） */
      showDeliveryContacts?: boolean;
      /** #110 前置：楼长提成方式（per-order=按单固定，配送费直取；rate=按销售额比例） */
      managerCommissionMode?: "per-order" | "rate";
      /** #110 前置：楼长提成比例（万分比，500=5%） */
      managerCommissionRate?: number;
    }>,
  ) =>
    request<Campus>(`/admin/campuses/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  buildings: (query?: ListQuery) =>
    request<PagedResponse<Building>>(
      `/admin/buildings${withQuery(listQuery(query))}`,
    ),
  createBuilding: (data: Record<string, unknown>) =>
    request<Building>("/admin/buildings", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateBuilding: (id: string, data: Record<string, unknown>) =>
    request<Building>(`/admin/buildings/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteBuilding: (id: string) =>
    request<Building>(`/admin/buildings/${id}`, { method: "DELETE" }),
  rooms: (buildingId: string, query?: ListQuery) =>
    request<PagedResponse<Room>>(
      `/admin/buildings/${buildingId}/rooms${withQuery(listQuery(query))}`,
    ),
  createRoom: (buildingId: string, data: { floor: number; roomNo: string }) =>
    request<Room>(`/admin/buildings/${buildingId}/rooms`, {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteRoom: (buildingId: string, roomId: string) =>
    request<Room>(`/admin/buildings/${buildingId}/rooms/${roomId}`, {
      method: "DELETE",
    }),
  /** 寝室批量导入（IKD6FH）：multipart 不可复用通用 request（写死 JSON 头会
   *  破坏 FormData 边界），单独走 fetch，鉴权与 401 行为同 uploadImage。 */
  importRooms: async (
    buildingId: string,
    file: File,
  ): Promise<RoomImportResult> => {
    const session = requestSession();
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(
      `/api/v1/admin/buildings/${buildingId}/rooms/import`,
      {
        method: "POST",
        headers: session.headers,
        body: form,
      },
    );
    session.check(response);
    const body = (await response.json().catch(() => null)) as ApiResult<
      RoomImportResult
    > | null;
    session.assertCurrent();
    if (!response.ok || !body)
      throw new Error(body?.message || `导入失败（${response.status}）`);
    return body.data;
  },
  /* ---------- 楼长招募（IKEAGE）：报名审批全流程 ---------- */
  /** 报名列表（status 过滤即状态 Tab；keyword 搜姓名/手机号；campus 跨校区筛选）。 */
  recruitApplications: (query?: ListQuery, status?: string) =>
    request<PagedResponse<RecruitingApplication>>(
      `/admin/recruit-applications${withQuery(
        status ? `status=${encodeURIComponent(status)}` : "",
        listQuery(query),
      )}`,
    ),
  /** 身份证等资料补录（IKEAGE：运营线下收集后代录，C 端不采集）。 */
  updateRecruitApplication: (
    id: string,
    data: { idCardNo?: string; idCardImages?: string[]; staffRemark?: string },
  ) =>
    request<RecruitingApplication>(`/admin/recruit-applications/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** pending → interviewing（标记面试中）。 */
  recruitTransition: (id: string) =>
    request<RecruitingApplication>(
      `/admin/recruit-applications/${id}/transition`,
      { method: "POST" },
    ),
  /** 拒绝报名：原因必填（C 端进度页展示）。 */
  rejectRecruit: (id: string, reason: string) =>
    request<RecruitingApplication>(
      `/admin/recruit-applications/${id}/reject`,
      { method: "POST", body: JSON.stringify({ reason }) },
    ),
  /** 通过并自动创建实习楼长（工号 IBM-xxx，骑手小程序工号+姓名登录）。 */
  approveRecruit: (id: string) =>
    request<{
      application: RecruitingApplication;
      staff: { id: string; staffNo: string; name: string };
    }>(`/admin/recruit-applications/${id}/approve`, { method: "POST" }),
  /** 证件资料按权限单查（RBAC V1：列表已脱敏；照片为 5 分钟签名 URL，
   *  无对应权限的字段后端置空）。 */
  recruitIdcard: (id: string) =>
    request<RecruitIdcard>(`/admin/recruit-applications/${id}/idcard`),
  adminUsers: (query?: ListQuery, plainPhone = false) =>
    request<PagedResponse<AdminUser>>(
      `/admin/users${withQuery(
        listQuery(query),
        plainPhone ? "plainPhone=1" : undefined,
      )}`,
    ),
  /* C 端用户管理（IKAJSW）：统计 + 单用户订单流水；hq 可带校区（IKAJSL） */
  userStats: (campusId?: string) =>
    request<UserStats>(
      `/admin/users/stats${withQuery(campusId ? `campus=${encodeURIComponent(campusId)}` : "")}`,
    ),
  userOrders: (id: string) =>
    request<UserOrderRow[]>(`/admin/users/${id}/orders`),
  /** 查看用户明文手机号（IKDG8V）：列表恒脱敏，按需单查 + 后端审计留痕。 */
  revealUserPhone: (id: string) =>
    request<{ id: string; phone: string }>(`/admin/users/${id}/phone`),
  /* 微信群二维码（IKAJSY） */
  wechatGroups: () => request<WechatGroup[]>("/admin/wechat-groups"),
  upsertWechatGroup: (data: { buildingId?: string; image: string }) =>
    request<WechatGroup>("/admin/wechat-groups", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  deleteWechatGroup: (id: string) =>
    request(`/admin/wechat-groups/${id}`, { method: "DELETE" }),
  audits: (query?: ListQuery) =>
    request<PagedResponse<AuditLog>>(
      `/admin/audit-logs${withQuery(listQuery(query))}`,
    ),
  /* ---------- 校区打印机（IKBW0Q）：绑定/测试打印/解绑 ---------- */
  /** 本校区打印机（一校区一台，未绑定为空数组）。 */
  printers: () => request<Printer[]>("/admin/printers"),
  /** 绑定/换绑（upsert 本校区记录；后端先把终端加进芯烨云账号）。
   *  IKC3FF：芯烨云无按台密钥，只凭 SN。 */
  bindPrinter: (data: {
    name: string;
    sn: string;
    copies?: number;
    /** 联间发送间隔秒数（IKFFHO）：0=连续；1-10 逐联推送。 */
    copiesGapSeconds?: number;
  }) =>
    request<Printer>("/admin/printers", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  unbindPrinter: (id: string) =>
    request<Printer>(`/admin/printers/${id}`, { method: "DELETE" }),
  testPrintPrinter: (id: string) =>
    request<{ printed: boolean; sn: string }>(
      `/admin/printers/${id}/test-print`,
      { method: "POST", body: "{}" },
    ),
};
