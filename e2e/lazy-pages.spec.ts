import { expect, test } from '@playwright/test';

test('日历分包等待期间已检查会话，路由就绪后才读取原地址的数据', async ({ page }) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const calendar = '**/assets/CalendarReader-*.js';
  await page.route(calendar, async (route) => {
    await pending;
    await route.continue();
  });
  let sessions = 0;
  let queries = 0;
  await page.route('**/api/v1/session', async (route) => {
    await route.fulfill({ json: { authenticated: true } });
    sessions++;
  });
  await page.route('**/api/v1/calendar?**', (route) => {
    queries++;
    return route.fulfill({ json: { events: [], sources: [] } });
  });
  const requested = page.waitForRequest(calendar);
  try {
    await page.goto('./calendar?panel=new-event', { waitUntil: 'commit' });
    await requested;
    await expect.poll(() => sessions).toBe(1);
    await expect(page.getByLabel('检查登录状态')).toBeVisible();
    await expect(page.getByRole('navigation', { name: '主导航' })).toHaveCount(0);
    expect(queries).toBe(0);
  } finally {
    release();
  }
  await expect(page.getByRole('dialog', { name: '补录事件' })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar\?panel=new-event$/);
  expect(sessions).toBe(1);
  expect(queries).toBe(1);
});

test('会话超时后可重试，未登录时保留日历直达地址并等待登录', async ({ page }) => {
  const requests: string[] = [];
  await page.route('**/api/v1/session', (route) => {
    requests.push('session');
    return route.fulfill({ json: { authenticated: false } });
  });
  await page.route(
    '**/api/v1/session',
    (route) => {
      requests.push('timeout');
      return route.abort('timedout');
    },
    { times: 1 },
  );
  await page.route('**/api/v1/login', (route) => {
    requests.push('login');
    return route.fulfill({ json: { authenticated: true } });
  });
  await page.route('**/api/v1/calendar?**', (route) => {
    requests.push('calendar');
    return route.fulfill({ json: { events: [], sources: [] } });
  });
  await page.goto('./calendar?panel=new-event');
  await expect(page.getByRole('alert')).toContainText('暂时无法连接');
  await page.getByRole('button', { name: '重试', exact: true }).press('Enter');
  await expect(page.getByRole('heading', { name: '登录' })).toBeVisible();
  await expect(page.getByRole('main', { name: '财经日历' })).toHaveCount(0);
  expect(requests).toEqual(['timeout', 'session']);
  await page.getByRole('textbox', { name: '访问密码' }).fill('test-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '补录事件' })).toBeVisible();
  await expect(page).toHaveURL(/\/calendar\?panel=new-event$/);
  expect(requests).toEqual(['timeout', 'session', 'login', 'calendar']);
});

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
