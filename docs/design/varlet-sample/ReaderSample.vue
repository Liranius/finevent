<script setup lang="ts">
import {
  BottomNavigation as VarBottomNavigation,
  BottomNavigationItem as VarBottomNavigationItem,
  Button as VarButton,
  Icon as VarIcon,
  Input as VarInput,
  StyleProvider,
  Themes,
} from '@varlet/ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watchEffect } from 'vue';

import mark from '../mark.svg';
import {
  createReportCatalog,
  filterReportCatalog,
  type Report,
  type Filters,
} from '../prototype/public/catalog.js';
import building from '../prototype/public/pbc.jpg';
import AccountMenu from './AccountMenu.vue';

const tabs = [
  { name: '报道', icon: 'file-document-outline', page: 'reports' },
  { name: '财经日历', icon: 'calendar-month-outline', page: 'calendar' },
  { name: '设置', icon: 'cog-outline', page: 'settings' },
];
const edition = '2026-11-19';
const reports = createReportCatalog(edition);
const mode = ref('system');
const preference = window.matchMedia('(prefers-color-scheme: dark)');
const systemDark = ref(preference.matches);
const dark = computed(() => (mode.value === 'system' ? systemDark.value : mode.value === 'dark'));
function syncAppearance() {
  systemDark.value = preference.matches;
}
onMounted(() => preference.addEventListener('change', syncAppearance));
onUnmounted(() => preference.removeEventListener('change', syncAppearance));
watchEffect(() => {
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light';
  StyleProvider({
    ...(dark.value ? Themes.md3Dark : Themes.md3Light),
    '--color-primary': 'var(--blue)',
    '--color-on-primary': 'var(--on-blue)',
    '--color-primary-container': 'var(--tint)',
    '--color-on-primary-container': 'var(--blue)',
    '--color-info-container': 'var(--tint)',
    '--color-on-info-container': 'var(--blue)',
    '--color-surface-container': 'var(--group)',
    '--color-surface-container-high': 'var(--group)',
    '--color-on-surface': 'var(--ink)',
    '--color-on-surface-variant': 'var(--muted)',
    '--menu-background-color': 'var(--group)',
    '--bottom-navigation-border-color': 'var(--rule)',
    '--bottom-navigation-item-variant-icon-container-height': '28px',
  });
});

const page = ref('reports');
const important = ref(false);
const expanded = ref(true);
const terms = ref('');
const from = ref('');
const to = ref('');
const applied = ref<Filters>({});
const invalid = ref('');
const firstDay = ref<HTMLInputElement>();
const lastDay = ref<HTMLInputElement>();
const searchInput = ref<InstanceType<typeof VarInput>>();
const heading = ref<HTMLHeadingElement>();
const selected = ref<Report>();
const previousList = ref('reports');
const groups = computed(() => {
  const filters =
    page.value === 'results' ? applied.value : { importance: important.value ? '高' : '' };
  const matches = filterReportCatalog(reports, filters);
  return Array.from(Map.groupBy(matches, (item) => item.record.slice(0, 10)));
});
const count = computed(() => groups.value.reduce((n, [, rows]) => n + rows.length, 0));
const topLevel = computed(() => tabs.some((tab) => tab.page === page.value));

async function go(target: string) {
  page.value = target;
  await nextTick();
  window.scrollTo(0, 0);
  if (target === 'search') searchInput.value?.focus();
  else heading.value?.focus({ preventScroll: true });
}
function submit() {
  invalid.value = '';
  if (Boolean(from.value) !== Boolean(to.value))
    invalid.value = from.value ? 'missingEnd' : 'missingStart';
  else if (from.value > to.value) invalid.value = 'reversed';
  if (invalid.value) {
    expanded.value = true;
    void nextTick(() => (invalid.value === 'missingStart' ? firstDay : lastDay).value?.focus());
    return;
  }
  applied.value = { q: terms.value, from: from.value, to: to.value };
  void go('results');
}
function openReport(item: Report) {
  selected.value = item;
  previousList.value = page.value;
  void go('article');
}
async function returnFromArticle() {
  await go(previousList.value);
  if (selected.value) document.getElementById('report-' + selected.value.id)?.focus();
}
</script>
<template>
  <header class="topbar">
    <div class="column bar-inner">
      <button class="brand" aria-label="Finevent（财事），返回报道" @click="go('reports')">
        <img :src="mark" alt="" />Finevent（财事）
      </button>
      <nav aria-label="主导航" class="desktop-links">
        <VarButton
          v-for="tab in tabs.slice(0, 2)"
          :key="tab.page"
          :text="page !== tab.page"
          :tonal="page === tab.page"
          type="primary"
          :elevation="false"
          :aria-current="page === tab.page ? 'page' : undefined"
          @click="go(tab.page)"
          >{{ tab.name }}</VarButton
        >
      </nav>
      <button class="search-launch" @click="go('search')">
        <VarIcon name="magnify" aria-hidden="true" />搜索报道
      </button>
      <AccountMenu
        :dark="dark"
        @settings="go('settings')"
        @theme="mode = dark ? 'light' : 'dark'"
      />
    </div>
  </header>
  <main class="column">
    <template v-if="page === 'reports' || page === 'results'">
      <h1 ref="heading" tabindex="-1" class="sr-only">
        {{ page === 'reports' ? '报道' : '搜索结果' }}
      </h1>
      <button v-if="page === 'reports'" class="search-launch phone-search" @click="go('search')">
        <VarIcon name="magnify" aria-hidden="true" />搜索报道
      </button>
      <div class="feed-head">
        <template v-if="page === 'reports'">
          <button
            v-for="tab in [false, true]"
            :key="String(tab)"
            class="feed-tab"
            :aria-pressed="important === tab"
            @click="important = tab"
          >
            {{ tab ? '重要' : '全部' }}
          </button>
        </template>
        <VarButton v-else text type="primary" @click="go('search')"
          ><VarIcon name="arrow-left" aria-hidden="true" />修改搜索{{
            applied.q ? ' · ' + applied.q : ''
          }}</VarButton
        >
        <small>{{ count }} 篇</small>
      </div>
      <section v-for="[day, items] in groups" :key="day" class="edition">
        <h2>
          {{
            day === edition
              ? '今天'
              : day === '2026-11-18'
                ? '昨天'
                : day.slice(5).replace('-', ' 月 ') + ' 日'
          }}
        </h2>
        <button
          v-for="item in items"
          :id="'report-' + item.id"
          :key="item.id"
          class="story"
          @click="openReport(item)"
        >
          <span class="metadata"
            ><b v-if="item.importance === '高'">重要 · 规则</b>{{ item.source
            }}<time>{{ item.record.slice(11) }}</time></span
          >
          <span class="story-line"
            ><span
              ><strong>{{ item.title }}</strong
              ><span class="excerpt">{{ item.body[0] }}</span></span
            ><img v-if="item.id === 'repo'" :src="building" alt=""
          /></span>
        </button>
      </section>
      <p v-if="!count" class="empty">没有符合条件的报道。</p>
    </template>
    <section v-else-if="page === 'search'" class="page">
      <VarButton text @click="go('reports')"
        ><VarIcon name="arrow-left" aria-hidden="true" />返回报道</VarButton
      >
      <h1>搜索报道</h1>
      <form class="search-form" @submit.prevent="submit">
        <VarInput
          ref="searchInput"
          v-model="terms"
          class="keyword"
          aria-label="搜索标题或正文"
          placeholder="搜索标题或正文"
          variant="outlined"
          clearable
          @keydown.enter.prevent="!$event.isComposing && submit()"
        />
        <VarButton
          text
          type="primary"
          :aria-expanded="expanded"
          aria-controls="date-range"
          @click="expanded = !expanded"
          >首次记录范围
          <VarIcon aria-hidden="true" :name="expanded ? 'chevron-up' : 'chevron-down'"
        /></VarButton>
        <div v-show="expanded" id="date-range" class="dates">
          <label
            >开始日期<input
              ref="firstDay"
              v-model="from"
              type="date"
              :aria-invalid="invalid === 'missingStart'"
              :aria-describedby="invalid === 'missingStart' ? 'date-error' : undefined"
              @input="invalid = ''"
          /></label>
          <label
            >结束日期<input
              ref="lastDay"
              v-model="to"
              type="date"
              :aria-invalid="!!invalid && invalid !== 'missingStart'"
              :aria-describedby="invalid && invalid !== 'missingStart' ? 'date-error' : undefined"
              @input="invalid = ''"
          /></label>
        </div>
        <p v-if="invalid" id="date-error" role="alert">
          {{
            invalid === 'missingStart'
              ? '请选择开始日期。'
              : invalid === 'missingEnd'
                ? '请选择结束日期。'
                : '结束日期不能早于开始日期。'
          }}
        </p>
        <VarButton class="submit" native-type="submit" type="primary" :elevation="false"
          >查看结果</VarButton
        >
      </form>
    </section>
    <article v-else-if="page === 'article' && selected" class="page article">
      <VarButton text @click="returnFromArticle"
        ><VarIcon name="arrow-left" aria-hidden="true" />返回{{
          previousList === 'results' ? '搜索结果' : '报道'
        }}</VarButton
      >
      <p class="category">{{ selected.cat }}</p>
      <h1 ref="heading" tabindex="-1">{{ selected.title }}</h1>
      <p class="metadata">
        {{ selected.source }} · {{ selected.record.replace('T', ' ') }} 首次记录
      </p>
      <p v-for="para in selected.body" :key="para">{{ para }}</p>
    </article>
    <section v-else-if="page === 'calendar'" class="page">
      <h1 ref="heading" tabindex="-1">财经日历</h1>
      <h2 class="category">11 月 19 日 · 周四</h2>
      <div class="agenda">
        <time>09:20</time>
        <div>
          <strong>公开市场操作公告</strong>
          <p>货币政策 · 中国人民银行</p>
        </div>
      </div>
    </section>
    <section v-else class="page">
      <h1 ref="heading" tabindex="-1">设置</h1>
      <h2 class="category">阅读与外观</h2>
      <div class="appearance">
        <h3>显示模式</h3>
        <div role="group" aria-label="显示模式">
          <VarButton
            v-for="[value, label] in [
              ['system', '跟随系统'],
              ['light', '日间'],
              ['dark', '夜间'],
            ]"
            :key="value"
            :tonal="mode === value"
            :text="mode !== value"
            :elevation="false"
            type="primary"
            :aria-pressed="mode === value"
            @click="mode = value"
            >{{ label }}</VarButton
          >
        </div>
      </div>
    </section>
  </main>
  <nav v-if="topLevel" class="phone-nav" aria-label="底部导航">
    <VarBottomNavigation
      :active="page"
      variant
      fixed
      safe-area
      bordered
      @update:active="go(String($event))"
    >
      <VarBottomNavigationItem
        v-for="tab in tabs"
        :key="tab.page"
        :name="tab.page"
        :label="tab.name"
        :aria-current="page === tab.page ? 'page' : undefined"
      >
        <template #icon><VarIcon :name="tab.icon" aria-hidden="true" /></template>
      </VarBottomNavigationItem>
    </VarBottomNavigation>
  </nav>
</template>
