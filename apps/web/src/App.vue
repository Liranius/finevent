<script setup lang="ts">
import { mdiArrowLeft, mdiEyeOutline, mdiEyeOffOutline, mdiLogout } from '@mdi/js';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import { useDisplay } from 'vuetify';
import { VApp, VBtn, VTextField } from 'vuetify/components';

import { api, ApiError, vapidBytes, type Status } from './api';
import InlineAction from './components/InlineAction.vue';
import WorkspaceNav from './components/WorkspaceNav.vue';
import { pushDeadline } from './push-timeout';
import { sectionBack } from './workspace-navigation';
import type { NewsNavigation, CalendarNavigation } from './workspace-navigation';

const authenticated = ref(false);
const initialized = ref(false);
const password = ref('');
const status = ref<Status | null>(null);
const error = ref('');
const notice = ref('');
const pushPhase = ref('');
const refreshError = ref('');
let refreshing = false;
let pendingSubscription: Promise<PushSubscription> | null = null;
const busy = ref(false);
function noteInputMethod(event: Event) {
  const shell = event.currentTarget as HTMLElement;
  shell.toggleAttribute('data-keyboard-navigation', event.type === 'keydown');
}
const route = useRoute();
const router = useRouter();
const workspace = computed(() => route.meta.workspace);
const newsNavigation = ref<NewsNavigation>();
const calendarNavigation = ref<CalendarNavigation>();
const deviceLabel = ref('');
const deviceID = ref<number | null>(null);
const scenario = ref('locked');
const delay = ref(30);
const registration = ref<ServiceWorkerRegistration | null>(null);
const updateReady = ref(false);
const pushSupported =
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window &&
  window.isSecureContext;
let timer: ReturnType<typeof setInterval> | undefined;

async function action(work: () => Promise<void>) {
  error.value = '';
  notice.value = '';
  busy.value = true;
  try {
    await work();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '操作失败';
    if (cause instanceof ApiError && cause.status === 401) authenticated.value = false;
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  if (!authenticated.value) return;
  const next = await api<Status>('status');
  status.value = next;
  refreshError.value = '';
  if (
    deviceID.value &&
    !next.devices.some((device) => device.id === deviceID.value && device.active)
  )
    deviceID.value = null;
}
async function login() {
  if (busy.value) return;
  await action(async () => {
    await api('login', 'POST', { password: password.value });
    password.value = '';
    showPassword.value = false;
    newsNavigation.value = undefined;
    calendarNavigation.value = undefined;
    authenticated.value = true;
    await refresh();
  });
}
async function logout() {
  await action(async () => {
    await api('logout', 'POST');
    authenticated.value = false;
    status.value = null;
  });
}
async function backgroundRefresh() {
  if (busy.value || refreshing || !authenticated.value) return;
  refreshing = true;
  try {
    await refresh();
  } catch (cause) {
    refreshError.value = cause instanceof Error ? cause.message : '自动刷新失败';
    if (cause instanceof ApiError && cause.status === 401) authenticated.value = false;
  } finally {
    refreshing = false;
  }
}
async function enablePush() {
  await action(async () => {
    if (!pushSupported || !status.value)
      throw new Error('当前浏览器不支持 Web Push，请使用 HTTPS 下的 Chrome。');
    pushPhase.value = '正在等待浏览器通知权限…';
    const permission = await pushDeadline(
      Notification.requestPermission(),
      90000,
      '等待通知权限超时，请确认浏览器提示后重试。',
    );
    if (permission !== 'granted')
      throw new Error('通知权限尚未开启，请在浏览器站点设置中允许通知。');
    pushPhase.value = '正在准备通知服务…';
    const ready = await pushDeadline(
      navigator.serviceWorker.ready,
      10000,
      '通知服务尚未就绪，请刷新后重试。',
    );
    pushPhase.value = '正在连接浏览器推送服务，最多等待 45 秒…';
    if (!pendingSubscription) {
      pendingSubscription = ready.pushManager
        .getSubscription()
        .then(
          (existing) =>
            existing ??
            ready.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: vapidBytes(status.value!.vapid_public_key),
            }),
        )
        .finally(() => {
          pendingSubscription = null;
        });
    }
    const subscription = await pushDeadline(
      pendingSubscription,
      45000,
      '连接浏览器推送服务超时。请检查网络后重试；后台连接可能仍在继续，重试会复用该连接。',
    );
    pushPhase.value = '正在登记这台设备…';
    const result = await api<{ id: number }>('push/subscriptions', 'POST', {
      label: deviceLabel.value.trim(),
      subscription: { endpoint: subscription.endpoint, keys: subscription.toJSON().keys },
    });
    deviceID.value = result.id;
    notice.value = '设备订阅已登记。请发送测试，确认后台显示情况。';
    await refresh();
  });
  pushPhase.value = '';
}
async function queueTest() {
  await action(async () => {
    await api('push/tests', 'POST', {
      device_id: deviceID.value,
      scenario: scenario.value,
      delay_seconds: delay.value,
    });
    notice.value = `测试已排队，将在 ${delay.value} 秒后发送。请按所选场景操作设备。`;
    await refresh();
  });
}
async function record(id: number, result: string) {
  await action(async () => {
    await api(`push/results/${id}`, 'POST', { result });
    await refresh();
    notice.value = '实际观察结果已保存。';
  });
}
async function disableDevice(id: number) {
  await action(async () => {
    await api(`push/subscriptions/${id}`, 'DELETE');
    await refresh();
    notice.value = '该设备已停止接收后续通知。';
  });
}
function onVisible() {
  if (document.visibilityState === 'visible') {
    registration.value?.active?.postMessage('FLUSH_RECEIPTS');
    void backgroundRefresh();
  }
}
function applyUpdate() {
  registration.value?.waiting?.postMessage('SKIP_WAITING');
}
function reload() {
  if (updateReady.value) window.location.reload();
}
function openDevices() {
  void router.push({ name: 'verification', params: { tab: 'push' } });
}
const { width } = useDisplay();
const desktop = computed(() => width.value >= 850);
const showPassword = ref(false);
const back = computed(() => sectionBack(router, route));

async function openSearch() {
  if (route.name === 'news-search') document.getElementById('report-query')?.focus();
  else if (route.name === 'news-results')
    await router.replace({
      name: 'news-search',
      query: route.query,
      state: { editingResults: route.fullPath },
    });
  else await router.push({ name: 'news-search' });
}
function searchShortcut(event: KeyboardEvent) {
  if (
    !authenticated.value ||
    !desktop.value ||
    event.key !== '/' ||
    event.defaultPrevented ||
    event.isComposing ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    (event.target instanceof Element &&
      event.target.closest(
        'input, textarea, select, [contenteditable]:not([contenteditable="false"])',
      )) ||
    document.querySelector('.v-overlay--active, .q-dialog, .q-menu, dialog[open]')
  )
    return;
  event.preventDefault();
  void openSearch();
}

onMounted(async () => {
  window.addEventListener('keydown', searchShortcut);
  if (pushSupported && import.meta.env.PROD) {
    try {
      const worker = await navigator.serviceWorker.register('/finevent/sw.js', {
        scope: '/finevent/',
      });
      registration.value = worker;
      updateReady.value = !!worker.waiting;
      worker.addEventListener('updatefound', () => {
        const installing = worker.installing;
        installing?.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller)
            updateReady.value = true;
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', reload);
      worker.active?.postMessage('FLUSH_RECEIPTS');
    } catch {
      error.value = '应用离线资源未准备好，通知功能可能不可用。';
    }
  }
  await action(async () => {
    const session = await api<{ authenticated: boolean }>('session');
    authenticated.value = session.authenticated;
    await refresh();
  });
  initialized.value = true;
  timer = setInterval(() => {
    if (!busy.value && document.visibilityState === 'visible') void backgroundRefresh();
  }, 30000);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onVisible);
});
onUnmounted(() => {
  window.removeEventListener('keydown', searchShortcut);
  clearInterval(timer);
  document.removeEventListener('visibilitychange', onVisible);
  window.removeEventListener('online', onVisible);
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.removeEventListener('controllerchange', reload);
});
</script>

<template>
  <VApp>
    <div
      class="app-shell"
      :class="{ 'login-shell': !authenticated }"
      @keydown="noteInputMethod"
      @pointerdown="noteInputMethod"
    >
      <WorkspaceNav
        v-if="authenticated"
        :desktop="desktop"
        :busy="busy"
        @logout="logout"
        @search="openSearch"
      />
      <header
        v-if="authenticated && !desktop && route.name === 'news-detail'"
        class="reader-app-bar"
      >
        <VBtn
          :icon="mdiArrowLeft"
          :aria-label="'返回' + back.label"
          variant="text"
          size="48"
          color="var(--muted)"
          class="mobile-back"
          @click="back.go()"
        />
      </header>
      <main id="workspace-scroll">
        <div class="shell-column shell-content">
          <div
            v-if="error && (authenticated || !initialized)"
            id="app-error"
            class="message error"
            role="alert"
          >
            {{ error }}
          </div>
          <div v-if="refreshError" class="message error" role="alert">
            自动刷新失败：{{ refreshError }}
            <VBtn variant="text" @click="backgroundRefresh">重试状态刷新</VBtn>
          </div>
          <div v-if="notice" class="message" role="status">{{ notice }}</div>
          <div v-if="updateReady" class="message">
            新版本已准备好。<InlineAction @activate="applyUpdate">更新应用</InlineAction>
          </div>
          <p v-if="!initialized" class="empty" role="status">正在连接工作台…</p>
          <section v-else-if="!authenticated" class="login-page" aria-labelledby="login-title">
            <form class="login-form" @submit.prevent="login">
              <div class="product-brand">
                <img :src="'/finevent/icon.svg'" width="30" height="30" alt="" />Finevent（财事）
              </div>
              <h1 id="login-title">登录</h1>
              <label for="password">访问密码</label>
              <VTextField
                id="password"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                enterkeyhint="go"
                variant="solo-filled"
                flat
                hide-details
                required
                maxlength="72"
                :aria-invalid="!!error"
                :aria-describedby="error ? 'app-error' : undefined"
              >
                <template #append-inner
                  ><VBtn
                    :icon="showPassword ? mdiEyeOffOutline : mdiEyeOutline"
                    variant="text"
                    size="44"
                    type="button"
                    :aria-label="showPassword ? '隐藏密码' : '显示密码'"
                    :aria-pressed="showPassword"
                    @click="showPassword = !showPassword"
                /></template>
              </VTextField>
              <p v-if="error" id="app-error" class="login-error" role="alert">{{ error }}</p>
              <VBtn type="submit" size="large" rounded="pill" color="primary" :disabled="busy">{{
                busy ? '正在登录…' : '登录'
              }}</VBtn>
            </form>
          </section>
          <template v-else>
            <nav
              v-if="route.meta.settings && !route.meta.primary && desktop"
              class="settings-crumb"
              aria-label="面包屑"
            >
              <a
                :href="router.resolve({ name: 'settings' }).href"
                aria-label="返回设置"
                @click.exact.prevent="back.go()"
                >设置</a
              >
              <span aria-hidden="true"> / </span
              ><span aria-current="page">{{ route.meta.title }}</span>
            </nav>
            <VBtn
              v-else-if="
                !desktop &&
                !route.meta.primary &&
                workspace &&
                route.name !== 'news-detail' &&
                route.name !== 'news-search' &&
                route.name !== 'news-results'
              "
              :icon="mdiArrowLeft"
              :aria-label="'返回' + back.label"
              variant="text"
              size="44"
              class="mobile-back"
              @click="back.go()"
            />
            <div :class="{ 'legacy-page': workspace !== 'news' }">
              <RouterView v-slot="{ Component }">
                <component
                  :is="Component"
                  v-if="workspace === 'calendar'"
                  :navigation="calendarNavigation"
                  @remember="calendarNavigation = $event"
                  @expired="authenticated = false"
                  @devices="openDevices()"
                />
                <component
                  :is="Component"
                  v-else-if="workspace === 'news'"
                  :navigation="newsNavigation"
                  @remember="newsNavigation = $event"
                  @expired="authenticated = false"
                />
                <component
                  :is="Component"
                  v-else-if="workspace === 'ai' || workspace === 'preferences'"
                  :key="workspace === 'ai' ? route.path : undefined"
                  @devices="openDevices"
                  @expired="authenticated = false"
                />
                <component
                  :is="Component"
                  v-else-if="workspace === 'verification'"
                  v-model:device-label="deviceLabel"
                  v-model:device-id="deviceID"
                  v-model:scenario="scenario"
                  v-model:delay="delay"
                  :status="status"
                  :busy="busy"
                  :push-supported="pushSupported"
                  :push-phase="pushPhase"
                  @refresh="action(refresh)"
                  @enable-push="enablePush"
                  @queue-test="queueTest"
                  @record="record"
                  @disable-device="disableDevice"
                />
                <component :is="Component" v-else />
              </RouterView>
            </div>
            <div v-if="!desktop && route.name === 'settings'" class="logout-group">
              <VBtn
                variant="text"
                :prepend-icon="mdiLogout"
                color="error"
                :disabled="busy"
                @click="logout"
                >退出登录</VBtn
              >
            </div>
          </template>
        </div>
      </main>
    </div>
  </VApp>
</template>
