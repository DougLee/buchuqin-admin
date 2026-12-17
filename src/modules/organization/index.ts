export const organizationViews = {
  users: () => import("./users/pages/UserPage.vue"),
  buildings: () => import("./buildings/pages/BuildingPage.vue"),
  campuses: () => import("./campuses/pages/CampusPage.vue"),
  staff: () => import("./staff/pages/StaffPage.vue"),
  recruit: () => import("./recruit/pages/RecruitPage.vue"),
  dispatch: () => import("./dispatch/pages/DispatchPage.vue"),
};
