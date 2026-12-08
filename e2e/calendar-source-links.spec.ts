import { expect, test } from '@playwright/test';

import { blankEvent } from '../apps/web/src/calendar.js';

// Exercise the current reader. The compatibility suite serves the frozen pre-Varlet client.
for (const width of [1280, 393]) {
  test(`事件详情可用键盘往返原文和发布机构链接（${width}px）`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    const event = {
      ...blankEvent(),
      id: 'retail-release',
      title: '美国零售销售（初值）',
      source: 'nyfed',
      start: '2026-11-17',
      end: '2026-11-17',
      url: 'https://example.org/calendar',
      provenance: { mode: 'supplement', authority_url: 'https://example.org/release' },
    };
    await page.route('**/api/v1/session', (route) =>
      route.fulfill({ json: { authenticated: true } }),
    );
    await page.route('**/api/v1/calendar/' + event.id, (route) =>
      route.fulfill({ json: { event, revisions: [] } }),
    );
    await page.route('**/api/v1/calendar/' + event.id + '/news-links?**', (route) =>
      route.fulfill({ json: { items: [], next: 0 } }),
    );
    await page.route('**/api/v1/reminders/events/' + event.id, (route) =>
      route.fulfill({
        json: { enabled: false, followed: false, override: null, active_devices: 0, upcoming: [] },
      }),
    );

    await page.goto('./calendar/events/' + event.id);
    const original = page.getByRole('link', { name: '事件原文' });
    const authority = page.getByRole('link', { name: '前往发布机构核对' });
    await expect(original).toHaveAttribute('href', event.url);
    await expect(authority).toHaveAttribute('href', event.provenance.authority_url);
    await page.getByRole('heading', { level: 1, name: event.title }).focus();
    await page.keyboard.press('Tab');
    await expect(original).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(authority).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(original).toBeFocused();
  });
}
