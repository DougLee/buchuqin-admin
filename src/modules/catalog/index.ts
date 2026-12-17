import { defineAsyncComponent, h, type Component } from "vue";

const ProductManagementPage = defineAsyncComponent(
  () => import("./products/pages/ProductManagementPage.vue"),
);
const CatalogResourcePage = defineAsyncComponent(
  () => import("./products/pages/CatalogResourcePage.vue"),
);

const makeProductView = (mode: "campus" | "official"): Component => ({
  name: `ProductsPage_${mode}`,
  render: () => h(ProductManagementPage, { mode }),
});

const makeCatalogView = (mode: "platform" | "org"): Component => ({
  name: `CatalogResourcePage_${mode}`,
  render: () => h(CatalogResourcePage, { mode }),
});

export const catalogViews = {
  categories: () => import("./categories/pages/CategoryPage.vue"),
  "platform-products": makeCatalogView("platform"),
  "org-products": makeCatalogView("org"),
  "official-products": makeProductView("official"),
  products: makeProductView("campus"),
};
