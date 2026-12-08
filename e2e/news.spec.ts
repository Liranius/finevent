import { expect, type Page } from '@playwright/test';

import type { NewsDetail, NewsEntry, NewsMeta, NewsPage } from '../apps/web/src/news.js';
import { test, trackPanelFocus } from './previous-client.js';
import { readerDevices, openSettings, openCalendar, returnFromDetail } from './reader-devices.js';

// UI fixtures only: the Go tests exercise the real storage, migration and JSON routes.
async function newsFixtures(page: Page, pageLength = 0, totalRows = 2 * pageLength) {
  const now = Math.floor(Date.now() / 1000);
  const item: NewsEntry = {
    id: 101,
    source: 'wallstreetcn',
    source_id: 'test-1',
    title: '测试报道：央行调整货币政策，银行关注流动性安排',
    content: '测试来源正文。<img src=x onerror="alert(1)">\n所有数据均为浏览器测试夹具。',
    url: 'https://example.org/news/101',
    published_at: now - 80,
    first_seen: now - 10,
    last_seen: now,
    source_observed_at: now,
    ingested_at: now - 9,
    updated_at: now,
    version: 2,
    baseline: false,
    classification: {
      categories: ['monetary'],
      industries: ['finance'],
      importance: 3,
      reasons: ['货币与流动性：命中“央行”', '金融：提及“银行”'],
      rule_version: 'topics-v1',
    },
  };
  const other: NewsEntry = {
    ...item,
    id: 102,
    source: 'trendradar:cls-telegraph',
    source_id: 'test-2',
    title: '测试报道：央行调整货币政策，银行关注流动性安排。',
    content: '',
    url: 'javascript:alert(1)',
    published_at: 0,
    ingested_at: 0,
    updated_at: 0,
    version: 1,
    classification: null,
  };
  const paginated = Array.from({ length: totalRows }, (_, index) => ({
    ...item,
    id: 1000 + index,
    title: '分页报道 ' + (index + 1),
    first_seen: now - index,
  }));
  const info: NewsMeta = {
    categories: [{ id: 'monetary', name: '货币与流动性' }],
    industries: [{ id: 'finance', name: '金融' }],
    sources: ['wallstreetcn', 'trendradar:cls-telegraph'],
    rule_version: 'topics-v1',
    server_time: now,
    collection_enabled: true,
    trendradar_enabled: true,
    channels: [
      {
        id: 'wallstreetcn',
        last_attempt: now,
        last_success: now - 120,
        success: false,
        error: '测试：上游暂时不可用',
        gap: '测试：窗口未补齐',
        gap_at: now - 3600,
      },
      {
        id: 'trendradar',
        last_attempt: now,
        last_success: now,
        success: true,
        error: '',
        gap: '',
        gap_at: 0,
      },
    ],
  };
  const state = { changed: false, fail: false, queries: [] as URLSearchParams[] };
  await page.route('**/api/v1/news**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.split('/').pop();
    if (path === 'calendar-links') return route.fulfill({ json: { items: [], total: 0, next: 0 } });
    if (path === 'analysis') return route.fulfill({ json: { job: null } });
    if (path === 'meta') return route.fulfill({ json: info });
    if (path === 'changes') {
      const watermark = state.changed ? 2 : 1;
      const after = Number(url.searchParams.get('after'));
      return route.fulfill({
        json: { watermark, changed: watermark > after ? 1 : 0, reset: after > watermark },
      });
    }
    if (path === 'news') {
      state.queries.push(url.searchParams);
      if (state.fail)
        return route.fulfill({ status: 503, json: { error: '测试：新闻读取暂时失败' } });
      const q = url.searchParams.get('q');
      if (pageLength) {
        const offset = Number(url.searchParams.get('cursor') ?? 0);
        const latest = state.changed
          ? [
              ...Array.from({ length: 27 }, (_, index) => ({
                ...item,
                id: 2000 + index,
                title: '新增报道 ' + index,
                first_seen: now + 27 - index,
              })),
              ...paginated,
            ]
          : paginated;
        return route.fulfill({
          json: {
            total: latest.length,
            items: latest.slice(offset, offset + pageLength),
            next: offset + pageLength < latest.length ? String(offset + pageLength) : '',
            watermark: state.changed ? 2 : 1,
            backlog: 0,
          } satisfies NewsPage,
        });
      }
      const result: NewsPage = {
        total: q === '无匹配' ? 0 : 2,
        items: q === '无匹配' ? [] : url.searchParams.has('cursor') ? [other] : [item],
        next: q === '无匹配' || url.searchParams.has('cursor') ? '' : 'page-two',
        watermark: state.changed ? 2 : 1,
        backlog: 0,
      };
      return route.fulfill({ json: result });
    }
    const paginatedItem = paginated.find((row) => String(row.id) === path);
    if (paginatedItem || path === '101' || path === '102') {
      const detail: NewsDetail = {
        item: paginatedItem ?? (path === '101' ? item : other),
        revisions:
          path === '101'
            ? [
                {
                  version: 1,
                  title: '测试报道旧标题',
                  content: '旧正文',
                  url: null,
                  published_at: null,
                  saved_at: now - 60,
                },
              ]
            : [],
        related: path === '101' ? [{ item: other, kind: 'similar_title' }] : [],
        revision_more: false,
        relation_scope: '相似标题仅供核对，保留各来源证据。',
      };
      return route.fulfill({ json: detail });
    }
    return route.fulfill({ status: 404, json: { error: '报道不存在或已超过保留期' } });
  });
  return { state, item, other, info };
}
async function loginNews(page: Page, hash = 'news') {
  await page.goto(`./#${hash}`);
  await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '报道记录', exact: true })).toBeVisible();
}

test('新闻：筛选、详情、跨源证据、修订、键盘与窄屏', async ({ page }, testInfo) => {
  const { state, item, other } = await newsFixtures(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await loginNews(page);
  await page.getByRole('button', { name: '搜索报道', exact: true }).click();
  await page.getByRole('button', { name: '高级筛选', exact: true }).click();
  const category = page.getByRole('combobox', { name: '类别', exact: true });
  await category.press('Enter');
  await expect(page.getByRole('listbox')).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('listbox')).toBeHidden();
  await expect(page).toHaveURL(/news\/search$/);
  for (const [field, value] of [
    ['类别', '货币与流动性'],
    ['提及行业', '金融'],
    ['排序', '发布时间从新到旧'],
  ] as const) {
    await page.getByRole('combobox', { name: field, exact: true }).press('Enter');
    await page.getByRole('option', { name: value, exact: true }).click();
  }
  await page.getByRole('button', { name: /查看.*(?:报道|结果)/ }).click();
  await expect.poll(() => state.queries.at(-1)?.get('category')).toBe('monetary');
  expect(state.queries.at(-1)?.get('industry')).toBe('finance');
  await expect.poll(() => state.queries.at(-1)?.get('order')).toBe('published');
  await page.screenshot({ path: testInfo.outputPath('news-desktop.png'), fullPage: true });
  const title = page.getByRole('button', { name: item.title, exact: true });
  await title.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeFocused();
  await expect(page.locator('.report-category')).toHaveText('货币与流动性');
  await expect(page.getByRole('link', { name: '来源原文', exact: true })).toHaveAttribute(
    'href',
    item.url,
  );
  await expect(page.locator('.news-body > .news-copy')).toContainText('<img');
  await expect(page.locator('.news-copy img')).toHaveCount(0);
  const metadataLink = page.getByRole('link', { name: '查看详情', exact: true });
  const lineHeight = await metadataLink.evaluate(
    (el) => getComputedStyle(el.parentElement!).lineHeight,
  );
  await expect(metadataLink).toHaveCSS('height', lineHeight);
  await metadataLink.hover();
  await expect(metadataLink).toHaveAttribute('href', /panel=sources/);
  await expect(metadataLink).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const metadataFocusRestored = await trackPanelFocus(metadataLink);
  await page.mouse.down();
  await expect(metadataLink).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await page.mouse.up();
  await expect(page.getByText('货币与流动性：命中“央行”', { exact: true })).toBeVisible();
  await page.goBack();
  const record = page.getByRole('dialog', { name: '收录记录' });
  await expect(record).toBeHidden();
  await expect.poll(metadataFocusRestored).toBe(true);
  await metadataLink.press('Enter');
  await expect(record).toBeVisible();
  await page.goBack();
  await expect(record).toBeHidden();
  await expect(metadataLink).toBeFocused();
  await metadataLink.press('Enter');
  await expect(page.getByRole('dialog', { name: '收录记录' })).toBeVisible();
  await page.getByRole('button', { name: /第 1 版 · 测试报道旧标题/ }).click();
  await expect(
    page.getByRole('heading', { name: '第 1 版 · 测试报道旧标题', exact: true }),
  ).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('news-detail-desktop.png'), fullPage: true });
  await page.setViewportSize({ width: 393, height: 852 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('dialog').getByRole('button', { name: '返回上一步' }).click();
  await expect(page.getByRole('dialog', { name: '收录记录' })).toBeVisible();
  await page.getByRole('button', { name: other.title, exact: true }).click();
  await expect(page.getByRole('heading', { name: other.title, exact: true })).toBeFocused();
  await expect(page.getByRole('link', { name: '来源原文', exact: true })).toHaveCount(0);
  await expect(page.locator('.report-origin, .report-category')).toHaveCount(0);
  await expect(page.locator('.report-timestamps')).toContainText('发布时间未知');
  const readingBar = page.locator('.reader-app-bar');
  const back = readingBar.getByRole('button', { name: '返回报道详情' });
  await expect(back).toHaveCSS('color', 'rgb(89, 95, 105)');
  await expect(back).toHaveCSS('height', '48px');
  await expect(readingBar).toHaveCSS('border-bottom-width', '1px');
  await page.getByRole('link', { name: '查看详情', exact: true }).click();
  await expect(page.getByText('未知 · 旧数据未记录', { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('news-mobile-detail.png'), fullPage: true });
  await page.goBack();
  await returnFromDetail(page, '返回报道详情');
  await expect(page.getByRole('dialog', { name: '收录记录' })).toBeVisible();
  await page.goBack();
  await returnFromDetail(page, '返回搜索结果');
  await expect(page.locator('#news-item-101')).toBeFocused();
  await expect(page).toHaveURL(/category=monetary/);
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await openSettings(page);
  await page.getByRole('link', { name: '采集通道状态', exact: true }).click();
  await expect(page.getByText('测试：上游暂时不可用', { exact: true })).toBeVisible();
  await expect(page.getByText(/后续成功不代表该缺口已经补齐/)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('news-mobile.png'), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await openCalendar(page);
  await expect(page.getByRole('heading', { name: '财经日历', exact: true })).toBeVisible();
});

test('新闻：增量提示保留分页、主动更新与搜索空状态', async ({ page }) => {
  const { state, other } = await newsFixtures(page);
  await page.clock.install();
  await loginNews(page);
  await expect(page.getByRole('button', { name: other.title, exact: true })).toBeVisible();

  state.changed = true;
  await page.clock.fastForward(31000);
  await expect(page.getByRole('button', { name: '更新当前内容' })).toBeVisible();
  await expect(page.getByRole('button', { name: other.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: '更新当前内容' }).click();
  await expect(page.getByRole('button', { name: '更新当前内容' })).toHaveCount(0);
  expect(state.queries.at(-1)?.get('q')).toBe('');
  await page.getByRole('button', { name: '搜索报道', exact: true }).click();
  await page.getByLabel('标题或正文').fill('无匹配');
  await page.getByLabel('标题或正文').press('Enter');
  await expect(page.getByText(/没有符合搜索条件的报道/)).toBeVisible();
});

test('新闻：失败重试、直接详情链接及不存在的记录', async ({ page }) => {
  const { state, item } = await newsFixtures(page);
  state.fail = true;
  await loginNews(page);
  await expect(page.getByRole('alert')).toContainText('新闻读取暂时失败');
  state.fail = false;
  await page.getByRole('button', { name: '重试新闻' }).click();
  await expect(page.getByRole('button', { name: item.title, exact: true })).toBeVisible();
  state.fail = true;
  await page.goto('./#news=101');
  await page.reload();
  await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeFocused();
  await page.getByRole('link', { name: '报道', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('新闻读取暂时失败');
  state.fail = false;
  await page.getByRole('button', { name: '重试新闻' }).click();
  await expect(page.getByRole('button', { name: item.title, exact: true })).toBeVisible();
  await page.goto('./#news=999999');
  await expect(page.getByRole('alert')).toContainText('报道不存在或已超过保留期');
  await page.getByRole('link', { name: '报道', exact: true }).click();
  await expect(page.getByRole('button', { name: item.title, exact: true })).toBeVisible();
});

test('触底失败原地重试，刷新失败保留分页和阅读位置', async ({ page }) => {
  const { state } = await newsFixtures(page, 30);
  await loginNews(page);
  await expect(page.locator('.news-row')).toHaveCount(30);

  state.fail = true;
  await page.locator('.news-page-end').scrollIntoViewIfNeeded();
  const retryMore = page.getByRole('button', { name: '重试加载更多报道' });
  await expect(retryMore).toBeVisible();
  await expect(page.locator('.news-row')).toHaveCount(30);
  expect(state.queries.map((q) => q.get('cursor'))).toEqual([null, '30']);
  state.fail = false;
  await retryMore.press('Enter');
  await expect(page.locator('.news-row')).toHaveCount(60);
  await expect(page.locator('.news-page-end')).toHaveCount(0);
  const row = page.getByRole('button', { name: '分页报道 47', exact: true });
  await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const before = await row.evaluate((el) => el.getBoundingClientRect().top);
  state.fail = true;
  await page.getByRole('button', { name: '刷新新闻' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('.news-row')).toHaveCount(60);
  expect(await row.evaluate((el) => el.getBoundingClientRect().top)).toBe(before);

  state.fail = false;
  await page.getByRole('button', { name: '重试新闻' }).click();
  await expect(page.locator('.news-row')).toHaveCount(30);
  expect(state.queries.map((q) => q.get('cursor'))).toEqual([null, '30', '30', null, null]);
  expect(state.queries.every((q) => q.get('q') === '')).toBe(true);
});

test('迟到的续载不覆盖新的搜索结果', async ({ page }) => {
  await newsFixtures(page, 30);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/news?**', async (route) => {
    const q = new URL(route.request().url()).searchParams;
    if (q.has('cursor')) await pending;
    if (q.get('q') === '无匹配')
      return route.fulfill({ json: { items: [], total: 0, next: '', watermark: 1, backlog: 0 } });
    return route.fallback();
  });
  await loginNews(page);
  await expect(page.locator('.news-row')).toHaveCount(30);
  const waiting = page.waitForRequest(/news\?.*cursor=/);
  await page.locator('.news-page-end').scrollIntoViewIfNeeded();
  await waiting;
  await page.getByRole('button', { name: '搜索报道', exact: true }).click();
  const search = page.getByLabel('标题或正文');
  await search.fill('无匹配');
  await search.press('Enter');
  await expect(page.getByText(/没有符合搜索条件的报道/)).toBeVisible();
  const stale = page.waitForResponse(/news\?.*cursor=/);
  release();
  await stale;
  await expect(page.locator('.news-row')).toHaveCount(0);
});

test('详情重载后原报道已移出列表，返回聚焦报道标题', async ({ page }) => {
  const { item } = await newsFixtures(page);
  await loginNews(page);
  await page.getByRole('button', { name: item.title, exact: true }).press('Enter');
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  await page.reload();
  await expect(page.locator('#news-detail-heading')).toBeFocused();
  await page.route('**/api/v1/news?**', (route) =>
    route.fulfill({ json: { items: [], total: 0, next: '', watermark: 2, backlog: 0 } }),
  );
  await page.goBack();
  await expect(page.getByText(/暂无报道/)).toBeVisible();
  await expect(page.locator('#news-heading')).toBeFocused();
});

test.describe('Android 报道手势', { tag: '@chromium-android' }, () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('搜索入口随滚动交接，切换栏目不标记已读，自动续载到最后一页', async ({ page }) => {
    const { state } = await newsFixtures(page, 30, 95);
    await loginNews(page);
    const rows = page.locator('.news-row');
    const scroll = page.locator('#workspace-scroll');
    const bar = page.locator('#feed-search');
    const icon = page.locator('.feed-search-icon');
    await expect(rows).toHaveCount(30);
    await expect(page.locator('.news-just-read')).toHaveCount(0);
    const box = (await bar.boundingBox())!;
    expect(box).toMatchObject({ x: 14, y: 8, width: 362, height: 56 });
    await expect(icon).toHaveCSS('opacity', '0');
    const edge = await scroll.evaluate((el) => el.getBoundingClientRect().right);
    const iconX = () => icon.evaluate((el) => el.getBoundingClientRect().left);
    const countRight = () =>
      page.locator('.report-count').evaluate((el) => el.getBoundingClientRect().right);
    expect(await iconX()).toBe(edge);
    expect(await countRight()).toBe(edge - 16);
    await scroll.evaluate((el) => el.scrollTo(0, 36));
    await expect(icon).toHaveCSS('opacity', '0.5');
    const halfway = await iconX();
    expect(await countRight()).toBe(halfway - 16);
    await scroll.evaluate((el) => el.scrollTo(0, 64));
    await expect(icon).toHaveCSS('opacity', '1');
    const end = await iconX();
    expect(await countRight()).toBe(end - 16);
    expect(end).toBeLessThan(edge);
    expect(halfway).toBe((edge + end) / 2);
    expect(await scroll.evaluate((el) => el.scrollWidth)).toBe(
      await scroll.evaluate((el) => el.clientWidth),
    );
    await scroll.evaluate((el) => el.scrollTo(0, 36));
    await expect(icon).toHaveCSS('opacity', '0.5');
    expect(await iconX()).toBe(halfway);
    expect(await countRight()).toBe(halfway - 16);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await iconX()).toBe(end);
    expect(await countRight()).toBe(end - 16);
    await scroll.evaluate((el) => el.scrollTo(0, 0));
    await expect(icon).toHaveCSS('opacity', '0');
    expect(await countRight()).toBe(edge - 16);
    const important = page.getByRole('tab', { name: '重要' });
    const all = page.getByRole('tab', { name: '全部' });
    await important.tap();
    await expect(important).toHaveAttribute('aria-selected', 'true');
    await expect(important.locator('.v-btn__overlay')).toHaveCSS('opacity', '0');
    await all.tap();
    await expect(all).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.report-tabs .v-ripple__container')).toHaveCount(0);
    await expect(all.locator('.v-btn__overlay')).toHaveCSS('opacity', '0');
    await expect(page.locator('.news-just-read')).toHaveCount(0);
    const first = rows.first().locator('button');
    expect(await first.boundingBox()).toMatchObject({ x: 0, width: 390 });
    for (const count of [60, 90, 95]) {
      await page.locator('.news-page-end').scrollIntoViewIfNeeded();
      await expect(rows).toHaveCount(count);
    }
    expect(state.queries.map((q) => q.get('cursor')).filter(Boolean)).toEqual(['30', '60', '90']);
    await expect(page.locator('.news-page-end')).toHaveCount(0);
  });

  test('顶部下拉一次，控件、斜滑和中段滑动不刷新，系统后退恢复第二页', async ({ page }) => {
    const { state } = await newsFixtures(page, 30);
    await loginNews(page);
    await expect(page.locator('.news-row')).toHaveCount(30);
    const input = await page.context().newCDPSession(page);
    async function swipe(x: number, y: number, dx: number, dy: number) {
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 5; step++) {
        await input.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + (dx * step) / 5, y: y + (dy * step) / 5 }],
        });
      }
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    const heading = page.locator('.news-day h2').first();
    const start = (await heading.boundingBox())!;
    const y = start.y + start.height / 2;
    await swipe(90, y, 0, 34);
    await swipe(90, y, 190, 100);
    const field = (await page.locator('.feed-search-entry').boundingBox())!;
    await swipe(field.x + 10, field.y + 10, 0, 100);
    expect(state.queries).toHaveLength(1);
    await swipe(90, y, 0, 110);
    await expect.poll(() => state.queries.length).toBe(2);
    await expect(page.getByText('报道已刷新', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '刷新新闻' })).toBeEnabled();
    await page.locator('.news-page-end').scrollIntoViewIfNeeded();
    await expect(page.locator('.news-row')).toHaveCount(60);
    expect(state.queries.map((q) => q.get('cursor'))).toEqual([null, null, '30']);
    const row = page.getByRole('button', { name: '分页报道 47', exact: true });
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const top = await row.evaluate((el) => el.getBoundingClientRect().top);
    await row.tap();
    await expect(page.locator('#news-detail-heading')).toBeFocused();
    await expect(page.locator('.mobile-destinations')).toHaveCount(0);
    await page.goBack();
    await expect(row).toBeFocused();
    expect(
      Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - top),
    ).toBeLessThanOrEqual(1);
    await page
      .locator('.app-shell')
      .evaluate((el) => (el as HTMLElement).style.setProperty('--safe-bottom', '34px'));
    const last = page.locator('.news-row').last();
    await last.scrollIntoViewIfNeeded();
    const dock = (await page.locator('.mobile-destinations').boundingBox())!;
    const box = (await last.boundingBox())!;
    expect(dock.height).toBe(98);
    expect(box.y + box.height).toBeLessThanOrEqual(dock.y + 1);
    const mid = page.getByRole('button', { name: '分页报道 16', exact: true });
    await mid.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const scrollport = page.locator('#workspace-scroll');
    const previousTop = await scrollport.evaluate((el) => el.scrollTop);
    await swipe(90, 335, 0, 110);
    await expect.poll(() => scrollport.evaluate((el) => el.scrollTop)).toBeLessThan(previousTop);
    await expect(page.locator('.news-row')).toHaveCount(60);
    expect(state.queries.map((q) => q.get('cursor'))).toEqual([null, null, '30']);
    await input.detach();
  });
});

test('详情更新检查暂时失败时保留正文和分类，并可重试', async ({ page }) => {
  const { item } = await newsFixtures(page);
  await page.route(
    '**/api/v1/news/changes?**',
    (route) => route.fulfill({ status: 503, json: { error: '变更记录暂不可用' } }),
    { times: 1 },
  );
  await page.goto('./#/news/101');
  await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('变更记录暂不可用');
  await expect(page.locator('.news-body > .news-copy')).toHaveText(item.content);
  await page.getByRole('link', { name: '查看详情' }).click();
  await expect(page.locator('.news-evidence')).toContainText('货币与流动性');
  await page.goBack();
  await page.getByRole('button', { name: '重试更新检查' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '更新当前内容' })).toHaveCount(0);
});

for (const device of readerDevices) {
  test.describe(`${device.name}报道`, () => {
    test.use({ viewport: device.viewport, hasTouch: device.hasTouch });

    test('切换排序后按北京时间分组，标明跨日发布及未知时间', async ({ page }, testInfo) => {
      await page.clock.setFixedTime(new Date('2026-11-12T04:00:00Z'));
      // All known timestamps are on November 11 in UTC, across midnight in Beijing.
      const seconds = (time: string) => Date.parse('2026-11-11T' + time + 'Z') / 1000;
      const { item: overnight, other: unknown, info } = await newsFixtures(page);
      info.industries = [
        { id: 'finance', name: '金融' },
        { id: 'tech', name: '科技' },
        { id: 'energy', name: '能源' },
      ];
      Object.assign(overnight, {
        title: '金融科技专题报告披露行业样本',
        source: 'trendradar:cls-telegraph',
        first_seen: seconds('16:04:32'),
        published_at: seconds('15:58:16'),
        classification: { ...overnight.classification, industries: ['finance', 'tech', 'energy'] },
      });
      Object.assign(unknown, {
        title: '市场观察汇总本周资金动向',
        source: 'trendradar:zaobao',
        first_seen: seconds('16:08:12'),
      });
      const sameDay = {
        ...overnight,
        id: 103,
        title: '银行公布开放日申购安排',
        source: 'wallstreetcn',
        first_seen: seconds('16:02:11'),
        published_at: seconds('16:01:48'),
        version: 1,
        classification: { ...overnight.classification, importance: 2, industries: [] },
      };
      await page.route('**/api/v1/news?**', (route) => {
        const order = new URL(route.request().url()).searchParams.get('order');
        return route.fulfill({
          json: {
            total: 3,
            items:
              order === 'published' ? [sameDay, overnight, unknown] : [unknown, overnight, sameDay],
            next: '',
            watermark: 1,
            backlog: 0,
          },
        });
      });
      await loginNews(page);
      const headings = page.locator('.news-day > h2');
      const rows = page.locator('.news-title strong');
      const clocks = page.locator('.news-clock');
      const cross = page.getByRole('button', { name: overnight.title, exact: true });
      const desktopTimes = page.locator('.news-secondary-time:visible');
      const mobileNotes = page.locator('.news-earlier-publication:visible');
      await expect(headings).toHaveText(['今天']);
      await expect(rows).toHaveText([unknown.title, overnight.title, sameDay.title]);
      await expect(clocks).toHaveText(['00:08', '00:04', '00:02']);
      await expect(desktopTimes).toHaveText(
        device.hasTouch ? [] : ['发布时间未知', '11月11日 23:58 发布', '00:01 发布'],
      );
      await expect(mobileNotes).toHaveText(device.hasTouch ? ['11月11日发布'] : []);
      await expect(page.locator('.news-industries:visible')).toHaveText(
        device.hasTouch ? [] : ['提及：金融、科技'],
      );
      await expect(page.locator('.news-rule-important')).toHaveCount(1);
      await expect(cross).toHaveAccessibleDescription(/重要 · 规则/);
      await expect(cross).toHaveAccessibleDescription(/财联社电报 · TrendRadar/);
      await page.screenshot({ path: testInfo.outputPath('first-seen.png') });

      await device.activate(page.getByRole('button', { name: '搜索报道', exact: true }));
      await device.activate(page.getByRole('button', { name: '高级筛选', exact: true }));
      const sort = page.getByRole('combobox', { name: '排序', exact: true });
      await sort.press('Enter');
      await page.getByRole('option', { name: '发布时间从新到旧', exact: true }).click();
      await device.activate(page.getByRole('button', { name: /查看.*(?:报道|结果)/ }));
      await expect(page.locator('#report-filters')).toHaveCount(0);
      await expect(page.locator('#news-heading')).toBeFocused();
      await expect(headings).toHaveText(['今天', '昨天', '发布时间未知']);
      await expect(rows).toHaveText([sameDay.title, overnight.title, unknown.title]);
      await expect(clocks).toHaveText(['00:01', '23:58', '未知']);
      await expect(desktopTimes).toHaveText(
        device.hasTouch
          ? []
          : ['00:02 首次记录', '11月12日 00:04 首次记录', '2026-11-12 00:08 首次记录'],
      );
      await expect(mobileNotes).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        device.viewport.width,
      );
      const lastRow = page.getByRole('button', { name: unknown.title, exact: true });
      await lastRow.evaluate((row) => row.scrollIntoView({ block: 'center' }));
      await expect(lastRow).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: testInfo.outputPath('published.png') });

      await device.activate(cross);
      await expect(page.locator('.report-timestamps > span')).toHaveText([
        '2026-11-11 23:58 发布',
        '2026-11-12 00:04 首次记录',
      ]);
      await expect(page.locator('.reader-app-bar')).toHaveCount(device.hasTouch ? 1 : 0);
      await device.activate(page.getByRole('link', { name: '查看详情', exact: true }));
      const evidence = page.getByRole('complementary', { name: '分类与时间证据' });
      await expect(evidence).toContainText('金融 - 科技 - 能源');
      await expect(evidence).toContainText('上游首次记录');
      await expect(evidence).toContainText('2026-11-11 23:58:16');
      await page.goBack();
      await returnFromDetail(page, '返回搜索结果');
      await expect(cross).toBeFocused();
      await device.activate(page.getByRole('button', { name: '返回', exact: true }));
      await expect(headings).toHaveText(['今天']);
      await expect(rows).toHaveText([unknown.title, overnight.title, sameDay.title]);
    });

    test('直达详情检查修订，确认更新后读取新正文', async ({ page }) => {
      await page.clock.install();
      const { item, state } = await newsFixtures(page);
      await page.goto(device.hasTouch ? './#news=101' : './#/news/101');
      await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
      await page.getByRole('button', { name: '登录', exact: true }).click();
      await expect(page.getByRole('heading', { name: item.title, exact: true })).toBeFocused();
      await device.activate(page.getByRole('link', { name: '查看详情' }));
      await expect(page.locator('.news-evidence')).toContainText('货币与流动性');
      await page.goBack();
      const update = page.getByRole('button', { name: '更新当前内容' });
      await expect(update).toHaveCount(0);

      state.changed = true;
      item.content = '修订后的报道正文';
      await page.clock.fastForward(31000);
      await expect(update).toBeVisible();
      await expect(page.locator('.news-body > .news-copy')).not.toHaveText(item.content);
      await device.activate(update);
      await expect(page.locator('.news-body > .news-copy')).toHaveText(item.content);
      await expect(update).toHaveCount(0);
      const nextCheck = page.waitForResponse('**/api/v1/news/changes?after=2');
      await page.clock.fastForward(31000);
      await nextCheck;
      await expect(update).toHaveCount(0);
    });
  });
}

for (const viewport of [
  { width: 1366, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`报道：${viewport.width}px 高级搜索、分页阅读与刷新返回`, async ({ page }, testInfo) => {
    const { state } = await newsFixtures(page, 18);
    await page.setViewportSize(viewport);
    await loginNews(page);
    await page.getByRole('button', { name: '搜索报道', exact: true }).click();
    const advanced = page.getByRole('button', { name: '高级筛选' });
    const search = page.getByLabel('标题或正文');
    await expect(search).toBeFocused();
    await search.fill('报道');
    await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
    await expect(page).toHaveURL(/news\/search$/);
    await advanced.click();
    await expect(page.getByRole('combobox', { name: /.+/ })).toHaveCount(5);
    await page.getByRole('combobox', { name: '来源', exact: true }).press('Enter');
    await page.getByRole('option', { name: '华尔街见闻快讯', exact: true }).click();
    await page.getByRole('button', { name: '查看 36 篇报道' }).click();
    await expect(page).toHaveURL(/source=wallstreetcn/);
    await page.getByRole('button', { name: '修改搜索' }).click();
    await expect(search).toHaveValue('报道');
    await advanced.click();
    await page.getByRole('button', { name: '清除筛选' }).click();
    await page.getByRole('button', { name: '返回', exact: true }).click();
    await expect(page).toHaveURL(/source=wallstreetcn/);
    await page.locator('.news-page-end').scrollIntoViewIfNeeded();
    const row = page.getByRole('button', { name: '分页报道 27', exact: true });
    await row.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const top = await row.evaluate((el) => el.getBoundingClientRect().top);
    expect(await page.locator('#workspace-scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(
      100,
    );
    await row.press('Enter');
    await expect(page.getByRole('heading', { name: '分页报道 27' })).toBeFocused();
    await returnFromDetail(page, '返回搜索结果');
    await expect(row).toBeFocused();
    expect(
      Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - top),
    ).toBeLessThanOrEqual(1);
    state.changed = true; // New reports move the anchor to the last row of the third page.
    await page.goForward();
    await page.reload();
    await expect(page.getByRole('heading', { name: '分页报道 27' })).toBeFocused();
    await page.goBack();
    await expect(row).toBeFocused();
    await expect(row).toHaveAccessibleDescription(/刚读到这里/);
    expect(
      Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - top),
    ).toBeLessThanOrEqual(1);
    await expect(page.getByRole('button', { name: '修改搜索' })).toHaveText('报道');
    await expect(page).toHaveURL(/source=wallstreetcn/);
    await page.screenshot({ path: testInfo.outputPath('reading-position.png') });
    await page.getByRole('button', { name: '修改搜索' }).click();
    await advanced.click();
    await page.getByRole('button', { name: '清除筛选' }).click();
    await page.getByRole('button', { name: /查看.*(?:报道|结果)/ }).click();
    await expect.poll(() => state.queries.at(-1)?.get('source')).toBe('');
  });
}

test('重要栏目、独立搜索及日期校验，迟到的篇数不覆盖新条件', async ({ page }) => {
  const { state } = await newsFixtures(page, 30);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/news?**', async (route) => {
    const term = new URL(route.request().url()).searchParams.get('q');
    if (term === '旧') await held;
    if (term === '旧' || term === '新')
      return route.fulfill({
        json: { items: [], next: '', watermark: 1, backlog: 0, total: term === '旧' ? 16 : 3 },
      });
    return route.fallback();
  });
  await loginNews(page);
  const all = page.getByRole('tab', { name: '全部', exact: true }),
    important = page.getByRole('tab', { name: '重要', exact: true });
  await page.locator('.news-page-end').scrollIntoViewIfNeeded();
  await expect(page.locator('.news-row')).toHaveCount(60);
  const row = page.getByRole('button', { name: '分页报道 39', exact: true });
  await row.evaluate((el) => {
    el.scrollIntoView({ block: 'center' });
    el.focus({ preventScroll: true });
  });
  const top = await row.evaluate((el) => el.getBoundingClientRect().top);
  await important.click();
  await expect.poll(() => state.queries.at(-1)?.get('importance')).toBe('3');
  await all.click();
  await expect(all).toBeFocused();
  await expect(page.locator('.news-just-read')).toHaveCount(0);
  expect(
    Math.abs((await row.evaluate((el) => el.getBoundingClientRect().top)) - top),
  ).toBeLessThanOrEqual(1);
  await important.click();
  await page.getByRole('button', { name: '搜索报道', exact: true }).click();
  await page.getByRole('button', { name: '高级筛选' }).click();
  await expect.poll(() => state.queries.at(-1)?.get('importance')).toBe('0');
  const input = page.getByLabel('标题或正文');
  const old = page.waitForRequest((r) => new URL(r.url()).searchParams.get('q') === '旧');
  await input.fill('旧');
  await old;
  await input.fill('新');
  await expect(page.getByRole('button', { name: '查看 3 篇报道' })).toBeVisible();
  const stale = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === '旧');
  release();
  await stale;
  await expect(page.getByRole('button', { name: '查看 3 篇报道' })).toBeVisible();
  const from = page.getByLabel('首次记录 · 开始'),
    to = page.getByLabel('首次记录 · 结束');
  await from.fill('2026-11-02');
  await input.press('Enter');
  await expect(to).toBeFocused();
  await to.fill('2026-11-01');
  await input.press('Enter');
  await expect(to).toBeFocused();
  await expect(from).toHaveValue('2026-11-02');
  await to.fill('2026-11-03');
  await input.press('Enter');
  await expect(page).toHaveURL(/news\/results.*from=2026-11-02/);
  await page.reload();
  await expect(page.locator('#news-heading')).toHaveText('搜索结果');
  await page.getByRole('button', { name: '修改搜索', exact: true }).first().click();
  await expect(input).toHaveValue('新');
  await expect(page.getByRole('button', { name: '删除关键词 新' })).toBeVisible();
  await page.getByRole('button', { name: '删除关键词 新' }).click();
  await expect(page.getByText('暂无最近搜索')).toBeVisible();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await page.getByRole('button', { name: '返回', exact: true }).click();
  await expect(important).toHaveAttribute('aria-selected', 'true');
});

test('从栏目跨页换篇，J/K 和单次后退保留原报道', async ({ page }) => {
  const { state } = await newsFixtures(page, 30);
  await loginNews(page);
  const row = page.getByRole('button', { name: '分页报道 29', exact: true });
  await row.press('Enter');
  const heading = page.locator('#news-detail-heading');
  await expect(heading).toHaveText('分页报道 29');
  await page.keyboard.press('j');
  await expect(heading).toHaveText('分页报道 30');
  await page.keyboard.press('j');
  await expect(heading).toHaveText('分页报道 31');
  expect(state.queries.some((q) => q.get('cursor') === '30')).toBe(true);
  await page.keyboard.press('k');
  await expect(heading).toHaveText('分页报道 30');
  expect(await page.locator('#workspace-scroll').evaluate((el) => el.scrollTop)).toBe(0);
  await page.goBack();
  await expect(row).toBeFocused();
  await page.goto('./#/news/1001');
  await page.reload();
  await expect(page.getByRole('button', { name: '下一篇' })).toBeDisabled();
  await expect(page.getByRole('button', { name: '上一篇' })).toBeDisabled();
});

test('最近搜索只保留十次不同关键词，修改和清空在刷新后生效', async ({ page }) => {
  await newsFixtures(page);
  await loginNews(page);
  await page.getByRole('button', { name: '搜索报道' }).click();
  const input = page.getByLabel('标题或正文');
  for (let i = 1; i <= 11; i++) {
    await input.fill('关键词' + i);
    await input.press('Enter');
    await page.getByRole('button', { name: '修改搜索', exact: true }).click();
  }
  const recent = page.locator('.report-recent li');
  await expect(recent).toHaveCount(10);
  await expect(recent.first()).toContainText('关键词11');
  await expect(page.getByRole('button', { name: '关键词1', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '关键词4', exact: true }).click();
  await page.getByRole('button', { name: '修改搜索', exact: true }).click();
  await expect(recent.first()).toContainText('关键词4');
  await page.getByRole('button', { name: '清空', exact: true }).click();
  await page.reload();
  await expect(page.getByText('暂无最近搜索')).toBeVisible();
});
