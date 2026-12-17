import { listQuery, request, withQuery } from "./client";
import type {
  Banner,
  Category,
  Coupon,
  CouponRecord,
  ListQuery,
  PagedResponse,
  Product,
  Promotion,
  WheelConfig,
  WheelPrizeInput,
} from "../types";

export const catalogApi = {
  /** IKH0EK 首页推荐位：本校区已选列表（featuredSort 升序）/ 全量有序保存 */
  featured: () =>
    request<
      Array<{
        id: string;
        name: string;
        price: number;
        image: string;
        status: string;
        stock: number;
        sales: number;
        categoryId: string;
      }>
    >("/admin/featured"),
  saveFeatured: (productIds: string[]) =>
    request<{ count: number }>("/admin/featured", {
      method: "PUT",
      body: JSON.stringify({ productIds }),
    }),
  /** view（IKCHEW 商品双视角）：仅 admin 生效——official 官方库 / campus 本校区 */
  products: (query?: ListQuery, view?: string, campus?: string) =>
    request<PagedResponse<Product>>(
      `/admin/products${withQuery(
        listQuery(query),
        view ? `view=${view}` : undefined,
        // campusId 已由 listQuery 序列化为 campus；两处同时拼接会令
        // Nest/Express 将 query.campus 解析为 string[]，最终触发后端 500。
        campus && !query?.campusId ? `campus=${campus}` : undefined,
      )}`,
    ),
  /** 官方库浏览（IKAJSO 导入弹窗）：只读官方库行，校区角色可查。 */
  officialProducts: (query?: ListQuery) =>
    request<PagedResponse<Product>>(
      `/admin/products/official-library${withQuery(listQuery(query))}`,
    ),
  platformProducts: (query?: ListQuery) =>
    request<PagedResponse<Product>>(
      `/admin/platform-products${withQuery(listQuery(query))}`,
    ),
  createPlatformProduct: (data: Record<string, unknown>) =>
    request<Product>("/admin/platform-products", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updatePlatformProduct: (id: string, data: Record<string, unknown>) =>
    request<Product>(`/admin/platform-products/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  orgProducts: (query?: ListQuery, organizationId?: string) =>
    request<PagedResponse<Product>>(
      `/admin/org-products${withQuery(listQuery(query), organizationId ? `organizationId=${encodeURIComponent(organizationId)}` : undefined)}`,
    ),
  createOrgProduct: (data: Record<string, unknown>, organizationId?: string) =>
    request<Product>(
      `/admin/org-products${withQuery(organizationId ? `organizationId=${encodeURIComponent(organizationId)}` : undefined)}`,
      { method: "POST", body: JSON.stringify(data) },
    ),
  updateOrgProduct: (id: string, data: Record<string, unknown>, organizationId?: string) =>
    request<Product>(
      `/admin/org-products/${id}${withQuery(organizationId ? `organizationId=${encodeURIComponent(organizationId)}` : undefined)}`,
      { method: "PATCH", body: JSON.stringify(data) },
    ),
  importOrgProduct: (id: string, campusId: string, organizationId?: string) =>
    request<Product>(
      `/admin/org-products/${id}/import${withQuery(organizationId ? `organizationId=${encodeURIComponent(organizationId)}` : undefined)}`,
      { method: "POST", body: JSON.stringify({ campusId }) },
    ),
  /** 从官方库批量导入本校区（IKAJSO）：初始下架零库存，售价/库存/上下架自管。 */
  importProducts: (productIds: string[]) =>
    request<{
      importedCount: number;
      importedProductIds: string[];
      skipped: { id: string; name: string; reason: string }[];
    }>("/admin/products/import", {
      method: "POST",
      body: JSON.stringify({ productIds }),
    }),
  createProduct: (data: Record<string, unknown>, view?: string, campus?: string) =>
    request<Product>(
      `/admin/products${withQuery(view ? `view=${view}` : undefined, campus ? `campus=${campus}` : undefined)}`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
  /** 改价独立端点（RBAC 蛋词：'PATCH /admin/products/:id/price'）——
   *  价格字段（price/originalPrice/costPrice/wholesalePrice，整数分）与主资料
   *  PATCH /admin/products/:id 拆分提交，主端点 body 不再含价格字段。 */
  updateProductPrice: (
    id: string,
    data: Partial<{
      price: number;
      originalPrice: number;
      costPrice: number;
      wholesalePrice: number;
      localPurchasePrice: number;
    }>,
    /** 同 updateProduct：仅 admin 生效（official 官方库 / campus 本校区） */
    view?: string,
    campus?: string,
  ) =>
    request<Product>(
      `/admin/products/${id}/price${withQuery(view ? `view=${view}` : undefined, campus ? `campus=${campus}` : undefined)}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),
  /** price 为整数分（表单元输入经 yuanToFen 转换后提交）；image 为 COS URL（IK9RWX 改图）；
   *  images/location 为详情多图与库位（IK9SNS/IK9U40）。 */
  updateProduct: (
    id: string,
    data: {
      /** 后端 DTO 全字段可选（行内快捷 toggle 只提交 status） */
      price?: number;
      stock?: number;
      /** 上下架（IKC1AB）：hq 官方库放行/回收、校区自管本地上架。 */
      status?: "on-sale" | "off-sale";
      /** 进货价/批发价格（IKC1AC，分）：仅官方库行提交。 */
      costPrice?: number;
      wholesalePrice?: number;
      /** 采购来源（IKKRMZ）：有剩余库存/待处理采购单时后端拒绝切换。 */
      procurementMode?: "HQ" | "LOCAL";
      /** IKQZY7：周期限购（校区行） */
      purchaseLimit?: "none" | "once" | "weekly" | "monthly";
      /** 本地进货价（分/零售单位）：LOCAL 口径成本。 */
      localPurchasePrice?: number;
      image?: string;
      location?: string;
      locationCode?: string;
      images?: string[];
      /** 资料字段（IKAHAT）：可选，仅提交有值/有变的项 */
      name?: string;
      subtitle?: string;
      originalPrice?: number;
      tag?: string;
      weight?: number;
      categoryId?: string;
      /** 单位属性（IKFOPU）：校区导入行由后端剔除（只读）。 */
      retailUnit?: string;
      wholesaleUnit?: string;
      unitsPerCase?: number;
      /** 商品介绍（IKAHAU）：整段覆盖，空串清空。 */
      description?: string;
    },
    /** IKCHEW 商品双视角：仅 admin 生效（official 官方库 / campus 本校区） */
    view?: string,
    campus?: string,
  ) =>
    request<Product>(
      `/admin/products/${id}${withQuery(view ? `view=${view}` : undefined, campus ? `campus=${campus}` : undefined)}`,
      {
        method: "PATCH",
        body: JSON.stringify(data),
      },
    ),
  /** 批量放行/回收（IKCKX4）：返回实际更新数（越界 id 由后端忽略）。 */
  batchUpdateProductStatus: (
    ids: string[],
    status: "on-sale" | "off-sale",
    view?: string,
    campus?: string,
  ) =>
    request<{ count: number }>(
      `/admin/products/batch-status${withQuery(view ? `view=${view}` : undefined, campus ? `campus=${campus}` : undefined)}`,
      {
        method: "POST",
        body: JSON.stringify({ ids, status }),
      },
    ),
  /** 商品类别（全局字典非分页，直接返回数组；列表带 productCount）。 */
  adminCategories: () => request<Category[]>("/admin/categories"),
  adminCreateCategory: (data: {
    name: string;
    sort?: number;
    image?: string;
    hidden?: boolean;
  }) =>
    request<Category>("/admin/categories", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  adminUpdateCategory: (
    id: string,
    data: { name?: string; sort?: number; image?: string; hidden?: boolean },
  ) =>
    request<Category>(`/admin/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  adminDeleteCategory: (id: string) =>
    request<void>(`/admin/categories/${id}`, { method: "DELETE" }),
  /** 优惠券领取记录（IKRSJ0 #99）：按券/状态/关键词/领取日期筛选，paginate 信封。 */
  couponRecords: (params: {
    couponId?: string;
    status?: string;
    keyword?: string;
    start?: string;
    end?: string;
    page?: number;
    pageSize?: number;
  }) =>
    request<PagedResponse<CouponRecord>>(
      `/admin/coupon-records${withQuery(
        params.couponId
          ? `couponId=${encodeURIComponent(params.couponId)}`
          : undefined,
        params.status ? `status=${encodeURIComponent(params.status)}` : undefined,
        params.keyword
          ? `keyword=${encodeURIComponent(params.keyword)}`
          : undefined,
        params.start ? `start=${params.start}` : undefined,
        params.end ? `end=${params.end}` : undefined,
        params.page ? `page=${params.page}` : undefined,
        params.pageSize ? `pageSize=${params.pageSize}` : undefined,
      )}`,
    ),
  /** IKB5PA：status 过滤（active/paused，状态 Tab 用）。
   *  IKSW1F：businessType 过滤（day 白天券 / night 夜宵券，双向隔离）。 */
  coupons: (query?: ListQuery, status?: string, businessType?: string) =>
    request<PagedResponse<Coupon>>(
      `/admin/coupons${withQuery(
        status ? `status=${status}` : "",
        businessType ? `businessType=${businessType}` : "",
        listQuery(query),
      )}`,
    ),
  /** amount / threshold 为整数分（表单输元，经 yuanToFen 转换后提交）。
   *  IKDCVO：kind/trigger/remark 可选；expiresAt 空 = 长期有效；
   *  partner 异业券 amount/threshold 固定传 0；
   *  IKDEN2：total 不传 = 不限量。 */
  createCoupon: (data: {
    nightProductIds?: string[];
    name: string;
    amount: number;
    threshold: number;
    total?: number;
    expiresAt?: string;
    kind?: "platform" | "partner";
    trigger?: "manual" | "lottery" | "signup";
    remark?: string;
    /** 支付后推荐（支付成功页领券卡） */
    featuredAfterPay?: boolean;
    /** 每人限领张数（IKKEWS，默认 1） */
    perUserLimit?: number;
    /** 定向券（领券中心不可见，仅定向发放） */
    targetedOnly?: boolean;
    /** IKSW1F：适用业务（day 白天券缺省 / night 夜宵券）；创建后不可改 */
    businessType?: "day" | "night";
  }) =>
    request<Coupon>("/admin/coupons", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateCouponStatus: (id: string, status: "active" | "paused") =>
    request<Coupon>(`/admin/coupons/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),
  /** 优惠券编辑（IKDERC）：全字段可选；已发放券面额/门槛后端锁定，
   *  total/expiresAt 传 null = 转不限量/长期。 */
  updateCoupon: (
    id: string,
    data: Partial<{
      nightProductIds: string[];
      status: "active" | "paused";
      name: string;
      remark: string;
      /** 支付后推荐（支付成功页领券卡） */
      featuredAfterPay?: boolean;
      /** 每人限领张数（IKKEWS，默认 1） */
      perUserLimit?: number;
      /** 定向券（领券中心不可见，仅定向发放） */
      targetedOnly?: boolean;
      amount: number;
      threshold: number;
      total: number | null;
      expiresAt: string | null;
    }>,
  ) =>
    request<Coupon>(`/admin/coupons/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /** 优惠券删除（IKDES1）：仅未发放（claimed=0）可删，后端同口径校验。 */
  deleteCoupon: (id: string) =>
    request<{ id: string; deleted: boolean }>(`/admin/coupons/${id}`, {
      method: "DELETE",
    }),
  /** 定向发放（IKD6FI）：userIds 与定向条件（手机号 / 楼栋楼层寝室）至少一种，
   *  后端并集去重，返回实发张数。 */
  issueCoupon: (
    id: string,
    data: {
      userIds?: string[];
      phones?: string[];
      buildingId?: string;
      floor?: number;
      roomNos?: string[];
      /** IKKEWS：本次给每个命中用户发放的张数（默认 1） */
      count?: number;
    },
  ) =>
    request<{ issued: number; targets: string[]; couponId: string }>(
      `/admin/coupons/${id}/issue`,
      {
        method: "POST",
        body: JSON.stringify(data),
      },
    ),
  /** 首页 Banner（IK9RX2）：营销活动板块内 tab 管理。
   *  IKB5PB：placement 过滤（支付广告位菜单只看 pay-success）；
   *  IKB5PA：status 过滤（启用/隐藏 Tab）。 */
  banners: (query?: ListQuery, placement?: string, status?: string, businessType = "day") =>
    request<PagedResponse<Banner>>(
      `/admin/banners${withQuery(
        `businessType=${businessType}`,
        placement ? `placement=${placement}` : "",
        status ? `status=${status}` : "",
        listQuery(query),
      )}`,
    ),
  createBanner: (data: Record<string, unknown>) =>
    request<Banner>("/admin/banners", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateBanner: (id: string, data: Record<string, unknown>) =>
    request<Banner>(`/admin/banners/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteBanner: (id: string) =>
    request<Banner>(`/admin/banners/${id}`, { method: "DELETE" }),
  /** 促销活动（ADR-0006 / IKAHFF）：price 为促销价（分），无删除（留审计）。
   *  IKB5PA：state 过滤（live/upcoming/ended/disabled，按时间窗判定）。 */
  promotions: (query?: ListQuery, state?: string, businessType: "day" | "night" = "day") =>
    request<PagedResponse<Promotion>>(
      `/admin/promotions${withQuery(
        `businessType=${businessType}${state ? `&state=${state}` : ""}`,
        listQuery(query),
      )}`,
    ),
  createPromotion: (data: {
    productId: string;
    type: "seckill" | "clearance";
    price: number;
    startsAt: string;
    endsAt: string;
  }) =>
    request<Promotion>("/admin/promotions", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updatePromotion: (
    id: string,
    data: { price?: number; startsAt?: string; endsAt?: string; status?: string },
  ) =>
    request<Promotion>(`/admin/promotions/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /* ---------- 抽奖大转盘（IKD6FC）：单校区单配置 ---------- */
  wheel: () => request<WheelConfig>("/admin/wheel"),
  upsertWheel: (data: { active: boolean; prizes: WheelPrizeInput[] }) =>
    request("/admin/wheel", {
      method: "PUT",
      body: JSON.stringify(data),
    }),
};
