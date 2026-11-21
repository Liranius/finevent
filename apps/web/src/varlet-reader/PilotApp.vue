<script setup lang="ts">
import {
  AppBar as VarAppBar,
  Button as VarButton,
  Icon as VarIcon,
  Input as VarInput,
  Loading as VarLoading,
  MenuSelect as VarMenuSelect,
  MenuOption as VarMenuOption,
} from '@varlet/ui';
import { onMounted, onUnmounted, ref, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { api } from '../api';
import { returnToList } from '../workspace-navigation';

const router = useRouter();
const route = useRoute();
const signedIn = ref(false);
const checking = ref(true);
const sessionFailed = ref(false);
const busy = ref(false);
const password = ref('');
const error = ref('');
const options = [
  { label: '跟随系统', value: 'auto' },
  { label: '日间', value: 'light' },
  { label: '夜间', value: 'dark' },
];
const appearanceKey = 'finevent.appearance';
const system = matchMedia('(prefers-color-scheme: dark)');
const systemDark = ref(system.matches);
const readSystem = () => {
  systemDark.value = system.matches;
};
const mode = ref('auto');
try {
  mode.value = localStorage.getItem(appearanceKey) ?? 'auto';
} catch {
  /* Restricted storage. */
}
watchEffect(() => {
  const dark = mode.value === 'dark' || (mode.value === 'auto' && systemDark.value);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', getComputedStyle(document.body).backgroundColor);
});
const menuOpen = ref(false);
const themeMenu = ref<{ $el: HTMLElement }>();
const themeButton = ref<{ $el: HTMLButtonElement }>();
function finishMenuClose() {
  // Varlet returns focus to the menu wrapper on Escape or selection.
  if (document.activeElement === themeMenu.value?.$el)
    themeButton.value?.$el.focus({ preventScroll: true });
}
function choose(value: string) {
  mode.value = value;
  try {
    if (value === 'auto') localStorage.removeItem(appearanceKey);
    else localStorage.setItem(appearanceKey, value);
  } catch {
    /* Continue using the selection for this session. */
  }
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
  system.addEventListener('change', readSystem);
  void session();
});
onUnmounted(() => system.removeEventListener('change', readSystem));
</script>

<template>
  <VarAppBar type="surface" safe-area-top :title="signedIn ? '报道' : 'Finevent（财事）'">
    <template v-if="signedIn && route.name === 'news-detail'" #left>
      <VarButton text round aria-label="返回报道列表" @click="returnToList(router, 'news')"
        ><VarIcon name="arrow-left"
      /></VarButton>
    </template>
    <template #right>
      <VarMenuSelect
        ref="themeMenu"
        v-model:show="menuOpen"
        :model-value="mode"
        placement="bottom-end"
        @select="choose"
        @close="finishMenuClose"
      >
        <VarButton
          ref="themeButton"
          text
          round
          aria-label="阅读外观"
          aria-haspopup="menu"
          :aria-expanded="menuOpen"
          ><VarIcon name="palette"
        /></VarButton>
        <template #options>
          <div role="menu" aria-label="阅读外观">
            <VarMenuOption
              v-for="option in options"
              :key="option.value"
              role="menuitemradio"
              :aria-checked="option.value === mode"
              :label="option.label"
              :value="option.value"
            />
          </div>
        </template>
      </VarMenuSelect>
    </template>
  </VarAppBar>
  <RouterView v-if="signedIn" @expired="signedIn = false" />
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
