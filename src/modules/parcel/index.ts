import { defineAsyncComponent, h, type Component } from "vue";

const ParcelConsole = defineAsyncComponent(() => import("./ParcelConsole.vue"));
const makeView = (section: "orders" | "config" | "coupons" | "finance"): Component => ({
  name: `ParcelPage_${section}`,
  render: () => h(ParcelConsole, { section }),
});

export const parcelViews: Record<string, Component> = {
  "parcel/Console": ParcelConsole,
  "parcel-orders": makeView("orders"),
  "parcel-settings": makeView("config"),
  "parcel-coupons": makeView("coupons"),
  "parcel-finance": makeView("finance"),
};
