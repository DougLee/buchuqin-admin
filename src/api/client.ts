import { activeCampus, clearSession, getSessionGeneration, type SessionUser } from "../session";
import { compressToWebp } from "../utils/image";
import type { ListQuery, PagedResponse, PageQuery } from "../types";

export interface ApiResult<T> {
  code: number;
  message: string;
  data: T;
}

export interface ApiRequestOptions extends RequestInit {
  /** 页面自身定义数据范围时，禁止通用请求层注入顶部经营校区。 */
  skipActiveCampus?: boolean;
}

/** HTTP 失败保留状态码，供会话层区分“明确拒绝”和“短暂不可用”。 */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export interface LoginResult {
  token: string;
  user: SessionUser;
}

export function nightFilterQuery(filters: Record<string, string | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  return query.toString();
}

let token = localStorage.getItem("adminToken") || "";

/** 登出 / 会话失效时清空内存 token（localStorage 由 clearSession 处理）。 */
export function clearToken() {
  token = "";
}

/** 请求只属于发起时的会话；旧响应不能清除新会话或返回旧校区数据。 */
export function requestSession() {
  const generation = getSessionGeneration();
  const requestToken = token;
  const assertCurrent = () => {
    if (generation !== getSessionGeneration() || requestToken !== token) {
      throw new Error("会话已切换，请重新操作");
    }
  };
  return {
    headers: requestToken ? { Authorization: `Bearer ${requestToken}` } : undefined,
    assertCurrent,
    check(response: Response, loginRequest = false, reason?: string) {
      assertCurrent();
      if (response.status === 401 && !loginRequest) {
        clearSession();
        token = "";
        window.location.hash = "#/login";
        // ADMIN_SINGLE_SESSION 顶下线：透传后端明确文案（如「已在其他设备登录」）
        throw new Error(reason || "登录已失效，请重新登录");
      }
    },
  };
}

let authenticationAttempt = 0;

export function beginAuthAttempt(): number {
  return ++authenticationAttempt;
}

export function commitAuthToken(attempt: number, nextToken: string): void {
  if (attempt !== authenticationAttempt) {
    throw new Error("登录或校区切换请求已更新");
  }
  token = nextToken;
  localStorage.setItem("adminToken", token);
}

/**
 * 列表统一透传 page/pageSize/keyword query（IK8W5X 契约：所有列表响应
 * 为 { items, page, pageSize, total }，前端直接服务端分页）。
 */
export function listQuery(query?: ListQuery): string {
  if (!query) return "";
  return [
    `page=${query.page}`,
    `pageSize=${query.pageSize}`,
    query.keyword ? `keyword=${encodeURIComponent(query.keyword)}` : "",
    query.buildingId ? `buildingId=${encodeURIComponent(query.buildingId)}` : "",
    // IKAJSL：hq 跨校区视角的校区筛选
    query.campusId ? `campus=${encodeURIComponent(query.campusId)}` : "",
    // IKB3K9：商品状态 Tab 的服务端过滤
    query.status ? `status=${encodeURIComponent(query.status)}` : "",
    // IKJ9XQ 对账：创建时间范围（订单列表）
    query.start ? `start=${encodeURIComponent(query.start)}` : "",
    query.end ? `end=${encodeURIComponent(query.end)}` : "",
    // IKD6FG：分类筛选（商品管理/官方商品库/库存总览共用；IKDCDP 补序列化——
    // loader 传了 categoryId 但白名单漏拼，请求从未带上，筛选一直不生效）
    query.categoryId ? `categoryId=${encodeURIComponent(query.categoryId)}` : "",
    // IKD6FG：订单配送方式筛选（instant/scheduled）——同 IKDCDP 病灶：
    // loader 传了 deliveryMode 但白名单漏拼，请求从未带上（2026-09-05 道哥）
    query.deliveryMode
      ? `deliveryMode=${encodeURIComponent(query.deliveryMode)}`
      : "",
    // 全量断链审计（2026-09-05）：履约人员角色筛选——types/loader/后端三处
    // 早已支持，唯独此处白名单漏拼，role 从未上请求（同 IKDCDP 病灶第四例）
    query.role ? `role=${encodeURIComponent(query.role)}` : "",
    query.duty ? `duty=${encodeURIComponent(query.duty)}` : "",
    query.dutyReview ? `dutyReview=${encodeURIComponent(query.dutyReview)}` : "",
    // IKRSJ1 #93：列表排序（售价/批发价升降序）——第五例同病灶（ego 排序
    // 实测抓出：types/loader/后端三处齐备，唯独此处漏拼，点击排序从未上请求）
    query.sortBy ? `sortBy=${encodeURIComponent(query.sortBy)}` : "",
    query.sortDir ? `sortDir=${encodeURIComponent(query.sortDir)}` : "",
  ]
    .filter(Boolean)
    .join("&");
}

/**
 * 翻页取全量：下拉选项 / 抽屉列表等需要完整数据的场景使用。
 * maxPages 防失控（默认 50 页 x pageSize 条）。
 */
export async function fetchAllPages<T>(
  fetchPage: (query: PageQuery) => Promise<PagedResponse<T>>,
  pageSize = 100,
  maxPages = 50,
): Promise<T[]> {
  const first = await fetchPage({ page: 1, pageSize });
  const items = [...first.items];
  const size = first.pageSize || pageSize;
  const totalPages = Math.max(1, Math.ceil(first.total / size));
  for (let p = 2; p <= Math.min(totalPages, maxPages); p++) {
    const next = await fetchPage({ page: p, pageSize });
    items.push(...next.items);
  }
  return items;
}

export function withQuery(...parts: (string | undefined)[]): string {
  const query = parts.filter(Boolean).join("&");
  return query ? `?${query}` : "";
}

export async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const session = requestSession();
  const { skipActiveCampus = false, ...fetchOptions } = options;
  // IKJA7Y 页内校区切换：多校区授权账号选中的校区统一注入 ?campus=
  // （后端 scopedCampus/campusScope 校验授权集）。已带 campus 参数的请求
  // （显式聚焦）不重复注入，避免同名 query 双值。
  const campusQs =
    !skipActiveCampus && activeCampus.value && !path.includes("campus=")
      ? `${path.includes("?") ? "&" : "?"}campus=${encodeURIComponent(activeCampus.value)}`
      : "";
  const response = await fetch(`/api/v1${path}${campusQs}`, {
    ...fetchOptions,
    headers: {
      ...(fetchOptions.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...session.headers,
      ...fetchOptions.headers,
    },
  });
  // body 先解析再 check：401 时透传后端明确原因（如「已在其他设备登录，您已被顶下线」）
  const body = (await response.json().catch(() => null)) as ApiResult<T> | null;
  session.check(response, path === "/auth/admin-login", body?.message);
  session.assertCurrent();
  if (!response.ok || !body)
    throw new ApiRequestError(
      body?.message || `请求失败（${response.status}）`,
      response.status,
    );
  return body.data;
}

/** 代拿凭证按订单与校区授权读取，不生成公开链接。 */
export async function parcelPhotoBlob(id: string, campus: string): Promise<Blob> {
  const session = requestSession();
  const path = "/api/v1/admin/parcel/photos/" + encodeURIComponent(id) + "?campus=" + encodeURIComponent(campus);
  const response = await fetch(path, { headers: session.headers, cache: "no-store" });
  session.check(response);
  if (!response.ok) throw new Error("凭证读取失败（" + response.status + "）");
  const blob = await response.blob();
  session.assertCurrent();
  return blob;
}

/** 后台账号密码登录（IK9JHP：test-login 演示通道已下线）。 */
export async function login(
  username: string,
  password: string,
): Promise<LoginResult> {
  const attempt = beginAuthAttempt();
  const result = await request<LoginResult>("/auth/admin-login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
  commitAuthToken(attempt, result.token);
  return result;
}

/**
 * COS 图片上传（IK9RWX，ADR-0003）：multipart 不可复用通用 request
 * （其写死 JSON Content-Type，会破坏 FormData 边界），单独走 fetch，
 * 鉴权与 401 清会话行为保持一致。返回公网 URL 直接落业务字段。
 * folder=app：小程序静态素材（Banner 背景图）落 COS app/ 目录（IK9VBI）；缺省 uploads/。
 * IKE9Q5：上传前统一压缩转 webp（gif/webp 原样、异常降级），全线展示图瘦身。
 */
export async function uploadImage(file: File, folder?: string): Promise<string> {
  const session = requestSession();
  const form = new FormData();
  form.append("file", await compressToWebp(file));
  session.assertCurrent();
  const response = await fetch(
    `/api/v1/files/images${folder ? `?folder=${encodeURIComponent(folder)}` : ""}`,
    {
      method: "POST",
      headers: session.headers,
      body: form,
    },
  );
  session.check(response);
  const body = (await response.json().catch(() => null)) as ApiResult<{
    url: string;
  }> | null;
  session.assertCurrent();
  if (!response.ok || !body)
    throw new Error(body?.message || `上传失败（${response.status}）`);
  return body.data.url;
}

/**
 * 寝室导入模板下载（IKD6FH）：xlsx 二进制下载，通用 request 走 JSON 信封
 * 不适用，单独 fetch+blob+a[download]（鉴权与 401 清会话行为同 uploadImage）。
 * 文件名优先取 Content-Disposition 的 UTF-8 filename*（后端附楼栋名）。
 */
export async function downloadRoomTemplate(buildingId: string): Promise<void> {
  const session = requestSession();
  const response = await fetch(
    `/api/v1/admin/buildings/${buildingId}/rooms/template`,
    { headers: session.headers },
  );
  session.check(response);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as
      | ApiResult<unknown>
      | null;
    throw new Error(body?.message || `模板下载失败（${response.status}）`);
  }
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  const filename = utf8
    ? decodeURIComponent(utf8[1])
    : plain
      ? plain[1]
      : "rooms-template.xlsx";
  const blob = await response.blob();
  session.assertCurrent();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
