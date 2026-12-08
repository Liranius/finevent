import { expect, test } from '@playwright/test';

test('设置目录无需下载子页，子页资源失败后可重试并恢复原入口', async ({ page }) => {
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { authenticated: true } }),
  );
  await page.route('**/api/v1/ai/pricing', (route) =>
    route.fulfill({ json: { pricing: null, devices: [] } }),
  );
  const panels = '**/assets/settings-panels-*.js';
  const requests: string[] = [];
  await page.route(panels, (route) => {
    requests.push(route.request().url());
    return route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } });
  });
  await page.goto('./settings');
  const entry = page.getByRole('link', { name: '阅读与外观' });
  await expect(entry).toBeVisible();
  expect(requests).toHaveLength(0);
  await entry.press('Enter');
  await expect(page.getByRole('alert')).toContainText('页面资源加载失败');
  await expect(page).toHaveURL(/\/settings\/appearance$/);
  await page.unroute(panels);
  await page.getByRole('button', { name: '重试', exact: true }).press('Enter');
  await expect(page.getByRole('slider', { name: '字号' })).toBeVisible();
  await page.goBack();
  await expect(entry).toBeFocused();
});

test('日历分包加载失败后保留直达地址，重试打开原补录弹层', async ({ page }) => {
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { authenticated: true } }),
  );
  await page.route('**/api/v1/calendar?**', (route) =>
    route.fulfill({ json: { events: [], sources: [] } }),
  );
  const calendar = '**/assets/CalendarReader-*.js';
  await page.route(calendar, (route) =>
    route.fulfill({ status: 503, headers: { 'Cache-Control': 'no-store' } }),
  );
  await page.goto('./calendar?panel=new-event');
  await expect(page.getByRole('alert')).toContainText('页面资源加载失败');
  await page.unroute(calendar);
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '补录事件' })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar\?panel=new-event$/);
});
