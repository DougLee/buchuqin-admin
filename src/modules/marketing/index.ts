import { defineAsyncComponent, h, type Component } from "vue";

const AdminPageShell = defineAsyncComponent(
  () => import("../../shared/ui/AdminPageShell.vue"),
);
const WheelPage = defineAsyncComponent(
  () => import("./wheel/pages/WheelPage.vue"),
);

export const HomeBannerPage = () => import("./banners/pages/HomeBannerPage.vue");
export const PayAdPage = () => import("./banners/pages/PayAdPage.vue");
export const WheelRoutePage: Component = {
  name: "WheelRoutePage",
  render: () =>
    h(
      AdminPageShell,
      {
        title: "抽奖转盘",
        eyebrow: "LUCKY WHEEL",
        description: "维护小程序抽奖活动和奖池。",
      },
      { default: () => h(WheelPage) },
    ),
};
export const CouponPage = () => import("./coupons/pages/CouponPage.vue");
export const PromotionPage = () => import("./promotions/pages/PromotionPage.vue");

export const marketingViews = {
  banners: HomeBannerPage,
  "pay-ads": PayAdPage,
  wheel: WheelRoutePage,
  coupons: CouponPage,
  promotions: PromotionPage,
};
