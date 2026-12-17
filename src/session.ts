import { computed, ref, watch } from "vue";

/**
 * 会话与权限（RBAC 蛋词体系，2026-09-19，对齐 dancikeji cool-admin）：
 * - 登录与切校区后拉取 GET /admin/rbac/permmenu：
 *   · perms = URL 模式串全集（如 'PATCH /admin/products/:id'，超管 ['*']）；
 *   · menus = 可见菜单树扁平行（包含隐藏菜单，侧栏按 isShow 筛选）——侧栏/路由显隐的唯一依据；
 * - 按钮显隐不再按权限码（products.write 等），改按 hasPerm(模式串)（超管恒真）；
 * - 保留的静态映射只有「路由/菜单 section → write 模式串」（下方 ROUTE_PERM），
 *   口径与后端各端点登记一一对应；
 * - role 字段仅作旧档案展示（超管/总部长等真实能力看 platform/isSuper）。
 */

/** admin-login 返回的 user/claims（role 为旧档案字段，仅展示）。 */
export interface SessionUser {
  id: string;
  campusId: string;
  role: string;
  nickname?: string;
  phone?: string;
  avatar?: string;
}

/** permmenu.menus 菜单树扁平行（parentId=父节点 code，根为 null；包含隐藏菜单，侧栏按 isShow 筛选）。 */
export interface MeMenu {
  id: string;
  code: string;
  parentId: string | null;
  name: string;
  /** 0=目录 1=菜单（permmenu 不含 2=按钮）。 */
  type: 0 | 1 | 2;
  path: string;
  viewPath?: string;
  keepAlive?: boolean;
  authorized?: boolean;
  icon?: string;
  orderNum?: number;
  isShow?: boolean;
}

/** GET /admin/rbac/permmenu 返回的授权上下文。 */
export interface NightAccess { authorized: boolean; enrolled: boolean; enabled: boolean; history?: boolean }
export type ParcelAccess = NightAccess;
export interface RbacMe {
  nightAccess?: NightAccess;
  parcelAccess?: ParcelAccess;
  account: {
    id: string;
    username: string;
    nickname: string;
    status: string;
    campusId: string;
    orgLevel?: "platform" | "org" | "campus";
    organizationId?: string | null;
  };
  platform: boolean;
  platformPerms?: string[];
  super: boolean;
  contextCampusId: string;
  roles: { id: string; code: string; name: string; scope: "platform" | "campus"; campusId: string | null; status: string; builtin: boolean }[];
  /** URL 模式串（如 'PATCH /admin/products/:id'）；超管为 ['*']。 */
  perms: string[];
  /** 可见菜单树扁平行（type!=2 且 isShow；超管=全量）。 */
  menus: MeMenu[];
  switchableCampuses: string[];
  rbacVersion: number;
}

/** 旧角色标签（账号列表/审计展示兜底）——字典见 src/dicts/staff（IKIYMM 搬入），
 *  此处转出口保持既有 import 路径兼容。 */
import { ROLE_LABELS, clearCampusCache } from "./dicts";
export { ROLE_LABELS };

/** GET /admin/rbac/capabilities 行（IKKRMR 字典+本人持有情况）。 */
export interface RbacCapabilityEntry {
  code: string;
  name: string;
  remark: string;
  patterns: string[];
  granted: boolean;
}

/**
 * 路由/菜单 section → write URL 模式串（any-of 命中即可写）。
 * 口径与后端各端点 requirePerm 登记（蛋词 perms）一一对应；
 * 空数组 = 只读板块（无写操作）。
 * 别名映射已删除（蛋词体系下每个菜单 code 各自带 perms，不再归并——
 * 旧别名压制细粒度码的坑见 git 历史）。
 */
export const ROUTE_PERM: Record<string, string[]> = {
  // 只读板块
  dashboard: [],
  // IKHZKA：审核权独立（after-sales.audit），列表本身只读
  "after-sales": [
    "POST /admin/refunds/:id/audit",
    "POST /admin/refunds/:id/sync",
  ],
  "inventory-txns": [],
  "campus-report": [],
  "battle-map": [],
  reports: [],
  audit: [],
  users: [],
  "rbac-permissions": [],
  "rbac-audit": [],

  orders: [
    "POST /admin/orders/:id/print-receipt",
    "POST /admin/orders/:id/actions/outbound",
    "POST /admin/orders/:id/status",
    "POST /admin/orders/:id/actions/:action",
  ],
  products: ["POST /admin/products", "PATCH /admin/products/:id"],
  "official-products": ["POST /admin/products", "PATCH /admin/products/:id"],
  "platform-products": ["POST /admin/platform-products", "PATCH /admin/platform-products/:id"],
  "org-products": ["POST /admin/org-products", "PATCH /admin/org-products/:id", "POST /admin/org-products/:id/import"],
  categories: [
    "POST /admin/categories",
    "PATCH /admin/categories/:id",
    "DELETE /admin/categories/:id",
  ],
  inventory: ["POST /admin/inventory/stock-in", "POST /admin/inventory/stocktake", "POST /admin/inventory/adjust"],
  "warehouse-orders": ["POST /admin/orders/:id/actions/outbound", "POST /admin/orders/:id/print-receipt"],
  locations: [
    "POST /admin/locations",
    "PATCH /admin/locations/:id",
    "DELETE /admin/locations/:id",
  ],
  staff: [
    "POST /admin/staff",
    "PATCH /admin/staff/:id",
    "DELETE /admin/staff/:id",
  ],
  recruit: [
    "POST /admin/recruit-applications/:id/approve",
    "POST /admin/recruit-applications/:id/reject",
    "PATCH /admin/recruit-applications/:id",
  ],
  buildings: ["POST /admin/buildings", "PATCH /admin/buildings/:id", "DELETE /admin/buildings/:id", "POST /admin/buildings/:id/rooms", "POST /admin/buildings/:id/rooms/import", "DELETE /admin/buildings/:id/rooms/:roomId"],
  campuses: ["PATCH /admin/delivery-config", "POST /admin/campuses", "PATCH /admin/campuses/:id"],
  finance: [
    "POST /admin/settlements/:id/confirm",
    "POST /admin/settlements/:id/pay",
  ],
  rules: ["POST /admin/commission-rules", "PATCH /admin/commission-rules/:id"],
  marketing: ["POST /admin/coupons", "PATCH /admin/coupons/:id", "DELETE /admin/coupons/:id", "POST /admin/coupons/:id/issue", "POST /admin/promotions", "PATCH /admin/promotions/:id"],
  banners: ["POST /admin/banners", "PATCH /admin/banners/:id", "DELETE /admin/banners/:id"],
  "pay-ads": [
    "POST /admin/banners",
    "PATCH /admin/banners/:id",
    "DELETE /admin/banners/:id",
  ],
  coupons: [
    "POST /admin/coupons",
    "PATCH /admin/coupons/:id",
    "DELETE /admin/coupons/:id",
    "POST /admin/coupons/:id/issue",
  ],
  promotions: ["POST /admin/promotions", "PATCH /admin/promotions/:id"],
  wheel: ["PUT /admin/wheel"],
  featured: ["PUT /admin/featured"],
  "wechat-groups": ["POST /admin/wechat-groups", "DELETE /admin/wechat-groups/:id"],
  restock: [
    "POST /admin/restock/batches",
    "PUT /admin/restock/batches/:batchId/order",
  ],
  purchase: [
    "POST /admin/purchase/orders/:id/receive",
    "POST /admin/restock/batches/:batchId/purchase-order",
  ],
  accounts: ["POST /admin/accounts", "PATCH /admin/accounts/:id"],
  // IKKRMS：组织维护/开通写操作（后端超管专属，此处模式串对齐 registry
  // organizations.write 按钮节点——canWrite 供页内双保险）
  organizations: [
    "POST /admin/organizations",
    "PATCH /admin/organizations/:id",
    "POST /admin/organizations/:id/status",
    "POST /admin/organizations/:id/bootstrap",
  ],
  "rbac-roles": ["POST /admin/rbac/roles", "PATCH /admin/rbac/roles/:id"],
  printers: ["POST /admin/printers", "DELETE /admin/printers/:id", "POST /admin/printers/:id/test-print"],
  dispatch: ["POST /admin/dispatch-invitations", "POST /admin/dispatch-invitations/:id/cancel"],
};

function readUser(): SessionUser | null {
  try {
    const raw = localStorage.getItem("adminUser");
    return raw ? (JSON.parse(raw) as SessionUser) : null;
  } catch {
    return null;
  }
}

export const sessionUser = ref<SessionUser | null>(readUser());
export const role = computed(() => sessionUser.value?.role ?? null);
export const roleLabel = computed(
  () =>
    (role.value && ROLE_LABELS[role.value]) ||
    rbacRoles.value.map((r) => r.name).join("、") ||
    "未登录",
);

/* ---------- 服务端授权上下文（登录/切校区后刷新） ---------- */
/** 有效 URL 模式串全集（超管为 {'*'}）。 */
export const patterns = ref<Set<string>>(new Set());
/** 可见菜单树扁平行（permmenu.menus；侧栏与路由显隐的唯一依据）。 */
export const menuTree = ref<MeMenu[]>([]);
export const nightAccess = ref<NightAccess>({ authorized: false, enrolled: false, enabled: false });
export const nightEnabled = computed(() => nightAccess.value.enabled);
export const parcelAccess = ref<ParcelAccess>({ authorized: false, enrolled: false, enabled: false });
export const parcelEnabled = computed(() => parcelAccess.value.enabled);
export const isSuper = ref(false);
export const isPlatform = ref(false);
/** 账号固有数据边界；不能由角色授权 scope 推导。 */
export const accountOrgLevel = ref<"platform" | "org" | "campus">("campus");
export const accountOrganizationId = ref<string | null>(null);
const platformPatterns = ref<Set<string>>(new Set());
export const rbacRoles = ref<RbacMe["roles"]>([]);
export const switchableCampuses = ref<string[]>([]);
/** 账号可跨校区查看；来源是账号数据边界，不由某一个角色决定。 */
export const isMultiCampusAccount = computed(
  () =>
    accountOrgLevel.value === "platform" ||
    accountOrgLevel.value === "org" ||
    switchableCampuses.value.length > 1,
);
/** IKJA7Y 页内校区切换：api.request 统一注入 ?campus=（多校区授权账号的数据
 *  视角）。空串=不注入（单校区账号/平台全量语义不受影响）。切换账号时清空。 */
export const activeCampus = ref<string>("");
/** 当前业务页面实际使用的校区。
 * 平台/组织账号跟随顶部选择；单校区账号始终使用账号所属校区。 */
export const effectiveCampusId = computed(() =>
  accountOrgLevel.value === "platform" || accountOrgLevel.value === "org"
    ? activeCampus.value
    : (sessionUser.value?.campusId ?? ""),
);
export const rbacVersion = ref(0);
export const rbacLoaded = ref(false);
export const authorizationEpoch = ref(0);
/* ---------- 业务 capability 字典（IKKRMY）：登录后拉一次存 ref ---------- */
/** GET /admin/rbac/capabilities 字典+本人持有情况（登录可读白名单）。
 *  空数组=未加载/拉取失败 → canCapability 恒 false（fail closed，与服务端
 *  输出裁剪同向——最多多隐藏列，绝不放行）。 */
export const capabilities = ref<RbacCapabilityEntry[]>([]);
let sessionGeneration = 0;
let authorizationRequest = 0;
let authorizationSignature = "";
let lastRbacPayload = "";
let capabilitiesRequest = 0;
let capabilitiesLoaded = false;

export function getSessionGeneration(): number {
  return sessionGeneration;
}

/** 业务 capability 持有判定（前端显隐用；判权真源在服务端输出裁剪）。 */
export function canCapability(code: string): boolean {
  return capabilities.value.some((c) => c.code === code && c.granted);
}

/** 拉取 capability 字典（loadRbac 成功后调用；世代+请求号双护栏防串账号）。 */
export async function loadCapabilities(): Promise<void> {
  const generation = sessionGeneration;
  const request = ++capabilitiesRequest;
  try {
    const { api } = await import("./api");
    if (generation !== sessionGeneration) return;
    const list = await api.rbacCapabilities();
    if (request !== capabilitiesRequest || generation !== sessionGeneration)
      return;
    capabilities.value = Array.isArray(list) ? list : [];
    capabilitiesLoaded = true;
  } catch {
    if (request !== capabilitiesRequest) return;
    capabilities.value = []; // 失败=拒绝一切 capability（默认隐藏，不回退宽松）
    capabilitiesLoaded = false;
  }
}

/** 与服务端相同：HTTP 方法一致、参数匹配单段、尾斜杠归一。 */
export function hasPlatformPerm(pattern: string): boolean {
  return hasPerm(pattern, platformPatterns.value);
}
export function hasPerm(pattern: string, grants = patterns.value): boolean {
  if (pattern.includes('/admin/night/') && !nightEnabled.value) {
    const history = /^(GET \/admin\/night\/(stores(?:\/[^/]+(?:\/(stock-txns|deposit-txns|deposit-refunds|liquidation))?)?|orders(?:\/[^/]+)?|stock-orders|inventory-reports|settlements)|POST \/admin\/night\/(stock-orders\/[^/]+\/(review|ship|cancel)|inventory-reports\/[^/]+\/review|orders\/[^/]+\/(refund(?:\/sync)?|after-sale\/reject)|stores\/[^/]+\/deposit\/(deduct|refund|add|refunds\/[^/]+\/sync)|settlements\/(settle|[^/]+\/pay)))$/.test(pattern);
    if (!nightAccess.value.history || !history) return false;
  }
  if (isSuper.value) return true;
  const separator = pattern.indexOf(" ");
  if (separator < 0) return false;
  const method = pattern.slice(0, separator);
  const path = pattern.slice(separator + 1).replace(/\/+$/, "").split("/");
  return [...grants].some(grant => {
    const split = grant.indexOf(" ");
    if (split < 0 || grant.slice(0, split) !== method) return false;
    const parts = grant.slice(split + 1).replace(/\/+$/, "").split("/");
    return parts.length === path.length && parts.every((part, i) => part.startsWith(":") || part === path[i]);
  });
}

/** 路由/菜单 section 归一：'/'→dashboard，去头斜杠。 */
function menuKeyOf(section: string): string {
  if (!section || section === "/") return "dashboard";
  return section.startsWith("/") ? section.slice(1) : section;
}

/**
 * 菜单/路由可见性：menuTree 里存在 code===key（或 path 对应）的 type=1 行。
 * 树本身就是授权结果（后端只回可见行），此处不再做权限码推导；
 * 超管恒真（防后端对超管只回 perms=['*'] 不回树的实现差异）。
 */
export function canSee(section: string): boolean {
  if (isSuper.value) return true;
  const key = menuKeyOf(section);
  const path = `/${key}`;
  return menuTree.value.some(
    (m) => m.type === 1 && m.authorized !== false && (m.code === key || m.path === path || m.viewPath === key),
  );
}

/** Resolve navigation from authorized database configuration, including moved/hidden routes. */
export function menuPath(section: string): string | undefined {
  return menuTree.value.find(m => m.type === 1 && m.authorized !== false &&
    (m.viewPath === section || m.code === section))?.path || undefined;
}

/** 写能力：section → write 模式串 any-of 命中（空数组=只读，恒 false）。 */
export function canWrite(section: string): boolean {
  const write = ROUTE_PERM[section];
  if (!write || write.length === 0) return false;
  return write.some((p) => hasPerm(p));
}

/** 登录成功后落地基础会话（权限随后 loadRbac 拉取）。 */
export function applySession(user: SessionUser) {
  sessionGeneration++;
  lastRbacPayload = "";
  capabilitiesLoaded = false;
  sessionUser.value = user;
  localStorage.setItem("adminUser", JSON.stringify(user));
}

/** 应用 /admin/rbac/permmenu 结果（登录/切校区/权限变更后调用）。返回值表示授权数据是否发生变化。 */
export function applyRbac(me: RbacMe): boolean {
  const payloadJson = JSON.stringify(me);
  if (rbacLoaded.value && payloadJson === lastRbacPayload) {
    return false;
  }

  const signature = JSON.stringify([
    me.account.id,
    me.account.orgLevel,
    me.account.organizationId,
    me.contextCampusId,
    me.perms,
    me.platformPerms,
    me.menus,
    me.super,
    me.nightAccess,
    me.parcelAccess,
  ]);
  if (signature !== authorizationSignature) {
    authorizationSignature = signature;
    authorizationEpoch.value++;
  }

  nightAccess.value = me.nightAccess ?? { authorized: false, enrolled: false, enabled: false };
  parcelAccess.value = me.parcelAccess ?? { authorized: false, enrolled: false, enabled: false };
  patterns.value = new Set(me.perms ?? []);
  platformPatterns.value = new Set(me.platformPerms ?? []);
  menuTree.value = Array.isArray(me.menus) ? me.menus : [];
  isSuper.value = me.super;
  isPlatform.value = me.platform;
  accountOrgLevel.value = me.account.orgLevel ?? (me.platform ? "platform" : "campus");
  accountOrganizationId.value = me.account.organizationId ?? null;
  rbacRoles.value = me.roles ?? [];
  switchableCampuses.value = me.switchableCampuses ?? [];
  // 顶部校区是用户显式选择的经营上下文；权限定时刷新不能清空它。
  // 登出或换账号仍由 clearSession 统一清理。
  clearCampusCache();
  rbacVersion.value = me.rbacVersion ?? 0;
  rbacLoaded.value = true;
  lastRbacPayload = payloadJson;
  try {
    localStorage.setItem("adminRbac", payloadJson);
  } catch {
    /* 忽略序列化失败（超限时丢缓存，下次登录重拉） */
  }
  return true;
}

/** 拉取有效授权（登录/切校区后调用）。失败=拒绝一切（默认拒绝，不回退宽松）。 */
export async function loadRbac(): Promise<boolean> {
  const generation = sessionGeneration;
  const request = ++authorizationRequest;
  try {
    const { api } = await import("./api");
    if (generation !== sessionGeneration) return false;
    const me = await api.rbacPermmenu();
    if (request !== authorizationRequest) return rbacLoaded.value;
    if (generation !== sessionGeneration || me.account.id !== sessionUser.value?.id) return false;
    const changed = applyRbac(me);
    // IKKRMY：capability 字典随授权上下文变化刷新（未变且已加载时跳过重复请求）
    if (changed || !capabilitiesLoaded) void loadCapabilities();
    return true;
  } catch (error) {
    if (request !== authorizationRequest) return rbacLoaded.value;
    if (generation !== sessionGeneration) return false;
    // 定时刷新期间的断网、限流和 5xx 不是权限撤销。保留最后一次服务端
    // 成功返回的授权，避免临时故障清空动态路由并把用户永久困在拒绝页。
    // 401 已由 request 层 clearSession；403/其他明确客户端错误仍默认拒绝。
    const status =
      typeof error === "object" && error && "status" in error
        ? Number((error as { status?: unknown }).status)
        : undefined;
    const transient =
      status === undefined ||
      status === 408 ||
      status === 429 ||
      status >= 500;
    // 瞬态失败一律不视为权限撤销：曾授权会话保住权限（true）；从未授权的
    // 会话保持「未知」态（不清空、不抬 epoch）——「没加载出来」≠「被拒绝」，
    // 出路由由拒绝页的重试按钮引导恢复（2026-10-13 道哥：闲置后回页误报修复）
    if (transient) return rbacLoaded.value;
    authorizationEpoch.value++;
    lastRbacPayload = "";
    capabilitiesLoaded = false;
    patterns.value = new Set();
    platformPatterns.value = new Set();
    menuTree.value = [];
    isSuper.value = false;
    isPlatform.value = false;
    accountOrgLevel.value = "campus";
    accountOrganizationId.value = null;
    nightAccess.value = { authorized: false, enrolled: false, enabled: false };
    parcelAccess.value = { authorized: false, enrolled: false, enabled: false };
    rbacLoaded.value = false;
    capabilities.value = [];
    return false;
  }
}

export function clearSession() {
  sessionGeneration++;
  authorizationEpoch.value++;
  authorizationSignature = "";
  lastRbacPayload = "";
  capabilitiesLoaded = false;
  sessionUser.value = null;
  patterns.value = new Set();
  platformPatterns.value = new Set();
  menuTree.value = [];
  isSuper.value = false;
  isPlatform.value = false;
  accountOrgLevel.value = "campus";
  accountOrganizationId.value = null;
  nightAccess.value = { authorized: false, enrolled: false, enabled: false };
  parcelAccess.value = { authorized: false, enrolled: false, enabled: false };
  rbacRoles.value = [];
  switchableCampuses.value = [];
  activeCampus.value = "";
  capabilities.value = [];
  clearCampusCache();
  rbacLoaded.value = false;
  ["adminToken", "adminUser", "adminRbac"].forEach((key) =>
    localStorage.removeItem(key),
  );
}

// Changing the selected campus must not reuse the previous campus enrollment.
watch(activeCampus, () => {
  lastRbacPayload = "";
  capabilitiesLoaded = false;
  nightAccess.value = { authorized: false, enrolled: false, enabled: false };
  parcelAccess.value = { authorized: false, enrolled: false, enabled: false };
  menuTree.value = menuTree.value.filter(m => m.code !== "g.night" && !m.code.startsWith("night-") && m.code !== "g.parcel" && !m.code.startsWith("parcel-"));
}, { flush: "sync" });
