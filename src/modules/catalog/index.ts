export const catalogViews = {
  categories: () => import("./categories/pages/CategoryPage.vue"),
  "platform-products": () => import("./products/pages/PlatformProductsPage.vue"),
  "org-products": () => import("./products/pages/OrgProductsPage.vue"),
  "official-products": () => import("./products/pages/OfficialProductsPage.vue"),
  products: () => import("./products/pages/CampusProductsPage.vue"),
};
