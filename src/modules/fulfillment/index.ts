export const fulfillmentViews = {
  orders: () => import("./orders/pages/OrderListPage.vue"),
  "warehouse-orders": () => import("./picking/pages/PickingPage.vue"),
};
