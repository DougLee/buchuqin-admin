export const warehouseViews = {
  inventory: () => import("./inventory/pages/InventoryPage.vue"),
  "inventory-txns": () => import("./transactions/pages/InventoryTransactionPage.vue"),
  locations: () => import("./locations/pages/LocationPage.vue"),
};
