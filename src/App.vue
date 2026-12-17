<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { RouterView, useRoute, useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import zhCn from "element-plus/es/locale/lang/zh-cn";
import { superViews } from "./view-catalog";
import AppIcon from "./components/AppIcon.vue";
import { api, clearToken } from "./api";
import {
  authorizationEpoch,
  accountOrganizationId,
  accountOrgLevel,
  activeCampus,
  applySession,
  isSuper,
  canSee,
  clearSession,
  loadRbac,
  menuTree,
  roleLabel,
  sessionUser,
} from "./session";
import { isUnread as changelogUnread } from "./changelog";
watch(activeCampus, () => { if (sessionUser.value) void loadRbac(); });
const route = useRoute(),
  router = useRouter(),
  collapsed = ref(false),
  mobileMenuOpen = ref(false),
  mobileViewport = ref(false),
  mobileNav = ref<HTMLElement>(),
  navButton = ref<HTMLButtonElement>(),
  globalKeyword = ref("");
function toggleNavigation() {
  if (mobileViewport.value) {
    mobileMenuOpen.value = !mobileMenuOpen.value;
    if (mobileMenuOpen.value)
      void nextTick(() => mobileNav.value?.querySelector<HTMLElement>("a, button")?.focus());
    return;
  }
  collapsed.value = !collapsed.value;
}
/* 更新日志红点：有未读发版即亮；进入日志页（onMounted 标已读后）刷新——
   flush post 保证在页面组件 mounted 之后执行 */
const clUnread = ref(changelogUnread());
watch(
  () => route.path,
  () => {
    clUnread.value = changelogUnread();
  },
  { flush: "post" },
);
function search() {
  const value = globalKeyword.value.trim();
  if (!value) return;
  const path = /^(SKU|p\d|\d{8,14})/i.test(value)
    ? "/products"
    : /^BCQ|order/i.test(value)
      ? "/orders"
      : "/staff";
  router.push({ path, query: { q: value } });
}
function logout() {
  userMenuOpen.value = false;
  clearSession();
  clearToken();
  router.push("/login");
}
/* 自助改密（IK9KWO）：任意后台角色可用 */
/* 右上角用户菜单：改密/登出入口 */
const userMenuOpen = ref(false);
/* 点空白关闭：header 的 backdrop-filter 会把 fixed 遮罩困在顶栏盒子里，
   所以用 document 级监听代替遮罩层；Esc 也可关 */
function onDocClick(event: MouseEvent) {
  if (!userMenuOpen.value) return;
  const target = event.target as HTMLElement | null;
  if (!target?.closest?.(".user-menu-wrap")) userMenuOpen.value = false;
}
function onDocKeydown(event: KeyboardEvent) {
  if (event.key === "Escape" && mobileMenuOpen.value) {
    mobileMenuOpen.value = false;
    navButton.value?.focus();
  }
  if (event.key === "Escape") userMenuOpen.value = false;
}
let viewportCleanup: (() => void) | undefined;
onMounted(() => {
  const query = window.matchMedia("(max-width: 760px)");
  const syncViewport = () => { mobileViewport.value = query.matches; };
  syncViewport();
  query.addEventListener("change", syncViewport);
  viewportCleanup = () => query.removeEventListener("change", syncViewport);
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onDocKeydown);
});
onBeforeUnmount(() => {
  viewportCleanup?.();
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onDocKeydown);
});
const pwdOpen = ref(false),
  oldPassword = ref(""),
  newPassword = ref(""),
  pwdError = ref(""),
  pwdSaving = ref(false),
  pwdShow = ref(false);
async function submitPassword() {
  pwdError.value = "";
  if (newPassword.value.length < 8) {
    pwdError.value = "新密码至少 8 位";
    return;
  }
  pwdSaving.value = true;
  try {
    await api.changePassword(oldPassword.value, newPassword.value);
    pwdOpen.value = false;
    oldPassword.value = newPassword.value = "";
    logout();
  } catch (error) {
    pwdError.value = error instanceof Error ? error.message : "修改失败";
  } finally {
    pwdSaving.value = false;
  }
}
/* 登录页不走后台外壳：无侧边栏/顶栏，只渲染登录卡片（RouterView 即 Login） */
const isLogin = computed(() => route.path === "/login");
/* RBAC 蛋词体系（2026-09-19）：侧栏完全由 permmenu.menus 菜单树渲染——
 * 目录（type=0，parentId=code 组树）为分组，菜单（type=1）为条目；
 * 树本身就是授权结果（后端只回可见行），不再逐项 canSee 过滤；
 * 名称/图标/排序均以数据库菜单行为准，改菜单不用发前端版。 */
interface SidebarItem {
  path: string;
  code: string;
  name: string;
  icon: string;
}
interface SidebarGroup {
  label: string;
  items: SidebarItem[];
}
const visibleGroups = computed<SidebarGroup[]>(() => {
  const rows = [...menuTree.value].sort((a,b) => (a.orderNum ?? 0) - (b.orderNum ?? 0));
  const byCode = new Map(rows.map(m => [m.code, m]));
  const grouped = new Map<string, { label: string; items: SidebarItem[]; order: number[] }>();
  for (const m of rows) {
    if (m.type !== 1 || m.authorized === false || m.isShow === false) continue;
    if (superViews.has(m.viewPath || m.code) && !isSuper.value) continue;
    const labels: string[] = [];
    const ancestors: string[] = [];
    const order = [m.orderNum ?? 0];
    let parent = m.parentId;
    const seen = new Set<string>();
    let hidden = false;
    while (parent && !seen.has(parent)) {
      seen.add(parent); const ancestor = byCode.get(parent); if (!ancestor) break;
      if (ancestor.isShow === false) hidden = true;
      labels.unshift(ancestor.name); ancestors.unshift(ancestor.code);
      order.unshift(ancestor.orderNum ?? 0); parent = ancestor.parentId;
    }
    if (hidden) continue;
    const group = ancestors.join('/') || '__root';
    if (!grouped.has(group)) grouped.set(group, { label: labels.join(' / ') || '工作台', items: [], order });
    grouped.get(group)!.items.push({ path: m.path, code: m.code, name: m.name, icon: m.icon || m.code });
  }
  const groups = [...grouped.values()].sort((a, b) => {
    for (let i = 0; i < Math.max(a.order.length, b.order.length); i++) {
      const diff = (a.order[i] ?? 0) - (b.order[i] ?? 0);
      if (diff) return diff;
    }
    return a.label.localeCompare(b.label);
  });
  return groups;
});
/* 分组开关（IK9RTU 手风琴 → IKAJT1 默认全展开）：各组独立开关，
   默认全部展开便于查找；功能再多也不用逐组翻 */
function groupLabelOf(path: string): string | null {
  const hit = visibleGroups.value.find((group) =>
    group.items.some((item) => item.path === path),
  );
  return hit?.label ?? null;
}
const expandedGroups = ref<string[]>(visibleGroups.value.map((g) => g.label));
/* IKCJ3L：分组默认全部展开——登录前 role 未定时 visibleGroups 尚不全，
   登录后新增分组自动补齐展开（只加不删，保留用户手动折叠的选择） */
watch(
  visibleGroups,
  (groups) => {
    for (const group of groups)
      if (!expandedGroups.value.includes(group.label))
        expandedGroups.value = [...expandedGroups.value, group.label];
  },
  { immediate: true },
);
function toggleGroup(label: string) {
  expandedGroups.value = expandedGroups.value.includes(label)
    ? expandedGroups.value.filter((l) => l !== label)
    : [...expandedGroups.value, label];
}
/* 全局搜索/顶栏入口等跨组跳转后，目标分组自动展开（导航点击场景天然保持） */
watch(
  () => route.path,
  (path) => {
    mobileMenuOpen.value = false;
    const label = groupLabelOf(path);
    if (label && !expandedGroups.value.includes(label))
      expandedGroups.value = [...expandedGroups.value, label];
  },
);
/* ---------- 顶栏校区上下文：账号数据范围决定可选项，角色不参与数据放大 ---------- */
type HeaderCampus = {
  id: string;
  name: string;
  shortName: string;
  organizationId?: string | null;
  current: boolean;
};
const campusChoices = ref<HeaderCampus[]>([]);
const organizationChoices = ref<{ id: string; name: string; shortName?: string }[]>([]);
const selectedOrganizationId = ref("");
const campusSwitching = ref(false);
const showCampusSwitcher = computed(
  () => accountOrgLevel.value === "platform" || accountOrgLevel.value === "org",
);
const headerCampusChoices = computed(() =>
  accountOrgLevel.value === "platform"
    ? campusChoices.value.filter((campus) => campus.organizationId === selectedOrganizationId.value)
    : campusChoices.value,
);
const currentCampusId = computed(() => sessionUser.value?.campusId ?? "");
async function loadCampusChoices() {
  if (!showCampusSwitcher.value || !localStorage.getItem("adminToken")) {
    campusChoices.value = [];
    organizationChoices.value = [];
    selectedOrganizationId.value = "";
    return;
  }
  try {
    campusChoices.value = await api.adminCampuses("filter");
    if (accountOrgLevel.value === "org") {
      selectedOrganizationId.value = accountOrganizationId.value ?? "";
      activeCampus.value = campusChoices.value.some((campus) => campus.id === currentCampusId.value)
        ? currentCampusId.value
        : "";
      return;
    }
    try {
      organizationChoices.value = await api.organizations();
    } catch {
      // 没有组织管理菜单时仍允许切换；组织 ID 是服务端数据范围返回值。
      organizationChoices.value = [...new Set(campusChoices.value.flatMap((campus) =>
        campus.organizationId ? [campus.organizationId] : [],
      ))].map((id) => ({ id, name: id }));
    }
    const current = campusChoices.value.find((campus) => campus.id === currentCampusId.value);
    selectedOrganizationId.value = current?.organizationId ?? "";
    activeCampus.value = current?.id ?? "";
  } catch {
    campusChoices.value = [];
    activeCampus.value = "";
  }
}
watch(
  [() => sessionUser.value?.id, accountOrgLevel, accountOrganizationId],
  ([accountId]) => { if (accountId) void loadCampusChoices(); },
  { immediate: true },
);
function selectHeaderOrganization(organizationId: string) {
  selectedOrganizationId.value = organizationId;
  const current = campusChoices.value.find((campus) => campus.id === currentCampusId.value);
  activeCampus.value = current?.organizationId === organizationId ? current.id : "";
}
async function switchCampus(campusId: string) {
  if (!campusId || campusId === currentCampusId.value || campusSwitching.value) return;
  campusSwitching.value = true;
  try {
    const result = await api.switchAdminCampus(campusId);
    applySession(result.user);
    await loadRbac();
    window.location.reload();
  } catch (error) {
    campusSwitching.value = false;
    ElMessage.error(error instanceof Error ? error.message : "校区切换失败");
  }
}
/* ---------- IKHFWV 新订单与退款提醒：30s 轮询水位线----------
   受众=canSee('orders')（顶栏铃铛可关，偏好记 localStorage）；
   形态=右下浮窗（新订单绿卡 / 退款红卡并按业务分源）+ WebAudio 区分音色 +
   中文语音播报 + 标签栏闪烁 + 后台桌面通知。首次取基线，仅增量弹。 */
const notifyOn = ref(localStorage.getItem("newOrderNotify") !== "off");
function toggleNotify() {
  notifyOn.value = !notifyOn.value;
  localStorage.setItem("newOrderNotify", notifyOn.value ? "on" : "off");
  if (notifyOn.value && "Notification" in window && Notification.permission === "default")
    void Notification.requestPermission();
}
type NotifyKind = "order" | "refund";
interface NotifyCard {
  key: string;
  kind: NotifyKind;
  title: string;
  id: string;
  no: string;
  amount: number;
  extra: number;
  path: string;
}
const notifyCards = ref<NotifyCard[]>([]);
let orderWatermark: number | null = null;
type RefundChannel = "day" | "nightAfterSale" | "night" | "parcel";
let refundWatermarks: Record<RefundChannel, { count: number; latestId: string | null }> | null = null;
let audioCtx: AudioContext | null = null;
function playTone(notes: Array<{ delay: number; freq: number; duration: number }>) {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const t0 = audioCtx.currentTime;
    for (const n of notes) {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = n.freq;
      g.gain.setValueAtTime(0.001, t0 + n.delay);
      g.gain.exponentialRampToValueAtTime(0.22, t0 + n.delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + n.delay + n.duration);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + n.delay);
      o.stop(t0 + n.delay + n.duration + 0.02);
    }
  } catch {
    /* 无声环境（未交互/被策略拦）忽略——浮窗仍有效 */
  }
}
function dingTwice() {
  playTone([
    { delay: 0, freq: 1244, duration: 0.3 },
    { delay: 0.35, freq: 1244, duration: 0.3 },
  ]);
}
/** 退款专用双音（高→低提醒音，与新订单叮叮声听感区分） */
function dingRefund() {
  playTone([
    { delay: 0, freq: 988, duration: 0.24 },
    { delay: 0.28, freq: 740, duration: 0.32 },
  ]);
}
/** IKHFWV 二轮（道哥）：提示音后语音播报——浏览器本地 TTS（zh-CN），无音频资产 */
function speakAlert(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 1;
    speechSynthesis.speak(u);
  } catch {
    /* 无 TTS 环境忽略 */
  }
}
/** IKHFWV 三轮：浏览器 autoplay 策略——页面刷新后需一次用户交互才允许出声。
 *  任意首次点击/按键即解锁（resume AudioContext + TTS warm）；运营点过菜单即常响。
 *  无声兜底：有未关浮窗时标题栏交替提示，后台标签也醒目。 */
let audioUnlocked = false;
function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") void audioCtx.resume();
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    speechSynthesis.speak(u);
  } catch {
    /* 无声环境忽略 */
  }
}
window.addEventListener("pointerdown", unlockAudio, { once: true });
window.addEventListener("keydown", unlockAudio, { once: true });
let titleBlinkTimer: number | undefined;
watch(
  () => notifyCards.value.map((c) => c.kind).join(","),
  () => {
    const base = "不出寝食社管理后台";
    if (titleBlinkTimer) {
      clearInterval(titleBlinkTimer);
      titleBlinkTimer = undefined;
    }
    const orderCount = notifyCards.value.filter((c) => c.kind === "order").length;
    const refundCount = notifyCards.value.filter((c) => c.kind === "refund").length;
    if (orderCount > 0 || refundCount > 0) {
      const badge =
        orderCount > 0 && refundCount > 0
          ? `🔔 新订单 ×${orderCount} · 退款 ×${refundCount}`
          : refundCount > 0
            ? `🔔 退款提醒 ×${refundCount}`
            : `🔔 新订单 ×${orderCount}`;
      let on = false;
      titleBlinkTimer = window.setInterval(() => {
        on = !on;
        document.title = on ? badge : base;
      }, 900);
    } else document.title = base;
  },
);
const REFUND_SOURCES: Array<{
  key: RefundChannel;
  title: string;
  desktopTitle: string;
  path: string;
  perm: string;
  activeSnapshot?: boolean;
}> = [
  { key: "day", title: "💸 白天售后退款", desktopTitle: "白天售后退款", path: "/after-sales", perm: "after-sales" },
  { key: "nightAfterSale", title: "💸 夜宵售后申请", desktopTitle: "夜宵售后申请", path: "/night-orders", perm: "night-orders", activeSnapshot: true },
  { key: "night", title: "💸 夜宵退款", desktopTitle: "夜宵退款", path: "/night-orders", perm: "night-orders" },
  { key: "parcel", title: "💸 跑腿退款", desktopTitle: "跑腿退款", path: "/parcel-orders", perm: "parcel-orders" },
];
function pushDesktopNotification(title: string, body: string, path: string) {
  if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
  const n = new Notification(title, { body });
  n.onclick = () => {
    window.focus();
    void router.push(path);
    n.close();
  };
}
const ORDER_POLL_INTERVAL_MS = 30_000;
const PERMISSION_POLL_INTERVAL_MS = 60_000;
const FOREGROUND_REFRESH_COOLDOWN_MS = 10_000;
let lastOrderPollAt = 0;
let lastPermissionRefreshAt = 0;

async function pollNewOrders(force = false) {
  if (document.hidden) return;
  if (!notifyOn.value || !canSee("orders") || !localStorage.getItem("adminToken"))
    return;
  const now = Date.now();
  if (!force && now - lastOrderPollAt < FOREGROUND_REFRESH_COOLDOWN_MS) return;
  lastOrderPollAt = now;
  try {
    const d = await api.newOrderWatch();
    if (orderWatermark === null) {
      orderWatermark = d.todayPaid; // 首次=基线，存量不弹
      if (d.refunds) {
        refundWatermarks = {
          day: { count: d.refunds.day.count, latestId: d.refunds.day.latest?.id ?? null },
          nightAfterSale: { count: d.refunds.nightAfterSale.count, latestId: d.refunds.nightAfterSale.latest?.id ?? null },
          night: { count: d.refunds.night.count, latestId: d.refunds.night.latest?.id ?? null },
          parcel: { count: d.refunds.parcel.count, latestId: d.refunds.parcel.latest?.id ?? null },
        };
      }
      return;
    }
    let hasNewOrder = false;
    let hasNewRefund = false;
    if (d.todayPaid > orderWatermark && d.latest) {
      const extra = d.todayPaid - orderWatermark;
      const no = d.latest.orderNo.slice(-8);
      notifyCards.value.push({
        key: `order-${d.latest.id}-${Date.now()}`,
        kind: "order",
        title: "📦 新订单",
        id: d.latest.id,
        no,
        amount: d.latest.payableAmount,
        extra,
        path: "/orders",
      });
      hasNewOrder = true;
      pushDesktopNotification(
        "新订单",
        `¥${(d.latest.payableAmount / 100).toFixed(2)} · 尾号 ${no}${extra > 1 ? ` 等 ${extra} 单` : ""}`,
        "/orders",
      );
    }
    orderWatermark = d.todayPaid;

    if (d.refunds) {
      if (!refundWatermarks) {
        refundWatermarks = {
          day: { count: d.refunds.day.count, latestId: d.refunds.day.latest?.id ?? null },
          nightAfterSale: { count: d.refunds.nightAfterSale.count, latestId: d.refunds.nightAfterSale.latest?.id ?? null },
          night: { count: d.refunds.night.count, latestId: d.refunds.night.latest?.id ?? null },
          parcel: { count: d.refunds.parcel.count, latestId: d.refunds.parcel.latest?.id ?? null },
        };
      } else {
        for (const src of REFUND_SOURCES) {
          const item = d.refunds[src.key];
          const prev = refundWatermarks[src.key];
          const delta =
            item.count > prev.count
              ? item.count - prev.count
              : src.activeSnapshot && item.count === prev.count && item.count > 0 && item.latest && item.latest.id !== prev.latestId
                ? 1
                : 0;
          if (delta > 0 && item.latest && canSee(src.perm)) {
            const no = item.latest.orderNo.slice(-8);
            notifyCards.value.push({
              key: `refund-${src.key}-${item.latest.id}-${Date.now()}`,
              kind: "refund",
              title: src.title,
              id: item.latest.id,
              no,
              amount: item.latest.amount,
              extra: delta,
              path: src.path,
            });
            hasNewRefund = true;
            pushDesktopNotification(
              src.desktopTitle,
              `¥${(item.latest.amount / 100).toFixed(2)} · 尾号 ${no}${delta > 1 ? ` 等 ${delta} 笔` : ""}`,
              src.path,
            );
          }
          refundWatermarks[src.key] = { count: item.count, latestId: item.latest?.id ?? null };
        }
      }
    }

    if (hasNewOrder) {
      dingTwice();
      speakAlert("您有新的订单，请注意查收");
    }
    if (hasNewRefund) {
      dingRefund();
      speakAlert("您有新的退款申请，请注意处理");
    }
  } catch {
    /* 轮询失败静默（登录过期由 request 层统一处理） */
  }
}
let orderPollingTimer: ReturnType<typeof setInterval> | undefined;
function dismissNotify(key: string) {
  notifyCards.value = notifyCards.value.filter((c) => c.key !== key);
}
// Refresh permission changes made in another session; never trust cached menus indefinitely.
let permissionTimer: ReturnType<typeof setInterval> | undefined;
const refreshPermissions = (force = false) => {
  if (document.hidden || !sessionUser.value || isLogin.value) return;
  const now = Date.now();
  if (!force && now - lastPermissionRefreshAt < FOREGROUND_REFRESH_COOLDOWN_MS) return;
  lastPermissionRefreshAt = now;
  void loadRbac();
};
function stopBackgroundTimers() {
  if (orderPollingTimer) {
    clearInterval(orderPollingTimer);
    orderPollingTimer = undefined;
  }
  if (permissionTimer) {
    clearInterval(permissionTimer);
    permissionTimer = undefined;
  }
}
function startBackgroundTimers() {
  if (document.hidden) return;
  if (!orderPollingTimer) {
    orderPollingTimer = setInterval(() => void pollNewOrders(), ORDER_POLL_INTERVAL_MS);
  }
  if (!permissionTimer) {
    permissionTimer = setInterval(() => refreshPermissions(), PERMISSION_POLL_INTERVAL_MS);
  }
}
function onVisibilityChange() {
  if (document.hidden) {
    stopBackgroundTimers();
  } else {
    startBackgroundTimers();
    refreshPermissions();
    void pollNewOrders();
  }
}
function onWindowFocus() {
  if (document.hidden) return;
  refreshPermissions();
}
onMounted(() => {
  lastPermissionRefreshAt = Date.now();
  if (!document.hidden) {
    void pollNewOrders(true);
    startBackgroundTimers();
  }
  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("focus", onWindowFocus);
});
onBeforeUnmount(() => {
  stopBackgroundTimers();
  if (titleBlinkTimer) {
    clearInterval(titleBlinkTimer);
    titleBlinkTimer = undefined;
  }
  document.removeEventListener("visibilitychange", onVisibilityChange);
  window.removeEventListener("focus", onWindowFocus);
});
</script>
<template>
  <ElConfigProvider :locale="zhCn">
    <RouterView v-if="isLogin" />
    <div v-else class="shell" :class="{ collapsed }">
    <button
      v-if="mobileMenuOpen"
      class="mobile-nav-backdrop"
      type="button"
      aria-label="关闭导航菜单"
      @click="mobileMenuOpen = false"
    />
    <aside id="admin-navigation" ref="mobileNav" :class="{ 'mobile-open': mobileMenuOpen }"
      :aria-hidden="mobileViewport && !mobileMenuOpen" :inert="mobileViewport && !mobileMenuOpen ? true : undefined">
      <div class="brand">
        <div class="brand-mark"><span></span></div>
        <div class="brand-copy"><b>不出寝食社</b></div>
      </div>
      <nav>
        <section v-for="group in visibleGroups" :key="group.label">
          <button
            class="group-head"
            type="button"
            :aria-expanded="expandedGroups.includes(group.label)"
            @click="toggleGroup(group.label)"
          >
            <span>{{ group.label }}</span
            ><i class="group-arrow">⌄</i>
          </button>
          <!-- 图标折叠态标题已隐藏，菜单项必须全量可见，分组开关仅在展开态生效 -->
          <RouterLink
            v-for="item in collapsed || expandedGroups.includes(group.label)
              ? group.items
              : []"
            :key="item.path"
            :to="item.path"
            :class="{ active: route.path === item.path }"
            ><AppIcon :name="item.icon" /><span>{{ item.name }}</span
            ><!-- 更新日志红点：有未读发版即亮 -->
            <i
              v-if="item.path === '/changelog' && clUnread"
              class="cl-dot"
              aria-label="有新更新"
            /></RouterLink
          >
        </section>
      </nav>
    </aside>
    <main :inert="mobileViewport && mobileMenuOpen ? true : undefined">
      <header>
        <button
          ref="navButton"
          class="icon-button"
          aria-controls="admin-navigation"
          :aria-pressed="mobileViewport ? mobileMenuOpen : collapsed"
          :aria-expanded="mobileViewport ? mobileMenuOpen : undefined"
          :aria-label="mobileViewport ? (mobileMenuOpen ? '关闭菜单' : '打开菜单') : (collapsed ? '展开菜单' : '折叠菜单')"
          :title="mobileViewport ? (mobileMenuOpen ? '关闭菜单' : '打开菜单') : (collapsed ? '展开菜单' : '折叠菜单')"
          @click="toggleNavigation"
        >
          <span></span><span></span><span></span>
        </button>
        <div v-if="showCampusSwitcher" class="campus-select">
          <span class="live-dot" aria-hidden="true"></span>
          <div class="campus-picker">
            <small>{{ accountOrgLevel === "platform" ? "当前组织 / 校区" : "当前运营校区" }}</small>
            <div class="campus-picker-row">
              <ElSelect
                v-if="accountOrgLevel === 'platform'"
                :model-value="selectedOrganizationId"
                class="header-scope-select header-organization-select"
                size="small"
                placeholder="选择组织"
                :disabled="campusSwitching"
                aria-label="选择组织"
                @change="selectHeaderOrganization"
              >
                <ElOption
                  v-for="organization in organizationChoices"
                  :key="organization.id"
                  :label="organization.shortName || organization.name"
                  :value="organization.id"
                />
              </ElSelect>
              <ElSelect
                :model-value="headerCampusChoices.some((campus) => campus.id === currentCampusId) ? currentCampusId : ''"
                class="header-scope-select header-campus-select"
                size="small"
                :placeholder="campusSwitching ? '切换中…' : '选择校区'"
                :disabled="campusSwitching || (accountOrgLevel === 'platform' && !selectedOrganizationId)"
                :loading="campusSwitching"
                aria-label="切换运营校区"
                @change="switchCampus"
              >
                <ElOption
                  v-for="campus in headerCampusChoices"
                  :key="campus.id"
                  :label="campus.shortName || campus.name"
                  :value="campus.id"
                />
              </ElSelect>
            </div>
          </div>
        </div>
        <div class="header-actions">
          <ElInput
            v-model="globalKeyword"
            class="header-global-search"
            clearable
            placeholder="搜索订单 / SKU / 人员"
            @keyup.enter="search"
          />
          <!-- IKAJSL：售后是校区板块，hq 无入口 -->
          <button
            v-if="canSee('after-sales')"
            class="notification"
            aria-label="查看待处理售后"
            @click="router.push('/after-sales')"
          >
            <span></span>
          </button>
          <!-- IKHFWV 新订单与退款提醒开关（订单菜单可见者显示；关=偏好本地记） -->
          <button
            v-if="canSee('orders')"
            class="notification notify-bell"
            :class="{ 'notify-bell--off': !notifyOn }"
            :aria-label="notifyOn ? '新订单与退款提醒开（点击关闭）' : '新订单与退款提醒关（点击开启）'"
            :title="notifyOn ? '新订单与退款提醒已开启（点击关闭）' : '新订单与退款提醒已关闭（点击开启）'"
            @click="toggleNotify"
          >
            <span class="notify-bell-glyph">{{ notifyOn ? "🔔" : "🔕" }}</span>
          </button>
          <div class="user-menu-wrap">
            <button
              class="user-chip"
              type="button"
              aria-haspopup="menu"
              :aria-expanded="userMenuOpen"
              @click="userMenuOpen = !userMenuOpen"
            >
              <span class="avatar">{{
                (sessionUser?.nickname || roleLabel).slice(0, 1)
              }}</span>
              <b>{{ sessionUser?.nickname || "平台管理员" }}</b>
              <AppIcon name="chevron" />
            </button>
            <template v-if="userMenuOpen">
              <div class="user-menu" role="menu">
                <p class="user-menu-head">
                  <b>{{ sessionUser?.nickname || "平台管理员" }}</b>
                  <small>{{ roleLabel }}</small>
                </p>
                <button
                  class="menu-item"
                  role="menuitem"
                  @click="
                    userMenuOpen = false;
                    pwdOpen = true;
                  "
                >
                  <AppIcon name="password" />修改密码
                </button>
                <button
                  class="menu-item danger"
                  role="menuitem"
                  @click="logout"
                >
                  <AppIcon name="logout" />退出登录
                </button>
              </div>
            </template>
          </div>
        </div>
      </header>
      <RouterView v-slot="{ Component, route: pageRoute }">
        <KeepAlive :key="authorizationEpoch">
          <component :is="Component" v-if="pageRoute.meta.keepAlive" :key="pageRoute.path" />
        </KeepAlive>
        <component :is="Component" v-if="!pageRoute.meta.keepAlive" :key="`${authorizationEpoch}:${pageRoute.path}`" />
      </RouterView>
    </main>
    <!-- 自助改密弹窗（IKCJ3L：独立样式，不再蹭 login-card/drawer-actions） -->
    <ElDialog v-model="pwdOpen" title="修改密码" width="min(520px, calc(100vw - 32px))" align-center :close-on-click-modal="false">
      <ElForm label-position="top" @submit.prevent="submitPassword">
        <ElRow :gutter="16">
          <ElCol :span="24"><ElFormItem label="原密码"><ElInput v-model="oldPassword" :type="pwdShow ? 'text' : 'password'" autocomplete="current-password" /></ElFormItem></ElCol>
          <ElCol :span="24"><ElFormItem label="新密码（至少 8 位）"><ElInput v-model="newPassword" :type="pwdShow ? 'text' : 'password'" autocomplete="new-password" /></ElFormItem></ElCol>
          <ElCol :span="24"><ElCheckbox v-model="pwdShow">显示密码</ElCheckbox></ElCol>
          <ElCol v-if="pwdError" :span="24"><p class="form-hint" role="alert">{{ pwdError }}</p></ElCol>
        </ElRow>
      </ElForm>
      <template #footer><ElButton @click="pwdOpen = false">取消</ElButton><ElButton type="primary" :loading="pwdSaving" @click="submitPassword">确认修改</ElButton></template>
    </ElDialog>
    <!-- IKHFWV 新订单与退款浮窗栈：右下角，点击跳对应处理页 -->
  <div v-if="!isLogin && notifyCards.length" class="new-order-toasts">
    <div
      v-for="c in notifyCards"
      :key="c.key"
      class="new-order-toast"
      :class="{ 'new-order-toast--refund': c.kind === 'refund' }"
      role="alert"
      @click="router.push(c.path); dismissNotify(c.key)"
    >
      <button
        class="new-order-toast__close"
        aria-label="关闭提醒"
        @click.stop="dismissNotify(c.key)"
      >
        ×
      </button>
      <b>{{ c.title }}</b>
      <span>¥{{ (c.amount / 100).toFixed(2) }} · 尾号 {{ c.no }}</span>
      <small v-if="c.extra > 1">{{ c.kind === 'refund' ? `共 ${c.extra} 笔新退款` : `共 ${c.extra} 个新订单` }}</small>
      <small v-else>点击卡片去处理</small>
    </div>
  </div>
    </div>
  </ElConfigProvider>
</template>
