import { createRouter, type RouterHistory } from 'vue-router';

import PageLoadError from './varlet-reader/PageLoadError.vue';
import Reader from './varlet-reader/PilotReader.vue';
import ReaderSettings from './varlet-reader/ReaderSettings.vue';

declare module 'vue-router' {
  interface RouteMeta {
    settings?: boolean;
    workspace?: 'calendar';
    title?: string;
  }
}

export function createAppRouter(history: RouterHistory) {
  return createRouter({
    history,
    routes: [
      { path: '/', alias: '/index.html', redirect: { name: 'news', hash: '' } },
      { path: '/news', name: 'news', component: Reader },
      { path: '/news/search', name: 'news-search', component: Reader },
      { path: '/news/results', name: 'news-results', component: Reader },
      { path: '/news/:id([1-9][0-9]*)', name: 'news-detail', component: Reader },
      {
        path: '/calendar',
        name: 'calendar',
        component: () => import('./varlet-reader/CalendarReader.vue').catch(() => PageLoadError),
      },
      {
        path: '/settings/trendradar',
        name: 'trendradar-settings',
        component: ReaderSettings,
        meta: { settings: true, title: 'TrendRadar 设置' },
      },
      {
        path: '/settings/news-channels',
        name: 'news-channels',
        component: ReaderSettings,
        meta: { settings: true, title: '采集通道状态' },
      },
      {
        path: '/settings/source-failures',
        name: 'source-failures',
        component: ReaderSettings,
        meta: { settings: true, title: '故障与恢复记录' },
      },
      { path: '/settings', name: 'settings', component: ReaderSettings, meta: { settings: true } },
      {
        path: '/verification',
        name: 'verification-index',
        redirect: { name: 'verification', params: { tab: 'push' } },
      },
      {
        path: '/verification/:tab(push|sources|resources)',
        name: 'verification',
        component: ReaderSettings,
        meta: { settings: true, title: '开发者功能' },
      },
      {
        path: '/ai',
        name: 'ai',
        component: ReaderSettings,
        meta: { settings: true, title: 'AI 设置与预算' },
      },
      {
        path: '/settings/ai-history',
        name: 'ai-history',
        component: ReaderSettings,
        meta: { settings: true, title: 'AI 解读记录' },
      },
      {
        path: '/settings/calendar-sources',
        name: 'calendar-sources',
        component: ReaderSettings,
        meta: { settings: true, title: '日历官方来源' },
      },
      {
        path: '/settings/notification-devices',
        name: 'notification-devices',
        component: ReaderSettings,
        meta: { settings: true, title: '通知设备管理' },
      },
      {
        path: '/settings/appearance',
        name: 'appearance',
        component: ReaderSettings,
        meta: { settings: true, title: '阅读与外观' },
      },
      {
        path: '/news/push',
        name: 'news-push',
        component: ReaderSettings,
        meta: { settings: true, title: '报道关注与推送' },
      },
      {
        path: '/settings/news-notifications',
        name: 'news-notifications',
        component: ReaderSettings,
        meta: { settings: true, title: '报道通知记录' },
      },
      {
        path: '/calendar/reminders',
        name: 'reminders',
        component: ReaderSettings,
        meta: { settings: true, title: '日历提醒设置' },
      },
      {
        path: '/settings/reminder-history',
        name: 'reminder-history',
        component: ReaderSettings,
        meta: { settings: true, title: '事件提醒记录' },
      },
      {
        path: '/calendar/events/:id',
        name: 'calendar-event',
        component: () => import('./varlet-reader/LinkedEventReader.vue').catch(() => PageLoadError),
        meta: { workspace: 'calendar' },
      },
    ],
  });
}
