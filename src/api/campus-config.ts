import { request } from "./client";
import type { CampusConfigBundle } from "../types";

export const campusConfigApi = {
  /** 配送费/起送门槛配置（IK9SO6）：金额整数分，校园维度即时生效。
   *  打烊停单（IKGI1C）：closeStart/closeEnd 为 "HH:mm"（start > end = 跨天窗，
   *  两值相同 = 不打烊），manualClosed = 手动闭店（与时间窗叠加）。 */
  updateDeliveryConfig: (data: {
    deliveryFeeInstant: number;
    deliveryFeeScheduled: number;
    deliveryThreshold: number;
    closeStart?: string;
    closeEnd?: string;
    manualClosed?: boolean;
    /** IKHMKR：无楼长提示（校区自定义，空=回落默认） */
    noManagerTip?: string;
    /** IKM55A：订单自动出库（校区级，开启后 paid 单 N 秒 Cron 出库） */
    autoOutboundEnabled?: boolean;
    autoOutboundDelaySeconds?: number;
    /** IKRSIZ #108：楼长销售额展示开关（关=配送端工作台不下发销售额） */
    managerSalesVisible?: boolean;
    /** IKRSJ2：小票库位打印开关（关=小票全联不打库位行） */
    receiptShowLocation?: boolean;
    /** 小票二维码打印开关（关=不打票尾二维码及文案行） */
    receiptShowQrcode?: boolean;
    /** #110/#91：到店前退款是否退配送费（默认 false=不退） */
    refundDeliveryFeeBeforeArrive?: boolean;
    /** #88/#89：企微在线客服链接（空=小程序用旧客服弹层） */
    serviceKfUrl?: string;
    /** IKRSIY #195：企微企业 ID（拉起在线客服必填） */
    serviceKfCorpId?: string;
    /** #88/#89：用户可见配送员联系方式（骑手/楼长姓名电话+一键拨打） */
    showDeliveryContacts?: boolean;
    /** 楼长提成方式（per-order=按单固定；rate=按销售额比例） */
    managerCommissionMode?: "per-order" | "rate";
    /** 楼长提成比例（万分比，500=5%） */
    managerCommissionRate?: number;
  }) =>
    request<{
      deliveryFeeInstant: number;
      deliveryFeeScheduled: number;
      deliveryThreshold: number;
      closeStart?: string;
      closeEnd?: string;
      manualClosed?: boolean;
      autoOutboundEnabled?: boolean;
      autoOutboundDelaySeconds?: number;
    }>("/admin/delivery-config", {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  /* ---------- IKHM1O/IKHM1P 校区配置聚合页 ---------- */
  campusConfig: (campus?: string) =>
    request<CampusConfigBundle>(
      `/admin/campus-config${campus ? `?campus=${encodeURIComponent(campus)}` : ""}`,
    ),
  createSlot: (data: { campusId: string; label: string; capacity?: number }) =>
    request("/admin/delivery-slots", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateSlot: (
    id: string,
    data: { label?: string; capacity?: number; available?: boolean },
  ) =>
    request(`/admin/delivery-slots/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteSlot: (id: string) =>
    request(`/admin/delivery-slots/${id}`, { method: "DELETE" }),
  createNotice: (data: {
    businessType?: "day" | "night";
    campusId: string;
    content: string;
    startsAt: string;
    endsAt: string;
  }) =>
    request("/admin/notices", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  updateNotice: (
    id: string,
    data: {
      content?: string;
      startsAt?: string;
      endsAt?: string;
      status?: "active" | "disabled";
    },
  ) =>
    request(`/admin/notices/${id}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),
  deleteNotice: (id: string) =>
    request(`/admin/notices/${id}`, { method: "DELETE" }),
};
