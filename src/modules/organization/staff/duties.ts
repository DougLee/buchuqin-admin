import type { ManagerDuty, Staff } from "../../../types";

export const DUTY_LABELS: Record<ManagerDuty, string> = {
  day: "仅白天店",
  night: "仅夜店",
  both: "白天店和夜店",
};

export function managerDuty(staff: Staff): ManagerDuty {
  if (staff.dayDuty === false) return "night";
  return staff.nightStores?.length ? "both" : "day";
}

export function canAssignNightStore(staff: Staff, buildingId: string, storeId?: string) {
  return staff.role === "building-manager" && !!buildingId &&
    (staff.dayDuty === false || staff.buildingId === buildingId) &&
    !staff.nightStores?.some(store => store.id !== storeId);
}
