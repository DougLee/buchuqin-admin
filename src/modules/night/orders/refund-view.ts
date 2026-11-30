import type { NightOrderRow } from "../../../types";

interface RefundView {
  label: string;
  alert: "warning" | "error" | null;
  description?: string;
  canSync: boolean;
}

export function refundView(refund: { status: string; message?: string; createdAt?: string }, now = Date.now()): RefundView {
  const { status, message, createdAt } = refund;
  if (status === "succeeded") return { label: "退款已到账", alert: null, canSync: false };
  if (status === "failed") {
    return { label: "退款失败", alert: "error", description: message || "请核对原退款申请及渠道结果。", canSync: false };
  }
  if (status === "processing" && message && message !== "微信退款处理中") {
    // 微信已返回结果，本地库存或佣金结算仍可能需要重试。
    return { label: "退款结果待核对", alert: "warning", description: message, canSync: true };
  }
  if (["requested", "submitting", "processing"].includes(status)) {
    if (createdAt && now - Date.parse(createdAt) >= 24 * 60 * 60 * 1000) {
      return { label: "退款超过24小时未确认", alert: "warning", description: "距原申请已满24小时，仍未确认退款结果。", canSync: true };
    }
    return { label: "退款已发起", alert: null, canSync: false };
  }
  return { label: "退款结果待核对", alert: "warning", description: message || "系统将继续核对原申请。", canSync: true };
}

export function canStartRefund(order: NightOrderRow) {
  if (!["pending-accept", "delivering", "delivered", "completed", "exception"].includes(order.status)) return false;
  if (order.afterSaleStatus === "refund-processing" || order.timeline?.some(step => step.key === "refund")) return false;
  return !order.refund || (order.refund.status === "failed" && order.refund.kind === "admin");
}
