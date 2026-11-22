<script setup lang="ts">
import {
  AppBar as VarAppBar,
  Button as VarButton,
  Icon as VarIcon,
  Input as VarInput,
  Loading as VarLoading,
} from '@varlet/ui';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api } from '../api';
import { returnToList, sectionBack } from '../workspace-navigation';
import { useReportPanels } from './report-panels';

const { panel, close } = useReportPanels();
const router = useRouter();
const route = useRoute();
const back = computed(() => {
  if (route.name === 'news-detail' && panel.value === 'quote')
    return { label: '解读', go: () => close() };
  if (route.name === 'news-detail' || route.name === 'calendar-event')
    return sectionBack(router, route);
  if (
    route.name === 'news-search' &&
    typeof router.options.history.state.editingResults === 'string'
  ) {
    const original = router.options.history.state.editingResults;
    return { label: '搜索结果', go: () => void router.replace(original) };
  }
  return { label: '报道列表', go: () => returnToList(router, 'news') };
});
const title = computed(() =>
  route.name === 'news-search'
    ? '搜索报道'
    : route.name === 'news-results'
      ? '搜索结果'
      : route.name === 'calendar-event'
        ? '关联日程'
        : '报道',
);
const signedIn = ref(false);
const checking = ref(true);
const sessionFailed = ref(false);
const busy = ref(false);
const password = ref('');
const error = ref('');
const system = matchMedia('(prefers-color-scheme: dark)');
function applyAppearance() {
  let dark = system.matches;
  try {
    const saved = localStorage.getItem('finevent.appearance');
    if (saved === 'dark' || saved === 'light') dark = saved === 'dark';
  } catch {
    /* Use the system appearance when storage is unavailable. */
  }
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
}
async function session() {
  checking.value = true;
  sessionFailed.value = false;
  error.value = '';
  try {
    signedIn.value = (await api<{ authenticated: boolean }>('session')).authenticated;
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
onMounted(() => {
  applyAppearance();
  system.addEventListener('change', applyAppearance);
  void session();
});
onUnmounted(() => system.removeEventListener('change', applyAppearance));
</script>

<template>
  <VarAppBar
    v-if="!signedIn || route.name !== 'news'"
    type="surface"
    safe-area-top
    :title="signedIn ? title : 'Finevent（财事）'"
  >
    <template v-if="signedIn" #left>
      <VarButton :key="route.name" text round :aria-label="'返回' + back.label" @click="back.go()"
        ><VarIcon name="arrow-left"
      /></VarButton>
    </template>
  </VarAppBar>
  <RouterView
    v-if="signedIn"
    :key="route.name === 'calendar-event' ? route.fullPath : 'reports'"
    @expired="signedIn = false"
    @back="back.go()"
  />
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
</template>
