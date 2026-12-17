export const PrinterPage = () => import("./printers/pages/PrinterPage.vue");
export const WechatGroupPage = () => import("./wechat-groups/pages/WechatGroupPage.vue");

export const settingsViews = {
  printers: PrinterPage,
  "wechat-groups": WechatGroupPage,
};
