import { listQuery, request, withQuery } from "./client";
import type {
  ListQuery,
  Order,
  PagedResponse,
  RefundApplication,
  TransferLogPage,
} from "../types";

export const ordersApi = {
  orders: (status = "all", query?: ListQuery) =>
    request<PagedResponse<Order>>(
      `/admin/orders${withQuery(`status=${status}`, listQuery(query))}`,
    ),
  /** IKHFWV 新订单与退款水位线（30s 轮询）：今日已支付订单 + 白天/夜宵/跑腿退款摘要 */
  newOrderWatch: () =>
    request<{
      todayPaid: number;
      latest: { id: string; orderNo: string; payableAmount: number } | null;
      refunds?: {
        day: { count: number; latest: { id: string; orderNo: string; amount: number } | null };
        nightAfterSale: { count: number; latest: { id: string; orderNo: string; amount: number } | null };
        night: { count: number; latest: { id: string; orderNo: string; amount: number } | null };
        parcel: { count: number; latest: { id: string; orderNo: string; amount: number } | null };
      };
    }>("/admin/orders/new-order-watch"),
  /** 订单状态计数（IKAJSP）：Tab 角标，返回原始状态→数量；hq 可带校区。 */
  orderStatusCounts: (campusId?: string) =>
    request<Record<string, number>>(
      `/admin/orders/status-counts${withQuery(campusId ? `campus=${encodeURIComponent(campusId)}` : "")}`,
    ),
  /** 订单详情单查（IKP0AP）：列表行无 deliveryChain，详情弹窗拉单查补配送链 */
  orderDetail: (id: string) => request<Order>(`/admin/orders/${id}`),
  orderAction: (id: string, action: string) =>
    request<Order>(`/admin/orders/${id}/actions/${action}`, { method: "POST" }),
  /** 手动改订单状态（IKA0UT）：原因进审计日志。 */
  updateOrderStatus: (id: string, status: string, reason: string) =>
    request<Order>(`/admin/orders/${id}/status`, {
      method: "POST",
      body: JSON.stringify({ status, reason }),
    }),
  /** 补打小票（IKBT6N）：芯烨云重推订单小票，写审计日志。 */
  printReceipt: (id: string) =>
    request<{ printed: boolean; orderNo: string }>(
      `/admin/orders/${id}/print-receipt`,
      { method: "POST" },
    ),
  /** IKHZKA 退款申请列表（Refund 统一主表；status/source 服务端过滤）。 */
  refunds: (query?: ListQuery, status?: string, source?: string) =>
    request<PagedResponse<RefundApplication>>(
      `/admin/refunds${withQuery(
        status ? `status=${status}` : "",
        source ? `source=${source}` : "",
        listQuery(query),
      )}`,
    ),
  /** IKHZKA 审核：approve=批准并发起微信原路退回；reject=拒绝回滚订单。
   *  v2：amounts=部分退款各行核定金额（分）。
   *  #110/#91：refundDeliveryFee=退配送费开关（仅 approve 传，不传=后端按规则默认）。
   *  IKUISI：totalAmount=整单退款（无商品行）核定金额（分），存量锁超额死锁单下调救活。 */
  auditRefund: (
    id: string,
    action: "approve" | "reject",
    remark?: string,
    amounts?: Array<{ itemId: string; amount: number }>,
    refundDeliveryFee?: boolean,
    totalAmount?: number,
  ) =>
    request<{ id: string; status: string }>(`/admin/refunds/${id}/audit`, {
      method: "POST",
      body: JSON.stringify({ action, remark, amounts, refundDeliveryFee, totalAmount }),
    }),
  /** IKHZKA v2：客服按商品发起部分退款并即时批准（金额可核定，单位分）。 */
  createOrderRefund: (
    orderId: string,
    input: {
      /** 送达后按商品退款必填；已出库未送达整单退款（方案 A）不带 */
      productIds?: string[];
      amounts?: Array<{ productId: string; amount: number }>;
      remark?: string;
      /** IKUISI：整单退款金额（分）——弹窗填写值显式上送（此前被静默丢弃） */
      amount?: number;
    },
  ) =>
    request<{ id: string; status: string }>(`/admin/orders/${orderId}/refunds`, {
      method: "POST",
      body: JSON.stringify(input),
    }),
  /** IKHZKA 退款状态同步：受理中的单向微信查终态并落账。 */
  syncRefund: (id: string) =>
    request<{ id: string; status: string }>(`/admin/refunds/${id}/sync`, {
      method: "POST",
    }),
  /** 转单管理（IKRQR7，仅超管）：骑手转单留痕 */
  transferLogs: (params: {
    start?: string;
    end?: string;
    page?: number;
    pageSize?: number;
  }) =>
    request<TransferLogPage>(
      `/admin/transfer-logs${withQuery(
        params.start ? `start=${params.start}` : undefined,
        params.end ? `end=${params.end}` : undefined,
        params.page ? `page=${params.page}` : undefined,
        params.pageSize ? `pageSize=${params.pageSize}` : undefined,
      )}`,
    ),
};
