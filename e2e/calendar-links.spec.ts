import { expect, type Page, type TestInfo, type Locator } from '@playwright/test';

import type { CalendarLink } from '../apps/web/src/calendar-links.js';
import type { CalendarEvent } from '../apps/web/src/calendar.js';
import type { NewsEntry } from '../apps/web/src/news.js';
import { test, trackPanelFocus } from './previous-client.js';
import { returnFromDetail } from './reader-devices.js';

// Browser fixtures exercise interaction; Go tests cover actual transactions and persistence.
async function setup(page: Page, start: 'news' | 'calendar' = 'news') {
  const event: CalendarEvent = {
    id: 'link-event',
    source: 'manual',
    source_id: 'fixture',
    title: '测试事件：美国 CPI 发布',
    kind: 'other',
    start: '2026-11-05',
    end: '2026-11-05',
    timezone: 'Asia/Shanghai',
    precision: 'date',
    status: 'confirmed',
    importance: 2,
    url: 'https://example.org/calendar',
    evidence: '测试事件依据：11 月 5 日发布 CPI。',
    fund_code: '',
    conditions: '',
    version: 1,
    updated_at: 1,
  };
  const news: NewsEntry = {
    id: 501,
    source: 'wallstreetcn',
    source_id: 'fixture',
    title: '测试报道：美国 CPI 发布安排',
    content: '测试新闻正文。报道明确讨论本次发布安排。',
    url: 'https://example.org/news',
    published_at: 0,
    first_seen: 1,
    last_seen: 1,
    source_observed_at: 0,
    ingested_at: 1,
    updated_at: 1,
    version: 1,
    baseline: false,
    classification: null,
  };
  const state = {
    event,
    news,
    links: [] as CalendarLink[],
    fail: false,
    conflict: false,
    searches: [] as URLSearchParams[],
    queries: [] as URLSearchParams[],
  };
  await page.route('**/api/v1/news**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/calendar-links') || path.includes('/calendar-links/')) {
      if (state.fail)
        return route.fulfill({ status: 503, json: { error: '测试：关联服务暂时不可用' } });
      if (route.request().method() === 'PUT') {
        if (state.conflict)
          return route.fulfill({
            status: 409,
            json: { error: '报道、事件或关联已变更，请刷新后重新核对' },
          });
        const input = route.request().postDataJSON() as { note: string };
        state.links = [
          {
            id: 2,
            news: structuredClone(news),
            event: structuredClone(event),
            note: input.note,
            confirmed_at: 1,
            news_snapshot: structuredClone(news),
            event_snapshot: structuredClone(event),
            changed: false,
          },
        ];
        return route.fulfill({ json: { saved: true } });
      }
      if (route.request().method() === 'DELETE') {
        state.links = [];
        return route.fulfill({ json: { saved: true } });
      }
      return route.fulfill({ json: { items: state.links, next: 0 } });
    }
    if (path.endsWith('/analysis')) return route.fulfill({ json: { job: null } });
    if (path.endsWith('/meta'))
      return route.fulfill({
        json: {
          categories: [],
          industries: [],
          sources: ['wallstreetcn'],
          channels: [],
          server_time: 1,
          rule_version: 'test',
          collection_enabled: false,
          trendradar_enabled: false,
        },
      });
    if (path.endsWith('/changes'))
      return route.fulfill({ json: { changed: 0, watermark: 1, reset: false } });
    if (path.endsWith('/501'))
      return route.fulfill({
        json: {
          item: news,
          revisions: [],
          related: [],
          revision_more: false,
          relation_scope: '测试',
        },
      });
    if (path.endsWith('/news')) {
      state.queries.push(url.searchParams);
      return route.fulfill({ json: { items: [news], next: '', watermark: 1, backlog: 0 } });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/calendar-link-search?**', (route) => {
    const q = new URL(route.request().url()).searchParams;
    state.searches.push(q);
    return route.fulfill({ json: { items: q.get('q') === '无匹配' ? [] : [event], more: false } });
  });
  await page.route('**/api/v1/calendar/link-event', (route) =>
    route.fulfill({ json: { event, revisions: [] } }),
  );
  await page.route('**/api/v1/calendar/link-event/news-links?**', (route) =>
    route.fulfill({ json: { items: state.links, next: 0 } }),
  );
  await page.route('**/api/v1/reminders/events/link-event', (route) =>
    route.fulfill({
      json: {
        event_id: event.id,
        followed: false,
        override: null,
        settings_enabled: false,
        plans: [],
      },
    }),
  );
  await page.goto(start === 'calendar' ? './#/calendar' : './#news');
  await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  if (start === 'calendar') return state;
  await page.getByRole('button', { name: '搜索报道' }).click();
  await page.getByLabel('标题或正文').fill('CPI');
  await page.getByLabel('标题或正文').press('Enter');
  await page.getByRole('button', { name: news.title, exact: true }).click();
  return state;
}

async function linkAction(page: Page, action: '编辑关联' | '解除关联') {
  await page.getByRole('button', { name: /更多关联操作/ }).click();
  await page.getByRole('menuitem', { name: action }).click();
}

test('事件关联：核对、双向详情、筛选保留、解除与窄屏键盘', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const state = await setup(page);
  const panel = page.getByRole('region', { name: '关联事件', exact: true });
  const add = panel.getByRole('button', { name: '关联已有事件' });
  const picker = page.getByRole('dialog');
  await expect(panel.getByRole('link')).toHaveCount(0);
  await add.press('Enter');
  await expect(picker.getByLabel('事件标题或基金代码')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(picker).toBeHidden();
  await expect(add).toBeFocused();
  expect(state.searches).toHaveLength(0);
  await add.click();
  await expect(picker).toBeVisible();
  await page.goBack();
  await expect(picker).toBeHidden();
  await expect(page).toHaveURL(/news\/501$/);
  await add.click();
  // 弹层入场结束后会聚焦搜索框，过早填写日期会把输入送到搜索框。
  await expect(picker.getByRole('searchbox')).toBeVisible();
  await expect(picker.getByRole('searchbox')).toBeFocused();
  await picker.getByLabel('事件开始范围', { exact: true }).fill('2026-11-01');
  const endDate = picker.getByLabel('事件结束范围', { exact: true });
  await endDate.fill('2026-11-10');
  await expect.poll(() => state.searches.at(-1)?.get('to')).toBe('2026-11-10');
  const validSearchCount = state.searches.length;
  await endDate.fill('2026-11-31');
  await expect(picker.getByRole('alert')).toContainText('YYYY-MM-DD');
  const endPicker = picker.getByLabel('选择事件结束范围');
  await endPicker.fill('2026-10-31');
  // 旧客户端监听 change。WebKit 将日期控件作为文本输入时，失焦才会提交。
  await endPicker.blur();
  await expect(endDate).toHaveValue('2026-10-31');
  await expect(picker.getByRole('alert')).toContainText('结束日期应在开始日期当天或之后');
  expect(state.searches).toHaveLength(validSearchCount);
  expect(state.searches.at(-1)?.get('to')).toBe('2026-11-10');
  await endDate.fill('2026-11-10');
  await picker.getByLabel('事件标题或基金代码').fill('无匹配');
  await picker.getByRole('searchbox').press('Enter');
  await expect(picker.getByText('此范围没有匹配事件，请调整日期或关键词。')).toBeVisible();
  await picker.getByLabel('事件标题或基金代码').fill('CPI');
  await picker.getByRole('searchbox').press('Enter');
  await picker.getByRole('button', { name: /测试事件：美国 CPI 发布/ }).press('Enter');
  await expect(picker.getByLabel('关联依据')).toBeFocused();
  await page.goBack();
  await expect(picker.getByLabel('事件标题或基金代码')).toHaveValue('CPI');
  const candidate = picker.getByRole('button', { name: /测试事件：美国 CPI 发布/ });
  await expect(candidate).toBeFocused();
  await candidate.press('Enter');
  await expect(picker.getByRole('button', { name: '确认关联', exact: true })).toBeDisabled();
  await picker.getByLabel('关联依据').fill('报道中的国家、指标与本次发布月份一致，已核对原文。');
  await picker.getByLabel('关联依据').press('Tab');
  await expect(picker.getByRole('button', { name: '取消核对' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(picker.getByRole('button', { name: '确认关联', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(picker).toBeHidden();
  await linkAction(page, '编辑关联');
  await expect(picker.getByRole('link', { name: '确认时的事件原文' })).toHaveAttribute(
    'href',
    state.event.url,
  );
  await page.goBack();
  await panel.screenshot({ path: testInfo.outputPath('calendar-links-desktop.png') });
  const metadata = page.getByRole('link', { name: '查看详情' });
  const metadataFocusRestored = await trackPanelFocus(metadata);
  await metadata.click();
  await expect(page.getByRole('heading', { name: '规则依据' })).toBeVisible();
  await page.goBack();
  await expect(picker).toBeHidden();
  await expect.poll(metadataFocusRestored).toBe(true);
  await metadata.press('Enter');
  await expect(page.getByRole('heading', { name: '规则依据' })).toBeVisible();
  await page.goBack();
  await expect(picker).toBeHidden();
  await expect(metadata).toBeFocused();
  const linkedEvent = panel.getByRole('link', { name: state.event.title });
  await linkedEvent.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const eventTop = await linkedEvent.evaluate((el) => el.getBoundingClientRect().top);
  await linkedEvent.click();
  await expect(page.getByRole('heading', { name: state.event.title, exact: true })).toBeFocused();
  await page
    .getByRole('region', { name: '相关报道', exact: true })
    .getByRole('link', { name: state.news.title })
    .click();
  await expect(linkedEvent).toBeFocused();
  await expect(panel.getByText('报道中的国家、指标与本次发布月份一致，已核对原文。')).toBeVisible();
  expect(
    Math.abs((await linkedEvent.evaluate((el) => el.getBoundingClientRect().top)) - eventTop),
  ).toBeLessThanOrEqual(1);
  await returnFromDetail(page, '返回搜索结果');
  await expect(page.getByRole('button', { name: '修改搜索' })).toHaveText('CPI');
  expect(state.queries.at(-1)?.get('q')).toBe('CPI');
  await page.getByRole('button', { name: state.news.title, exact: true }).click();
  await page.setViewportSize({ width: 393, height: 852 });
  await linkAction(page, '编辑关联');
  await expect(picker.getByLabel('关联依据')).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await picker.screenshot({ path: testInfo.outputPath('calendar-links-mobile.png') });
  await picker.getByRole('button', { name: '取消核对' }).click();
  await linkAction(page, '解除关联');
  const confirm = page.getByRole('alertdialog', { name: '解除关联？' });
  await expect(confirm.getByRole('button', { name: '保留关联' })).toBeVisible();
  await page.goBack();
  await expect(panel.getByRole('button', { name: /更多关联操作/ })).toBeFocused();
  await expect(panel.getByRole('link', { name: state.event.title })).toBeVisible();
  await linkAction(page, '解除关联');
  await confirm.getByRole('button', { name: '确认解除', exact: true }).click();
  await expect(panel.getByRole('link')).toHaveCount(0);
  await expect(add).toBeVisible();
});

test('事件关联：修订提示、冲突保留输入、刷新失败与恢复', async ({ page }) => {
  const state = await setup(page);
  const panel = page.getByRole('region', { name: '关联事件', exact: true });
  state.links = [
    {
      id: 1,
      news: state.news,
      event: { ...state.event, version: 2, status: 'cancelled' },
      news_snapshot: { ...state.news },
      event_snapshot: { ...state.event },
      note: '测试先前人工确认的关联依据',
      confirmed_at: 1,
      changed: true,
    },
  ];
  await expect(panel.getByRole('heading', { name: '关联事件' })).toBeVisible();
  await page.reload();
  await expect(panel.getByText('报道或事件已有修订，关联待重新核对。')).toBeVisible();
  await expect(panel.getByText(/手工补录 · 已取消/)).toBeVisible();
  await linkAction(page, '编辑关联');
  const picker = page.getByRole('dialog');
  await picker.getByLabel('关联依据').fill('测试：这份输入在冲突后应保留。');
  state.conflict = true;
  await picker.getByRole('button', { name: '确认关联', exact: true }).click();
  await expect(picker.getByRole('alert')).toContainText('已变更');
  await expect(picker.getByLabel('关联依据')).toHaveValue('测试：这份输入在冲突后应保留。');
  await picker.getByRole('button', { name: '取消核对' }).click();
  state.fail = true;
  await panel.getByRole('button', { name: '关联已有事件' }).click();
  await expect(picker.getByRole('alert')).toContainText('暂时不可用');
  await picker.getByRole('button', { name: '返回上一步', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('暂时不可用');
  await expect(panel.getByRole('link', { name: state.event.title })).toBeVisible();
  state.fail = false;
  await panel.getByRole('button', { name: '重试读取关联' }).click();
  await expect(panel.getByRole('alert')).toHaveCount(0);
});

async function calendarReadingFlow(page: Page, testInfo: TestInfo, mobile: boolean) {
  const activate = (target: Locator) => (mobile ? target.tap() : target.press('Enter'));
  await page.clock.setFixedTime(new Date('2026-10-14T04:00:00Z'));
  const state = await setup(page, 'calendar');
  const { event, news } = state;
  Object.assign(event, {
    kind: 'macro',
    precision: 'minute',
    start: '2026-11-05T12:00:00+08:00',
    end: '2026-11-05T12:00:00+08:00',
  });
  state.links = [
    {
      id: 2,
      event,
      news,
      event_snapshot: event,
      news_snapshot: news,
      note: '测试依据：报道提及该次发布。',
      changed: false,
      confirmed_at: 1,
    },
  ];
  const others = Array.from({ length: 20 }, (_, i) => {
    const time = '2026-11-05T' + String(i + 1).padStart(2, '0') + ':30:00+08:00';
    return { ...event, id: 'other-' + i, title: '测试发布 ' + i, start: time, end: time };
  });
  let nextDayTitle = '次日发布';
  await page.route('**/api/v1/calendar?**', (route) => {
    const contains = new URL(route.request().url()).searchParams.get('to')! >= '2026-11-05';
    return route.fulfill({
      json: {
        sources: [],
        sync_enabled: false,
        events: contains
          ? [
              ...others,
              event,
              { ...event, id: 'fund', kind: 'fund', title: '仅基金窗口' },
              {
                ...event,
                id: 'next-day',
                title: nextDayTitle,
                start: '2026-11-06',
                end: '2026-11-06',
                precision: 'date',
              },
            ]
          : [],
      },
    });
  });
  await page.getByRole('button', { name: '下个月' }).click();
  await page.getByLabel('事件类别').selectOption('macro');
  if (mobile) {
    await expect(page.getByRole('button', { name: '事件', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.locator('.agenda-date')).toHaveCount(2);
  } else {
    await page.getByRole('button', { name: /2026-11-05，/ }).click();
    const grid = await page.locator('.month-panel').boundingBox();
    const agenda = await page.locator('.agenda-panel').boundingBox();
    expect(grid!.x + grid!.width).toBeLessThan(agenda!.x);
  }
  await expect(page.getByRole('button', { name: /仅基金窗口/ })).toHaveCount(0);
  const row = page.locator('#calendar-event-link-event');
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const top = await row.evaluate((el) => el.getBoundingClientRect().top);
  expect(await page.locator('#workspace-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  await activate(row);
  const title = page.getByRole('heading', { name: event.title, exact: true });
  await expect(title).toBeFocused();
  const linked = page.getByRole('link', { name: news.title });
  await activate(linked);
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  if (mobile) await expect(page.getByRole('button', { name: '返回事件详情' })).toBeVisible();
  await page.reload();
  await returnFromDetail(page, '返回事件详情');
  await expect(title).toBeFocused();
  await returnFromDetail(page, '返回财经日历');
  await expect(row).toBeFocused();
  await expect(page.getByLabel('事件类别')).toHaveValue('macro');
  await expect(page.getByRole('heading', { name: '2026 年 11 月' })).toBeVisible();
  expect(
    Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - top),
  ).toBeLessThanOrEqual(1);
  await page.screenshot({ path: testInfo.outputPath('calendar-reader-return.png') });
  await page.goForward();
  await expect(title).toBeFocused();
  await page.goBack();
  await expect(row).toBeFocused();
  if (mobile) await page.getByRole('button', { name: '月历', exact: true }).click();
  await expect(page.locator('#day-2026-11-05')).toHaveAttribute('aria-pressed', 'true');
  if (mobile) await page.getByRole('button', { name: '事件', exact: true }).click();
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await expect(page.locator(mobile ? '#agenda-2026-10-14' : '#day-2026-10-14')).toBeFocused();
  await page.clock.setFixedTime(new Date('2026-11-06T04:00:00Z'));
  await page.getByRole('button', { name: '今天', exact: true }).click();
  await expect(page.locator(mobile ? '#agenda-2026-11-06' : '#day-2026-11-06')).toBeFocused();
  const todayEvent = page.locator('#calendar-event-next-day');
  await expect(todayEvent).toContainText(nextDayTitle);
  nextDayTitle = '今日更新的发布时间';
  await activate(page.getByRole('button', { name: '今天', exact: true }));
  await expect(todayEvent).toContainText(nextDayTitle);
  await expect(page.locator(mobile ? '#agenda-2026-11-06' : '#day-2026-11-06')).toBeFocused();
}

test.describe('桌面月历', () => {
  test.use({ viewport: { width: 1366, height: 900 } });

  test('下月宏观事件 → 关联报道 → 原事件和日历阅读位置', async ({ page }, testInfo) => {
    await calendarReadingFlow(page, testInfo, false);
    await expect(page.getByLabel('事件类别')).toHaveValue('macro');
  });
});

test.describe('触屏事件', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('关联事件的长结果在底部面板内滚动，逐层返回保留条件与焦点', async ({ page }) => {
    const state = await setup(page);
    const events = Array.from({ length: 30 }, (_, i) => ({
      ...state.event,
      id: 'candidate-' + i,
      title: '事件 ' + i,
    }));
    let searches = 0;
    await page.route('**/api/v1/calendar-link-search?**', (route) => {
      searches++;
      return route.fulfill({ json: { items: events, more: true } });
    });
    const add = page.getByRole('button', { name: '关联已有事件' });
    const addFocusRestored = await trackPanelFocus(add);
    await add.tap();
    const sheet = page.locator('.reader-link-sheet:visible');
    const input = sheet.getByLabel('事件标题或基金代码');
    await expect(input).toBeFocused();
    const fields = sheet.locator('form .v-field--variant-outlined');
    await expect(fields).toHaveCount(3);
    const searchButton = sheet.getByRole('button', { name: '搜索事件' });
    const startDay = sheet.getByRole('textbox', { name: '事件开始范围', exact: true });
    await expect(startDay).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await expect(sheet.locator('.date-picker-trigger svg')).toHaveCount(2);
    await expect(fields.first()).toHaveCSS('height', '48px');
    await expect(sheet.locator('.picker-result-scroll')).toBeHidden();
    expect(searches).toBe(0);
    await input.fill('事件');
    await searchButton.tap();
    const last = sheet.locator('#pick-candidate-29');
    await last.scrollIntoViewIfNeeded();
    await expect(input).toBeInViewport();
    const position = await sheet.locator('.picker-result-scroll').evaluate((el) => el.scrollTop);
    expect(position).toBeGreaterThan(0);
    const bounds = await sheet.boundingBox();
    expect(bounds!.height).toBeLessThanOrEqual(844 * 0.75 + 1);
    await last.tap();
    await expect(sheet.getByLabel('关联依据')).toBeFocused();
    await expect(sheet.getByLabel('关联依据')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(sheet.getByLabel('关联依据')).toHaveCSS('border-top-width', '0px');
    await page.goBack();
    await expect(last).toBeFocused();
    await expect(input).toHaveValue('事件');
    expect(await sheet.locator('.picker-result-scroll').evaluate((el) => el.scrollTop)).toBe(
      position,
    );
    expect(searches).toBe(1);
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/news\/501$/);
    await expect.poll(addFocusRestored).toBe(true);
    await add.press('Enter');
    await expect(input).toBeFocused();
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(add).toBeFocused();
    await expect(page).toHaveURL(/news\/501$/);
  });

  test('下月宏观事件 → 关联报道 → 原事件和日历阅读位置', async ({ page }, testInfo) => {
    await calendarReadingFlow(page, testInfo, true);
    await expect(page.getByLabel('事件类别')).toHaveValue('macro');
  });
});
