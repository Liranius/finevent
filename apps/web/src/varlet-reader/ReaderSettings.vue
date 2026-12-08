<script setup lang="ts">
import {
  Alert as VarAlert,
  Card as VarCard,
  Cell as VarCell,
  Icon as VarIcon,
  Loading as VarLoading,
  Ripple as vRipple,
  SegmentedButton as VarSegmentedButton,
  SegmentedButtons as VarSegmentedButtons,
} from '@varlet/ui';
import { defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import type { AIPriceStatus } from '../ai';
import { api } from '../api';
import { sectionBack } from '../workspace-navigation';
import PageLoadError from './PageLoadError.vue';
import { appearance, appearanceOptions, fontOptions, readingFont } from './reading-preferences';
import { useCalendarRefresh } from './use-calendar-refresh';

function settingsPanel<K extends keyof typeof import('./settings-panels')>(name: K) {
  return defineAsyncComponent({
    loader: async () => (await import('./settings-panels'))[name],
    loadingComponent: VarLoading,
    errorComponent: PageLoadError,
  });
}

const AIBudgetSettings = settingsPanel('AIBudgetSettings');
const AIHistory = settingsPanel('AIHistory');
const CalendarOfficialSources = settingsPanel('CalendarOfficialSources');
const CalendarReminderPreferences = settingsPanel('CalendarReminderPreferences');
const NewsChannelStatus = settingsPanel('NewsChannelStatus');
const NewsPushPreferences = settingsPanel('NewsPushPreferences');
const NotificationDevices = settingsPanel('NotificationDevices');
const NotificationHistory = settingsPanel('NotificationHistory');
const ReadingSizeSlider = settingsPanel('ReadingSizeSlider');
const SourceFailureHistory = settingsPanel('SourceFailureHistory');
const TrendRadarPreferences = settingsPanel('TrendRadarPreferences');
const DeveloperDiagnostics = defineAsyncComponent(() => import('./DeveloperDiagnostics.vue'));

defineProps<{ loggingOut?: boolean }>();
defineEmits<{ logout: []; expired: [] }>();
const route = useRoute();
const router = useRouter();
const index = route.name === 'settings';
const review = ref<AIPriceStatus['pricing']>();
async function checkReview() {
  if (!index) return;
  try {
    review.value = (await api<AIPriceStatus>('ai/pricing')).pricing;
  } catch {
    // The settings directory stays usable offline and with older servers.
  }
}
onMounted(checkReview);
useCalendarRefresh(() => void checkReview(), 60_000);
const title = route.meta.title ?? '设置';
const scrollport = ref<HTMLElement>();
const pageHeading = ref<HTMLHeadingElement>();
const titleOpacity = ref(0);
let resize: ResizeObserver | undefined;
defineExpose({ titleOpacity });

function updateTitleOpacity() {
  if (index || !scrollport.value || !pageHeading.value) return;
  const { top, height } = pageHeading.value.getBoundingClientRect();
  titleOpacity.value = height
    ? Math.min(1, Math.max(0, (scrollport.value.getBoundingClientRect().top - top) / height))
    : 0;
}
const history = router.options.history;
const parent = sectionBack(router, route);
const parentHref = router.resolve(
  parent.label !== '设置' && typeof history.state.back === 'string'
    ? history.state.back
    : { name: 'settings' },
).href;
const sections = [
  {
    title: '阅读',
    entries: [
      {
        name: 'appearance',
        label: '阅读与外观',
        description: '日夜模式、正文字号和字体',
        icon: 'white-balance-sunny',
      },
    ],
  },
  {
    title: '通知与提醒',
    entries: [
      {
        name: 'news-push',
        label: '报道关注与推送',
        description: '选择关注类别、行业和接收设备',
        icon: 'bell-outline',
      },
      {
        name: 'news-notifications',
        label: '报道通知记录',
        description: '查看报道推送的送达状态和原文',
        icon: 'file-document-outline',
      },
      {
        name: 'reminders',
        label: '日历提醒设置',
        description: '选择提醒时间、关注范围和接收设备',
        icon: 'bell-outline',
      },
      {
        name: 'reminder-history',
        label: '事件提醒记录',
        description: '查看日历提醒的送达状态和对应事件',
        icon: 'calendar-month-outline',
      },
      {
        name: 'notification-devices',
        label: '通知设备管理',
        description: '连接、停用或移出接收通知的设备',
        icon: 'cellphone',
      },
    ],
  },
  {
    title: '来源状态',
    entries: [
      {
        name: 'trendradar-settings',
        label: 'TrendRadar 设置',
        description: '启停新闻来源，编辑日报关键词',
        icon: 'format-list-checkbox',
      },
      {
        name: 'news-channels',
        label: '采集通道状态',
        description: '查看报道来源的最近采集、失败与缺口',
        icon: 'wifi',
      },
      {
        name: 'source-failures',
        label: '故障与恢复记录',
        description: '按来源查看采集异常和恢复时间',
        icon: 'history',
      },
      {
        name: 'calendar-sources',
        label: '日历官方来源',
        description: '核对同步时间、覆盖日期与官方快照',
        icon: 'calendar-month-outline',
      },
    ],
  },
  {
    title: 'AI 解读',
    entries: [
      {
        name: 'ai',
        label: 'AI 设置与预算',
        description: '调整解读范围，查看月度预算和用量',
        icon: 'cog-outline',
      },
      {
        name: 'ai-history',
        label: 'AI 解读记录',
        description: '查看近期解读、输入快照和调用费用',
        icon: 'history',
      },
    ],
  },
  {
    title: '开发者功能',
    entries: [
      {
        name: 'verification-index',
        label: '开发者功能',
        description: '发送测试提醒，核对采集时效和资源采样',
        icon: 'code-json',
      },
    ],
  },
];
const groups = [
  { title: '外观', label: '显示模式', choice: appearance, options: appearanceOptions },
  { title: '正文', label: '字体', choice: readingFont, options: fontOptions, showSize: true },
];

function openEntry(name: string) {
  history.replace(route.fullPath, {
    settingsEntry: name,
    settingsScroll: scrollport.value?.scrollTop ?? 0,
  });
  void router.push({
    name,
    state: {
      reportView: history.state.reportView,
      calendarReader: history.state.calendarReader,
      ...(name === 'verification-index' ? { verificationIndex: history.state.position } : {}),
    },
  });
}

// Varlet clips the segmented control at its rounded border. Forward taps in its outer padding.
function selectFromPadding(event: MouseEvent) {
  const target = event.currentTarget as HTMLElement;
  for (const button of target.querySelectorAll('button')) {
    const { left, right } = button.getBoundingClientRect();
    if (event.clientX >= left && event.clientX < right) {
      button.focus({ preventScroll: true });
      button.click();
      return;
    }
  }
}

onMounted(() => {
  if (!index && scrollport.value && pageHeading.value) {
    resize = new ResizeObserver(updateTitleOpacity);
    resize.observe(scrollport.value);
    resize.observe(pageHeading.value);
    updateTitleOpacity();
  }
  if (index && typeof history.state.settingsScroll === 'number' && scrollport.value) {
    scrollport.value.scrollTop = history.state.settingsScroll;
    const entry = history.state.settingsEntry;
    document
      .getElementById('setting-' + (typeof entry === 'string' ? entry : 'appearance'))
      ?.focus({ preventScroll: true });
  } else if (history.state.back && scrollport.value) {
    const heading = Array.from(scrollport.value.querySelectorAll('h1')).find(
      (element) => element.getClientRects().length,
    );
    (heading ?? scrollport.value).focus({ preventScroll: true });
  }
});
onUnmounted(() => resize?.disconnect());
</script>

<template>
  <main
    ref="scrollport"
    tabindex="-1"
    class="reader-scroll"
    :class="{ 'reader-list': index }"
    :aria-label="title"
    @scroll.passive="updateTitleOpacity"
  >
    <div class="reading-column settings-column" :class="{ 'appearance-column': !index }">
      <nav v-if="!index" class="settings-crumb" aria-label="面包屑">
        <a
          :href="parentHref"
          :aria-label="'返回' + parent.label"
          @click.left.exact.prevent="parent.go()"
          >{{ parent.label }}</a
        >
        <span aria-hidden="true"> / </span>
        <h1 tabindex="-1" aria-current="page">{{ title }}</h1>
      </nav>
      <h1 ref="pageHeading" class="settings-heading" tabindex="-1">
        {{ title }}
      </h1>
      <template v-if="index">
        <VarAlert
          v-if="review && review.state !== 'current'"
          type="warning"
          variant="tonal"
          role="status"
        >
          {{
            review.state === 'expired'
              ? 'AI 价格复核已到期，调用已暂停。'
              : 'AI 价格将在 ' + review.prices_valid_until + ' 北京时间零点到期。'
          }}
          <a :href="router.resolve({ name: 'ai' }).href" @click.left.exact.prevent="openEntry('ai')"
            >去复核价格</a
          >
        </VarAlert>
        <VarCard
          v-for="section in sections"
          :key="section.title"
          role="region"
          :aria-label="section.title"
          variant="filled"
          class="settings-group"
        >
          <a
            v-for="(entry, i) in section.entries"
            :id="'setting-' + entry.name"
            :key="entry.name"
            v-ripple
            class="settings-entry"
            :href="router.resolve({ name: entry.name }).href"
            :aria-label="entry.label"
            @click.left.exact.prevent="openEntry(entry.name)"
          >
            <VarCell
              :icon="entry.icon"
              :title="entry.label"
              title-class="settings-entry-title"
              :description="entry.description"
              :border="i < section.entries.length - 1"
            >
              <template #extra><VarIcon name="chevron-right" aria-hidden="true" /></template>
            </VarCell>
          </a>
        </VarCard>
        <VarCard
          role="region"
          aria-label="账户"
          variant="filled"
          class="settings-group settings-logout"
        >
          <button
            v-ripple="{ disabled: loggingOut }"
            type="button"
            class="settings-entry"
            aria-label="退出登录"
            :aria-busy="loggingOut"
            :disabled="loggingOut"
            @click="$emit('logout')"
          >
            <VarCell
              icon="logout"
              namespace="finevent"
              title="退出登录"
              title-class="settings-entry-title"
            >
              <template v-if="loggingOut" #extra
                ><VarLoading size="small" aria-hidden="true"
              /></template>
            </VarCell>
          </button>
        </VarCard>
      </template>
      <template v-else-if="route.name === 'appearance'">
        <VarCard variant="outlined">
          <figure class="reading-preview" aria-labelledby="reading-preview-label">
            <figcaption id="reading-preview-label">
              <VarIcon name="file-document-outline" :size="18" aria-hidden="true" />正文预览
            </figcaption>
            <p class="story-text report-copy">
              债券收益率的变化通常用基点表示。假设一只 10 年期国债的收益率从 2.15% 降至
              2.05%，降幅是 0.10 个百分点，也就是 10 个基点。
            </p>
          </figure>
        </VarCard>
        <section
          v-for="group in groups"
          :key="group.title"
          :aria-label="group.title"
          class="appearance-section"
        >
          <h2>{{ group.title }}</h2>
          <VarCard v-if="group.showSize" variant="filled" class="reading-size-row">
            <div class="reading-size-content">
              <VarCell
                ><span id="reading-size-label" class="appearance-row-title">字号</span></VarCell
              >
              <ReadingSizeSlider />
            </div>
          </VarCard>
          <VarCard variant="filled">
            <VarCell :title="group.label" title-class="appearance-row-title">
              <template #extra>
                <VarSegmentedButtons
                  v-model="group.choice.value"
                  :aria-label="group.label"
                  class="settings-choice-target"
                  size="small"
                  @click.self="selectFromPadding"
                >
                  <VarSegmentedButton
                    v-for="option in group.options"
                    :key="option.value"
                    :checked-value="option.value"
                    :aria-label="option.label"
                    >{{ option.label }}</VarSegmentedButton
                  >
                </VarSegmentedButtons>
              </template>
            </VarCell>
          </VarCard>
        </section>
      </template>
      <AIBudgetSettings v-else-if="route.name === 'ai'" @expired="$emit('expired')" />
      <DeveloperDiagnostics v-else-if="route.name === 'verification'" @expired="$emit('expired')" />
      <AIHistory v-else-if="route.name === 'ai-history'" @expired="$emit('expired')" />
      <NewsPushPreferences v-else-if="route.name === 'news-push'" @expired="$emit('expired')" />
      <NotificationDevices
        v-else-if="route.name === 'notification-devices'"
        @expired="$emit('expired')"
      />
      <CalendarReminderPreferences
        v-else-if="route.name === 'reminders'"
        @expired="$emit('expired')"
      />
      <TrendRadarPreferences
        v-else-if="route.name === 'trendradar-settings'"
        @expired="$emit('expired')"
      />
      <NewsChannelStatus v-else-if="route.name === 'news-channels'" @expired="$emit('expired')" />
      <CalendarOfficialSources
        v-else-if="route.name === 'calendar-sources'"
        @expired="$emit('expired')"
      />
      <SourceFailureHistory
        v-else-if="route.name === 'source-failures'"
        @expired="$emit('expired')"
      />
      <NotificationHistory
        v-else
        :reports="route.name === 'news-notifications'"
        @expired="$emit('expired')"
      />
    </div>
  </main>
</template>
