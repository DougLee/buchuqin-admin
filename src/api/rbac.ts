import type { RbacMe } from "../session";
import {
  beginAuthAttempt,
  commitAuthToken,
  listQuery,
  request,
  withQuery,
  type LoginResult,
} from "./client";
import type {
  AccountGrant,
  AdminAccount,
  AdminCapability,
  AuditLog,
  ListQuery,
  PagedResponse,
  RbacMenuRow,
  RbacRole,
} from "../types";

export const rbacApi = {
  /* ---------- RBAC 蛋词体系（2026-09-19，对齐 cool-admin）：授权上下文/角色/菜单 ---------- */
  /** 当前账号有效授权（登录/切校区后拉取，session.loadRbac 消费）。 */
  rbacPermmenu: (campusId?: string) =>
    request<RbacMe>(
      `/admin/rbac/permmenu${withQuery(campusId ? `campus=${encodeURIComponent(campusId)}` : "")}`,
    ),
  /** 业务 capability 字典+当前账号持有情况（IKKRMR 下发 / IKKRMY 前端消费：
   *  判权唯一真源在服务端输出裁剪，此处仅驱动列/区块隐藏与目录展示）。 */
  rbacCapabilities: () =>
    request<AdminCapability[]>("/admin/rbac/capabilities"),
  /** 菜单全量树扁平行（含按钮 type=2 与 perms 串；parentId 为行 id）。
   *  后端 perms 为逗号串，此处统一拆数组（页面直用）。 */
  rbacMenus: async (): Promise<RbacMenuRow[]> =>
    (await request<RbacMenuRow[]>("/admin/rbac/menus")).map((r) => ({
      ...r,
      perms: r.perms
        ? String(r.perms)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    })),
  /** 角色列表（行含 menuCodes：目录+菜单+按钮 code 混合集）。 */
  rbacCatalog: () =>
    request<{
      views: { key: string; name: string }[];
      permissions: { pattern: string; name: string }[];
    }>("/admin/rbac/catalog"),
  rbacRoles: () => request<RbacRole[]>("/admin/rbac/roles"),
  rbacCreateRole: (data: {
    code: string;
    name: string;
    remark?: string;
    /** 勾选哪些行就存哪些 code，不做父子自动补全。 */
    menuCodes: string[];
  }) =>
    request<{ id: string; code: string }>("/admin/rbac/roles", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  rbacUpdateRole: (
    id: string,
    data: {
      name?: string;
      remark?: string;
      status?: "active" | "disabled";
      /** 全量替换（勾了哪些行就存哪些 code）。 */
      menuCodes?: string[];
    },
  ) =>
    request<{ id: string }>(`/admin/rbac/roles/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  rbacDeleteRole: (id: string) =>
    request<{ id: string }>(`/admin/rbac/roles/${id}`, {
      method: "DELETE",
    }),
  /* ---------- 菜单管理 CRUD（RBAC 蛋词）：PATCH 只许展示字段，
     POST/DELETE 规则（code 唯一、有子级/被角色引用不可删等）后端校验，
     前端 toast 透传后端人话错误。 ---------- */
  rbacCreateMenu: (data: {
    parentId: string | null;
    type: 0 | 1 | 2;
    code?: string;
    name: string;
    path?: string;
    viewPath?: string;
    keepAlive?: boolean;
    icon?: string;
    /** 按钮行绑定的 URL 模式串。 */
    perms?: string[];
    orderNum?: number;
    isShow?: boolean;
  }) =>
    request<RbacMenuRow>("/admin/rbac/menus", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  rbacUpdateMenu: (
    id: string,
    data: {
      name?: string;
      icon?: string;
      orderNum?: number;
      isShow?: boolean;
      type?: number;
      parentId?: string | null;
      path?: string;
      viewPath?: string;
      keepAlive?: boolean;
      perms?: string[];
    },
  ) =>
    request<RbacMenuRow>(`/admin/rbac/menus/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  rbacDeleteMenu: (id: string) =>
    request<{ id: string }>(`/admin/rbac/menus/${id}`, {
      method: "DELETE",
    }),
  /** 权限审计日志（RBAC 变更留痕，服务端分页）。 */
  rbacAudit: (page = 1, pageSize = 20) =>
    request<{ items: AuditLog[]; total: number }>(
      `/admin/rbac/audit${withQuery(`page=${page}`, `pageSize=${pageSize}`)}`,
    ),
  /** 账号有效权限预览（同 /admin/rbac/permmenu 结构）。 */
  rbacPreview: (accountId: string) =>
    request<RbacMe>(`/admin/rbac/accounts/${accountId}/preview`),
  /* ---------- 后台账号管理（RBAC V1：grants 授权模型） ---------- */
  adminAccounts: (query?: ListQuery) =>
    request<PagedResponse<AdminAccount>>(
      `/admin/accounts${withQuery(listQuery(query))}`,
    ),
  createAccount: (data: {
    username: string;
    password: string;
    nickname?: string;
    orgLevel?: "platform" | "org" | "campus" | null;
    organizationId?: string | null;
    grants?: AccountGrant[];
  }) =>
    request<AdminAccount>("/admin/accounts", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateAccount: (
    id: string,
    data: {
      nickname?: string;
      password?: string;
      status?: "active" | "disabled";
      /** 全量重设授权（整体替换）。 */
      orgLevel?: "platform" | "org" | "campus" | null;
      organizationId?: string | null;
      grants?: AccountGrant[];
    },
  ) =>
    request<AdminAccount>(`/admin/accounts/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteAccount: (id: string) =>
    request(`/admin/accounts/${id}`, { method: "DELETE" }),
  /** 自助改密（当前登录账号） */
  changePassword: (oldPassword: string, newPassword: string) =>
    request("/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ oldPassword, newPassword }),
    }),
  /** IKB3KG 方案A：我的可运营校区（>1 时顶栏出现切换下拉）。 */
  adminCampuses: (purpose?: "filter") =>
    request<
      { id: string; name: string; shortName: string; organizationId?: string | null; current: boolean }[]
    >(`/auth/admin/campuses${purpose ? "?purpose=filter" : ""}`),
  /** IKB3KG 方案A：切换运营校区（授权范围内），换发 token 后整页刷新。 */
  switchAdminCampus: async (campusId: string) => {
    const attempt = beginAuthAttempt();
    const result = await request<LoginResult>("/auth/admin/campuses/select", {
      method: "POST",
      body: JSON.stringify({ campusId }),
    });
    commitAuthToken(attempt, result.token);
    return result;
  },
};
