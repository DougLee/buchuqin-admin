import type { RouteComponent } from "vue-router";
import { catalogViews } from "./modules/catalog";
import { fulfillmentViews } from "./modules/fulfillment";
import { settingsViews } from "./modules/settings";
import { warehouseViews } from "./modules/warehouse";
import { governanceViews } from "./modules/governance";
import { marketingViews } from "./modules/marketing";
import { financeViews } from "./modules/finance";
import { organizationViews } from "./modules/organization";
// 夜宵经营（IKSW1F）：菜单三页 + 店铺详情（/night-stores/:id 由 router 随菜单注册）
import { nightViews } from "./modules/night";
import { parcelViews } from "./modules/parcel";

export type LazyView = RouteComponent | (() => Promise<RouteComponent>);

function mergeViewRegistries(...registries: Record<string, LazyView>[]) {
  const merged: Record<string, LazyView> = {};
  for (const registry of registries)
    for (const [key, view] of Object.entries(registry)) {
      if (merged[key]) throw new Error(`重复的后台页面注册：${key}`);
      merged[key] = view;
    }
  return merged;
}

const coreViews: Record<string, LazyView> = {
  dashboard: () => import("./pages/Dashboard.vue"),
  restock: () => import("./pages/RestockPage.vue"),
  purchase: () => import("./pages/PurchasePage.vue"),
  reports: () => import("./pages/DailyReportPage.vue"),
  "campus-report": () => import("./pages/CampusReportPage.vue"),
  "battle-map": () => import("./pages/BattleMapPage.vue"),
  featured: () => import("./pages/FeaturedPage.vue"),
  "campus-config": () => import("./pages/CampusConfigPage.vue"),
  // IKHZKA 售后退款工作台（Refund 统一申请主表，专用审核交互）
  "after-sales": () => import("./pages/AfterSalesPage.vue"),
  accounts: () => import("./pages/AccountsPage.vue"),
  "rbac-roles": () => import("./pages/RolesPage.vue"),
  "rbac-menus": () => import("./pages/MenusPage.vue"),
  "rbac-permissions": () => import("./pages/RbacPermissionsPage.vue"),
  "rbac-audit": () => import("./pages/RbacAuditPage.vue"),
  // 组织管理（IKKRMS）：组织 B 平台端开通一条龙（列表/微信配置/开通向导）
  organizations: () => import("./pages/OrganizationsPage.vue"),
  "behavior-analytics": () => import("./pages/BehaviorPage.vue"),
  "transfer-logs": () => import("./pages/TransferLogsPage.vue"),
  // IKRSJ0 #116/#81b：楼栋经营榜（Dashboard「完整数据 →」跳转的独立报表页，校区管理员也要看——不进 superViews）
  "building-rank": () => import("./pages/BuildingRankPage.vue"),
  // 帮助中心/更新日志（道哥 2026-09-22）：内置只读页
  help: () => import("./pages/HelpCenterPage.vue"),
  changelog: () => import("./pages/ChangelogPage.vue"),
};
export const views = mergeViewRegistries(coreViews, catalogViews, fulfillmentViews, settingsViews, warehouseViews, governanceViews, marketingViews, financeViews, organizationViews, nightViews, parcelViews);
// behavior-analytics：IKRGLV 道哥定稿仅超管可见——非超管前端即拦（双保险，
// 后端另有 ctx.super 强制）
export const superViews = new Set(["rbac-roles", "rbac-menus", "rbac-permissions", "behavior-analytics", "transfer-logs"]);
