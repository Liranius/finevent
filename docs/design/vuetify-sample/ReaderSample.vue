<script setup lang="ts">
import {
  mdiArrowLeft,
  mdiCalendarMonthOutline,
  mdiChevronDown,
  mdiChevronUp,
  mdiCogOutline,
  mdiFileDocumentOutline,
  mdiMagnify,
} from '@mdi/js';
import { computed, nextTick, ref, watchEffect } from 'vue';
import { useTheme } from 'vuetify';
import { VApp, VBottomNavigation, VBtn, VIcon, VTextField } from 'vuetify/components';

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
  { name: '报道', icon: mdiFileDocumentOutline, page: 'reports' },
  { name: '财经日历', icon: mdiCalendarMonthOutline, page: 'calendar' },
  { name: '设置', icon: mdiCogOutline, page: 'settings' },
];
const edition = '2026-11-19';
const reports = createReportCatalog(edition);
const theme = useTheme();
const dark = computed(() => theme.current.value.dark);
const mode = computed(() => (theme.isSystem.value ? 'system' : theme.name.value));
watchEffect(() => {
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light';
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
const searchInput = ref<InstanceType<typeof VTextField>>();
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
  <VApp>
    <header class="topbar">
      <div class="column bar-inner">
        <button class="brand" aria-label="Finevent（财事），返回报道" @click="go('reports')">
          <img :src="mark" alt="" />Finevent（财事）
        </button>
        <nav aria-label="主导航" class="desktop-links">
          <VBtn
            v-for="tab in tabs.slice(0, 2)"
            :key="tab.page"
            :variant="page === tab.page ? 'tonal' : 'text'"
            color="primary"
            elevation="0"
            :aria-current="page === tab.page ? 'page' : undefined"
            @click="go(tab.page)"
            >{{ tab.name }}</VBtn
          >
        </nav>
        <button class="search-launch" @click="go('search')">
          <VIcon :icon="mdiMagnify" aria-hidden="true" />搜索报道
        </button>
        <AccountMenu
          :dark="dark"
          @settings="go('settings')"
          @theme="theme.change(dark ? 'light' : 'dark')"
        />
      </div>
    </header>
    <main class="column">
      <template v-if="page === 'reports' || page === 'results'">
        <h1 ref="heading" tabindex="-1" class="sr-only">
          {{ page === 'reports' ? '报道' : '搜索结果' }}
        </h1>
        <button v-if="page === 'reports'" class="search-launch phone-search" @click="go('search')">
          <VIcon :icon="mdiMagnify" aria-hidden="true" />搜索报道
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
          <VBtn v-else variant="text" color="primary" @click="go('search')"
            ><VIcon :icon="mdiArrowLeft" aria-hidden="true" />修改搜索{{
              applied.q ? ' · ' + applied.q : ''
            }}</VBtn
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
        <VBtn variant="text" @click="go('reports')"
          ><VIcon :icon="mdiArrowLeft" aria-hidden="true" />返回报道</VBtn
        >
        <h1>搜索报道</h1>
        <form class="search-form" @submit.prevent="submit">
          <VTextField
            ref="searchInput"
            :model-value="terms"
            class="keyword"
            aria-label="搜索标题或正文"
            placeholder="搜索标题或正文"
            variant="outlined"
            density="comfortable"
            hide-details
            clearable
            @update:model-value="terms = $event ?? ''"
            @keydown.enter.prevent="!$event.isComposing && submit()"
          />
          <VBtn
            variant="text"
            color="primary"
            :aria-expanded="expanded"
            aria-controls="date-range"
            @click="expanded = !expanded"
            >首次记录范围
            <VIcon aria-hidden="true" :icon="expanded ? mdiChevronUp : mdiChevronDown"
          /></VBtn>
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
          <VBtn class="submit" type="submit" color="primary" elevation="0">查看结果</VBtn>
        </form>
      </section>
      <article v-else-if="page === 'article' && selected" class="page article">
        <VBtn variant="text" @click="returnFromArticle"
          ><VIcon :icon="mdiArrowLeft" aria-hidden="true" />返回{{
            previousList === 'results' ? '搜索结果' : '报道'
          }}</VBtn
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
            <VBtn
              v-for="[value, label] in [
                ['system', '跟随系统'],
                ['light', '日间'],
                ['dark', '夜间'],
              ]"
              :key="value"
              :variant="mode === value ? 'tonal' : 'text'"
              elevation="0"
              color="primary"
              :aria-pressed="mode === value"
              @click="theme.change(value)"
              >{{ label }}</VBtn
            >
          </div>
        </div>
      </section>
    </main>
    <div v-if="topLevel" class="phone-nav">
      <VBottomNavigation
        tag="nav"
        class="bottom-bar"
        aria-label="底部导航"
        :model-value="page"
        grow
        mandatory
        base-color="var(--muted)"
        color="var(--blue)"
        height="64"
        bg-color="surface-container"
        elevation="0"
        border="t"
        @update:model-value="go(String($event))"
      >
        <VBtn
          v-for="tab in tabs"
          :key="tab.page"
          :value="tab.page"
          :active="false"
          :aria-current="page === tab.page ? 'page' : undefined"
        >
          <span class="nav-indicator"><VIcon :icon="tab.icon" aria-hidden="true" size="23" /></span>
          <span class="nav-label">{{ tab.name }}</span>
        </VBtn>
      </VBottomNavigation>
    </div>
  </VApp>
</template>
