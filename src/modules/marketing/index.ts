export const HomeBannerPage = () => import("./banners/pages/HomeBannerPage.vue");
export const PayAdPage = () => import("./banners/pages/PayAdPage.vue");
export const WheelRoutePage = () => import("./wheel/pages/WheelRoutePage.vue");
export const CouponPage = () => import("./coupons/pages/CouponPage.vue");
export const PromotionPage = () => import("./promotions/pages/PromotionPage.vue");

export const marketingViews = {
  banners: HomeBannerPage,
  "pay-ads": PayAdPage,
  wheel: WheelRoutePage,
  coupons: CouponPage,
  promotions: PromotionPage,
};
