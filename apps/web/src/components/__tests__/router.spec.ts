import { describe, expect, it } from 'vitest';
import { createMemoryHistory } from 'vue-router';

import { createAppRouter } from '../../router';

describe('正式页面与通知的 History 地址', () => {
  it.each([
    ['/', '/news'],
    ['/index.html', '/news'],
    ['/news', '/news'],
    ['/news/321', '/news/321'],
    ['/news/search', '/news/search'],
    ['/news/results', '/news/results'],
    ['/news/push', '/news/push'],
    ['/calendar/events/calendar-1', '/calendar/events/calendar-1'],
    ['/calendar/reminders', '/calendar/reminders'],
    ['/ai', '/ai'],
    ['/verification', '/verification/push'],
    ['/verification/push?delivery=42', '/verification/push?delivery=42'],
    ['/settings/notification-devices', '/settings/notification-devices'],
  ])('将 %s 定位到 %s', async (link, path) => {
    const router = createAppRouter(createMemoryHistory());
    await router.push(link);
    expect(router.currentRoute.value.fullPath).toBe(path);
    expect(router.currentRoute.value.matched.at(-1)?.components?.default).toBeDefined();
  });

  it('事件地址只解码一次，送达记录参数保留在查询中', () => {
    const router = createAppRouter(createMemoryHistory());
    expect(router.resolve('/calendar/events/source%2Fitem%26revision%3D2').params.id).toBe(
      'source/item&revision=2',
    );
    const record = router.resolve('/verification/push?delivery=42');
    expect(record.params.tab).toBe('push');
    expect(record.query.delivery).toBe('42');
  });
});
