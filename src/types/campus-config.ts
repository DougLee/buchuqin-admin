/**
 * IKHM1O/IKHM1P 校区配置聚合页类型。
 */
import type { NightAccess } from "../session";

export interface CampusConfigCampus {
  id: string;
  name: string;
  shortName: string;
  warehouseName: string;
  address?: string | null;
  status: string;
  type: string;
  deliveryFeeInstant: number;
  deliveryFeeScheduled: number;
  deliveryThreshold: number;
  closeStart: string;
  closeEnd: string;
  manualClosed: boolean;
  buildingManagerBaseSalary: number;
  /** #110/#91：到店前退款是否退配送费（默认 false=不退），售后审核预选用 */
  refundDeliveryFeeBeforeArrive?: boolean;
}

export interface DeliverySlotRow {
  id: string;
  campusId: string;
  label: string;
  available: boolean;
  capacity: number;
}

export interface NoticeRow {
  businessType?: "day" | "night";
  id: string;
  campusId: string;
  content: string;
  startsAt: string;
  endsAt: string;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export interface CampusConfigBundle {
  nightAccess: NightAccess;
  campus: CampusConfigCampus;
  slots: DeliverySlotRow[];
  notices: NoticeRow[];
}
