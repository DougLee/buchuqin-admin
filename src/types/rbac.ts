/**
 * RBAC V1（2026-09-19）：账号授权、角色、菜单树与能力目录类型。
 */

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
