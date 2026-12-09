import { request } from "../../api";
import { hasPerm } from "../../session";

export const sizes = ["small", "medium", "large"] as const;
export const modes = ["downstairs", "room"] as const;
export const parties = ["runner", "station", "campus", "platform"] as const;
export type Size = (typeof sizes)[number];
export type Mode = (typeof modes)[number];
export type Party = (typeof parties)[number];
export const sizeName: Record<Size, string> = {
  small: "小件",
  medium: "中件",
  large: "大件",
};
export const modeName: Record<Mode, string> = {
  downstairs: "送到楼下",
  room: "送到寝室",
};
export const partyName: Record<Party, string> = {
  runner: "跑腿员",
  station: "驿站",
  campus: "校方运营",
  platform: "平台",
};
export const statusName: Record<string, string> = {
  pending_payment: "待支付",
  waiting: "待接单",
  accepted: "待取件",
  delivering: "配送中",
  delivered: "待确认收货",
  completed: "已完成",
  closed: "已关闭",
};
export interface Station {
  id: string;
  name: string;
  payee?: string;
  enabled: boolean;
  openAt?: string;
  cutoffAt?: string;
  closeAt?: string;
  needName?: boolean;
  needPhone?: boolean;
}
export interface BuildingRule {
  id: string;
  downstairs: boolean;
  room: boolean;
  point?: string;
  freeAccess?: boolean;
  requirement?: string;
}
export interface Settings {
  open?: boolean;
  openAt?: string;
  closeAt?: string;
  pickupMinutes?: number;
  limit?: number;
  tips?: number[];
  responseMinutes?: number;
  planMinutes?: number;
  handoffMinutes?: number;
  primaryContact?: string;
  backupContact?: string;
  stations: Station[];
  buildings: BuildingRule[];
  prices: Partial<Record<Size, Partial<Record<Mode, number>>>>;
}
export interface Split {
  kind: "fixed" | "bps";
  value?: number;
}
export type SplitRules = Record<
  string,
  Partial<Record<Size, Partial<Record<Mode, Partial<Record<Party, Split>>>>>>
>;
export interface Platform {
  enabled: boolean;
  campusCouponBps?: number;
  platformCouponBps?: number;
  defaultSplit?: Partial<Record<Party, Split>>;
  splits: SplitRules;
}
export interface Config {
  campusId: string;
  settings: Settings;
  platform: Platform;
  buildings: { id: string; name: string }[];
  platformEditable: boolean;
}
export interface Page<T> {
  list: T[];
  total: number;
}
export interface Event {
  id?: string;
  kind: string;
  note?: string;
  actorId?: string;
  actorName?: string;
  createdAt: string;
}
export interface ParcelOrder {
  id: string;
  orderNo?: string;
  status: string;
  buyerId: string;
  buyerName?: string | null;
  runnerId?: string;
  runnerName?: string | null;
  custodianId?: string;
  custodianName?: string | null;
  handoffTo?: string;
  handoffToName?: string | null;
  issueStatus?: string;
  pendingAction?: string;
  issueReason?: string;
  issueAt?: string;
  issueRespondedAt?: string;
  issuePlanAt?: string;
  needsHandoffAt?: string;
  stationName?: string;
  buildingName?: string;
  floor?: string;
  room?: string;
  point?: string;
  requirement?: string;
  stationId: string;
  buildingId: string;
  contactName?: string;
  contactPhone?: string;
  pickupCode?: string;
  receiptCode?: string;
  pickupName?: string;
  pickupPhone?: string;
  mode: Mode;
  size: Size;
  fee: number;
  discount: number;
  tip: number;
  reward: number;
  createdAt: string;
  effectiveAt?: string;
  pickedAt?: string;
  acceptedAt?: string;
  pickupBy?: string;
  deliveredAt?: string;
  snapshot?: Record<string, unknown>;
  pickupPhoto?: string;
  deliveryPhoto?: string;
  events?: Event[];
  trades?: {
    id: string;
    kind: string;
    amount: number;
    status: string;
    transactionId?: string | null;
    createdAt?: string;
  }[];
  finance?: {
    review?: string;
    pendingAllocation?: number | null;
    pendingRefundPayer?: Party | null;
    pendingRefundGoodwill?: boolean | null;
    pendingIndependentIssue?: boolean;
    requestedRefund: number;
    frozenUntil?: string;
    campusCost: number;
    platformCost: number;
  } | null;
}
export interface Runner {
  id: string;
  nickname: string;
}
export interface Coupon {
  id: string;
  name: string;
  amount: number;
  minSpend: number;
  stock: number;
  perUser: number;
  startsAt: string;
  endsAt: string;
  public: boolean;
  issued?: number;
  active?: boolean;
}
export interface Bill {
  id: string;
  payee: string;
  role: Party;
  amount: number;
  status: string;
  reference?: string;
  period: string;
  payable: number;
  issuedPayable?: number | null;
  transferAmount?: number | null;
  transferAttemptId?: string | null;
  transferRecordedAt?: string | null;
  differenceBillId?: string | null;
  differenceSources?: { id: string; period: string; amount: number }[];
  carryIn: number;
  carryOut: number;
  advanceAdded?: number;
  advanceRecovered?: number;
  outstandingAdvance?: number;
  paidAt?: string;
}
export interface Stats {
  effective: number;
  accepted: number;
  completed: number;
  issues: number;
  refunded: number;
  refundAmount: number;
  avgMinutes: number | null;
  inProgress: number;
  zeroOrders: number;
  campusCost: number;
  platformCost: number;
  originalDiscount: number;
  net: Record<Party, number>;
  asOf: string;
}

export function canParcel(method: string, path: string) {
  return hasPerm(method + " /admin/parcel/" + path);
}
export function parcel<T>(
  campusId: string,
  path: string,
  params: Record<string, string | number> = {},
  method = "GET",
  body?: object,
) {
  if (!campusId) throw new Error("请先选择校区");
  const qs = new URLSearchParams({ campus: campusId });
  for (const [key, value] of Object.entries(params))
    if (value !== "") qs.set(key, String(value));
  return request<T>("/admin/parcel/" + path + "?" + qs, {
    method,
    body: body ? JSON.stringify(body) : undefined,
  });
}
export async function uploadHandoffPhoto(
  campus: string,
  id: string,
  file: File,
) {
  if (!campus || !id) throw new Error("订单缺少校区或标识");
  if (!file.size || file.size > 8 * 1024 * 1024)
    throw new Error("请选择不超过 8 MB 的图片");
  const form = new FormData();
  form.append("file", file);
  const path =
    "/admin/parcel/orders/" +
    encodeURIComponent(id) +
    "/photos?campus=" +
    encodeURIComponent(campus);
  return request<{ id: string }>(path, { method: "POST", body: form });
}
export function messageOf(reason: unknown) {
  return reason instanceof Error ? reason.message : "请求失败，请重试";
}
