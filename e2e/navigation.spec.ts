import { expect, type Page } from '@playwright/test';

import { blankEvent, type CalendarEvent, type FundDraft } from '../apps/web/src/calendar.js';
import type { NewsEntry } from '../apps/web/src/news.js';
import { test } from './previous-client.js';
import { openSettings, returnFromDetail } from './reader-devices.js';

async function login(page: Page, link = './') {
  await page.goto(link);
  await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('.app-shell:not(.login-shell)')).toBeVisible();
}

async function newsFixture(page: Page) {
  const item: NewsEntry = {
    id: 701,
    source: 'wallstreetcn',
    source_id: 'navigation-test',
    title: '导航测试报道',
    content: '导航测试来源正文。',
    url: 'https://example.org/news/701',
    published_at: 0,
    first_seen: 1,
    last_seen: 1,
    source_observed_at: 1,
    ingested_at: 1,
    updated_at: 1,
    version: 1,
    baseline: false,
    classification: null,
  };
  await page.route('**/api/v1/news**', (route) => {
    const path = new URL(route.request().url()).pathname.split('/').pop();
    if (path === 'meta')
      return route.fulfill({
        json: {
          categories: [],
          industries: [],
          sources: [],
          rule_version: 'test',
          collection_enabled: false,
          trendradar_enabled: false,
          server_time: 1,
          channels: [],
        },
      });
    if (path === 'news')
      return route.fulfill({ json: { items: [item], next: '', watermark: 1, backlog: 0 } });
    if (path === '701')
      return route.fulfill({
        json: { item, revisions: [], related: [], revision_more: false, relation_scope: '' },
      });
    if (path === 'calendar-links') return route.fulfill({ json: { items: [], next: 0 } });
    if (path === 'analysis') return route.fulfill({ json: { job: null } });
    return route.continue();
  });
}

async function createEvent(page: Page) {
  const response = await page.request.post('api/v1/calendar', {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      ...blankEvent(),
      title: '导航测试事件',
      kind: 'other',
      start: '2026-11-09',
      end: '2026-11-09',
      precision: 'date',
      url: 'https://example.org/calendar',
      evidence: '导航测试依据。',
    },
  });
  expect(response.ok()).toBe(true);
  return (await response.json()) as CalendarEvent;
}

test('工作区与验证页：浏览器前进后退、刷新、键盘和默认首页', async ({ page }) => {
  await login(page);
  await expect(page).toHaveURL(/#\/news$/);
  await page.getByRole('link', { name: '财经日历', exact: true }).click();
  await expect(page.getByRole('heading', { name: '财经日历', exact: true })).toBeFocused();
  await page.getByRole('link', { name: '报道', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#news-heading')).toBeFocused();
  await openSettings(page);
  await page.getByRole('link', { name: 'AI 设置与预算', exact: true }).click();
  await expect(page.locator('#ai-heading')).toBeFocused();
  await openSettings(page);
  await page.getByRole('link', { name: '设备、测试通知与诊断', exact: true }).click();
  await expect(page).toHaveURL(/#\/verification\/push$/);
  await page.getByRole('button', { name: '02 采集时效' }).click();
  await expect(page.locator('#sources-title')).toBeVisible();
  await page.getByRole('button', { name: '03 资源共存' }).click();
  await expect(page.locator('#resources-title')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#sources-title')).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/#\/verification\/sources$/);
  await expect(page.getByRole('heading', { name: '开发者功能', exact: true })).toBeFocused();
  await page.goForward();
  await expect(page.locator('#resources-title')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#sources-title')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#push-title')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('link', { name: '设备、测试通知与诊断', exact: true })).toBeFocused();
  await page.goBack();
  await expect(page.locator('#ai-heading')).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('link', { name: 'AI 设置与预算', exact: true })).toBeFocused();
  await page.goBack();
  await expect(page.locator('#news-heading')).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('heading', { name: '财经日历', exact: true })).toBeFocused();
});

test('日历：旧通知链接只占一次历史，返回保留筛选、月份和焦点', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-09T04:00:00Z'));
  await login(page, './#/calendar');
  const event = await createEvent(page);
  await page.reload();
  await page.getByLabel('事件类别').selectOption(event.kind);
  await page.getByRole('button', { name: '事件', exact: true }).click();
  await page.evaluate((id) => {
    window.location.hash = `event=${id}`;
  }, event.id);
  await expect(page).toHaveURL(new RegExp(`#/calendar/events/${event.id}$`));
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/#\/calendar$/);
  await expect(page.getByLabel('事件类别')).toHaveValue(event.kind);
  await expect(page.locator(`#calendar-event-${event.id}`)).toBeFocused();
  await page.goForward();
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  await returnFromDetail(page, '返回财经日历');
  await expect(page.locator(`#calendar-event-${event.id}`)).toBeFocused();
  await page.getByLabel('事件类别').selectOption('macro');
  await page.evaluate((id) => {
    window.location.hash = `event=${id}`;
  }, event.id);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeFocused();
  await returnFromDetail(page, '返回财经日历');
  await expect(page.getByRole('heading', { name: '财经日历', exact: true })).toBeFocused();
  await page.getByRole('button', { name: '下个月' }).click();
  await page.getByRole('link', { name: '报道', exact: true }).click();
  await expect(page.locator('#news-heading')).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('heading', { name: '2026 年 12 月' })).toBeVisible();
  await expect(page.getByLabel('事件类别')).toHaveValue('macro');
  await page.screenshot({
    path: testInfo.outputPath('router-desktop-calendar.png'),
    fullPage: true,
  });
});

test('新闻：登录前旧深链接、直接返回、历史恢复与窄屏键盘', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 393, height: 852 });
  await newsFixture(page);
  await login(page, './#news=701');
  await expect(page).toHaveURL(/#\/news\/701$/);
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  const historyLength = await page.evaluate(() => window.history.length);
  await returnFromDetail(page, '返回报道列表');
  await expect(page).toHaveURL(/#\/news$/);
  expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
  await page.getByRole('button', { name: '搜索报道' }).click();
  await page.getByLabel('标题或正文').fill('导航');
  await page.getByLabel('标题或正文').press('Enter');
  await page.getByRole('button', { name: '导航测试报道', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  await page.goBack();
  await expect(page.locator('#news-item-701')).toBeFocused();
  await expect(page.getByRole('button', { name: '修改搜索' })).toHaveText('导航');
  await page.goForward();
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  await expect(page.getByRole('navigation', { name: '主导航' })).toHaveCount(0);
  await page.getByRole('button', { name: '返回搜索结果' }).press('Enter');
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await openSettings(page);
  await page.getByRole('link', { name: '报道关注与推送', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/news\/push$/);
  await expect(page.locator('#news-settings-heading')).toBeFocused();
  await page.goBack();
  await expect(page.getByRole('link', { name: '报道关注与推送', exact: true })).toBeFocused();
  await page.goBack();
  await expect(page.locator('#news-item-701')).toBeFocused();
  await page.getByRole('link', { name: '财经日历', exact: true }).click();
  await expect(page.getByRole('heading', { name: '财经日历', exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.locator('#news-item-701')).toBeFocused();
  await expect(page).toHaveURL(/#\/news$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: testInfo.outputPath('router-mobile-news.png'), fullPage: true });
});

test('草稿与失败路径：已打开应用接收旧链接、刷新、重试与无效地址', async ({ page }) => {
  await login(page);
  const response = await page.request.post('api/v1/fund-drafts', {
    headers: { Origin: new URL(page.url()).origin },
    data: {
      text: '基金代码：123456。开放赎回时间为2026年11月2日至2026年11月6日。',
      url: 'https://example.org/fund',
    },
  });
  expect(response.ok()).toBe(true);
  const draft = (await response.json()) as FundDraft;
  await openSettings(page);
  await page.getByRole('link', { name: 'AI 设置与预算', exact: true }).click();
  await expect(page.locator('#ai-heading')).toBeFocused();
  await page.evaluate((id) => {
    window.location.hash = `draft=${id}`;
  }, draft.id);
  await expect(page).toHaveURL(new RegExp(`#/calendar/fund/${draft.id}$`));
  await expect(page.getByLabel('基金代码', { exact: true })).toHaveValue('123456');
  await page.goBack();
  await expect(page.locator('#ai-heading')).toBeVisible();
  await page.goForward();
  await page.reload();
  await expect(page.getByLabel('基金代码', { exact: true })).toHaveValue('123456');
  const event = await createEvent(page);
  await page.route(`**/api/v1/calendar/${event.id}`, (route) =>
    route.fulfill({ status: 503, json: { error: '导航测试暂时失败' } }),
  );
  await page.evaluate((id) => {
    window.location.hash = `event=${id}`;
  }, event.id);
  await expect(page.getByRole('alert')).toContainText('导航测试暂时失败');
  await page.unroute(`**/api/v1/calendar/${event.id}`);
  await page.getByRole('button', { name: '重试页面' }).click();
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  await page.evaluate(() => {
    window.location.hash = '/unknown-page';
  });
  await expect(page.getByRole('heading', { name: '找不到这个页面' })).toBeFocused();
  await page.getByRole('link', { name: '返回财经日历' }).click();
  await expect(page).toHaveURL(/#\/calendar$/);
});

test('快速切换事件：迟到的详情响应不覆盖当前位置和焦点', async ({ page }) => {
  await login(page);
  const event = await createEvent(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/calendar/slow-event', async (route) => {
    await pending;
    await route.fulfill({
      json: { event: { ...event, id: 'slow-event', title: '迟到的旧详情' }, revisions: [] },
    });
  });
  const requested = page.waitForRequest('**/api/v1/calendar/slow-event');
  await page.evaluate(() => {
    window.location.hash = 'event=slow-event';
  });
  await requested;
  await page.evaluate((id) => {
    window.location.hash = `event=${id}`;
  }, event.id);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
  const responded = page.waitForResponse('**/api/v1/calendar/slow-event');
  release();
  await responded;
  await expect(page.getByRole('heading', { name: '迟到的旧详情' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeFocused();
});

test('桌面顶栏：账户菜单键盘、跨页搜索和延迟加载保留输入焦点', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 900 });
  await login(page, './#/settings');
  const account = page.getByRole('button', { name: '账户菜单' });
  await account.press('Enter');
  const settings = page.getByRole('menuitem', { name: '设置' });
  await expect(settings).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: '退出登录' })).toBeFocused();
  await page.keyboard.press('/');
  await expect(page).toHaveURL(/#\/settings$/);
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  await expect(settings).toBeHidden();
  let release!: () => void;
  const delayed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/news/meta', async (route) => {
    await delayed;
    await route.fulfill({ json: { categories: [], industries: [], sources: [] } });
  });
  await account.dispatchEvent('keydown', { key: '/', isComposing: true, bubbles: true });
  await expect(page).toHaveURL(/#\/settings$/);
  await page.keyboard.press('/');
  const input = page.getByRole('searchbox', { name: '标题或正文' });
  await expect(input).toBeFocused();
  await input.fill('央行');
  await input.press('/');
  await expect(input).toHaveValue('央行/');
  const response = page.waitForResponse('**/api/v1/news/meta');
  release();
  await response;
  await expect(input).toBeFocused();
  const length = await page.evaluate(() => history.length);
  await account.focus();
  await page.keyboard.press('/');
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('央行/');
  expect(await page.evaluate(() => history.length)).toBe(length);
});

test('导航断点、底部安全区、末行及手机退出', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 850, height: 844 });
  await login(page, './#/settings');
  const header = page.locator('.desktop-mast');
  await expect(header).toBeVisible();
  expect((await header.boundingBox())!.height).toBe(72);
  await page.setViewportSize({ width: 849, height: 844 });
  const bottom = page.getByRole('navigation', { name: '主导航' });
  await expect(header).toBeHidden();
  await expect(bottom.getByRole('link', { name: '设置' })).toHaveAttribute('aria-current', 'page');
  expect((await bottom.getByRole('link').first().boundingBox())!.width).toBeCloseTo(849 / 3, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  for (const inset of [0, 34]) {
    await page
      .locator('.app-shell')
      .evaluate(
        (shell, px) => (shell as HTMLElement).style.setProperty('--safe-bottom', px + 'px'),
        inset,
      );
    const bar = (await bottom.boundingBox())!;
    expect(bar.height).toBe(64 + inset);
    expect(bar.y + bar.height).toBe(844);
    const current = bottom.getByRole('link', { name: '设置' });
    const pill = current.locator('.nav-pill');
    const pillBox = (await pill.boundingBox())!;
    expect(pillBox).toMatchObject({ y: bar.y + 6, width: 56, height: 32 });
    await expect(pill).toHaveCSS('border-radius', '16px');
    expect(await pill.locator('.v-icon').boundingBox()).toMatchObject({ width: 24, height: 24 });
    const label = current.getByText('设置', { exact: true });
    const labelBox = (await label.boundingBox())!;
    expect(labelBox.y).toBe(pillBox.y + pillBox.height + 4);
    expect(bar.y + bar.height - inset - labelBox.y - labelBox.height).toBe(6);
    const logout = page.getByRole('button', { name: '退出登录' });
    await page.locator('#workspace-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const box = (await logout.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
  }
  for (const [scheme, accent, highlight] of [
    ['light', 'rgb(24, 90, 188)', 'rgb(234, 241, 251)'],
    ['dark', 'rgb(155, 194, 255)', 'rgb(37, 50, 70)'],
  ] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const current = bottom.locator('[aria-current="page"]');
    await expect(current.locator('.nav-pill')).toHaveCSS('background-color', highlight);
    await expect(current.locator('.v-icon')).toHaveCSS('color', accent);
    await expect(current.locator('.nav-label')).toHaveCSS('color', accent);
  }
  await page.screenshot({ path: testInfo.outputPath('settings-safe-area.png') });
  await page.getByRole('button', { name: '退出登录' }).click();
  await expect(page.getByRole('heading', { name: '登录' })).toBeVisible();
  await expect(bottom).toHaveCount(0);
});

test('生产样式策略下的主题和主屏品牌资源', async ({ page }) => {
  await page.route('**/finevent/', async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: {
        ...response.headers(),
        'Content-Security-Policy':
          "default-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
      },
    });
  });
  await page.addInitScript(() => localStorage.setItem('finevent.appearance', 'dark'));
  await page.goto('./#/settings');
  await expect(page).toHaveTitle(/Finevent（财事）/);
  const submit = page.getByRole('button', { name: '登录', exact: true });
  await expect(submit).toHaveCSS('background-color', 'rgb(155, 194, 255)');
  await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
  await submit.click();
  await page.getByRole('button', { name: '日间' }).click();
  await page.getByRole('button', { name: '账户菜单' }).press('Enter');
  const menu = page.getByRole('menu', { name: '账户' });
  await expect(menu).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const manifest = await (await page.request.get('manifest.webmanifest')).json();
  expect(manifest).toMatchObject({
    id: '/finevent/',
    start_url: '/finevent/',
    scope: '/finevent/',
    display: 'standalone',
    name: 'Finevent（财事）',
  });
  const maskable = manifest.icons.find((icon: { purpose: string }) => icon.purpose === 'maskable');
  expect((await page.request.get(maskable.src)).ok()).toBe(true);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    'href',
    '/finevent/apple-touch-icon.png',
  );
});
