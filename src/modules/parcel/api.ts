import { request } from "../../api";
import { hasPerm } from "../../session";

export const sizes = ["small", "medium", "large"] as const;
export const modes = ["downstairs", "room"] as const;
export const parties = ["runner", "station", "campus", "platform"] as const;
export type Size = (typeof sizes)[number];
export type Mode = (typeof modes)[number];
export type Party = (typeof parties)[number];

export const sizeName: Record<Size, string> = { small: "小件", medium: "中件", large: "大件" };
export const modeName: Record<Mode, string> = { downstairs: "送到楼下", room: "送到寝室" };
export const partyName: Record<Party, string> = { runner: "跑腿员", station: "驿站", campus: "校方运营", platform: "平台" };
export const statusName: Record<string, string> = {
  pending_payment: "待支付",
  waiting: "待接单",
  accepted: "待取件",
  delivering: "配送中",
  delivered: "待确认收货",
  completed: "已完成",
  closed: "已关闭",
};

export interface PickupField {
  key: string;
  label: string;
  required: boolean;
}
export interface Station {
  id: string;
  name: string;
  payee?: string;
  enabled: boolean;
  needName?: boolean;
  needPhone?: boolean;
  fields?: PickupField[];
}
export interface DedicatedRunner {
  userId?: string;
  phone?: string;
  name?: string;
  gender?: "male" | "female" | "";
  enabled?: boolean;
  buildingIds?: string[];
}
export interface Settings {
  open?: boolean;
  acceptMinutes?: number;
  pickupMinutes?: number;
  buyerInterventionMinutes?: number;
  autoAssignMinutes?: number;
  urgentFee?: number;
  dedicatedRunners?: DedicatedRunner[];
  limit?: number;
  stations: Station[];
  prices: Partial<Record<Size, Partial<Record<Mode, number>>>>;
}
export interface Split {
  kind: "fixed" | "bps";
  value?: number;
}
export interface Platform {
  enabled: boolean;
  campusCouponBps?: number;
  platformCouponBps?: number;
  defaultSplit?: Partial<Record<Party, Split>>;
  splits?: Record<string, Partial<Record<Size, Partial<Record<Mode, Partial<Record<Party, Split>>>>>>>;
}
export interface Config {
  campusId: string;
  settings: Settings;
  platform: Platform;
  buildings: { id: string; name: string; gender?: string }[];
  platformEditable: boolean;
}
export interface DedicatedRunnerOption {
  userId: string;
  name: string;
  phone: string;
  gender?: "" | "male" | "female";
  buildingIds: string[];
  activeCount: number;
  maxLimit: number;
}
export interface Page<T> {
  list: T[];
  total: number;
  dedicatedRunners?: DedicatedRunnerOption[];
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
  issueStatus?: string;
  issueReason?: string;
  issueAt?: string;
  stationName?: string;
  buildingName?: string;
  floor?: string;
  room?: string;
  point?: string;
  stationId: string;
  buildingId: string;
  contactName?: string;
  contactPhone?: string;
  pickupCode?: string;
  pickupFields?: Array<{ key: string; label: string; value: string }>;
  packages?: Array<{ code: string; size: Size; fee: number }>;
  packageCount?: number;
  pickupPhotos?: Array<{ kind: string; photoId: string; packageIndex?: number; label?: string }>;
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
  pickedAt?: string;
  acceptedAt?: string;
  pickupBy?: string;
  deliveredAt?: string;
  pickupPhoto?: string;
  deliveryPhoto?: string;
  pickupScreenshot?: string;
  pickupScreenshots?: string[];
  remark?: string;
  downgradedFromRoom?: boolean;
  surcharge?: { status?: string; amount?: number; reason?: string } | null;
  events?: Event[];
  trades?: { id: string; kind: string; amount: number; status: string; transactionId?: string | null; createdAt?: string }[];
  refunds?: { id: string; tradeId: string; amount: number; status: string; gatewayStatus?: string | null }[];
  postings?: { id: string; role: Party; payee: string; payeeName?: string; amount: number; reason: string; billId?: string }[];
  photos?: { id: string; stage: string }[];
  dedicatedRunners?: DedicatedRunnerOption[];
  finance?: { review?: string; requestedRefund: number; campusCost: number; platformCost: number } | null;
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
  used?: number;
  active?: boolean;
}
export interface ParcelCouponRecord {
  id: string;
  couponId: string;
  couponName: string;
  amount: number;
  minSpend: number;
  userId: string;
  userNickname: string;
  userPhone: string;
  status: string;
  claimedAt: string;
  orderNo: string | null;
  usedAt: string | null;
}
export interface Bill {
  id: string;
  payee: string;
  payeeName?: string;
  role: Party;
  amount: number;
  status: string;
  reference?: string;
  period: string;
  payable: number;
  transferAmount?: number | null;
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
  couponCount?: number;
  couponDiscount?: number;
  campusCost: number;
  platformCost: number;
  originalDiscount: number;
  net: Record<Party, number>;
  asOf: string;
}

export const canParcel = (method: string, path: string) => hasPerm(`${method} /admin/parcel/${path}`);

export function parcel<T>(campusId: string, path: string, params: Record<string, string | number> = {}, method = "GET", body?: object) {
  if (!campusId) throw new Error("请先选择校区");
  const qs = new URLSearchParams({ campus: campusId });
  for (const [k, v] of Object.entries(params)) if (v !== "") qs.set(k, String(v));
  return request<T>(`/admin/parcel/${path}?${qs}`, { method, body: body ? JSON.stringify(body) : undefined });
}

export const messageOf = (reason: unknown) => (reason instanceof Error ? reason.message : "请求失败，请重试");
