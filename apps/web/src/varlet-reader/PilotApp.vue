<script setup lang="ts">
import {
  AppBar as VarAppBar,
  BottomNavigation as VarBottomNavigation,
  BottomNavigationItem as VarBottomNavigationItem,
  Button as VarButton,
  Icon as VarIcon,
  Input as VarInput,
  Link as VarLink,
  Loading as VarLoading,
  MenuSelect as VarMenuSelect,
  MenuOption as VarMenuOption,
  Ripple as vRipple,
  Snackbar,
} from '@varlet/ui';
import { computed, onMounted, onUnmounted, ref, shallowRef, watchEffect } from 'vue';
import { useRoute, useRouter, type HistoryState } from 'vue-router';

import { api, ApiError } from '../api';
import { returnToList, sectionBack } from '../workspace-navigation';
import { applyUpdate, updateAvailable } from './app-update';
import { appearance, readingFont, readingSize } from './reading-preferences';
import ReportSearchEntry from './ReportSearchEntry.vue';

const router = useRouter();
const route = useRoute();
const back = computed(() => sectionBack(router, route));
const title = computed(() =>
  route.meta.settings ? undefined : route.name === 'calendar-event' ? '事件' : '报道',
);
const calendarCurrent = computed(() =>
  route.name === 'calendar' ? 'page' : route.name === 'calendar-event' ? 'location' : undefined,
);
const primaryPage = computed(() => ['news', 'calendar', 'settings'].includes(String(route.name)));
const calendarView = shallowRef(
  router.options.history.state.calendarReader as HistoryState | undefined,
);
const reportView = shallowRef(router.options.history.state.reportView as HistoryState | undefined);
const workspace = ref<{ rememberOnExit?: () => void; titleOpacity?: number }>();
function enterPrimary(name: string) {
  if (route.name === name) return;
  workspace.value?.rememberOnExit?.();
  void router.push({
    name,
    state: {
      ...(name === 'news' ? reportView.value : {}),
      calendarReader: calendarView.value ?? null,
      reportView: reportView.value ?? null,
    },
  });
}
function expire() {
  calendarView.value = undefined;
  reportView.value = undefined;
  signedIn.value = false;
}
function openCalendar(event: Event) {
  if (route.name === 'calendar-event') {
    (event.currentTarget as HTMLAnchorElement).blur();
    returnToList(router, 'calendar');
  } else enterPrimary('calendar');
}
const reportsCurrent = computed(() =>
  route.name === 'news' ? 'page' : route.name === 'news-detail' ? 'location' : undefined,
);
function openReports(event: Event) {
  if (route.name === 'news-detail') {
    // The shared header stays mounted. Release its focus so the returning list can focus the row.
    (event.currentTarget as HTMLAnchorElement).blur();
    if (router.options.history.state.back === router.resolve({ name: 'news' }).fullPath)
      router.back();
    else void router.replace({ name: 'news', state: reportView.value });
  } else enterPrimary('news');
}
const signedIn = ref(false);
const detailPage = computed(
  () =>
    route.name === 'news-detail' ||
    route.name === 'calendar-event' ||
    (route.meta.settings && route.name !== 'settings'),
);
function openReportSearch() {
  void router.push({ name: 'news-search' });
}
const checking = ref(true);
const sessionFailed = ref(false);
const busy = ref(false);
const password = ref('');
const error = ref('');
const accountOpen = ref(false);
function focusAccount() {
  document.getElementById('pilot-account')?.focus();
}
function closeAccount() {
  accountOpen.value = false;
  focusAccount();
}
function selectAccount(value: string) {
  focusAccount();
  if (value === 'settings') {
    if (route.meta.settings && route.name !== 'settings') returnToList(router, 'settings');
    else enterPrimary('settings');
  } else if (value === 'logout') void logout();
}
async function logout() {
  if (busy.value) return;
  busy.value = true;
  try {
    await api('logout', 'POST');
  } catch (cause) {
    if (!(cause instanceof ApiError && cause.status === 401)) {
      Snackbar.error(cause instanceof Error ? '退出失败：' + cause.message : '退出失败，请重试。');
      return;
    }
  } finally {
    busy.value = false;
  }
  expire();
  await router.replace({
    name: 'news',
    force: true,
    state: {
      readerPosition: null,
      importantReaderPosition: null,
      readerSection: 'all',
      calendarReader: null,
      reportView: null,
    },
  });
}
const system = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  const dark = appearance.value === 'auto' ? system.matches : appearance.value === 'dark';
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
watchEffect(applyAppearance);
watchEffect(() => {
  document.documentElement.dataset.readingSize = readingSize.value;
  document.documentElement.dataset.readingFont = readingFont.value;
});
async function session() {
  checking.value = true;
  sessionFailed.value = false;
  error.value = '';
  try {
    // Show the loading state while the initial route and session resolve together.
    const [current] = await Promise.all([
      api<{ authenticated: boolean }>('session'),
      router.isReady(),
    ]);
    signedIn.value = current.authenticated;
  } catch {
    sessionFailed.value = true;
    error.value = '暂时无法连接，请检查网络后重试。';
  } finally {
    checking.value = false;
  }
}
async function login() {
  if (busy.value || !password.value) return;
  busy.value = true;
  error.value = '';
  try {
    await api('login', 'POST', { password: password.value });
    password.value = '';
    signedIn.value = true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '登录失败';
  } finally {
    busy.value = false;
  }
}
function searchShortcut(event: KeyboardEvent) {
  if (
    event.key !== '/' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.repeat ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    accountOpen.value ||
    route.query.panel ||
    (event.target instanceof HTMLElement &&
      (event.target.isContentEditable ||
        event.target.closest('input, textarea, select, [aria-modal="true"], .var-menu__menu')))
  )
    return;
  // Use the displayed search control so results follow the same history as a click.
  const controls = document.querySelectorAll<HTMLElement>(
    'button[aria-keyshortcuts="/"], #reader-desktop-search input',
  );
  const control = Array.from(controls).find(
    (el) => !el.closest('[inert]') && el.getClientRects().length,
  );
  if (!control) return;
  event.preventDefault();
  if (control instanceof HTMLInputElement) control.focus();
  else control.click();
}
onMounted(() => {
  system.addEventListener('change', applyAppearance);
  window.addEventListener('keydown', searchShortcut);
  void session();
});
onUnmounted(() => {
  system.removeEventListener('change', applyAppearance);
  window.removeEventListener('keydown', searchShortcut);
});
</script>

<template>
  <div v-if="updateAvailable" class="app-update" role="status">
    新版本已准备好，完成当前编辑后可更新。<VarButton
      text
      size="small"
      type="primary"
      @click="applyUpdate"
      >更新应用</VarButton
    >
  </div>
  <header v-if="signedIn" class="desktop-header">
    <VarAppBar type="surface" :elevation="0" class="desktop-topbar">
      <template #left>
        <div class="desktop-header-row">
          <VarLink
            class="reader-brand"
            underline="none"
            text-color="inherit"
            :href="router.resolve({ name: 'news' }).href"
            aria-label="财事，返回报道"
            @click.exact.prevent="openReports"
          >
            <img :src="'/finevent/icon.svg'" width="30" height="30" alt="" />财事
          </VarLink>
          <nav aria-label="主导航">
            <VarLink
              v-ripple
              class="desktop-destination"
              underline="none"
              :type="reportsCurrent ? 'primary' : 'default'"
              :href="router.resolve({ name: 'news' }).href"
              :aria-current="reportsCurrent"
              @click.exact.prevent="openReports"
              >报道</VarLink
            >
            <VarLink
              v-ripple
              class="desktop-destination"
              underline="none"
              :type="calendarCurrent ? 'primary' : 'default'"
              :href="router.resolve({ name: 'calendar' }).href"
              :aria-current="calendarCurrent"
              @click.exact.prevent="openCalendar"
              >财经日历</VarLink
            >
          </nav>
          <div id="reader-desktop-search">
            <ReportSearchEntry
              v-if="detailPage || route.name === 'calendar' || route.name === 'settings'"
              desktop
              label="搜索报道标题或正文"
              @open="openReportSearch"
            />
          </div>
          <VarMenuSelect v-model:show="accountOpen" placement="bottom-end" @select="selectAccount">
            <VarButton
              id="pilot-account"
              text
              round
              aria-label="账户菜单"
              aria-haspopup="menu"
              :aria-expanded="accountOpen"
              :aria-current="route.meta.settings ? 'page' : undefined"
              :type="route.meta.settings ? 'primary' : 'default'"
              @keydown.esc.stop="closeAccount"
            >
              <VarIcon name="account-circle-outline" :size="28" aria-hidden="true" />
            </VarButton>
            <template #options>
              <div role="menu" aria-label="账户" @keydown.esc.stop.prevent="closeAccount">
                <VarMenuOption role="menuitem" value="settings" label="设置">
                  <VarIcon class="link-action-icon" name="cog-outline" aria-hidden="true" />设置
                </VarMenuOption>
                <VarMenuOption
                  role="menuitem"
                  value="logout"
                  label="退出登录"
                  class="logout-option"
                  :disabled="busy"
                >
                  <VarIcon
                    class="link-action-icon"
                    namespace="finevent"
                    name="logout"
                    aria-hidden="true"
                  />退出登录
                </VarMenuOption>
              </div>
            </template>
          </VarMenuSelect>
        </div>
      </template>
    </VarAppBar>
  </header>
  <VarAppBar
    v-if="!signedIn || detailPage"
    :class="{ 'phone-detail-bar': signedIn }"
    role="banner"
    type="surface"
    :color="signedIn ? 'transparent' : undefined"
    :elevation="!signedIn"
    safe-area-top
    :title="signedIn ? title : 'Finevent（财事）'"
    :title-position="signedIn ? 'center' : 'left'"
  >
    <template v-if="signedIn && route.meta.settings" #default>
      <span
        aria-hidden="true"
        class="phone-settings-title"
        :style="{ opacity: workspace?.titleOpacity ?? 0 }"
        >{{ route.meta.title }}</span
      >
    </template>
    <template v-if="signedIn" #left>
      <VarButton :key="route.name" text round :aria-label="'返回' + back.label" @click="back.go()"
        ><VarIcon name="arrow-left" aria-hidden="true"
      /></VarButton>
    </template>
    <template v-if="signedIn" #right>
      <span v-if="route.name === 'calendar-event'" id="calendar-phone-action"></span>
      <VarButton
        v-else-if="route.name === 'news-detail'"
        text
        round
        aria-label="搜索报道"
        aria-keyshortcuts="/"
        @click="openReportSearch"
      >
        <VarIcon name="magnify" aria-hidden="true" />
      </VarButton>
    </template>
  </VarAppBar>
  <RouterView v-if="signedIn" v-slot="{ Component }">
    <component
      :is="Component"
      ref="workspace"
      :key="
        route.meta.settings ? route.name : route.name === 'calendar-event' ? route.path : 'reports'
      "
      v-bind="route.name === 'settings' ? { loggingOut: busy } : {}"
      @logout="logout"
      @calendar-view="calendarView = $event"
      @report-view="reportView = $event"
      @expired="expire"
    />
  </RouterView>
  <main v-else class="login">
    <VarLoading v-if="checking" aria-label="检查登录状态" />
    <div v-else-if="sessionFailed" role="alert">
      {{ error }} <VarButton text @click="session">重试</VarButton>
    </div>
    <form v-else @submit.prevent="login">
      <h1>登录</h1>
      <VarInput
        v-model="password"
        type="password"
        :prevent-auto-fill="false"
        autocomplete="current-password"
        aria-label="访问密码"
        placeholder="访问密码"
      />
      <p v-if="error" role="alert">{{ error }}</p>
      <VarButton type="primary" native-type="submit" :loading="busy">登录</VarButton>
    </form>
  </main>
  <nav v-if="signedIn && primaryPage" class="mobile-primary-nav" aria-label="主导航">
    <VarBottomNavigation
      :active="String(route.name)"
      variant
      safe-area
      @change="(name) => enterPrimary(String(name))"
    >
      <VarBottomNavigationItem
        name="news"
        label="报道"
        aria-label="报道"
        icon="file-document-outline"
        :aria-current="reportsCurrent"
      />
      <VarBottomNavigationItem
        name="calendar"
        label="财经日历"
        aria-label="财经日历"
        icon="calendar-month-outline"
        :aria-current="calendarCurrent"
      />
      <VarBottomNavigationItem
        name="settings"
        label="设置"
        aria-label="设置"
        icon="cog-outline"
        :aria-current="route.name === 'settings' ? 'page' : undefined"
      />
    </VarBottomNavigation>
  </nav>
</template>
