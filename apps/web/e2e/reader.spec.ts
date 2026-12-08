import { expect, test, type Locator, type Page } from '@playwright/test';

import googleBlue from '../config/varlet-google-blue.json' with { type: 'json' };
import { blankEvent, type CalendarEvent, type FundDraft } from '../src/calendar.js';
import historyJob from './fixtures/ai-history.json' with { type: 'json' };
import diagnosticSample from './fixtures/diagnostics.json' with { type: 'json' };

function paletteColor(
  page: Page,
  mode: keyof typeof googleBlue,
  role: keyof typeof googleBlue.light,
) {
  return page.evaluate((hex) => {
    const swatch = document.createElement('span');
    swatch.style.color = hex;
    return swatch.style.color;
  }, googleBlue[mode][role]);
}

const sampleCall = {
  started: 1795000000,
  status: 'succeeded',
  reserved_nano: 5000000,
  estimated_nano: 1900000,
  prompt_tokens: 320,
  completion_tokens: 160,
  price_version: '演示价格',
  price_basis: 'peak',
};

function report(id: number) {
  return {
    id,
    source: 'wallstreetcn',
    title: '报道 ' + id,
    excerpt: id % 2 ? '来源摘要 ' + id : '',
    content: '第 ' + id + ' 篇的完整正文。',
    first_seen:
      Date.parse(id <= 15 ? '2026-11-21T00:01:00+08:00' : '2026-11-20T23:59:00+08:00') / 1000,
    published_at: 1795000000,
    url: '',
  };
}
async function feed(page: Page, failMore = true) {
  let refreshCount = 0;
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { authenticated: true } }),
  );
  await page.route('**/api/v1/reminders/events/*', (route) =>
    route.fulfill({
      json: { enabled: false, followed: false, override: null, active_devices: 0, upcoming: [] },
    }),
  );
  await page.route('**/api/v1/ai', (r) =>
    r.fulfill({ json: { configured: false, settings: { enabled: false } } }),
  );
  await page.route('**/api/v1/ai/pricing', (r) =>
    r.fulfill({ json: { pricing: null, devices: [] } }),
  );
  await page.route('**/api/v1/news/*/analysis', (r) => r.fulfill({ json: { job: null } }));
  await page.route('**/api/v1/news/*/calendar-links', (r) =>
    r.fulfill({ json: { items: [], next: 0 } }),
  );
  await page.route('**/api/v1/news/meta', (route) =>
    route.fulfill({ json: { categories: [], industries: [], sources: [] } }),
  );
  await page.route('**/api/v1/news/changes?**', (r) =>
    r.fulfill({ json: { watermark: 1, changed: 0, reset: false } }),
  );
  await page.route(/\/api\/v1\/news(?:\?.*)?$/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const cursor = query.get('cursor');
    const important = query.get('importance') === '3';
    if (cursor && failMore) {
      failMore = false;
      return route.fulfill({ status: 503, json: { error: '续载失败' } });
    }
    if (!cursor) refreshCount++;
    const start = (cursor ? 31 : 1) + (important ? 15 : 0);
    return route.fulfill({
      json: {
        // A report can arrive ahead of the cursor between the two requests.
        total: (important ? 40 : 60) + (cursor ? 1 : 0),
        watermark: 1,
        items: Array.from({ length: important && cursor ? 10 : 30 }, (_, i) => report(start + i)),
        next: cursor ? '' : 'second',
      },
    });
  });
  await page.route(/\/api\/v1\/news\/\d+$/, (route) =>
    route.fulfill({ json: { item: report(Number(route.request().url().split('/').at(-1))) } }),
  );
  return () => refreshCount;
}

test('推送选项在同一窗口内合并，慢响应期间的新选择最后写入', async ({ page }) => {
  await feed(page, false);
  await page.clock.install();
  let settings = {
    enabled: false,
    devices: [] as number[],
    categories: [] as string[],
    industries: [] as string[],
  };
  await page.route('**/api/v1/news-push', (r) =>
    r.fulfill({
      json: {
        settings,
        devices: [{ id: 1, label: '电脑', active: 1 }],
        categories: [{ id: 'macro', name: '宏观' }],
        industries: [{ id: 'bank', name: '银行' }],
        history: [],
        backlog: 0,
      },
    }),
  );
  let release!: () => void;
  const firstWrite = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requests: (typeof settings)[] = [];
  await page.route('**/api/v1/news-push/settings', async (r) => {
    const submitted = r.request().postDataJSON() as typeof settings;
    requests.push(submitted);
    if (requests.length === 1) await firstWrite;
    settings = submitted;
    await r.fulfill({ json: settings });
  });
  await page.goto('./news/push');
  const category = page.getByRole('checkbox', { name: '宏观' });
  const industry = page.getByRole('checkbox', { name: '银行' });
  await page.getByRole('switch', { name: '开启报道推送' }).locator('[tabindex="0"]').press('Space');
  await page.getByRole('checkbox', { name: '电脑' }).press('Enter');
  await category.press('Space');
  await industry.press('Enter');
  await page.clock.fastForward(510);
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toMatchObject({ categories: ['macro'], industries: ['bank'] });
  await industry.press('Space');
  await page.clock.fastForward(510);
  expect(requests).toHaveLength(1);
  release();
  await expect.poll(() => requests.length).toBe(2);
  await expect(page.getByText('已保存 1 个类别、0 个行业和 1 台设备。')).toBeVisible();
  await page.reload();
  await expect(category).toBeChecked();
  await expect(industry).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: '电脑' })).toBeChecked();
  expect(requests).toHaveLength(2);
});

test('TrendRadar 合并来源改动，慢写入期间可继续勾选，冲突时保留草稿', async ({ page }) => {
  await feed(page, false);
  await page.clock.install({ time: new Date('2026-12-01T08:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-01T08:01:00Z'));
  const settings = {
    sources: [
      { id: 'a', name: '来源甲', enabled: false },
      { id: 'b', name: '来源乙', enabled: false },
    ],
    keywords: '原词',
    source_revision: '0',
    keyword_revision: '0',
    undo_sources: false,
    undo_keywords: false,
  };
  const snapshots: string[][] = [];
  const sections: string[] = [];
  let release!: () => void;
  const firstWrite = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/news/trendradar-settings', async (r) => {
    if (r.request().method() === 'PUT') {
      const change = r.request().postDataJSON();
      sections.push(change.section);
      snapshots.push(change.value);
      if (snapshots.length === 1) await firstWrite;
      if (change.revision !== settings.source_revision) {
        return r.fulfill({ status: 409, json: { error: '来源版本已更改。' } });
      }
      settings.sources.forEach((row) => {
        row.enabled = change.value.includes(row.id);
      });
      settings.source_revision = String(snapshots.length);
      settings.undo_sources = true;
    }
    await r.fulfill({ json: settings });
  });
  await page.goto('./settings/trendradar');
  const a = page.getByRole('checkbox', { name: '来源甲' });
  const b = page.getByRole('checkbox', { name: '来源乙' });
  const words = page.getByRole('textbox', { name: '关键词规则' });
  await a.press('Space');
  await b.press('Space');
  await page.clock.fastForward(499);
  expect(snapshots).toHaveLength(0);
  await page.clock.fastForward(1);
  await expect.poll(() => snapshots).toEqual([['a', 'b']]);
  await b.press('Space');
  await words.fill('编辑中的词');
  await page.clock.fastForward(500);
  expect(snapshots).toHaveLength(1);
  release();
  await expect.poll(() => snapshots).toEqual([['a', 'b'], ['a']]);
  await expect(page.getByRole('button', { name: '恢复上一版来源' })).toBeEnabled();
  await expect(b).not.toBeChecked();
  await expect(words).toHaveValue('编辑中的词');
  settings.source_revision = '外部版本';
  await b.press('Enter');
  await page.clock.fastForward(500);
  await expect(page.getByRole('alert')).toContainText('来源版本已更改');
  await a.press('Space');
  await page.clock.fastForward(1000);
  expect(snapshots).toHaveLength(3);
  await page.getByRole('button', { name: '重新读取来源' }).press('Enter');
  await expect(a).toBeChecked();
  await expect(b).not.toBeChecked();
  await expect(words).toHaveValue('编辑中的词');
  await page.route(
    '**/api/v1/news/trendradar-settings',
    (r) => r.fulfill({ status: 503, json: { error: '暂时无法确认保存结果。' } }),
    { times: 1 },
  );
  await b.press('Enter');
  await page.clock.fastForward(500);
  await expect(page.getByRole('alert')).toContainText('暂时无法确认保存结果');
  await expect(page.getByRole('button', { name: '重试保存' })).toBeEnabled();
  // Returning to the last known selection still needs a write after a missing acknowledgement.
  await b.press('Enter');
  await page.clock.fastForward(500);
  await expect.poll(() => snapshots.length).toBe(4);
  await expect(page.getByRole('button', { name: '恢复上一版来源' })).toBeEnabled();
  await b.press('Enter');
  await page.getByRole('link', { name: '返回设置' }).press('Enter');
  await expect(page).toHaveURL(/\/settings$/);
  expect(snapshots).toEqual([['a', 'b'], ['a'], ['a', 'b'], ['a'], ['a', 'b']]);
  expect(sections).toEqual(['sources', 'sources', 'sources', 'sources', 'sources']);
});

test('移出最后一台已选设备后推送暂停，返回时焦点回到管理入口', async ({ page }) => {
  await feed(page, false);
  let removed = false;
  await page.route('**/api/v1/news-push', (r) =>
    r.fulfill({
      json: {
        settings: {
          enabled: !removed,
          devices: removed ? [] : [7],
          categories: ['macro'],
          industries: [],
        },
        devices: removed ? [] : [{ id: 7, label: '旧电脑', active: 0, inactive_reason: 'manual' }],
        categories: [{ id: 'macro', name: '宏观' }],
        industries: [],
        backlog: 0,
        history: [],
      },
    }),
  );
  await page.route('**/api/v1/push/subscriptions/7', (r) => {
    expect(r.request().postDataJSON()).toEqual({ action: 'remove' });
    removed = true;
    return r.fulfill({ json: { ok: true } });
  });
  await page.goto('./news/push');
  await page.route('**/api/v1/status', (r) =>
    r.fulfill({
      json: {
        devices: removed ? [] : [{ id: 7, label: '旧电脑', active: 0, inactive_reason: 'manual' }],
        vapid_public_key: '',
      },
    }),
  );
  const manager = page.getByRole('link', { name: '通知设备管理' });
  await manager.press('Enter');
  await page.getByRole('button', { name: '移出列表：旧电脑' }).press('Enter');
  await expect(page.getByText('尚未连接任何设备。')).toBeVisible();
  await page.getByRole('link', { name: '返回报道关注与推送' }).press('Enter');
  await expect(page.getByRole('switch')).not.toBeChecked();
  await expect(manager).toBeFocused();
  await expect(page.getByRole('region', { name: '接收设备' })).toHaveCount(0);
  await expect(
    page
      .getByRole('region', { name: '其他', exact: true })
      .getByRole('link', { name: '报道通知记录' }),
  ).toBeVisible();
});

test('手机设置详情按标题实际遮挡比例显示顶栏页名，滚回与切页时复位', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 450 });
  await feed(page, false);
  await page.route('**/api/v1/news-push', (r) => r.fulfill({ json: { history: [] } }));
  await page.goto('./settings/appearance');
  const title = page.getByRole('heading', { name: '阅读与外观', level: 1 });
  const bar = page.getByRole('banner').locator('.phone-settings-title');
  await expect(bar).toHaveText('阅读与外观');
  const heading = (await title.boundingBox())!;
  const main = page.getByRole('main');
  const top = (await main.boundingBox())!.y;
  for (const part of [0, 0.25, 0.5, 1, 0.5, 0]) {
    await main.evaluate(
      (el, offset) => {
        el.scrollTop = offset;
      },
      heading.y - top + heading.height * part,
    );
    await expect
      .poll(async () => Number(await bar.evaluate((el) => getComputedStyle(el).opacity)))
      .toBeCloseTo(part, 1);
  }
  const bounds = (await bar.boundingBox())!;
  expect(bounds.x + bounds.width / 2).toBeCloseTo(195, 0);
  await main.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(bar).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: '返回设置' }).click();
  await page.getByRole('link', { name: '报道通知记录' }).click();
  await expect(bar).toHaveText('报道通知记录');
  await expect(bar).toHaveCSS('opacity', '0');
});

const tap = (target: Locator) => target.tap();
const keyboardControls = {
  mode: 'keyboard',
  mobile: false,
  navRole: 'link',
  activate: (target: Locator) => target.press('Enter'),
  toggle: (target: Locator) => target.press('Space'),
  point: (target: Locator) => target.click(),
  toggleSwitch: (target: Locator) => target.locator('[tabindex="0"]').press('Space'),
  dismiss: (page: Page) => page.keyboard.press('Escape'),
  back: (page: Page) => page.goBack(),
} as const;
const touchControls = {
  mode: 'touch',
  mobile: true,
  navRole: 'button',
  activate: tap,
  toggle: tap,
  point: tap,
  toggleSwitch: tap,
  dismiss: (page: Page) => page.goBack(),
  back: (page: Page, name: string) => page.getByRole('button', { name }).tap(),
} as const;

for (const [title, controls] of [
  ['桌面事件日历', keyboardControls],
  ['手机事件日历', touchControls],
] as const) {
  const { mobile, activate, mode } = controls;

  test.describe(title, () => {
    test.use({
      viewport: mobile ? { width: 393, height: 852 } : { width: 1366, height: 900 },
      hasTouch: mobile,
      isMobile: mobile,
    });

    test('补录事件可以双向切换时间精度，切回日期时保留起止日', async ({ page }) => {
      await feed(page, false);
      await page.route('**/api/v1/calendar?**', (route) =>
        route.fulfill({ json: { events: [], sources: [] } }),
      );
      await page.goto('./calendar?panel=new-event');
      const editor = page.getByRole('dialog', { name: '补录事件' });
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      async function selectPrecision(label: string) {
        const radio = editor.getByRole('radio', { name: label });
        await controls.toggle(radio);
        await expect(radio).toBeChecked();
      }

      await expect(editor.getByRole('radio', { name: '仅日期' })).toBeChecked();
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectReadable(editor.getByText('单日填同一天，日期区间包含结束日'));
        await selectPrecision('明确时刻');
        await expectReadable(editor.getByText('开始和结束时间均为北京时间'));
        await selectPrecision('仅日期');
      }
      await selectPrecision('明确时刻');
      await editor.getByRole('textbox', { name: '开始时间' }).fill('2026-12-07 09:30');
      await editor.getByRole('textbox', { name: '结束时间' }).fill('2026-12-08 16:00');
      await selectPrecision('仅日期');
      await expect(editor.getByRole('textbox', { name: '开始日期' })).toHaveValue('2026-12-07');
      await expect(editor.getByRole('textbox', { name: '结束日期' })).toHaveValue('2026-12-08');
      expect(errors).toEqual([]);
    });

    test('单条关注跨页面保留，恢复默认规则后显示服务端的下一次提醒', async ({ page }) => {
      await feed(page, false);
      const event = {
        ...blankEvent(),
        id: 'a'.repeat(32),
        title: '青禾基金开放',
        source: 'fund',
        kind: 'fund',
        fund_code: '960218',
        start: '2026-12-02',
        end: '2026-12-04',
        status: 'confirmed',
      };
      const detail = './calendar/events/' + event.id;
      await page.route('**/api/v1/calendar/' + event.id, (r) =>
        r.fulfill({ json: { event, revisions: [] } }),
      );
      await page.route('**/api/v1/calendar/' + event.id + '/news-links?**', (r) =>
        r.fulfill({ json: { items: [], next: 0 } }),
      );
      let override: boolean | null = null;
      let enabled = false;
      let devices = 0;
      let inherited = false;
      let failRead = true;
      let releaseRead!: () => void;
      const firstRead = new Promise<void>((resolve) => {
        releaseRead = resolve;
      });
      const writes: (boolean | null)[] = [];
      await page.route('**/api/v1/reminders/events/' + event.id, async (r) => {
        if (r.request().method() === 'GET') {
          await firstRead;
          if (failRead) {
            failRead = false;
            return r.fulfill({ status: 503, json: { error: '暂不可用' } });
          }
          const followed = override ?? inherited;
          return r.fulfill({
            json: {
              enabled,
              override,
              followed,
              active_devices: devices,
              upcoming:
                enabled && followed && devices
                  ? [
                      {
                        id: 1,
                        scheduled_at: Date.parse('2026-12-02T01:00:00Z') / 1000,
                        label: '小米',
                        status: 'queued',
                      },
                    ]
                  : [],
            },
          });
        }
        override = r.request().method() === 'DELETE' ? null : r.request().postDataJSON().enabled;
        writes.push(override);
        return r.fulfill({ json: { ok: true } });
      });
      const section = page.getByRole('region', { name: '事件提醒' });
      const follow = section.getByRole('button', { name: '关注此事件', exact: true });
      const unfollow = section.getByRole('button', { name: '取消关注此事件' });
      const restore = section.getByRole('button', { name: '恢复默认关注规则' });
      await page.goto(detail);
      await expect(section.getByRole('status')).toContainText('正在读取关注与提醒状态');
      await expect(restore).toHaveCount(0);
      releaseRead();
      await expect(section.getByRole('alert')).toContainText('暂时无法读取');
      await expect(restore).toHaveCount(0);
      await section.getByRole('button', { name: '重试' }).click();
      await expect(section.getByRole('status').filter({ hasText: '自动提醒已暂停' })).toBeVisible();
      await expect(section.getByRole('alert')).toHaveCount(0);
      await expect(restore).toHaveCount(0);
      await activate(follow);
      await expect(section).toContainText('已单独关注');
      await page.goto('./news');
      await page.goBack();
      await expect(unfollow).toHaveAttribute('aria-pressed', 'true');
      await expect(section.getByRole('list')).toHaveCount(0);
      enabled = true;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(section).toContainText('没有可用的接收设备');
      await activate(unfollow);
      await expect(section).toContainText('已单独取消关注');
      inherited = true;
      devices = 1;
      failRead = true;
      await restore.click();
      await expect(section.getByRole('alert')).toContainText('关注设置已保存');
      await expect(restore).toHaveCount(0);
      await section.getByRole('button', { name: '重试' }).click();
      await expect(section.getByRole('status')).toHaveText('按默认规则关注');
      await expect(restore).toHaveCount(0);
      await expect(section.getByRole('listitem')).toContainText('下一次提醒');
      await expect(section.getByRole('listitem')).toContainText('2026-12-02 09:00');
      await expect(section.getByRole('listitem')).toContainText('小米');
      event.status = 'cancelled';
      await page.reload();
      await expect(section).toContainText('事件已取消');
      await expect(section.getByRole('list')).toHaveCount(0);
      expect(writes).toEqual([true, false, null]);
    });

    test('手工补录允许确认删除，返回不提交，版本冲突保留事件', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-29T02:00:00Z') });
      const event = {
        ...blankEvent(),
        id: 'a'.repeat(32),
        version: 2,
        title: '重复录入',
        start: '2026-11-29',
        end: '2026-11-29',
      };
      let attempts = 0;
      await page.route('**/api/v1/calendar?**', (route) =>
        route.fulfill({ json: { events: attempts < 2 ? [event] : [], sources: [] } }),
      );
      await page.route('**/api/v1/calendar/' + event.id, (route) => {
        expect(route.request().method()).toBe('DELETE');
        expect(route.request().postDataJSON()).toEqual({ version: 2 });
        return ++attempts === 1
          ? route.fulfill({ status: 409, json: { error: '记录已变更' } })
          : route.fulfill({ json: { deleted: true } });
      });
      await page.goto('./calendar');
      const more = page.getByRole('button', { name: '更多操作 · 重复录入' });
      const dialog = page.getByRole('alertdialog', { name: '删除事件' });
      const cancel = dialog.getByRole('button', { name: '返回' });
      const confirm = dialog.getByRole('button', { name: '确认删除' });
      async function open(theme: 'light' | 'dark' = 'light') {
        await page.emulateMedia({ colorScheme: theme });
        await activate(more);
        const remove = page.getByRole('menuitem', { name: '删除' });
        await expect(remove).toHaveCSS('color', await paletteColor(page, theme, 'danger'));
        await activate(remove);
        await expect(dialog).toContainText('重复录入');
        await expect(cancel).toBeFocused();
      }
      await open();
      const cancelRemoval = { keyboard: () => cancel.press('Escape'), touch: () => page.goBack() }[
        mode
      ];
      await cancelRemoval();
      await expect(more).toBeFocused();
      expect(attempts).toBe(0);
      await open('dark');
      await confirm.click();
      await expect(dialog.getByRole('alert')).toContainText('记录已变更');
      await cancel.click();
      await expect(more).toBeFocused();
      await open();
      await activate(confirm);
      await expect(more).toHaveCount(0);
      await expect(page.getByRole('tab', { selected: true })).toBeFocused();
      expect(attempts).toBe(2);
    });

    test('列表内跨月改期后定位到事件，独立打开编辑地址可重试并读取最新日期', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-29T02:00:00Z') });
      let event = {
        ...blankEvent(),
        id: 'b'.repeat(32),
        version: 1,
        title: '资料发布会',
        start: '2026-11-29',
        end: '2026-11-29',
      };
      await page.route('**/api/v1/calendar?**', (route) => {
        const query = new URL(route.request().url()).searchParams;
        const visible = event.start <= query.get('to')! && event.end >= query.get('from')!;
        return route.fulfill({ json: { events: visible ? [event] : [], sources: [] } });
      });
      let offline = false;
      await page.route('**/api/v1/calendar/' + event.id, (route) => {
        if (route.request().method() === 'PUT') {
          event = { ...route.request().postDataJSON(), version: event.version + 1 };
          return route.fulfill({ json: event });
        }
        return offline
          ? route.fulfill({ status: 503, json: { error: '暂不可用' } })
          : route.fulfill({ json: { event, revisions: [] } });
      });
      await page.goto('./calendar');
      const more = page.getByRole('button', { name: '更多操作 · 资料发布会' });
      await more.click();
      await page.getByRole('menuitem', { name: '编辑' }).click();
      const editor = page.getByRole('dialog', { name: '编辑事件' });
      const start = editor.getByRole('textbox', { name: '开始日期' });
      await expect(start).toHaveValue('2026-11-29');
      const editURL = page.url();
      await start.fill('2027-01-06');
      await editor.getByRole('textbox', { name: '结束日期' }).fill('2027-01-06');
      await editor.getByRole('button', { name: '保存事件' }).click();
      await expect(editor).toBeHidden();
      await expect(page.getByRole('button', { name: '选择月份，2027-01' })).toBeVisible();
      const row = page
        .getByRole('region', { name: '2027-01-06 事件' })
        .getByRole('link', { name: /资料发布会/ });
      await expect(row).toBeFocused();
      await expect(row).toContainText('2027-01-06');
      await page.goto('./news');
      offline = true;
      await page.goto(editURL);
      await expect(editor.getByRole('alert')).toContainText('暂时无法读取');
      await expect(editor.getByRole('button', { name: '保存事件' })).toHaveCount(0);
      offline = false;
      await editor.getByRole('button', { name: '重试' }).click();
      await expect(start).toHaveValue('2027-01-06');
      await page.reload();
      await expect(start).toHaveValue('2027-01-06');
      await editor.getByRole('button', { name: '取消编辑' }).click();
      await expect(page).toHaveURL(/\/calendar$/);
    });

    test('倒序列出事件，支持横滑、就地编辑及按来源变化重现提示', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-28T02:00:00Z') });
      const base = {
        ...blankEvent(),
        source: 'manual',
        kind: 'other',
        version: 1,
        status: 'confirmed',
        precision: 'date',
      };
      const events = [
        {
          ...base,
          id: 'earlier',
          title: '上午发布',
          precision: 'minute',
          start: '2026-11-28T09:00:00+08:00',
        },
        { ...base, id: 'today', title: '仅日期的事件', start: '2026-11-28' },
        {
          ...base,
          id: 'later',
          title: '晚间发布',
          kind: 'fund',
          importance: 3,
          fund_code: '960218',
          precision: 'minute',
          start: '2026-11-28T20:00:00+08:00',
        },
        {
          ...base,
          id: 'official',
          title: '官方公告',
          source: 'bls',
          kind: 'macro',
          start: '2026-11-29',
        },
      ].map((event) => ({ ...event, end: event.start }));
      let snapshot = 'first';
      await page.route('**/api/v1/calendar?**', (r) =>
        r.fulfill({
          json: {
            events,
            sources: [{ id: 'bls', snapshots: [{ id: snapshot, active_entries: 1 }] }],
          },
        }),
      );
      await page.route('**/api/v1/calendar/earlier', (r) => {
        if (r.request().method() === 'PUT') {
          events[0] = { ...r.request().postDataJSON(), version: events[0].version + 1 };
          return r.fulfill({ json: events[0] });
        }
        return r.fulfill({ json: { event: events[0], revisions: [] } });
      });
      await page.route('**/api/v1/calendar/earlier/news-links?**', (r) =>
        r.fulfill({ json: { items: [], next: 0 } }),
      );
      await page.goto('./calendar');
      const list = page.getByRole('tabpanel', { name: '事件' });
      const month = page.getByRole('tabpanel', { name: '月历' });
      const tabs = page.getByRole('tablist', { name: '日历视图' });
      const first = tabs.getByRole('tab', { name: '事件' });
      const second = tabs.getByRole('tab', { name: '月历' });
      const selectEventList = {
        keyboard: async () => {
          await second.press('ArrowLeft');
          await expect(first).toBeFocused();
        },
        touch: () => expect(first).toHaveAttribute('aria-selected', 'true'),
      }[mode];
      await selectEventList();
      await expect(list.getByRole('heading')).toHaveText(['2026-11-29', '2026-11-28']);
      const headings = await list
        .getByRole('heading')
        .locator('time')
        .evaluateAll((dates) =>
          dates.map((date) => {
            const row = date.closest('h2')!.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(date);
            const text = range.getBoundingClientRect();
            return { left: text.left - row.left, right: row.right - text.right };
          }),
        );
      const checkDates = {
        keyboard: () => {
          expect(headings[0].left).toBeCloseTo(headings[1].left, 0);
          for (const date of headings) expect(date.left).toBeLessThan(date.right);
        },
        touch: () => {
          for (const date of headings) expect(date.left).toBeCloseTo(date.right, 0);
        },
      }[mode];
      checkDates();
      const today = list.getByRole('region', { name: '2026-11-28 事件' });
      await expect(today.locator('a strong')).toHaveText(['晚间发布', '上午发布', '仅日期的事件']);
      const importantEvent = /重要\s*晚间发布/;
      const fundMetadata = '基金窗口 · 基金 960218';
      const importantRow = today.getByRole('link', { name: importantEvent });
      await expect(importantRow.getByText('重要', { exact: true })).toBeVisible();
      await expect(importantRow.getByText(fundMetadata, { exact: true })).toBeVisible();
      await expect(today.getByRole('link', { name: /上午发布/ })).not.toContainText('重要');
      const todayDate = today.getByRole('heading').locator('[aria-current=date]');
      expect(await todayDate.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
        await list
          .getByRole('heading')
          .first()
          .locator('time')
          .evaluate((el) => getComputedStyle(el).fontSize),
      );
      const left = (await first.boundingBox())!;
      const right = (await second.boundingBox())!;
      expect(left.width).toBeCloseTo(right.width, 0);
      const edges = (await (mobile ? tabs : page.locator('.calendar-month-bar')).boundingBox())!;
      expect(left.x).toBeCloseTo(mobile ? 0 : edges.x, 0);
      expect(right.x + right.width).toBeCloseTo(mobile ? 393 : edges.x + edges.width, 0);
      const close = page.getByRole('button', { name: '关闭快照提示' });
      await close.click();
      await expect(close).toHaveCount(0);
      await page.reload();
      await expect(list.getByText('晚间发布')).toBeVisible();
      await expect(close).toHaveCount(0);
      snapshot = 'next';
      await page.reload();
      await expect(close).toBeVisible();
      await close.click();

      const changeView = async (
        pane: Locator,
        current: Locator,
        target: Locator,
        from: number,
        to: number,
      ) => {
        await expect(pane).toBeInViewport({ ratio: 0.99 });
        const bounds = (await pane.boundingBox())!;
        const y = bounds.y + Math.min(140, bounds.height / 2);
        const switchTab = {
          keyboard: async () => {
            await page.mouse.move(left.x + left.width, y);
            await page.mouse.wheel(0, 60);
            await expect(current).toHaveAttribute('aria-selected', 'true');
            await page.mouse.wheel(from - to, 2);
            await expect(current).toHaveAttribute('aria-selected', 'true');
            await target.click();
          },
          touch: async () => {
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Input.dispatchTouchEvent', {
              type: 'touchStart',
              touchPoints: [{ x: from, y }],
            });
            for (let i = 1; i <= 8; i++)
              await cdp.send('Input.dispatchTouchEvent', {
                type: 'touchMove',
                touchPoints: [{ x: from + ((to - from) * i) / 8, y }],
              });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await cdp.detach();
          },
        }[mode];
        await switchTab();
      };
      await changeView(list, first, second, 330, 55);
      await expect(second).toHaveAttribute('aria-selected', 'true');
      await page.getByRole('button', { name: '今天', exact: true }).click();
      await expect(month.getByRole('group', { name: '月历选日' })).toBeInViewport({ ratio: 0.99 });
      const cell = month.getByRole('button', { name: '2026-11-29，1 个事件' });
      const preview = cell.locator('.calendar-preview');
      await expect(preview).toHaveText('官方公告');
      const macroColor = await paletteColor(page, 'light', 'primary');
      await expect(preview).toHaveCSS('color', macroColor);
      await expect(preview).toHaveCSS('border-inline-start-color', macroColor);
      await expect(preview).not.toHaveCSS('background-color', macroColor);
      await cell.click();
      await expect(month.getByRole('link', { name: /官方公告/ })).toBeVisible();
      await expect(month.getByRole('button', { name: '更多操作 · 官方公告' })).toHaveCount(0);
      const busyDay = month.getByRole('button', { name: '2026-11-28，3 个事件' });
      await expect(busyDay).toContainText('+1');
      expect(
        await month
          .getByRole('group', { name: '月历选日' })
          .locator('time')
          .evaluateAll(
            (dates, mobile) =>
              dates.every((date) => {
                const cell = date.closest('button')!.getBoundingClientRect();
                const label = date.getBoundingClientRect();
                if (mobile) return Math.abs(cell.left + cell.right - label.left - label.right) < 2;
                const style = getComputedStyle(date.closest('button')!);
                return Math.abs(label.left - cell.left - parseFloat(style.paddingLeft)) < 1;
              }),
            mobile,
          ),
      ).toBe(true);
      await busyDay.click();
      const dayList = month.getByRole('region', { name: '2026-11-28 事件' });
      const importantDayRow = dayList.getByRole('link', { name: importantEvent });
      await expect(importantDayRow.getByText('重要', { exact: true })).toBeVisible();
      await expect(importantDayRow.getByText(fundMetadata, { exact: true })).toBeVisible();
      await expect(dayList.locator('a strong')).toHaveText([
        '晚间发布',
        '上午发布',
        '仅日期的事件',
      ]);
      const dayRow = dayList.getByRole('link', { name: /上午发布/ });
      const dayMore = dayList.getByRole('button', { name: '更多操作 · 上午发布' });
      await dayMore.click();
      const monthEdit = page.getByRole('menuitem', { name: '编辑' });
      const pencil = '.finevent-pencil-outline[aria-hidden="true"]';
      await expect(monthEdit.locator(pencil)).toBeVisible();
      await expect(monthEdit.locator(pencil)).toHaveCSS('font-family', 'finevent-icons');
      await monthEdit.click();
      const dayEditor = page.getByRole('dialog', { name: '编辑事件' });
      await expect(dayEditor.getByRole('textbox', { name: '事件名称' })).toHaveValue('上午发布');
      await expect(page).toHaveURL((url) => url.pathname.endsWith('/calendar'));
      await page.goBack();
      await expect(dayEditor).toBeHidden();
      await expect(dayMore).toBeFocused();
      await expect(busyDay).toHaveAttribute('aria-pressed', 'true');
      const returnToList = {
        keyboard: () => changeView(month, second, first, 55, 330),
        touch: async () => {
          await dayRow.tap();
          const toolbarEdit = page.getByRole('banner').getByRole('button', { name: '编辑事件' });
          await expect(toolbarEdit.locator(pencil)).toBeVisible();
          await toolbarEdit.tap();
          await expect(dayEditor.getByRole('textbox', { name: '事件名称' })).toHaveValue(
            '上午发布',
          );
          await page.goBack();
          await expect(toolbarEdit).toBeFocused();
          await page.goBack();
          await expect(dayRow).toBeFocused();
          await changeView(month, second, first, 55, 330);
        },
      }[mode];
      await returnToList();
      await expect(first).toHaveAttribute('aria-selected', 'true');
      await expect(list.getByRole('button', { name: '更多操作 · 官方公告' })).toHaveCount(0);
      const more = list.getByRole('button', { name: '更多操作 · 上午发布' });
      await activate(more);
      const edit = page.getByRole('menuitem', { name: '编辑' });
      await expect(edit.locator(pencil)).toBeVisible();
      const editFromMenu = {
        keyboard: async () => {
          await page.keyboard.press('ArrowDown');
          await expect(edit).toBeFocused();
          await page.keyboard.press('Enter');
        },
        touch: () => edit.tap(),
      }[mode];
      await editFromMenu();
      const editor = page.getByRole('dialog', { name: '编辑事件' });
      const title = editor.getByRole('textbox', { name: '事件名称' });
      await expect(title).toHaveValue('上午发布');
      await expect(page).toHaveURL((url) => url.pathname.endsWith('/calendar'));
      await title.fill('上午发布（更新）');
      await editor.getByRole('button', { name: '保存事件' }).click();
      await expect(editor).toBeHidden();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(list.getByRole('link', { name: /上午发布（更新）/ })).toBeVisible();
      await expect(list.getByRole('button', { name: '更多操作 · 上午发布（更新）' })).toBeFocused();
      await page.getByRole('button', { name: '全部', exact: true }).click();
      await expect(list.getByRole('heading')).toHaveCount(0);
      await expect(list.getByText('（空）')).toBeVisible();
      await second.click();
      await expect(month.getByText('（空）')).toBeVisible();
    });

    test('跨月日期在两种主题中可辨，点击或按方向键可继续选日', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-29T02:00:00Z') });
      const event = {
        id: 'next-month',
        title: '跨月公告',
        kind: 'macro',
        source: 'bls',
        version: 1,
        start: '2026-12-01',
        end: '2026-12-01',
        precision: 'date',
        status: 'confirmed',
      };
      await page.route('**/api/v1/calendar?**', (route) =>
        route.fulfill({ json: { events: [event], sources: [] } }),
      );
      await page.goto('./calendar');
      await page.getByRole('tab', { name: '月历' }).click();
      const grid = page.getByRole('group', { name: '月历选日' });
      const december = grid.getByRole('button', { name: '2026-12-01，1 个事件' });
      const november = grid.getByRole('button', { name: '2026-11-30，0 个事件' });
      const today = grid.getByRole('button', { name: '2026-11-29，0 个事件' });
      await expect(today).toHaveAttribute('aria-pressed', 'true');
      for (const mode of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: mode });
        const body = await paletteColor(page, mode, 'body');
        const primary = await paletteColor(page, mode, 'primary');
        await expect(today).toHaveCSS('outline', primary + ' solid 1px');
        await expect(today).toHaveCSS('background-color', body);
        await expect(today.locator('time')).toHaveCSS('background-color', primary);
        await expect(november).toHaveCSS('background-color', body);
        await expect(december).toHaveCSS(
          'background-color',
          await paletteColor(page, mode, 'disabled'),
        );
        await expect(december.locator('time')).toHaveCSS(
          'color',
          await paletteColor(page, mode, 'on-surface-variant'),
        );
        await expect(december.getByText('跨月公告')).toHaveCSS('color', primary);
      }
      await controls.point(december);
      await expect(december).toHaveAttribute('aria-pressed', 'true');
      await expect(december).toHaveCSS(
        'outline',
        (await paletteColor(page, 'dark', 'primary')) + ' solid 1px',
      );
      await expect(december).toHaveCSS(
        'background-color',
        await paletteColor(page, 'dark', 'body'),
      );
      await expect(page.getByRole('link', { name: /跨月公告/ })).toBeVisible();
      await expect(november).toHaveCSS(
        'background-color',
        await paletteColor(page, 'dark', 'disabled'),
      );
      await expect(today).toHaveCSS('outline-style', 'none');
      await expect(today.locator('time')).toHaveCSS(
        'background-color',
        await paletteColor(page, 'dark', 'primary'),
      );
      await december.press('ArrowLeft');
      await expect(november).toBeFocused();
      await expect(november).toHaveAttribute('aria-pressed', 'true');
    });
  });
}

test('日历统计仍在使用的官方快照，历史修订保留各自的 ICS', async ({ page }) => {
  await feed(page, false);
  await page.route('**/api/v1/calendar?**', (route) =>
    route.fulfill({
      json: {
        events: [],
        sources: [
          { snapshots: [{ active_entries: 2 }, { active_entries: 0, entries: 8 }] },
          {
            snapshots: [
              { format: 'release-table', active_entries: 3 },
              { format: 'ics', active_entries: 7 },
            ],
          },
        ],
      },
    }),
  );
  await page.goto('./calendar');
  await expect(page.getByText(/5 项事件沿用已核对的官方快照/)).toContainText(
    '后续改期尚未自动核对',
  );
  const version = (number: number, start: string) => ({
    id: 'source-demo',
    title: '发布会',
    start,
    end: start,
    timezone: 'America/New_York',
    precision: 'minute',
    source: 'bls',
    version: number,
    status: 'scheduled',
    provenance: { mode: 'upload', snapshot_id: 'file-' + number, reviewed_at: 1795000000 },
  });
  await page.route('**/api/v1/calendar/source-demo', (route) =>
    route.fulfill({
      json: {
        event: version(2, '2026-11-29T09:30:00-05:00'),
        revisions: [{ event: version(1, '2026-11-29T08:30:00-05:00'), saved_at: 1795000000 }],
      },
    }),
  );
  await page.route('**/api/v1/calendar/source-demo/news-links?**', (route) =>
    route.fulfill({ json: { items: [], next: 0 } }),
  );
  await page.goto('./calendar/events/source-demo');
  await expect(page.getByText('原始时区 America/New_York')).toBeVisible();
  await expect(page.getByText('原始时间 2026-11-29 09:30:00-05:00')).toBeVisible();
  await expect(page.getByRole('button', { name: '编辑事件' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '下载已导入的 ICS' })).toHaveAttribute(
    'href',
    '/finevent/api/v1/calendar-snapshots/file-2',
  );
  await page.getByRole('button', { name: '历史修订' }).press('Enter');
  const history = page.getByRole('dialog', { name: '历史修订' });
  await expect(history.getByText('原始时间 2026-11-29 08:30:00-05:00')).toBeVisible();
  await expect(history.getByRole('link', { name: '下载此版本的 ICS' })).toHaveAttribute(
    'href',
    '/finevent/api/v1/calendar-snapshots/file-1',
  );
});

test('直达引用快照或调用记录后，可在各自的弹层内重试并返回报道', async ({ page }) => {
  await feed(page);
  for (const [panel, title, empty] of [
    ['snapshot', '引用快照', '当前解读中找不到这份引用'],
    ['calls', '调用与费用记录', '这份解读还没有调用记录'],
  ]) {
    await page.route(
      '**/api/v1/news/1/analysis',
      (r) => r.fulfill({ status: 503, json: { error: '模型服务暂时不可用' } }),
      { times: 1 },
    );
    await page.goto('./news/1?panel=' + panel);
    const dialog = page.getByRole('dialog', { name: title });
    await expect(dialog.getByRole('alert')).toContainText('模型服务暂时不可用');
    await dialog.getByRole('button', { name: '重新读取解读' }).press('Enter');
    await expect(dialog).toContainText(empty);
    await page.keyboard.press('Escape');
    await expect(page).toHaveURL(/\/news\/1$/);
    await expect(dialog).toBeHidden();
  }
});

test('直接打开历史修订也触发入场过渡，并尊重减少动态效果', async ({ page }) => {
  await feed(page);
  await page.route('**/api/v1/news/1', (route) =>
    route.fulfill({
      json: { item: report(1), revisions: [{ ...report(1), version: 1, saved_at: 1795000000 }] },
    }),
  );
  await page.addInitScript(() => {
    document.addEventListener('transitionstart', (event) => {
      if (
        event.propertyName === 'transform' &&
        event.target instanceof HTMLElement &&
        event.target.getAttribute('aria-label') === '历史修订'
      )
        document.documentElement.dataset.revisionMotion = 'true';
    });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('./news/1?panel=revision&item=1');
  const popup = page.getByRole('dialog', { name: '历史修订' });
  await expect(popup).toContainText(report(1).content);
  await expect(page.locator('html')).toHaveAttribute('data-revision-motion', 'true');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await expect(popup).toContainText(report(1).content);
  await expect(popup).toHaveCSS('transition-duration', '0s');
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/news\/1$/);
});

test('栏目和详情回到前台检查更新，读取失败保留原文，确认后显示修订', async ({ page }) => {
  await feed(page, false);
  await page.clock.install();
  let watermark = 1;
  let failCheck = false;
  let failArticle = false;
  const current = () => ({ ...report(1), title: '第 ' + watermark + ' 版报道' });
  await page.route('**/api/v1/news/changes?**', (r) => {
    const after = Number(new URL(r.request().url()).searchParams.get('after'));
    return failCheck
      ? r.fulfill({ status: 503, json: { error: '稍后再试' } })
      : r.fulfill({ json: { watermark, changed: watermark - after, reset: false } });
  });
  await page.route('**/api/v1/news?*', (r) =>
    r.fulfill({ json: { items: [current()], next: '', watermark } }),
  );
  await page.route('**/api/v1/news/1', (r) =>
    failArticle
      ? r.fulfill({ status: 503, json: { error: '暂时无法读取修订' } })
      : r.fulfill({ json: { item: current() } }),
  );
  const foreground = () =>
    page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const apply = page.getByRole('button', { name: '更新当前内容' });
  const checks = page.waitForResponse('**/news/changes?after=1');
  await page.goto('./news');
  await checks;
  watermark++;
  await page.clock.fastForward(31000);
  await expect(apply).toBeVisible();
  await expect(page.getByRole('link', { name: /第 1 版报道/ })).toBeVisible();
  await apply.click();
  const baseline = page.waitForResponse('**/news/changes?after=0');
  await page.getByRole('link', { name: /第 2 版报道/ }).click();
  await baseline;
  const heading = page.getByRole('heading', { name: '第 2 版报道' });
  await expect(heading).toBeVisible();
  failCheck = true;
  await foreground();
  const retry = page.getByRole('button', { name: '重试更新检查' });
  await expect(retry).toBeVisible();
  failCheck = false;
  watermark++;
  await retry.click();
  await expect(apply).toBeVisible();
  await expect(heading).toBeVisible();
  failArticle = true;
  await apply.click();
  await expect(page.getByText('更新未完成。', { exact: false })).toBeVisible();
  await expect(heading).toBeVisible();
  failArticle = false;
  await apply.click();
  await expect(page.getByRole('heading', { name: '第 3 版报道' })).toBeVisible();
  await expect(apply).toHaveCount(0);
});

test('分类字典迟到时仍可阅读，收录记录原地重试显示名称', async ({ page }) => {
  await feed(page, false);
  const waiting = Promise.withResolvers<void>();
  await page.route('**/api/v1/news/meta', (r) =>
    r.fulfill({ json: { categories: [{ id: 'pending-code', name: '货币政策' }], industries: [] } }),
  );
  await page.route(
    '**/api/v1/news/meta',
    async (r) => {
      await waiting.promise;
      await r.fulfill({ status: 503, json: { error: '暂时无法读取分类' } });
    },
    { times: 1 },
  );
  await page.route('**/api/v1/news/1', (r) =>
    r.fulfill({
      json: {
        item: {
          ...report(1),
          classification: { categories: ['pending-code'], industries: [], importance: 2 },
        },
      },
    }),
  );
  await page.goto('./news/1');
  await expect(page.getByText(report(1).content)).toBeVisible();
  await page.getByRole('link', { name: '查看详情' }).click();
  const record = page.getByRole('dialog', { name: '收录记录' });
  await expect(record.getByRole('heading', { name: '规则依据' })).toBeVisible();
  await expect(record).not.toContainText('pending-code');
  waiting.resolve();
  await record.getByRole('alert').getByRole('button', { name: '重试' }).click();
  await expect(record.getByText('货币政策')).toBeVisible();
});

function historyEntry(page: Page) {
  return page.evaluate(() => ({
    position: history.state.position as number,
    length: history.length,
  }));
}

test('基金事件保留公告依据，保存期间系统返回停在表单', async ({ page }) => {
  await feed(page, false);
  const event = {
    id: 'fund-review',
    source: 'fund',
    title: '基金开放窗口',
    kind: 'fund',
    fund_code: '000001',
    start: '2026-12-01',
    end: '2026-12-03',
    precision: 'date',
    timezone: 'Asia/Shanghai',
    importance: 2,
    status: 'confirmed',
    version: 1,
    evidence: '原公告',
    url: 'https://example.com/fund',
    conditions: '原渠道',
  };
  const pending = Promise.withResolvers<void>();
  await page.route('**/api/v1/calendar/fund-review', async (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { event, revisions: [] } });
    const changed = route.request().postDataJSON();
    expect(changed).toMatchObject({ ...event, fund_code: '000002', conditions: '仅开放赎回' });
    await pending.promise;
    return route.fulfill({ json: { ...changed, version: 2, updated_at: 1795000000 } });
  });
  await page.route('**/api/v1/calendar/fund-review/news-links?**', (route) =>
    route.fulfill({ json: { items: [], next: 0 } }),
  );
  await page.goto('./calendar/events/fund-review');
  await page.getByRole('button', { name: '编辑事件' }).click();
  const box = page.getByRole('dialog', { name: '编辑事件' });
  await expect(box.getByText('明确时刻')).toHaveCount(0);
  await expect(box.getByRole('textbox', { name: '官方原文链接' })).toHaveCount(0);
  const code = box.getByRole('textbox', { name: '基金代码' });
  await code.fill('12');
  await box.getByRole('button', { name: '保存事件' }).click();
  await expect(code).toBeFocused();
  await code.fill('000002');
  const terms = box.getByRole('textbox', { name: '开放业务及限制条件' });
  await terms.fill('仅开放赎回');
  await Promise.all([
    page.waitForRequest((r) => r.method() === 'PUT'),
    box.getByRole('button', { name: '保存事件' }).click(),
  ]);
  await page.goBack();
  await expect(page).toHaveURL(/panel=edit-event/);
  await expect(terms).toHaveValue('仅开放赎回');
  pending.resolve();
  await expect(box).toBeHidden();
  await expect(page.getByText('基金代码：000002')).toBeVisible();
});

test('明确时刻按北京时间录入，未改时刻的旧事件保留原始时区', async ({ page }) => {
  await feed(page, false);
  let event = {
    id: 'timed',
    source: 'manual',
    title: '资料发布',
    kind: 'other',
    start: '2026-12-01T08:30:00-05:00',
    end: '2026-12-01T09:00:00-05:00',
    precision: 'minute',
    timezone: 'America/New_York',
    version: 1,
    status: 'scheduled',
    importance: 2,
    conditions: '',
    url: 'https://example.com/timed',
    evidence: '原安排',
  };
  await page.route('**/api/v1/calendar/timed', (route) => {
    if (route.request().method() === 'GET')
      return route.fulfill({ json: { event, revisions: [] } });
    event = { ...route.request().postDataJSON(), version: event.version + 1 };
    return route.fulfill({ json: event });
  });
  await page.route('**/api/v1/calendar/timed/news-links?**', (route) =>
    route.fulfill({ json: { items: [], next: 0 } }),
  );
  await page.goto('./calendar/events/timed?panel=edit-event');
  const box = page.getByRole('dialog', { name: '编辑事件' });
  await expect(box.getByRole('textbox', { name: '开始时间' })).toHaveValue('2026-12-01 21:30');
  await box.getByRole('textbox', { name: '备注与成立条件' }).fill('补充说明');
  await box.getByRole('button', { name: '保存事件' }).click();
  await expect(box).toBeHidden();
  expect(event).toMatchObject({ timezone: 'America/New_York', start: '2026-12-01T08:30:00-05:00' });
  await page.getByRole('button', { name: '编辑事件' }).click();
  const end = box.getByRole('textbox', { name: '结束时间' });
  await end.fill('2026-12-01 22:');
  await box.getByRole('button', { name: '保存事件' }).click();
  await expect(box.getByText('请填写有效的结束时间', { exact: false })).toBeVisible();
  await end.fill('2026-12-01 22:45');
  await box.getByRole('button', { name: '保存事件' }).click();
  await expect(box).toBeHidden();
  expect(event).toMatchObject({
    timezone: 'Asia/Shanghai',
    start: '2026-12-01T21:30:00+08:00',
    end: '2026-12-01T22:45:00+08:00',
  });
});

function popupMoved(page: Page, title: string) {
  return page.evaluate(async (label) => {
    const popup = await new Promise<HTMLElement>((resolve) => {
      function onStart(event: TransitionEvent) {
        if (
          event.propertyName !== 'transform' ||
          !(event.target instanceof HTMLElement) ||
          event.target.getAttribute('aria-label') !== label
        )
          return;
        document.removeEventListener('transitionstart', onStart);
        resolve(event.target);
      }
      document.addEventListener('transitionstart', onStart);
    });
    const outerScroll = popup.parentElement!.scrollTop;
    await Promise.allSettled(popup.getAnimations().map((animation) => animation.finished));
    return outerScroll;
  }, title);
}

for (const [title, controls] of [
  ['键盘', keyboardControls],
  ['触摸', touchControls],
] as const) {
  const { mobile, activate, mode, navRole } = controls;

  test.describe(title, () => {
    test.use({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
      hasTouch: mobile,
    });
    const histories = [
      {
        kind: 'reports',
        label: '报道通知记录',
        api: '**/api/v1/news-push',
        empty: '尚无报道通知。',
        detail: '报道 3',
        firstLinkCount: 0,
        record: (i: number) => ({
          news_id: i ? 3 : null,
          reason: '规则重要',
          version: 2,
          created: 1795000000,
        }),
      },
      {
        kind: 'reminders',
        label: '事件提醒记录',
        api: '**/api/v1/reminders',
        empty: '还没有事件提醒记录。',
        detail: '公布数据',
        firstLinkCount: 1,
        record: (_i: number, eventId: string) => ({ event_id: eventId, scheduled_at: 1795000000 }),
      },
    ] as const;
    for (const { kind, label, api, empty, detail, record, firstLinkCount } of histories) {
      test(label + '可重试、刷新并从详情回到原记录', async ({ page }) => {
        await feed(page, false);
        const event = {
          ...blankEvent(),
          id: 'a'.repeat(32),
          title: '公布数据',
          start: '2026-11-30',
          end: '2026-11-30',
          precision: 'date',
        };
        await page.route('**/api/v1/calendar/' + event.id, (r) =>
          r.fulfill({ json: { event, revisions: [] } }),
        );
        await page.route('**/api/v1/calendar/' + event.id + '/news-links?**', (r) =>
          r.fulfill({ json: { items: [], next: 0 } }),
        );
        let hasHistory = false;
        const records = Array.from({ length: 18 }, (_, i) => ({
          id: i + 1,
          label: '阅读设备',
          title: '第 ' + (i + 1) + ' 条记录',
          body: '推送正文',
          status: 'accepted',
          accepted_at: 1795000001,
          received_at: 1795000002,
          clicked_at: 1795000003,
          error: '',
          ...record(i, event.id),
        }));
        await page.route(api, (r) => r.fulfill({ json: { history: hasHistory ? records : [] } }));
        await page.route(
          api,
          (r) => r.fulfill({ status: 503, json: { error: '暂时无法读取记录' } }),
          { times: 1 },
        );
        await page.goto('./settings');
        const entry = page
          .getByRole('region', { name: '通知与提醒' })
          .getByRole('link', { name: label });
        await activate(entry);
        const heading = page.getByRole('heading', { name: label, level: 1 });
        await expect(heading).toBeFocused();
        await expect(
          page.getByRole('main').getByText(label, { exact: true }).filter({ visible: true }),
        ).toHaveCount(1);
        const breadcrumb = page.getByRole('navigation', { name: '面包屑' });
        const checkBreadcrumb = {
          keyboard: () => expect(breadcrumb.getByRole('heading', { name: label })).toBeVisible(),
          touch: () => expect(breadcrumb).toBeHidden(),
        }[mode];
        await checkBreadcrumb();
        await expect(page.getByRole('alert')).toContainText('暂时无法读取记录');
        await page.getByRole('button', { name: '重试' }).press('Enter');
        await expect(page.getByText(empty)).toBeVisible();
        hasHistory = true;
        const refresh = page.getByRole('button', { name: '刷新' + label });
        await refresh.click();
        const row = page.getByRole('listitem').filter({ hasText: '第 12 条记录' });
        const link = row.getByRole('link', { name: '第 12 条记录' });
        await expect(row).toContainText('已点击');
        const cells = page.getByRole('listitem').locator('.var-cell');
        await expect(cells).toHaveCount(records.length);
        const dividers = await cells.evaluateAll((items) =>
          items.map((item) => {
            const line = getComputedStyle(item, '::after');
            if (line.content === 'none') return 'none';
            const bounds = item.getBoundingClientRect();
            const content = item.querySelector('.var-cell__content')!.getBoundingClientRect();
            return bounds.left + parseFloat(line.left) === content.left &&
              bounds.right - parseFloat(line.right) === content.right
              ? 'aligned'
              : 'inset';
          }),
        );
        expect(dividers).toEqual([...Array(records.length - 1).fill('aligned'), 'none']);
        await expect(row).toContainText('设备回执');
        await expect(page.getByText('原报道已按保留期清理', { exact: false })).toBeVisible({
          visible: kind === 'reports',
        });
        await expect(page.getByRole('link', { name: '第 1 条记录', exact: true })).toHaveCount(
          firstLinkCount,
        );
        await page.route(api, (r) => r.fulfill({ status: 503, json: { error: '刷新暂时失败' } }), {
          times: 1,
        });
        await refresh.click();
        await expect(page.getByRole('alert')).toContainText('刷新暂时失败');
        await expect(link).toBeAttached();
        await link.scrollIntoViewIfNeeded();
        const top = (await link.boundingBox())!.y;
        await activate(link);
        await expect(page.getByRole('heading', { name: detail, exact: true })).toBeVisible();
        const backToHistory = () => controls.back(page, '返回' + label);
        const returnToHistory = {
          reports: backToHistory,
          reminders: async () => {
            await page.route(api, (r) => r.fulfill({ status: 503, json: { error: '读取超时' } }), {
              times: 1,
            });
            await backToHistory();
            await expect(page.getByRole('alert')).toContainText('读取超时');
            await page.getByRole('button', { name: '重试' }).press('Enter');
          },
        }[kind];
        await returnToHistory();
        await expect(link).toBeFocused();
        await expect.poll(async () => (await link.boundingBox())?.y).toBeCloseTo(top, 0);
        await page.getByRole(navRole, { name: '返回设置' }).click();
        await expect(entry).toBeFocused();
      });
    }

    test('开发者功能可安排测试、独立记录实际显示，切页核对采集与资源后返回原入口', async ({
      page,
    }) => {
      await feed(page);
      const sample = structuredClone(diagnosticSample);
      await page.route('**/api/v1/news/source-health', (r) =>
        r.fulfill({
          json: {
            collection_enabled: true,
            trendradar_enabled: true,
            server_time: sample.server_time,
            read_success: sample.server_time,
            warnings: [],
            sources: [],
          },
        }),
      );
      let reads = 0;
      let queues = 0;
      await page.route('**/api/v1/status', (r) => {
        reads++;
        return r.fulfill({ json: sample });
      });
      await page.route(
        '**/api/v1/status',
        (r) => r.fulfill({ status: 503, json: { error: '暂时无法读取诊断' } }),
        { times: 1 },
      );
      await page.route('**/api/v1/push/tests', (r) => {
        queues++;
        expect(r.request().method()).toBe('POST');
        expect(r.request().postDataJSON()).toEqual({
          device_id: 3,
          scenario: 'reconnect',
          delay_seconds: 60,
        });
        return r.fulfill({ status: 201, json: { id: 13, due: 1796205660 } });
      });
      await page.route('**/api/v1/push/results/12', (r) => {
        expect(r.request().postDataJSON()).toEqual({ result: 'not_seen' });
        sample.deliveries[0].manual_result = 'not_seen';
        return r.fulfill({ json: { ok: true } });
      });
      await page.route(
        '**/api/v1/push/results/12',
        (r) => r.fulfill({ status: 503, json: { error: '暂时无法保存观察' } }),
        { times: 1 },
      );
      const select = async (label: string, value: string) => {
        await activate(page.getByRole('button', { name: new RegExp('^' + label + '，') }));
        await activate(page.getByRole('button', { name: value, exact: true }));
      };
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: '开发者功能', exact: true });
      await expect(entry.getByText('开发者功能', { exact: true })).toBeVisible();
      await activate(entry);
      await expect(page).toHaveURL(/\/verification\/push$/);
      await expect(page.getByRole('heading', { name: '开发者功能', exact: true })).toBeVisible();
      await expect(page.getByRole('alert')).toContainText('暂时无法读取诊断');
      await activate(page.getByRole('button', { name: '重试' }));
      const send = page.getByRole('button', { name: '发送测试提醒' });
      await expect(send).toBeDisabled();
      const form = page.getByRole('region', { name: '发送测试提醒' });
      const fields = form.locator('.var-field-decorator__controller');
      await expect(fields).toHaveCount(3);
      const theme = ({ keyboard: 'light', touch: 'dark' } as const)[mode];
      await page.emulateMedia({ colorScheme: theme });
      const fill = await paletteColor(page, theme, 'surface-container-highest');
      for (const field of await fields.all())
        await expect(field).toHaveCSS('background-color', fill);
      await expect(form.locator('.var-card__floater')).not.toHaveCSS('background-color', fill);
      await select('接收设备', '演示手机');
      await select('测试场景', '断网后恢复');
      await select('发送延迟', '60 秒');
      const devices = page.getByRole('link', { name: '通知设备管理' });
      await activate(devices);
      await expect(page.getByRole('heading', { name: '已连接设备' })).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回开发者功能' }));
      await expect(devices).toBeFocused();
      await expect(page.getByRole('button', { name: '测试场景，断网后恢复' })).toBeVisible();
      await activate(send);
      await expect(page.getByRole('status').filter({ hasText: '测试提醒已排队' })).toBeVisible();
      expect(queues).toBe(1);
      const row = page.getByRole('listitem').filter({ hasText: '#12' });
      await expect(row).toContainText('服务已接受');
      await expect(row.getByText('设备接收', { exact: true }).locator('..')).toHaveText(
        '设备接收—',
      );
      const observe = row.getByRole('button', { name: '记录第 12 条未看到通知' });
      await activate(observe);
      await expect(row.getByRole('alert')).toContainText('暂时无法保存观察');
      const before = reads;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect.poll(() => reads).toBeGreaterThan(before);
      await expect(row.getByRole('alert')).toBeVisible();
      await activate(observe);
      await expect(row).toContainText('实际显示 · 未看到通知');
      const source = page.getByRole('tab', { name: '采集时效' });
      const openCollection = {
        keyboard: () => page.getByRole('tab', { name: '通知送达' }).press('ArrowRight'),
        touch: () => source.tap(),
      }[mode];
      await openCollection();
      await expect(source).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('region', { name: '近七天入库时效' })).toContainText(
        '48 秒 / 121 秒',
      );
      await expect(page.getByText('样例来源读取超时')).toBeVisible();
      const channels = page.getByRole('link', { name: '采集通道状态' });
      await activate(channels);
      await activate(page.getByRole(navRole, { name: '返回开发者功能' }));
      await expect(channels).toBeFocused();
      const openResources = {
        keyboard: () => source.press('End'),
        touch: () => page.getByRole('tab', { name: '资源共存' }).tap(),
      }[mode];
      await openResources();
      await expect(page.getByRole('region', { name: '最近资源采样' })).toContainText('40.0 MiB');
      await page.reload();
      await expect(page.getByRole('tab', { name: '资源共存' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await page.goBack();
      await expect(source).toHaveAttribute('aria-selected', 'true');
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      sample.devices[0].active = 0;
      sample.devices[1].active = 0;
      sample.resources = [];
      sample.collection_enabled = false;
      await page.goto('./verification/');
      await expect(send).toBeDisabled();
      await expect(page.getByText(/暂无可用设备/)).toBeVisible();
      await activate(source);
      await expect(page.getByText('当前服务未开启来源采样。')).toBeVisible();
      await activate(page.getByRole('tab', { name: '资源共存' }));
      await expect(page.getByText('尚无资源采样。')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    });

    test('AI 解读记录逐层返回到原行，历史链接保留完整输入、引用和调用费用', async ({ page }) => {
      await feed(page);
      const overview = '**/api/v1/ai';
      const detail = '**/api/v1/ai/analyses/' + historyJob.id;
      const url = './settings/ai-history';
      const title = historyJob.evidence[0].title;
      let empty = true;
      let running = true;
      await page.route(overview, (r) =>
        r.fulfill({
          json: {
            recent: empty
              ? []
              : [{ ...historyJob, status: running ? 'running' : 'succeeded', title }],
          },
        }),
      );
      await page.route(
        overview,
        (r) => r.fulfill({ status: 503, json: { error: '记录暂不可用' } }),
        { times: 1 },
      );
      await page.route(detail, (r) =>
        r.fulfill({
          json: running
            ? { ...historyJob, status: 'running', result: null, completed: 0 }
            : historyJob,
        }),
      );
      await page.route(detail, (r) => r.fulfill({ status: 503, json: { error: '详情读取失败' } }), {
        times: 1,
      });
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: 'AI 解读记录' });
      await activate(entry);
      await expect(page.getByRole('alert')).toContainText('记录暂不可用');
      await activate(page.getByRole('button', { name: '重试' }));
      await expect(page.getByText(/尚无解读任务/)).toBeVisible();
      empty = false;
      await activate(page.getByRole('button', { name: '刷新解读记录' }));
      const row = page.getByRole('link', { name: new RegExp(title) });
      await activate(row);
      const box = page.getByRole('dialog');
      await expect(box.getByRole('alert')).toContainText('详情读取失败');
      await activate(box.getByRole('button', { name: '重试' }));
      await expect(box.getByRole('status')).toContainText('正在解读');
      running = false;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(box.getByRole('status')).toContainText('解读已完成');
      await expect(box.getByText(/来源已修订/)).toBeVisible();
      const cite = box.getByRole('listitem').getByRole('button', { name: '查看引用 e1' });
      await activate(cite);
      await expect(box.locator('mark')).toBeFocused();
      await expect(box.locator('mark')).toHaveText('有效样本增至 120 份');
      await expect(box.getByText(/此段保存在模型输入中/)).toBeVisible();
      await expect(box.getByText(/输入已按长度截取/)).toBeVisible();
      await controls.dismiss(page);
      await expect(cite).toBeFocused();
      const fees = box.getByRole('button', { name: '调用与费用记录' });
      await activate(fees);
      await expect(box.getByText(/用量估算 ¥0.0019/)).toBeVisible();
      await activate(box.getByRole('button', { name: '返回解读' }));
      await expect(fees).toBeFocused();
      await activate(box.getByRole('button', { name: '关闭', exact: true }));
      await expect(row).toBeFocused();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      empty = true;
      await page.goto(url + '/?record=' + historyJob.id + '&panel=ai-sources&item=1.1');
      await expect(box.locator('mark')).toBeFocused();
      await page.reload();
      await expect(box.locator('mark')).toBeFocused();
      await activate(box.getByRole('button', { name: '返回解读' }));
      await expect(box.getByRole('heading', { name: title })).toBeVisible();
      await activate(box.getByRole('button', { name: '关闭', exact: true }));
      await expect(page.getByText(/尚无解读任务/)).toBeVisible();
      await expect(page).toHaveURL(/\/settings\/ai-history\/$/);
    });

    test('AI 价格复核保留过期信息，支持续期、编辑和设备提醒', async ({ page }) => {
      await feed(page);
      const pricing = {
        state: 'expired',
        peak: {
          version: 'old-price',
          input_nano_per_token: 2000,
          cached_nano_per_token: 40,
          output_nano_per_token: 8000,
        },
        off_peak_half: true,
        prices_valid_until: '2020-12-01',
        suggested_until: '2099-01-04',
      };
      const device = { id: 12, label: '测试手机', selected: 0 };
      let failed = false;
      const writes: unknown[] = [];
      await page.route('**/api/v1/ai', (r) =>
        r.fulfill({
          json: {
            settings: { enabled: false, automatic: false },
            configured: pricing.state !== 'expired',
            pricing,
            model: 'deepseek-flash',
            price_version: pricing.peak.version,
            prices_valid_until: pricing.prices_valid_until,
            month: '2026-12',
            budget_nano: 30e9,
            estimated_nano: 0,
            reserved_nano: 0,
            remaining_nano: 30e9,
            probe_nano: 0,
            queued: 0,
            not_before: 0,
            recent: [],
          },
        }),
      );
      await page.route('**/api/v1/ai/pricing', (r) => {
        if (r.request().method() === 'GET')
          return r.fulfill({ json: { pricing, devices: [device] } });
        const change = r.request().postDataJSON() as typeof pricing.peak & {
          off_peak_half: boolean;
          prices_valid_until: string;
        };
        writes.push(change);
        if (failed) return r.fulfill({ status: 500, json: { error: '价格写入失败' } });
        pricing.peak.input_nano_per_token = change.input_nano_per_token;
        pricing.peak.version = 'review-' + writes.length;
        pricing.prices_valid_until = change.prices_valid_until;
        pricing.state = 'current';
        return r.fulfill({ json: pricing });
      });
      await page.route('**/api/v1/ai/price-reminders/12', (r) => {
        device.selected = Number((r.request().postDataJSON() as { selected: boolean }).selected);
        return r.fulfill({ json: { selected: !!device.selected } });
      });
      await page.goto('./settings');
      await activate(page.getByRole('link', { name: '去复核价格' }));
      const prices = page.getByRole('region', { name: '模型与价格' });
      await expect(prices).toContainText('价格复核已到期');
      await expect(prices).toContainText('deepseek-flash');
      await expect(prices).toContainText('old-price');
      await expect(prices).toContainText('2020-12-01');
      await expect(prices.getByRole('link', { name: 'DeepSeek 官方价格' })).toHaveAttribute(
        'href',
        'https://api-docs.deepseek.com/zh-cn/quick_start/pricing/',
      );
      const enable = page.getByRole('switch', { name: '启用 AI 解读' });
      await expect(enable).toBeDisabled();
      await activate(prices.getByRole('button', { name: /确认价格不变/ }));
      await expect(enable).toBeEnabled();
      await expect(enable).not.toBeChecked();
      expect(writes).toEqual([
        {
          ...pricing.peak,
          version: 'old-price',
          off_peak_half: true,
          prices_valid_until: '2099-01-04',
        },
      ]);
      const edit = prices.getByRole('button', { name: '修改价格或日期' });
      await activate(edit);
      const input = prices.getByRole('textbox', { name: '输入（缓存未命中）' });
      await expect(input).toBeFocused();
      await input.fill('3.1256');
      const save = prices.getByRole('button', { name: '确认复核并保存' });
      await activate(save);
      await expect(prices.getByRole('alert')).toContainText('三位小数');
      await input.fill('3.125');
      const date = prices.getByRole('textbox', { name: '新截止日期' });
      await date.fill('2099-02-30');
      await activate(save);
      await expect(date).toBeFocused();
      await date.fill('2099-02-03');
      failed = true;
      await activate(save);
      await expect(prices.getByRole('alert')).toContainText('价格写入失败');
      await activate(page.getByRole('button', { name: '刷新用量' }));
      await expect(input).toHaveValue('3.125');
      failed = false;
      await activate(save);
      await expect(prices.getByRole('cell', { name: '3.125', exact: true })).toBeVisible();
      await expect(edit).toBeFocused();
      await activate(edit);
      await input.fill('9');
      pricing.peak.version = 'other-device';
      await activate(page.getByRole('button', { name: '刷新用量' }));
      await expect(save).toBeDisabled();
      await expect(input).toHaveValue('9');
      await activate(prices.getByRole('button', { name: '放弃草稿并载入新价格' }));
      await expect(input).toHaveValue('3.125');
      const cancelPrice = {
        keyboard: () => input.press('Escape'),
        touch: () => prices.getByRole('button', { name: '取消' }).tap(),
      }[mode];
      await cancelPrice();
      await expect(edit).toBeFocused();
      const reminder = {
        keyboard: page.getByRole('region', { name: '价格复核提醒' }).getByRole('checkbox'),
        touch: page.getByText('测试手机', { exact: true }),
      }[mode];
      await controls.toggle(reminder);
      await expect.poll(() => device.selected).toBe(1);
      pricing.state = 'due';
      await page.reload();
      await expect(prices).toContainText('北京时间零点前复核价格');
      await expect(
        page.getByRole('region', { name: '价格复核提醒' }).getByRole('checkbox'),
      ).toBeChecked();
      expect(await prices.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    });

    test('AI 设置与预算合并开关改动，刷新保留草稿，失败可重试', async ({ page }) => {
      await feed(page);
      await page.clock.install({ time: '2026-12-02T08:00:00Z' });
      const data = {
        configured: true,
        settings: { enabled: false, automatic: false },
        model: '演示模型',
        price_version: '演示价格',
        prices_valid_until: '2027-01-01',
        month: '2026-12',
        budget_nano: 30e9,
        estimated_nano: 2e9,
        reserved_nano: 0.5e9,
        remaining_nano: 27.5e9,
        probe_nano: 0.1e9,
        queued: 2,
        not_before: Date.parse('2026-12-02T09:00:00Z') / 1000,
        recent: [],
      };
      let failedRead = false;
      let failedWrite = false;
      let release!: () => void;
      const firstWrite = new Promise<void>((resolve) => {
        release = resolve;
      });
      const requests: (typeof data.settings)[] = [];
      await page.route('**/api/v1/ai', (r) =>
        failedRead
          ? r.fulfill({ status: 503, json: { error: '用量暂时不可用' } })
          : r.fulfill({ json: data }),
      );
      await page.route('**/api/v1/ai/settings', async (r) => {
        expect(r.request().method()).toBe('PUT');
        const change = r.request().postDataJSON() as typeof data.settings;
        requests.push(change);
        if (requests.length === 1) await firstWrite;
        if (failedWrite) return r.fulfill({ status: 503, json: { error: '保存响应未知' } });
        data.settings = change;
        data.not_before = 0;
        return r.fulfill({ json: change });
      });
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: 'AI 设置与预算' });
      await activate(entry);
      const main = page.getByRole('switch', { name: '启用 AI 解读' });
      const auto = page.getByRole('switch', { name: '自动解读新的重要报道' });
      const toggle = controls.toggleSwitch;
      const budget = page.getByRole('region', { name: '本月预算' });
      await expect(budget).toContainText('本月可用 ¥27.5000');
      await expect(budget).toContainText('模型调用暂缓至');
      await activate(budget.getByRole('button', { name: '预算如何计算' }));
      await expect(budget.getByText(/实际扣费以账户账单为准/)).toBeVisible();
      await page.clock.pauseAt('2026-12-02T08:01:00Z');
      await toggle(main);
      await toggle(auto);
      await page.clock.fastForward(499);
      expect(requests).toEqual([]);
      await page.clock.fastForward(1);
      await expect.poll(() => requests).toEqual([{ enabled: true, automatic: true }]);
      await toggle(auto);
      await page.clock.fastForward(500);
      expect(requests).toHaveLength(1);
      release();
      await expect.poll(() => data.settings).toEqual({ enabled: true, automatic: false });
      await expect(budget).not.toContainText('模型调用暂缓至');
      failedWrite = true;
      await toggle(auto);
      await page.clock.fastForward(501);
      const saveError = page.getByRole('alert').filter({ hasText: '保存响应未知' });
      await expect(saveError).toBeVisible();
      failedRead = true;
      await activate(budget.getByRole('button', { name: '刷新用量' }));
      await expect(page.getByRole('alert').filter({ hasText: '用量暂时不可用' })).toBeVisible();
      failedRead = false;
      await page.clock.fastForward(30_000);
      await expect(page.getByText(/用量暂时不可用/)).toHaveCount(0);
      await expect(auto).toBeChecked();
      await expect(saveError).toBeVisible();
      failedWrite = false;
      await activate(saveError.getByRole('button', { name: '重试' }));
      await expect.poll(() => data.settings.automatic).toBe(true);
      await page.clock.resume();
      await page.reload();
      await expect(auto).toBeChecked();
      data.configured = false;
      await activate(budget.getByRole('button', { name: '刷新用量' }));
      await expect(page.getByText(/服务端密钥或价格配置未就绪/)).toBeVisible();
      await toggle(main);
      await expect(main).toBeDisabled();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      expect(data.settings).toEqual({ enabled: false, automatic: true });
      await page.goto('./ai/');
      await expect(main).toBeDisabled();
      await expect(budget).toBeVisible();
    });

    test('日历官方来源区分同步和快照，ICS 先预览再确认，冲突可重新预览', async ({ page }) => {
      await feed(page);
      let reads = 0;
      let unavailable = false;
      let conflict = true;
      let imported = false;
      let releaseConfirm!: () => void;
      const confirmationPending = new Promise<void>((resolve) => {
        releaseConfirm = resolve;
      });
      const posts: string[] = [];
      const input = {
        name: '演示.ics',
        mimeType: 'text/calendar',
        buffer: Buffer.from('本地 ICS 字节'),
      };
      const date = { start: '2026-12-08', end: '2026-12-08', precision: 'date' };
      const snapshot = {
        id: 'table',
        format: 'release-table',
        year: 2026,
        active_entries: 2,
        reviewed_at: 1795000000,
        coverage_end: '2026-12-31',
        url: 'https://www.bls.gov/schedule/',
      };
      await page.route('**/api/v1/calendar?**', (r) => {
        reads++;
        return unavailable
          ? r.fulfill({ status: 503, json: { error: '暂时无法读取日历来源' } })
          : r.fulfill({
              json: {
                events: [],
                sync_enabled: false,
                sources: [
                  {
                    id: 'bls',
                    name: 'BLS',
                    url: snapshot.url,
                    error: '同步请求失败',
                    last_success: 0,
                    snapshots: [
                      snapshot,
                      { ...snapshot, id: 'unused', active_entries: 0 },
                      ...(imported
                        ? [
                            {
                              ...snapshot,
                              id: 'uploaded',
                              format: 'ics',
                              active_entries: 1,
                              imported_at: 1795000001,
                            },
                          ]
                        : []),
                    ],
                  },
                ],
              },
            });
      });
      await page.route('**/api/v1/calendar-imports/bls*', async (r) => {
        const token = new URL(r.request().url()).searchParams.get('confirm') ?? '';
        posts.push(token);
        expect(r.request().method()).toBe('POST');
        expect(r.request().postDataBuffer()).toEqual(input.buffer);
        if (token && conflict) {
          conflict = false;
          return r.fulfill({ status: 409, json: { error: '版本冲突' } });
        }
        if (imported) return r.fulfill({ json: { already_imported: true } });
        if (token) {
          await confirmationPending;
          imported = true;
        }
        return r.fulfill({
          json: {
            token: conflict ? 'first' : 'second',
            unchanged: 1,
            stale: 2,
            changes: [
              {
                action: 'reschedule',
                title: '发布日程',
                status: 'rescheduled',
                previous_status: 'scheduled',
                before: { ...date, start: '2026-12-07', end: '2026-12-07' },
                after: date,
              },
            ],
          },
        });
      });
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: '日历官方来源' });
      await activate(entry);
      const source = page.getByRole('button', { name: /^BLS.*同步失败/ });
      await activate(source);
      await expect(page.getByRole('link', { name: '下载核对时的事件摘录' })).toHaveCount(1);
      for (const name of ['查看来源原文', '下载核对时的事件摘录', '查看官方发布页']) {
        await expect(page.getByRole('link', { name })).toHaveCSS('text-decoration-line', 'none');
      }
      await expect(page.getByText('最近成功 尚无记录')).toBeVisible();
      const upload = page.getByRole('button', { name: '选择 ICS 文件' });
      async function selectFile(file = input) {
        const [picker] = await Promise.all([page.waitForEvent('filechooser'), activate(upload)]);
        await picker.setFiles(file);
      }
      await selectFile({ ...input, buffer: Buffer.alloc(2 * 1024 * 1024 + 1) });
      await expect(page.getByRole('alert').filter({ hasText: '文件超过 2 MiB' })).toBeFocused();
      expect(posts).toEqual([]);
      await selectFile();
      const popup = page.getByRole('dialog', { name: 'BLS 日历导入预览' });
      const heading = popup.getByRole('heading', { name: '导入预览 · 演示.ics' });
      await expect(heading).toBeFocused();
      await expect(popup.getByText('原定 2026-12-07 · 仅日期')).toBeVisible();
      await expect(popup.getByText('改为 2026-12-08 · 仅日期')).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(popup.getByRole('button', { name: '确认导入 1 项' })).toBeFocused();
      unavailable = true;
      const readsBeforeRefresh = reads;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect.poll(() => reads).toBeGreaterThan(readsBeforeRefresh);
      await expect(popup.getByRole('button', { name: '确认导入 1 项' })).toBeFocused();
      await activate(popup.getByRole('button', { name: '放弃本次导入' }));
      await expect(upload).toBeFocused();
      await expect(
        page.getByRole('alert').filter({ hasText: '暂时无法读取日历来源' }),
      ).toBeVisible();
      unavailable = false;
      await activate(page.getByRole('button', { name: '重试', exact: true }));
      await expect(source).toHaveAttribute('aria-expanded', 'true');
      await selectFile();
      await expect(heading).toBeFocused();
      await controls.dismiss(page);
      await expect(upload).toBeFocused();
      await expect(popup).toBeHidden();
      await selectFile();
      const confirm = popup.getByRole('button', { name: '确认导入 1 项' });
      await activate(confirm);
      await expect(popup.getByRole('alert').filter({ hasText: '请重新预览' })).toBeFocused();
      await expect(confirm).toHaveCount(0);
      await activate(popup.getByRole('button', { name: '重新预览' }));
      const before = reads;
      await activate(confirm);
      await expect.poll(() => posts.at(-1)).toBe('second');
      await page.keyboard.press('Escape');
      await expect(popup.getByRole('button', { name: '放弃本次导入' })).toBeDisabled();
      releaseConfirm();
      await expect(page.getByText('已导入 1 项事件变更。')).toBeVisible();
      await expect(popup).toBeHidden();
      await expect(upload).toBeFocused();
      await expect.poll(() => reads).toBeGreaterThan(before);
      await expect(page.getByRole('link', { name: '下载已导入的 ICS' })).toHaveAttribute(
        'href',
        '/finevent/api/v1/calendar-snapshots/uploaded',
      );
      await expect(source).toHaveAttribute('aria-expanded', 'true');
      await selectFile();
      await expect(page.getByText('此文件已导入。')).toBeVisible();
      await page.goForward();
      await expect(popup.getByText('请重新选择 ICS 文件以预览变更。')).toBeFocused();
      await expect(confirm).toHaveCount(0);
      await activate(popup.getByRole('button', { name: '关闭预览' }));
      await expect(upload).toBeFocused();
      expect(posts).toEqual(['', '', '', 'first', '', 'second', '']);
      await page.reload();
      await expect(source).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      await page.goto('./calendar');
      const link = page.getByRole('link', { name: '查看官方来源与核对时间' });
      await expect(link).toHaveCSS('text-decoration-line', 'none');
      await activate(link);
      await expect(page).toHaveURL(/settings\/calendar-sources$/);
      await activate(page.getByRole(navRole, { name: '返回财经日历' }));
      await expect(link).toBeFocused();
    });

    test('采集通道状态与独立故障记录：按来源进入、连续触底加载、重试与返回', async ({ page }) => {
      await page.clock.install();
      await feed(page, false);
      const stamp = 1796100000;
      let reads = 0;
      let channelReads = 0;
      let failHealth = true;
      let failMore = true;
      const queries: URLSearchParams[] = [];
      await page.route('**/api/v1/news/meta', (r) => {
        channelReads++;
        return r.fulfill({
          json: {
            collection_enabled: false,
            trendradar_enabled: true,
            server_time: stamp,
            channels: [
              {
                id: 'trendradar',
                last_attempt: stamp,
                last_success: stamp,
                success: true,
                gap: '轮次缺口',
                gap_at: stamp - 3600,
              },
            ],
          },
        });
      });
      const sample = {
        last_attempt: stamp,
        last_failure: stamp - 1800,
        recovered_at: stamp,
        last_success: stamp,
        stale: false,
      };
      await page.route('**/api/v1/news/source-health', (r) => {
        reads++;
        return failHealth
          ? r.fulfill({ status: 503, json: { error: '状态读取暂时失败' } })
          : r.fulfill({
              json: {
                collection_enabled: true,
                trendradar_enabled: true,
                config_known: true,
                latest_cycle: stamp,
                history_since: stamp - 7200,
                read_success: stamp,
                warnings: [],
                sources: [
                  { ...sample, id: 'cls-hot', state: 'healthy' },
                  { ...sample, id: 'v2ex', state: 'failed', recovered_at: 0 },
                  { ...sample, id: 'zhihu', state: 'healthy' },
                  { ...sample, id: 'wallstreetcn-hot', state: 'healthy' },
                  { ...sample, id: 'weibo', state: 'healthy' },
                ],
              },
            });
      });
      await page.route('**/api/v1/news/source-failures?**', (r) => {
        const query = new URL(r.request().url()).searchParams;
        queries.push(query);
        if (query.has('before') && failMore)
          return r.fulfill({ status: 503, json: { error: '更早记录暂时不可用' } });
        const row = {
          id: 2,
          source: 'cls-hot',
          at: stamp - 1800,
          status: 'failed',
          corrected: false,
          recovered_at: stamp,
        };
        const all = !query.get('source');
        const cursor = query.get('before');
        const rows = Array.from({ length: 30 }, (_, i) => ({
          ...row,
          id: 90 - i,
          at: stamp - i * 60,
        }));
        return r.fulfill({
          json: {
            items: all
              ? []
              : query.has('before')
                ? cursor === 'older'
                  ? [rows[29], ...rows.map((item) => ({ ...item, id: item.id - 30 }))]
                  : [{ ...row, id: 1, at: stamp - 7200, corrected: true }]
                : rows,
            next: all || cursor === 'oldest' ? '' : cursor ? 'oldest' : 'older',
          },
        });
      });
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: '采集通道状态', exact: true });
      await activate(entry);
      await expect(page.getByRole('heading', { name: '采集通道状态', level: 1 })).toBeFocused();
      await expect(page.getByText('TrendRadar 数据库导入', { exact: true })).toBeVisible();
      await expect(page.getByRole('region', { name: '采集通道' }).getByRole('note')).toContainText(
        '自动采集已关闭',
      );
      await expect(page.getByText(/历史缺口.*轮次缺口/)).toBeVisible();
      await expect(page.getByRole('alert')).toContainText('状态读取暂时失败');
      failHealth = false;
      await activate(page.getByRole('button', { name: '刷新状态' }));
      await expect(page.getByText('5 个启用来源 · 1 项需核查')).toBeVisible();
      const row = page.getByRole('button', { name: /财联社热门.*最近采集成功/ });
      await expect(row).toHaveCSS('border-radius', '0px');
      const lastHeader = page
        .getByRole('region', { name: 'TrendRadar 来源健康' })
        .getByRole('button', { expanded: false })
        .last();
      await lastHeader.scrollIntoViewIfNeeded();
      expect(
        await lastHeader.evaluate((header) => {
          const { left, right, bottom } = header.getBoundingClientRect();
          return [left + 1, right - 2].every((x) =>
            header.contains(document.elementFromPoint(x, bottom - 1)),
          );
        }),
      ).toBe(true);
      const checkRowFeedback = {
        keyboard: async () => {
          await page.getByRole('button', { name: '刷新状态' }).focus();
          await page.keyboard.press('Tab');
          await expect(row).toBeFocused();
        },
        touch: async () => {
          await row.scrollIntoViewIfNeeded();
          const rect = (await row.boundingBox())!;
          const touch = await page.context().newCDPSession(page);
          await touch.send('Input.dispatchTouchEvent', {
            type: 'touchStart',
            touchPoints: [{ x: rect.x + 2, y: rect.y + rect.height / 2 }],
          });
          await expect(row).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await touch.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
          await touch.detach();
          await expect(row).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expect(row).toHaveAttribute('aria-expanded', 'false');
        },
      }[mode];
      await checkRowFeedback();
      await activate(row);
      await expect(page.getByRole('term').filter({ hasText: '失败后首次成功' })).toBeVisible();
      const second = page.getByRole('button', { name: /^V2EX/ });
      const toggleSecond = () => controls.toggle(second);
      await toggleSecond();
      await expect(second).toHaveAttribute('aria-expanded', 'true');
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      await toggleSecond();
      await expect(page.getByRole('button', { name: '查看V2EX故障记录' })).toHaveCount(0);
      const counts = [reads, channelReads];
      await page.clock.fastForward(31000);
      await expect.poll(() => reads).toBeGreaterThan(counts[0]);
      await expect.poll(() => channelReads).toBeGreaterThan(counts[1]);
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      expect(queries).toHaveLength(0);
      const sourceHistory = page.getByRole('button', { name: '查看财联社热门故障记录' });
      await sourceHistory.scrollIntoViewIfNeeded();
      // An animated panel can move between focusing the control and activating it.
      const origin = await sourceHistory.evaluateHandle((button) => {
        const point = { top: NaN };
        button.addEventListener(
          'click',
          () => {
            point.top = button.getBoundingClientRect().top;
          },
          { capture: true, once: true },
        );
        return point;
      });
      await activate(sourceHistory);
      const sourceTop = await origin.evaluate((point) => point.top);
      await origin.dispose();
      const history = page.getByRole('region', { name: '故障与恢复记录' });
      await expect(page).toHaveURL(/\/settings\/source-failures\?source=cls-hot$/);
      await expect(page.getByRole('heading', { level: 1, name: '故障与恢复记录' })).toBeFocused();
      const filter = history.getByRole('button', { name: /^故障来源，/ });
      await expect(filter).toHaveAccessibleName('故障来源，财联社热门');
      const records = history.getByRole('listitem');
      await expect(records).toHaveCount(30);
      expect(queries).toHaveLength(1);
      await records.last().scrollIntoViewIfNeeded();
      await expect(history.getByRole('alert')).toContainText('更早记录暂时不可用');
      await expect(records).toHaveCount(30);
      failMore = false;
      await activate(history.getByRole('button', { name: '重试' }));
      await expect(records).toHaveCount(60);
      await records.last().scrollIntoViewIfNeeded();
      await expect(records).toHaveCount(61);
      await expect(history.getByText(/上游已修订/)).toBeVisible();
      expect(queries.map((query) => query.get('before'))).toEqual([
        null,
        'older',
        'older',
        'oldest',
      ]);
      await expect(history.getByText('已读到列表末尾')).toBeVisible();
      await filter.focus();
      await page.clock.fastForward(31000);
      expect(queries).toHaveLength(4);
      await expect(filter).toBeFocused();
      await activate(filter);
      await activate(page.getByRole('button', { name: '全部来源', exact: true }));
      await expect(history.getByText('当前保留范围内未见该筛选的异常记录。')).toBeVisible();
      expect(queries.at(-1)?.get('source')).toBe('');
      await activate(page.getByRole(navRole, { name: '返回采集通道状态' }));
      await expect(sourceHistory).toBeFocused();
      await expect
        .poll(async () =>
          Math.abs(
            (await sourceHistory.evaluate((button) => button.getBoundingClientRect().top)) -
              sourceTop,
          ),
        )
        .toBeLessThanOrEqual(1);
      await expect(row).toHaveAttribute('aria-expanded', 'true');
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      const historyEntry = page.getByRole('link', { name: '故障与恢复记录', exact: true });
      await activate(historyEntry);
      await expect(filter).toHaveAccessibleName('故障来源，全部来源');
      await page.reload();
      await expect(history.getByText('当前保留范围内未见该筛选的异常记录。')).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(historyEntry).toBeFocused();
    });

    test('AI 仅检查主动提交的关键词草稿，编辑后清掉旧建议，失败不妨碍保存', async ({ page }) => {
      await feed(page, false);
      const endpoint = '**/api/v1/news/trendradar-settings';
      const settings = {
        sources: [],
        keywords: '原始词',
        source_revision: 'a'.repeat(64),
        keyword_revision: 'b'.repeat(64),
        undo_sources: false,
        undo_keywords: false,
      };
      let saves = 0;
      await page.route(endpoint, (route) => {
        if (route.request().method() === 'PUT') {
          saves++;
          settings.keywords = route.request().postDataJSON().value;
        }
        return route.fulfill({ json: settings });
      });
      const calls: string[] = [];
      let release!: () => void;
      const delayed = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(endpoint + '/check', async (route) => {
        calls.push(route.request().postDataJSON().words);
        if (calls.length === 2) await delayed;
        if (calls.length === 3)
          return route.fulfill({ status: 409, json: { error: '本月 AI 剩余额度不足' } });
        return route.fulfill({
          json: { meaning: '需同时出现芯片与出口。', issues: ['核对是否遗漏产能。'] },
        });
      });
      await page.goto('./settings/trendradar');
      const words = page.getByRole('textbox', { name: '关键词规则' });
      await words.fill('+芯片\n出口');
      await activate(page.getByRole('button', { name: 'AI 检查关键词' }));
      await expect(page.getByText(/发送给 DeepSeek/)).toBeVisible();
      expect(calls).toEqual([]);
      const check = page.getByRole('button', { name: '检查当前规则' });
      await activate(check);
      await expect(page.getByText('需同时出现芯片与出口。')).toBeVisible();
      await expect(page.getByText('核对是否遗漏产能。')).toBeVisible();
      expect(calls).toEqual(['+芯片\n出口']);
      expect(saves).toBe(0);
      await words.fill('新规则');
      await expect(page.getByText('需同时出现芯片与出口。')).toHaveCount(0);
      await activate(check);
      await expect(page.getByRole('button', { name: '正在检查…' })).toBeDisabled();
      await words.fill('再次修改');
      release();
      await expect(check).toBeEnabled();
      await expect(page.getByText('需同时出现芯片与出口。')).toHaveCount(0);
      await activate(check);
      await expect(page.getByRole('alert')).toContainText('剩余额度不足');
      await activate(page.getByRole('button', { name: '保存关键词' }));
      await expect.poll(() => settings.keywords).toBe('再次修改');
      expect(saves).toBe(1);
    });

    test('TrendRadar 来源自动保存、关键词手动保存，折叠说明与冲突恢复保留草稿', async ({
      page,
    }) => {
      await feed(page, false);
      const original = '[WORD_GROUPS]\n能源';
      const settings = {
        sources: [{ id: 'cls', name: '财联社', enabled: true }],
        keywords: original,
        source_revision: 'a'.repeat(64),
        keyword_revision: 'b'.repeat(64),
        undo_sources: false,
        undo_keywords: false,
      };
      const sourceRevisions: string[] = [];
      const endpoint = '**/api/v1/news/trendradar-settings';
      await page.route(endpoint, (route) => {
        if (route.request().method() === 'PUT') {
          const change = route.request().postDataJSON();
          if (change.section === 'sources') {
            sourceRevisions.push(change.revision);
            settings.sources[0].enabled = change.undo === true || change.value.includes('cls');
            settings.source_revision = 'c'.repeat(64);
            settings.undo_sources = true;
          } else if (change.revision !== settings.keyword_revision) {
            return route.fulfill({
              status: 409,
              json: { error: '配置已更改，请重新读取后再保存。' },
            });
          } else {
            settings.keywords = change.undo ? '另一处已保存的词' : change.value;
            settings.keyword_revision = 'e'.repeat(64);
            settings.undo_keywords = true;
          }
        }
        return route.fulfill({ json: settings });
      });
      await page.route(
        endpoint,
        (r) => r.fulfill({ status: 503, json: { error: '配置暂时不可用。' } }),
        { times: 1 },
      );
      await page.goto('./settings');
      const entry = page
        .getByRole('region', { name: '来源状态' })
        .getByRole('link', { name: 'TrendRadar 设置' });
      await activate(entry);
      await expect(page.getByRole('heading', { level: 1, name: 'TrendRadar 设置' })).toBeFocused();
      await expect(page.getByRole('alert')).toContainText('配置暂时不可用');
      await activate(page.getByRole('button', { name: '重试' }));
      const words = page.getByRole('textbox', { name: '关键词规则' });
      await expect(words).toHaveValue(original);
      await expect(words).toHaveCSS('font-size', '14px');
      const source = page.getByRole('checkbox', { name: '财联社' });
      const keywords = page.getByRole('region', { name: '日报关键词' });
      const saveWords = keywords.getByRole('button', { name: '保存关键词' });
      const help = keywords.getByRole('button', { name: '关键词规则说明' });
      const snackbar = page.locator('.var-snackbar').getByRole('status');
      const undoSource = page.getByRole('button', { name: '恢复上一版来源' });
      await expect(page.getByRole('button', { name: '保存来源' })).toHaveCount(0);
      await expect(undoSource).toHaveClass(/var-button--small/);
      await expect(undoSource.locator('.var-icon-history')).toBeVisible();
      await expect(saveWords.locator('.var-icon-check')).toBeVisible();
      await words.fill('利率\n银行');
      await activate(source);
      await expect(snackbar).toContainText('采集来源已保存');
      expect(sourceRevisions).toEqual(['a'.repeat(64)]);
      expect(settings.keywords).toBe(original);
      await expect(help).toHaveAttribute('aria-expanded', 'false');
      await activate(help);
      await expect(help).toHaveAttribute('aria-expanded', 'true');
      await expect(keywords.getByRole('heading', { name: '示例' })).toBeVisible();
      await expect(
        keywords.getByRole('link', { name: 'TrendRadar 关键词完整教程' }),
      ).toHaveAttribute('href', /v6\.11\.0\/README\.md#21-基础语法/);
      await expect(keywords).toContainText('必须全部命中');
      await expect(keywords.locator('pre code')).toHaveJSProperty(
        'textContent',
        '[GLOBAL_FILTER]\n广告\n\n[WORD_GROUPS]\n央行\n降息\n\n+芯片\n出口\n产能',
      );
      const collapseHelp = {
        keyboard: async () => {
          await help.press('Space');
          await expect(help).toBeFocused();
        },
        touch: () => help.tap(),
      }[mode];
      await collapseHelp();
      await expect(help).toHaveAttribute('aria-expanded', 'false');
      await expect(words).toHaveValue('利率\n银行');
      settings.keyword_revision = 'd'.repeat(64);
      settings.keywords = '另一处已保存的词';
      await activate(saveWords);
      await expect(keywords.getByRole('alert')).toContainText('配置已更改');
      await expect(words).toHaveValue('利率\n银行');
      await activate(keywords.getByRole('button', { name: '重新读取关键词' }));
      await expect(words).toHaveValue('另一处已保存的词');
      await expect(source).not.toBeChecked();
      await words.fill('利率');
      await activate(saveWords);
      await expect(snackbar).toContainText('日报关键词已保存');
      await activate(undoSource);
      await expect(snackbar).toContainText('采集来源已恢复上一版');
      expect(sourceRevisions).toEqual(['a'.repeat(64), 'c'.repeat(64)]);
      await expect(source).toBeChecked();
      await activate(keywords.getByRole('button', { name: '恢复上一版关键词' }));
      await expect(snackbar).toContainText('日报关键词已恢复上一版');
      await expect(words).toHaveValue('另一处已保存的词');
      await page.reload();
      await expect(words).toHaveValue('另一处已保存的词');
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
    });

    test('日历提醒校验和自动保存，计划与历史均可返回原入口', async ({ page }) => {
      await feed(page, false);
      let settings = {
        enabled: false,
        devices: [] as number[],
        kinds: [] as string[],
        fund_codes: [] as string[],
        early_hours: 24,
        late_minutes: 30,
        date_previous: true,
        date_same: true,
        fund_end: false,
      };
      const event = {
        ...blankEvent(),
        id: 'a'.repeat(32),
        title: '周五利率决议',
        start: '2026-12-04',
        end: '2026-12-04',
      };
      await page.route('**/api/v1/calendar/' + event.id, (r) =>
        r.fulfill({ json: { event, revisions: [] } }),
      );
      await page.route('**/api/v1/calendar/' + event.id + '/news-links?**', (r) =>
        r.fulfill({ json: { items: [], next: 0 } }),
      );
      await page.route('**/api/v1/reminders', (r) =>
        r.fulfill({
          json: {
            settings,
            devices: [{ id: 1, label: '演示平板', active: 1 }],
            history: [],
            watches: [{ event_id: event.id, enabled: 1, title: event.title }],
            upcoming: settings.enabled
              ? [
                  {
                    id: 8,
                    event_id: event.id,
                    title: event.title,
                    status: 'queued',
                    scheduled_at: 1796306400,
                    label: '演示平板',
                  },
                ]
              : [],
          },
        }),
      );
      await page.route('**/api/v1/reminders/settings', (r) => {
        expect(r.request().method()).toBe('PUT');
        settings = r.request().postDataJSON() as typeof settings;
        return r.fulfill({ json: settings });
      });
      await page.route(
        '**/api/v1/reminders/settings',
        (r) => r.fulfill({ status: 503, json: { error: '保存超时' } }),
        { times: 1 },
      );
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: '日历提醒设置', exact: true });
      await activate(entry);
      const master = page.getByRole('switch', { name: '开启日历自动提醒' });
      const toggle = () => controls.toggleSwitch(master);
      const records = page.getByRole('link', { name: '事件提醒记录' });
      await expect(records).toBeVisible();
      await expect(page.getByRole('region', { name: '关注范围' })).toHaveCount(0);
      await toggle();
      await expect(page.getByRole('region', { name: '接收设备' }).getByRole('status')).toHaveText(
        '至少勾选一台设备接收通知。',
      );
      await expect(page.getByRole('heading', { name: '待发送计划' })).toHaveCSS(
        'font-size',
        '14px',
      );
      await expect(page.getByRole('region', { name: '只有日期的事件' })).toContainText(
        '北京时间 09:00',
      );
      for (const textbox of await page
        .locator('.reminder-fields input, .reminder-fields .var-field-decorator__placeholder')
        .all())
        await expect(textbox).toHaveCSS('font-size', '14px');
      const codes = page.getByRole('textbox', { name: '关注基金代码' });
      const early = page.getByRole('textbox', { name: /较早提醒/ });
      await codes.fill('123');
      await page.route('**/api/v1/status', (r) =>
        r.fulfill({ json: { devices: [], vapid_public_key: '' } }),
      );
      const manager = page
        .getByRole('region', { name: '其他', exact: true })
        .getByRole('link', { name: '通知设备管理' });
      await activate(manager);
      await expect(page.getByText('尚未连接任何设备。')).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回日历提醒设置' }));
      await expect(manager).toBeFocused();
      await expect(codes).toHaveValue('123');
      await activate(page.getByRole('checkbox', { name: '演示平板' }));
      await expect(page.getByText(/请填写六位基金代码/)).toBeVisible();
      await early.fill('169');
      await codes.fill('123456，123456 000001');
      await expect(page.getByText(/须为 0 至 168/)).toBeVisible();
      await activate(page.getByRole('checkbox', { name: '货币政策日历' }));
      await early.fill('0');
      await expect(page.getByRole('alert')).toContainText('保存超时');
      await activate(page.getByRole('button', { name: '刷新计划' }));
      await expect(codes).toHaveValue('123456，123456 000001');
      await activate(page.getByRole('alert').getByRole('button', { name: '重试' }));
      const plan = page
        .getByRole('region', { name: '待发送计划' })
        .getByRole('link', { name: event.title });
      await expect(plan).toBeVisible();
      expect(settings).toMatchObject({
        enabled: true,
        devices: [1],
        kinds: ['monetary'],
        early_hours: 0,
        fund_codes: ['123456', '000001'],
      });
      await activate(plan);
      await expect(page.getByRole('heading', { name: event.title, exact: true })).toBeVisible();
      await activate(page.getByRole('link', { name: '日历提醒设置', exact: true }));
      await expect(plan).toBeFocused();
      await activate(page.getByRole('button', { name: /单独调整关注的事件/ }));
      const watch = page
        .getByRole('region', { name: '单独调整关注的事件' })
        .getByRole('link', { name: event.title });
      await activate(watch);
      await controls.back(page, '返回日历提醒设置');
      await expect(watch).toBeFocused();
      await activate(records);
      await expect(page.getByText('还没有事件提醒记录。')).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回日历提醒设置' }));
      await expect(records).toBeFocused();
      await page.reload();
      await expect(codes).toHaveValue('123456、000001');
      await early.fill('');
      await toggle();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      expect(settings).toMatchObject({ enabled: false, early_hours: 0 });
      await page.goto('./calendar/events/' + event.id);
      const preferences = page.getByRole('link', { name: '日历提醒设置', exact: true });
      await activate(preferences);
      await expect(records).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回事件详情' }));
      await expect(preferences).toBeFocused();
    });

    test('报道推送自动保存，校验与重试保留选择，查看通知记录后返回原入口', async ({ page }) => {
      await feed(page, false);
      let settings = {
        enabled: false,
        categories: [] as string[],
        industries: [] as string[],
        devices: [] as number[],
      };
      const devices = [
        { id: 4, label: '家中电脑', active: 1 },
        { id: 8, label: '旧手机', active: 0 },
      ];
      let backlog = 0;
      await page.route('**/api/v1/news-push', (r) =>
        r.fulfill({
          json: {
            settings,
            devices,
            backlog,
            enabled_at: 0,
            history: [],
            categories: [{ id: 'macro', name: '宏观' }],
            industries: [{ id: 'bank', name: '银行' }],
          },
        }),
      );
      await page.route(
        '**/api/v1/news-push',
        (r) => r.fulfill({ status: 503, json: { error: '配置读取失败' } }),
        { times: 1 },
      );
      await page.route('**/api/v1/news-push/settings', (r) => {
        if (r.request().method() !== 'PUT') throw new Error('保存应使用 PUT');
        const next = r.request().postDataJSON() as typeof settings;
        if (next.enabled && !next.devices.length)
          return r.fulfill({ status: 400, json: { error: '请先选择设备' } });
        settings = next;
        return r.fulfill({ json: settings });
      });
      await page.goto('./settings');
      const entry = page.getByRole('link', { name: '报道关注与推送', exact: true });
      await activate(entry);
      await expect(page.getByRole('alert')).toContainText('配置读取失败');
      await activate(page.getByRole('button', { name: '重试' }));
      const toggle = page.getByRole('switch', { name: '开启报道推送' });
      await expect(page.getByRole('checkbox')).toHaveCount(0);
      await expect(
        page.getByRole('region', { name: /接收设备|关注行业|关注类别|推送状态/ }),
      ).toHaveCount(0);
      const records = page
        .getByRole('region', { name: '其他', exact: true })
        .getByRole('link', { name: '报道通知记录' });
      await expect(records).toBeVisible();
      await expect(records.locator('i, svg')).toHaveCount(0);
      const enablePush = {
        keyboard: async () => {
          await toggle.locator('[tabindex="0"]').focus();
          await page.keyboard.press('Space');
        },
        touch: () => toggle.tap(),
      }[mode];
      await enablePush();
      await expect(toggle).toBeChecked();
      const category = page.getByRole('checkbox', { name: '宏观' });
      const industry = page.getByRole('checkbox', { name: '银行' });
      const device = page.getByRole('checkbox', { name: '家中电脑' });
      await activate(category);
      await activate(industry);
      await expect(page.getByRole('checkbox', { name: /旧手机/ })).toHaveCount(0);
      await expect(page.getByRole('button', { name: '保存推送设置' })).toHaveCount(0);
      await expect(page.getByRole('region', { name: '接收设备' }).getByRole('status')).toHaveText(
        '至少勾选一台设备接收通知。',
      );
      await page.route(
        '**/api/v1/news-push/settings',
        (r) => r.fulfill({ status: 503, json: { error: '连接暂时失败' } }),
        { times: 1 },
      );
      await activate(device);
      await expect(page.getByRole('alert')).toContainText('连接暂时失败');
      backlog = 3;
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(page.getByText('待检查 3 条新增或修订记录。')).toBeVisible();
      await expect(category).toBeChecked();
      await expect(device).toBeChecked();
      await activate(page.getByRole('alert').getByRole('button', { name: '重试' }));
      await expect(page.getByText('报道推送已开启', { exact: true })).toBeVisible();
      await expect(page.locator('footer.push-footer')).toContainText('待发送的报道通知会撤销');
      await activate(records);
      await expect(page.getByText('尚无报道通知。')).toBeVisible();
      await page.goBack();
      await expect(records).toBeFocused();
      await expect(toggle).toBeChecked();
      await expect(category).toBeChecked();
      await expect(page.getByText('报道推送已开启', { exact: true })).toBeVisible();
      expect(settings).toEqual({
        enabled: true,
        devices: [4],
        categories: ['macro'],
        industries: ['bank'],
      });
      await page.reload();
      await expect(industry).toBeChecked();
      await activate(page.getByRole('button', { name: '推送规则', exact: true }));
      await expect(page.getByText(/只处理近 30 分钟/)).toBeVisible();
      await controls.toggleSwitch(toggle);
      await expect(page.locator('footer.push-footer')).toHaveCount(0);
      await expect(records).toBeVisible();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      expect(settings.enabled).toBe(false);
    });

    test('从报道推送进入设备管理，连接、停用、恢复和移出设备，返回保留关注草稿', async ({
      page,
    }) => {
      await feed(page, false);
      const phone = { id: 7, label: '验收手机', active: 1, inactive_reason: '' };
      let subscriptions: (typeof phone)[] = [];
      const actions: string[] = [];
      const labels: string[] = [];
      let settings = {
        enabled: false,
        devices: [] as number[],
        categories: [] as string[],
        industries: [] as string[],
      };
      await page.route('**/api/v1/news-push/settings', (r) => {
        settings = r.request().postDataJSON() as typeof settings;
        return r.fulfill({ json: settings });
      });
      await page.addInitScript((reuseSubscription) => {
        let attempts = 0;
        const subscription = {
          endpoint: 'https://example.invalid/demo',
          toJSON: () => ({ keys: {} }),
        };
        Object.defineProperty(Notification, 'requestPermission', {
          value: () => Promise.resolve(++attempts === 1 ? 'denied' : 'granted'),
        });
        Object.defineProperty(navigator.serviceWorker, 'ready', {
          value: Promise.resolve({
            pushManager: {
              getSubscription: () => Promise.resolve(reuseSubscription ? subscription : null),
              subscribe: ({
                userVisibleOnly,
                applicationServerKey,
              }: PushSubscriptionOptionsInit) => {
                if (
                  reuseSubscription ||
                  !userVisibleOnly ||
                  !(applicationServerKey instanceof Uint8Array) ||
                  applicationServerKey.join(',') !== '0,1,254,255'
                )
                  throw new Error('订阅参数或复用路径不匹配');
                return Promise.resolve(subscription);
              },
            },
          }),
        });
      }, mobile);
      const devices = () => [
        { id: 1, label: '过期设备', active: 0, inactive_reason: 'expired' },
        ...subscriptions,
      ];
      await page.route('**/api/v1/status', (r) =>
        r.fulfill({ json: { vapid_public_key: 'AAH-_w', devices: devices() } }),
      );
      await page.route(
        '**/api/v1/status',
        (r) => r.fulfill({ status: 503, json: { error: '暂时无法读取设备列表' } }),
        { times: 1 },
      );
      await page.route('**/api/v1/news-push', (r) =>
        r.fulfill({
          json: {
            settings,
            devices: devices(),
            categories: [{ id: 'macro', name: '宏观' }],
            industries: [],
            history: [],
            backlog: 0,
          },
        }),
      );
      await page.route('**/api/v1/push/subscriptions', (r) => {
        labels.push(r.request().postDataJSON().label);
        subscriptions = [phone];
        return r.fulfill({ json: { id: 7 } });
      });
      await page.route('**/api/v1/push/subscriptions/7', (r) => {
        const action =
          r.request().method() === 'DELETE' ? 'DELETE' : r.request().postDataJSON().action;
        actions.push(action);
        switch (action) {
          case 'DELETE':
            subscriptions = [{ ...phone, active: 0, inactive_reason: 'manual' }];
            break;
          case 'enable':
            subscriptions = [phone];
            break;
          case 'remove':
            subscriptions = [];
            break;
          default:
            return r.fulfill({ status: 400 });
        }
        return r.fulfill({ json: { ok: true } });
      });
      await page.goto('./news/push');
      const category = page.getByRole('checkbox', { name: '宏观' });
      await page.getByRole('switch').locator('[tabindex="0"]').press('Space');
      await activate(category);
      const manager = page.getByRole('link', { name: '通知设备管理' });
      await expect(page.getByRole('textbox', { name: '设备名称' })).toHaveCount(0);
      await activate(manager);
      await expect(page.getByRole('alert')).toContainText('暂时无法读取设备列表');
      await activate(page.getByRole('button', { name: '重试' }));
      await expect(page.getByText('订阅已失效，请在原设备重新连接')).toBeVisible();
      await expect(page.getByRole('button', { name: '重新启用过期设备' })).toHaveCount(0);
      const connect = page.getByRole('button', { name: '连接这台设备', exact: true });
      const deviceName = page.getByRole('textbox', { name: '设备名称' });
      await expect(deviceName).toHaveCSS('font-size', '14px');
      await expect(page.locator('.device-connect .var-field-decorator__placeholder')).toHaveCSS(
        'font-size',
        '14px',
      );
      await deviceName.fill(' 过期设备 ');
      await activate(connect);
      await expect(page.getByRole('alert')).toContainText('设备名称已被使用');
      await expect(deviceName).toHaveValue(' 过期设备 ');
      expect(labels).toEqual([]);
      await deviceName.fill('验收手机');
      const field = (await page.locator('.device-connect .var-field-decorator').boundingBox())!;
      const button = (await connect.boundingBox())!;
      expect(Math.abs(field.y + field.height / 2 - button.y - button.height / 2)).toBeLessThan(2);
      await activate(connect);
      await expect(page.getByRole('alert')).toContainText('通知权限尚未开启');
      expect(labels).toEqual([]);
      await activate(connect);
      const stop = page.getByRole('button', { name: '停用验收手机' });
      const resume = page.getByRole('button', { name: '重新启用验收手机' });
      await expect(stop).toBeVisible();
      expect(labels).toEqual(['验收手机']);
      const back = page.getByRole(navRole, { name: '返回报道关注与推送' });
      await activate(back);
      const device = page.getByRole('checkbox', { name: '验收手机' });
      await expect(manager).toBeFocused();
      await expect(category).toBeChecked();
      await expect(device).not.toBeChecked();
      await activate(manager);
      await activate(stop);
      await expect(
        page.getByRole('status').filter({ hasText: '验收手机已停止接收通知' }),
      ).toBeVisible();
      await expect(resume).toBeVisible();
      await activate(resume);
      await expect(stop).toBeEnabled();
      await activate(stop);
      await activate(page.getByRole('button', { name: '移出列表：验收手机' }));
      await expect(resume).toHaveCount(0);
      await activate(back);
      await expect(manager).toBeFocused();
      await expect(device).toHaveCount(0);
      await expect(category).toBeChecked();
      expect(actions).toEqual(['DELETE', 'enable', 'DELETE', 'remove']);
    });

    test('设置目录返回原入口，阅读与外观在刷新和实际正文中生效', async ({ page }) => {
      await feed(page, false);
      const nav = page.getByRole('navigation', { name: '主导航' });
      const account = page.getByRole('button', { name: '账户菜单' });
      async function menuItem(label: string) {
        await account.press('Enter');
        const item = page.getByRole('menuitem', { name: label });
        await expect(item).toBeVisible();
        await page.keyboard.press(label === '设置' ? 'ArrowDown' : 'ArrowUp');
        await expect(item).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await page.goto('./news');
      const row = page.getByRole('link', { name: /报道 41\b/ });
      await page.getByRole('link', { name: /报道 30\b/ }).scrollIntoViewIfNeeded();
      await row.scrollIntoViewIfNeeded();
      const top = await row.evaluate((el) => el.getBoundingClientRect().top);
      const openSettings = {
        keyboard: async () => {
          await account.press('Enter');
          await expect(page.getByRole('menu', { name: '账户' })).toBeVisible();
          await expect(
            page.getByRole('menuitem', { name: '设置' }).locator('i[aria-hidden="true"]'),
          ).toBeVisible();
          const logoutItem = page.getByRole('menuitem', { name: '退出登录' });
          await expect(logoutItem.locator('i[aria-hidden="true"]')).toBeVisible();
          await expect(logoutItem).toHaveCSS('color', await paletteColor(page, 'light', 'danger'));
          await page.keyboard.press('/');
          await expect(page).toHaveURL(/\/news$/);
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('Escape');
          await expect(account).toBeFocused();
          await menuItem('设置');
        },
        touch: () => nav.getByRole('button', { name: '设置' }).tap(),
      }[mode];
      await openSettings();
      const devices = page.getByRole('link', { name: '通知设备管理' });
      await page.route('**/api/v1/status', (r) =>
        r.fulfill({ json: { devices: [], vapid_public_key: '' } }),
      );
      await activate(devices);
      await expect(page.getByRole('heading', { level: 1, name: '通知设备管理' })).toBeFocused();
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(devices).toBeFocused();
      const entry = page.getByRole('link', { name: '阅读与外观' });
      await expect(entry).toBeInViewport();
      const indexHeading = page.getByRole('heading', { level: 1, name: '设置', exact: true });
      const checkSettingsTitle = {
        keyboard: () => expect(indexHeading).toBeVisible(),
        touch: async () => {
          await expect(indexHeading).toBeHidden();
          await expect(nav.getByRole('button', { name: '设置' })).toHaveAttribute(
            'aria-current',
            'page',
          );
        },
      }[mode];
      await checkSettingsTitle();
      const readingCard = page
        .getByRole('region', { name: '阅读', exact: true })
        .locator('.var-card__floater');
      await expect(readingCard).toHaveCSS(
        'background-color',
        await paletteColor(page, 'light', 'surface-container-highest'),
      );
      const entryTop = await entry.evaluate((el) => el.getBoundingClientRect().top);
      const openAppearance = {
        keyboard: () => entry.press('Enter'),
        touch: async () => {
          const logout = page.getByRole('button', { name: '退出登录' });
          const title = entry.getByText('阅读与外观', { exact: true });
          const logoutTitle = logout.getByText('退出登录', { exact: true });
          const [readingText, exitText] = await Promise.all([
            title.boundingBox(),
            logoutTitle.boundingBox(),
          ]);
          expect(exitText!.x).toBeCloseTo(readingText!.x);
          await expect(logoutTitle).toHaveCSS(
            'font-size',
            await title.evaluate((el) => getComputedStyle(el).fontSize),
          );
          await expect(title).toHaveCSS('font-weight', '700');
          await expect(logoutTitle).toHaveCSS('font-weight', '700');
          const card = (await readingCard.boundingBox())!;
          await page.touchscreen.tap(card.x + card.width - 4, card.y + card.height / 2);
        },
      }[mode];
      await openAppearance();
      await expect(page).toHaveURL(/\/settings\/appearance$/);
      await expect(page.getByRole('heading', { level: 1, name: '阅读与外观' })).toBeFocused();
      await expect(
        page.getByRole('main').getByText('阅读与外观', { exact: true }).filter({ visible: true }),
      ).toHaveCount(1);
      await expect(nav).toBeVisible({ visible: !mobile });
      const sample = page.getByRole('figure', { name: '正文预览' }).getByRole('paragraph');
      await expect(sample).toHaveCSS('font-size', '15px');
      await expect(page.getByRole('radio', { name: '跟随系统' })).toBeChecked();
      await page.emulateMedia({ colorScheme: 'dark' });
      const html = page.locator('html');
      await expect(html).toHaveCSS('color-scheme', 'dark');
      await activate(page.getByRole('radio', { name: '日间' }));
      await expect(html).toHaveCSS('color-scheme', 'light');
      const slider = page.getByRole('slider', { name: '字号' });
      await expect(slider).toHaveAttribute('aria-valuetext', '标准');
      const adjustTypography = {
        keyboard: async () => {
          await page.keyboard.press('Tab');
          await expect(page.getByRole('radio', { name: '夜间' })).toBeFocused();
          await page.keyboard.press('Tab');
          await expect(slider).toBeFocused();
          await slider.press('Home');
          await expect(sample).toHaveCSS('font-size', '14px');
          const thumb = (await slider.boundingBox())!;
          const track = (await slider.locator('..').boundingBox())!;
          await page.mouse.move(thumb.x + thumb.width / 2, thumb.y + thumb.height / 2);
          await page.mouse.down();
          await page.mouse.move(track.x + track.width, track.y + track.height / 2, { steps: 6 });
          await expect(sample).toHaveCSS('font-size', '22px');
          await page.mouse.up();
          await slider.press('ArrowLeft');
          await activate(page.getByRole('radio', { name: '宋体' }));
        },
        touch: async () => {
          const track = (await slider.locator('..').boundingBox())!;
          expect(track.height).toBeGreaterThanOrEqual(44);
          await page.touchscreen.tap(track.x + (track.width * 2) / 3, track.y + track.height / 2);
          const fontButton = page.getByRole('radio', { name: '宋体' });
          const bounds = (await fontButton.boundingBox())!;
          expect(bounds.width).toBeGreaterThanOrEqual(44);
          expect(bounds.height).toBeLessThan(36);
          await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y - 6);
        },
      }[mode];
      await adjustTypography();
      await expect(slider).toHaveAttribute('aria-valuenow', '2');
      await expect(slider).toHaveAttribute('aria-valuetext', '大');
      await expect(sample).toHaveCSS('font-family', /serif$/);
      const size = await sample.evaluate((el) => getComputedStyle(el).fontSize);
      expect(Number.parseFloat(size)).toBeGreaterThan(15);
      await page.reload();
      await expect(slider).toHaveAttribute('aria-valuetext', '大');
      await expect(page.getByRole('radio', { name: '宋体' })).toBeChecked();
      await expect(html).toHaveCSS('color-scheme', 'light');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
        page.viewportSize()!.width,
      );
      await activate(page.getByRole(navRole, { name: '返回设置' }));
      await expect(entry).toBeFocused();
      expect(await entry.evaluate((el) => el.getBoundingClientRect().top)).toBeCloseTo(entryTop, 0);
      await activate(entry);
      await activate(page.getByRole('radio', { name: '跟随系统' }));
      await expect(html).toHaveCSS('color-scheme', 'dark');
      await page.goBack();
      await expect(entry).toBeFocused();
      const darkCard = await paletteColor(page, 'dark', 'surface-container-highest');
      await expect(readingCard).toHaveCSS('background-color', darkCard);
      const checkCards = {
        keyboard: () => expect(account).toBeVisible(),
        touch: async () => {
          const accountCard = page.getByRole('region', { name: '账户' });
          await expect(accountCard.locator('.var-card__floater')).toHaveCSS(
            'background-color',
            darkCard,
          );
          await expect(accountCard.getByRole('button', { name: '退出登录' })).toHaveCSS(
            'color',
            await paletteColor(page, 'dark', 'danger'),
          );
        },
      }[mode];
      await checkCards();
      await activate(nav.getByRole(navRole, { name: '报道', exact: true }));
      await expect
        .poll(() => row.evaluate((el) => el.getBoundingClientRect().top))
        .toBeCloseTo(top, 0);
      await activate(row);
      const body = page.getByText(report(41).content);
      await expect(body).toHaveCSS('font-size', size);
      await expect(body).toHaveCSS('font-family', /SimSun/i);
      await expect(page.getByRole('heading', { name: '报道 41' })).toHaveCSS(
        'font-family',
        /sans-serif$/,
      );
      await page.route('**/api/v1/logout', (r) => r.fulfill({ json: { ok: true } }));
      await page.route(
        '**/api/v1/logout',
        (r) => r.fulfill({ status: 503, json: { error: '暂时不可用' } }),
        { times: 1 },
      );
      const signOut = {
        keyboard: async () => {
          await account.press('Enter');
          await expect(page.getByRole('menu', { name: '账户' })).toBeVisible();
          await page.keyboard.press('j');
          await expect(page).toHaveURL(/\/news\/41$/);
          await page.keyboard.press('Escape');
          await menuItem('退出登录');
        },
        touch: async () => {
          await page.goBack();
          await activate(nav.getByRole('button', { name: '设置' }));
          await activate(page.getByRole('button', { name: '退出登录' }));
        },
      }[mode];
      await signOut();
      await expect(page.getByText('退出失败：暂时不可用')).toBeVisible();
      const retryLogout = {
        keyboard: () => menuItem('退出登录'),
        touch: () => page.getByRole('button', { name: '退出登录' }).tap(),
      }[mode];
      await retryLogout();
      await expect(page.getByRole('textbox', { name: '访问密码' })).toBeVisible();
      await expect(html).toHaveCSS('color-scheme', 'dark');
    });

    test('浏览器禁止访问存储对象时可登录并直达设置，偏好在本次访问内生效', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.addInitScript(() => {
        for (const key of ['localStorage', 'sessionStorage'])
          Object.defineProperty(window, key, {
            configurable: true,
            get() {
              throw new DOMException('Storage denied', 'SecurityError');
            },
          });
      });
      await page.route('**/api/v1/session', (r) => r.fulfill({ json: { authenticated: false } }));
      await page.route('**/api/v1/login', (r) => r.fulfill({ json: { ok: true } }));
      await page.goto('./settings/appearance');
      await expect.poll(() => errors).toEqual([]);
      await page.getByRole('textbox', { name: '访问密码' }).fill('test-reader');
      await page.getByRole('button', { name: '登录' }).click();
      const dark = page.getByRole('radio', { name: '夜间' });
      await controls.point(dark);
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.getByRole(navRole, { name: '返回设置' }).click();
      await page.getByRole('link', { name: '阅读与外观' }).click();
      await expect(dark).toBeChecked();
      expect(errors).toEqual([]);
    });

    test('阅读与外观直达在登录后继续，返回设置替换直达记录', async ({ page }) => {
      await page.route('**/api/v1/session', (r) => r.fulfill({ json: { authenticated: false } }));
      await page.route('**/api/v1/login', (r) => r.fulfill({ json: { ok: true } }));
      await page.goto('./settings/appearance');
      await page.getByRole('textbox', { name: '访问密码' }).fill('test-reader');
      await page.getByRole('button', { name: '登录' }).click();
      await expect(page.getByRole('radio', { name: '跟随系统' })).toBeChecked();
      const length = await page.evaluate(() => history.length);
      await page.getByRole(navRole, { name: '返回设置' }).click();
      await expect(page).toHaveURL(/\/settings$/);
      expect(await page.evaluate(() => history.length)).toBe(length);
    });

    test('主导航切回报道恢复重要栏第二页，并保留全部栏的阅读位置', async ({ page }) => {
      await feed(page, false);
      await page.route('**/api/v1/calendar?**', (r) => r.fulfill({ json: { events: [] } }));
      await page.goto('./news');
      const nav = page.getByRole('navigation', { name: '主导航' });
      const all = page.getByRole('tab', { name: '全部' });
      const important = page.getByRole('tab', { name: '重要' });
      const tabs = (await page.getByRole('tablist').boundingBox())!;
      expect((await all.boundingBox())!.width).toBeCloseTo(tabs.width / 2, 0);
      expect((await important.boundingBox())!.width).toBeCloseTo(tabs.width / 2, 0);
      const row = (id: number) => page.locator('[data-report-id="' + id + '"]');
      const top = (id: number) => row(id).evaluate((el) => el.getBoundingClientRect().top);
      await row(30).scrollIntoViewIfNeeded();
      await row(41).scrollIntoViewIfNeeded();
      const allTop = await top(41);
      await important.click();
      await row(45).scrollIntoViewIfNeeded();
      await row(50).scrollIntoViewIfNeeded();
      const importantTop = await top(50);
      await nav.getByRole(navRole, { name: '财经日历' }).click();
      await expect(page.getByRole('main', { name: '财经日历' })).toBeVisible();
      await page.reload();
      await nav.getByRole(navRole, { name: '报道', exact: true }).click();
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => top(50)).toBeCloseTo(importantTop, 0);
      await all.click();
      await expect.poll(() => top(41)).toBeCloseTo(allTop, 0);
    });

    test('事件详情读取失败后可用句内重试打开原事件', async ({ page }) => {
      await feed(page, false);
      const event = {
        ...blankEvent(),
        id: 'retry',
        title: '资料核对',
        start: '2026-11-30',
        end: '2026-11-30',
      };
      await page.route('**/api/v1/calendar/retry', (r) =>
        r.fulfill({ json: { event, revisions: [] } }),
      );
      await page.route(
        '**/api/v1/calendar/retry',
        (r) => r.fulfill({ status: 503, json: { error: '暂时无法读取事件，请重试。' } }),
        { times: 1 },
      );
      await page.route('**/api/v1/calendar/retry/news-links?**', (r) =>
        r.fulfill({ json: { items: [] } }),
      );
      await page.goto('./calendar/events/retry');
      const error = page.getByRole('alert');
      await expect(error).toHaveText('暂时无法读取事件，请重试。');
      const retry = error.getByRole('button', { name: '重试' });
      await activate(retry);
      const heading = page.getByRole('heading', { name: event.title });
      await expect(heading).toBeVisible();
      const checkHeading = {
        keyboard: () => expect(heading).toBeFocused(),
        touch: () => expect(heading).toBeInViewport(),
      }[mode];
      await checkHeading();
    });

    test('基金草稿退出后可找回，对照原文确认后定位到开放首日', async ({ page }) => {
      await feed(page, false);
      const source = 'https://example.org/fund-notice';
      const text = '基金代码：960218。2026年12月2日至2026年12月4日开放赎回，仅限场内份额。';
      const id = 'ab'.repeat(32);
      let draft: FundDraft | undefined;
      let event: CalendarEvent | undefined;
      await page.route('**/api/v1/fund-drafts', (route) => {
        if (route.request().method() === 'GET') {
          return route.fulfill({ json: draft && !event ? [draft] : [] });
        }
        expect(route.request().postDataJSON()).toEqual({ url: source, text });
        draft = {
          id,
          url: source,
          text,
          warnings: ['请核对开放业务。'],
          confirmed_id: '',
          event: {
            ...blankEvent(),
            title: '基金开放窗口',
            kind: 'fund',
            source: 'fund',
            fund_code: '960218',
            start: '2026-12-02',
            end: '2026-12-04',
            conditions: '仅限场内份额。',
            url: source,
            evidence: text,
          },
        };
        return route.fulfill({ status: 201, json: draft });
      });
      await page.route('**/api/v1/fund-drafts/' + id, (route) => route.fulfill({ json: draft }));
      await page.route('**/api/v1/fund-drafts/' + id + '/confirm', (route) => {
        const posted = route.request().postDataJSON();
        expect(posted.acknowledged).toBe(true);
        expect(posted.event.title).toBe('青禾开放赎回');
        event = { ...posted.event, id: 'ab'.repeat(16), version: 1 } as CalendarEvent;
        draft = { ...draft!, event, confirmed_id: event.id };
        return route.fulfill({ status: 201, json: event });
      });
      await page.route('**/api/v1/calendar?**', (route) =>
        route.fulfill({ json: { events: event ? [event] : [], sources: [] } }),
      );
      await page.goto('./calendar');
      await page.getByRole('tab', { name: '月历' }).click();
      const add = page.getByRole('button', { name: '添加事件' });
      const enter = async () => {
        await add.click();
        const menu = page.getByRole('menuitem', { name: '基金公告', exact: true });
        await activate(menu);
      };
      await enter();
      const entry = page.getByRole('dialog', { name: '基金公告录入' });
      await entry.getByRole('textbox', { name: '公告原文链接' }).fill(source);
      await entry.getByRole('textbox', { name: '公告正文' }).fill(text);
      await entry.getByRole('button', { name: '提取草稿' }).click();
      const review = page.getByRole('dialog', { name: '核对基金草稿' });
      const confirm = review.getByRole('button', { name: '确认入历' });
      await expect(confirm).toBeDisabled();
      for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expectReadable(review.getByText('开放窗口按北京时间记录，包含开始和结束日期'));
      }
      const reviewURL = page.url();
      await page.goBack();
      const saved = entry.getByRole('button', { name: /960218/ });
      await expect(saved).toBeFocused();
      await page.goBack();
      await page.reload();
      expect(event).toBeUndefined();
      const resumeDraft = {
        keyboard: enter,
        touch: () => page.goto('./calendar?panel=fund-entry'),
      }[mode];
      await resumeDraft();
      await saved.click();
      await expect(review.getByRole('region', { name: '公告原文' })).toContainText(text);
      await expect(review.getByRole('link', { name: '打开原文链接' })).toHaveAttribute(
        'href',
        source,
      );
      await expect(review.getByRole('textbox', { name: '基金代码' })).toHaveValue('960218');
      await expect(review.getByRole('textbox', { name: '结束日期' })).toHaveValue('2026-12-04');
      await review.getByRole('textbox', { name: '事件名称' }).fill('青禾开放赎回');
      const ack = review.getByRole('checkbox');
      await controls.toggle(ack);
      await confirm.click();
      await expect(page).toHaveURL(/\/calendar$/);
      await expect(
        page
          .getByRole('region', { name: '2026-12-02 事件' })
          .getByRole('link', { name: /青禾开放赎回/ }),
      ).toBeFocused();
      await enter();
      await expect(entry.getByText('暂无待确认草稿。')).toBeVisible();
      await page.goto(reviewURL);
      await expect(review.getByText('这份草稿已确认入历。')).toBeVisible();
      await expect(confirm).toHaveCount(0);
    });

    test('补录事件、处理编辑冲突并改期，跨月返回后可查看原日期', async ({ page }) => {
      await feed(page, false);
      const id = '0123456789abcdef0123456789abcdef';
      const history: CalendarEvent[] = [];
      await page.route('**/api/v1/calendar?**', (route) => {
        const query = new URL(route.request().url()).searchParams;
        const event = history.at(-1);
        const events =
          event && event.start >= query.get('from')! && event.start <= query.get('to')!
            ? [event]
            : [];
        return route.fulfill({ json: { events, sources: [] } });
      });
      await page.route('**/api/v1/calendar', (route) => {
        expect(route.request().method()).toBe('POST');
        const event = {
          ...route.request().postDataJSON(),
          id,
          version: 1,
          updated_at: 1795000000,
        } as CalendarEvent;
        history.push(event);
        return route.fulfill({ status: 201, json: event });
      });
      await page.route('**/api/v1/calendar/' + id, (route) => {
        const event = history.at(-1)!;
        if (route.request().method() === 'GET')
          return route.fulfill({
            json: {
              event,
              revisions: history.map((event) => ({ event, saved_at: event.updated_at })).reverse(),
            },
          });
        const posted = route.request().postDataJSON() as CalendarEvent;
        if (posted.version !== event.version)
          return route.fulfill({ status: 409, json: { error: '版本冲突' } });
        const saved = {
          ...posted,
          version: event.version + 1,
          status: 'rescheduled',
          updated_at: event.updated_at + 1,
        };
        history.push(saved);
        return route.fulfill({ json: saved });
      });
      await page.route('**/api/v1/calendar/' + id + '/news-links?**', (route) =>
        route.fulfill({ json: { items: [], next: 0 } }),
      );
      await page.goto('./calendar');
      const add = page.getByRole('button', { name: '添加事件' });
      await add.click();
      const manual = page.getByRole('menuitem', { name: '补录事件', exact: true });
      await Promise.all([popupMoved(page, '补录事件'), activate(manual)]);
      const create = page.getByRole('dialog', { name: '补录事件' });
      await create.getByRole('button', { name: '保存事件' }).click();
      await expect(create.getByRole('textbox', { name: '事件名称' })).toBeFocused();
      await create.getByRole('textbox', { name: '事件名称' }).fill('资料盘点');
      await create.getByRole('textbox', { name: '开始日期' }).fill('2027-01-31');
      await create.getByRole('textbox', { name: '结束日期' }).fill('2027-01-31');
      await create
        .getByRole('textbox', { name: '官方原文链接' })
        .fill('https://example.com/notice');
      await create.getByRole('textbox', { name: '原文依据' }).fill('原定一月末盘点。');
      await create.getByRole('button', { name: '保存事件' }).click();
      await expect(create).toBeHidden();
      const row = page.getByRole('link').filter({ hasText: '资料盘点' });
      await expect(row).toBeFocused();
      await row.click();
      const article = page.getByRole('article');
      const edit = (mobile ? page.getByRole('banner') : article).getByRole('button', {
        name: '编辑事件',
      });
      const checkEditPosition = {
        keyboard: async () => {
          const header = (await article.locator('header').first().boundingBox())!;
          const button = (await edit.boundingBox())!;
          expect(button.y).toBeCloseTo(header.y, 0);
          expect(button.x + button.width).toBeCloseTo(header.x + header.width, 0);
        },
        touch: () => expect(edit).toBeInViewport(),
      }[mode];
      await checkEditPosition();
      await Promise.all([popupMoved(page, '编辑事件'), activate(edit)]);
      const editor = page.getByRole('dialog', { name: '编辑事件' });
      history.push({ ...history[0], version: 2, conditions: '盘点地点变更' });
      await editor.getByRole('textbox', { name: '备注与成立条件' }).fill('本地草稿');
      await editor.getByRole('button', { name: '保存事件' }).click();
      await expect(editor.getByRole('alert')).toContainText('事件已被修改');
      await expect(editor.getByRole('textbox', { name: '备注与成立条件' })).toHaveValue('本地草稿');
      await editor.getByRole('button', { name: '载入最新版本' }).click();
      await expect(editor.getByRole('textbox', { name: '备注与成立条件' })).toHaveValue(
        '盘点地点变更',
      );
      await editor.getByRole('textbox', { name: '开始日期' }).fill('2027-02-01');
      await editor.getByRole('button', { name: '保存事件' }).click();
      await expect(editor.getByText('结束日期不能早于开始日期。')).toBeVisible();
      await editor.getByRole('textbox', { name: '结束日期' }).fill('2027-02-01');
      await Promise.all([
        popupMoved(page, '编辑事件'),
        editor.getByRole('button', { name: '保存事件' }).click(),
      ]);
      await expect(editor).toBeHidden();
      await expect(page.getByText('第 3 版', { exact: true })).toBeVisible();
      await page.goBack();
      await expect(row).toBeFocused();
      await expect(row).toContainText('2027-02-01');
      await row.click();
      await page.getByRole('button', { name: '历史修订' }).click();
      const original = page
        .getByRole('dialog', { name: '历史修订' })
        .getByRole('article')
        .filter({ has: page.getByRole('heading', { name: /第 1 版/ }) });
      await expect(original).toContainText('原始日期 2027-01-31');
    });

    test('报道行按当前排序显示主时间，桌面给出另一时间，手机标出跨日发布', async ({ page }) => {
      await feed(page, false);
      const first = report(1);
      const items = [
        { ...first, published_at: first.first_seen - 120 },
        { ...report(2), published_at: first.first_seen },
        { ...report(3), published_at: 0 },
      ];
      await page.route('**/api/v1/news?*', (r) => r.fulfill({ json: { items, next: '' } }));
      await page.goto('./news');
      const row = page.getByRole('link', { name: /^报道 1\b/ });
      await expect(row).toContainText('00:01 收录');
      await expect(row).toContainText(mobile ? '11月20日发布' : '11月20日 23:59 发布');
      const sameDay = page.getByRole('link', { name: /^报道 2\b/ });
      const unknown = page.getByRole('link', { name: /^报道 3\b/ });
      const checkPublishTimes = {
        keyboard: async () => {
          await expect(sameDay).toContainText('00:01 发布');
          await expect(unknown).toContainText('发布时间未知');
        },
        touch: async () => {
          await expect(sameDay).not.toContainText('发布');
          await expect(unknown).not.toContainText('发布');
        },
      }[mode];
      await checkPublishTimes();
      await page.goto('./news/results?order=published');
      await expect(row).toContainText('23:59 发布');
      await expect(unknown).toContainText('发布时间未知');
      const checkFirstSeen = {
        keyboard: () => expect(row).toContainText('11月21日 00:01 首次记录'),
        touch: () => expect(row).not.toContainText(/首次记录|11月20日发布/),
      }[mode];
      await checkFirstSeen();
      await expect(page.getByRole('heading', { name: '发布时间未知' })).toBeVisible();
    });

    test('按规则显示重要与分类，整条报道可打开并查看完整行业', async ({ page }) => {
      await feed(page, false);
      const classification = {
        importance: 3,
        categories: ['rates', 'macro'],
        industries: ['bank', 'tech', 'energy'],
      };
      const items = [
        { ...report(1), classification },
        { ...report(2), classification: { importance: 1, categories: [], industries: [] } },
        { ...report(3), classification: null },
        { ...report(4), classification: { ...classification, importance: 2 } },
      ];
      await page.route(/\/api\/v1\/news\?/, (r) =>
        r.fulfill({
          json: {
            items: new URL(r.request().url()).searchParams.has('importance') ? [items[0]] : items,
            next: '',
          },
        }),
      );
      await page.route('**/api/v1/news/1', (r) => r.fulfill({ json: { item: items[0] } }));
      const dict = Promise.withResolvers<void>();
      await page.route('**/api/v1/news/meta', async (r) => {
        await dict.promise;
        await r.fulfill({
          json: {
            categories: [
              { id: 'rates', name: '货币政策' },
              { id: 'macro', name: '宏观经济' },
            ],
            industries: [
              { id: 'bank', name: '银行' },
              { id: 'tech', name: '科技' },
              { id: 'energy', name: '能源' },
            ],
          },
        });
      });
      await page.goto('./news');
      const list = page.getByRole('main', { name: '报道列表' });
      const rows = list.getByRole('link');
      const first = rows.first();
      const badge = first.getByText('重要', { exact: true });
      await expect(badge).toBeVisible();
      await expect(first).toContainText(report(1).title);
      dict.resolve();
      await expect(first.getByText('货币政策 - 宏观经济', { exact: false })).toBeVisible();
      await expect(rows.nth(1)).toContainText('未分类');
      await expect(rows.nth(2)).toContainText('分类处理中');
      await expect(rows.getByText('重要', { exact: true })).toHaveCount(1);
      const listedIndustries = first.getByText('行业 - 银行、科技', { exact: true });
      await expect(listedIndustries).toBeVisible({ visible: !mobile });
      await expect(first).not.toContainText('能源');
      const openReport = {
        keyboard: async () => {
          await first.focus();
          await page.keyboard.press('Tab');
          await expect(rows.nth(1)).toBeFocused();
          await first.press('Enter');
        },
        touch: () => badge.tap(),
      }[mode];
      await openReport();
      const heading = page.getByRole('article').locator(':scope > header');
      await expect(heading.getByText('货币政策 - 宏观经济', { exact: true })).toBeVisible();
      const details = heading.getByRole('link', { name: '查看详情' });
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await Promise.all([popupMoved(page, '收录记录'), activate(details)]);
      const record = page.getByRole('dialog', { name: '收录记录' });
      await expect(record.getByText('行业：银行、科技、能源', { exact: true })).toBeVisible();
      await Promise.all([popupMoved(page, '收录记录'), page.goBack()]);
      await expect(details).toBeFocused();
      await page.goBack();
      await expect(first).toBeFocused();
      await list.getByRole('tab', { name: '重要' }).click();
      await expect(rows).toHaveCount(1);
      await expect(badge).toBeVisible();
    });

    test('直达详情核对收录时间、规则与修订，跨来源阅读后返回原处', async ({ page }) => {
      await feed(page, false);
      const peer = {
        ...report(2),
        url: { keyboard: '', touch: '/invalid' }[mode],
        content: '',
        published_at: 0,
        first_seen: 0,
      };
      await page.route('**/api/v1/news/meta', (r) =>
        r.fulfill({
          json: {
            categories: [{ id: 'rates', name: '货币政策' }],
            industries: [],
          },
        }),
      );
      await page.route('**/api/v1/news/2', (r) => r.fulfill({ json: { item: peer } }));
      await page.route('**/api/v1/news/1', (r) =>
        r.fulfill({
          json: {
            item: {
              ...report(1),
              title: '完整标题',
              display_title: '列表短标题',
              excerpt: '列表摘要',
              content: '正文首段。\n\n正文次段。',
              source: 'trendradar:cls-depth',
              url: 'https://example.org/story',
              first_seen: Date.parse('2026-11-21T00:01:13+08:00') / 1000,
              published_at: Date.parse('2026-11-20T23:59:23+08:00') / 1000,
              ingested_at: 0,
              baseline: true,
              classification: {
                categories: ['rates'],
                industries: [],
                importance: 2,
                reasons: ['货币政策：命中“降准”'],
                rule_version: 'rules-v1',
              },
            },
            related: [{ item: peer, kind: 'similar_title' }],
            relation_scope: '当前比对窗口',
            revisions: [
              {
                version: 1,
                title: '首发标题',
                content: '首发正文',
                url: mobile ? 'https://example.org/first-version' : '/invalid',
                published_at: null,
                saved_at: 1795000000,
              },
            ],
            revision_more: true,
          },
        }),
      );
      await page.goto('./news/1');
      const article = page.getByRole('article');
      const toggle = article.getByRole('link', { name: '查看详情' });
      const record = page.getByRole('dialog', { name: '收录记录' });
      const header = article.locator(':scope > header');
      await expect(header.getByText('货币政策', { exact: true })).toBeVisible();
      await expect(header).not.toContainText('规则重要性');
      await expect(header).not.toContainText('提及行业');
      await expect(header.getByRole('heading', { name: '完整标题', exact: true })).toBeVisible();
      await expect(article.getByText('正文首段。\n\n正文次段。', { exact: true })).toBeVisible();
      await expect(article.getByText('财联社深度 · TrendRadar')).toBeVisible();
      await expect(article.getByRole('link', { name: '来源原文' })).toHaveAttribute(
        'href',
        'https://example.org/story',
      );
      const published = article.getByText('2026-11-20 23:59 发布');
      await expect(published).toBeVisible();
      await expect(toggle).toHaveCSS(
        'font-size',
        await published.evaluate((el) => getComputedStyle(el).fontSize),
      );
      await expect(toggle).toHaveCSS(
        'color',
        await header
          .getByRole('link', { name: '来源原文' })
          .evaluate((el) => getComputedStyle(el).color),
      );
      await expect(article.getByText('2026-11-21 00:01 首次记录')).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      const openDetails = {
        keyboard: () => toggle.press('Space'),
        touch: async () => {
          await expect(toggle).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
          await toggle.tap();
        },
      }[mode];
      await openDetails();
      await expect
        .poll(() => record.evaluate((el) => el.contains(document.activeElement)))
        .toBe(true);
      await expect(record.getByText('2026-11-21 00:01:13')).toBeVisible();
      await expect(record.getByText('未知 · 旧数据未记录')).toBeVisible();
      await expect(record.getByText('规则：关注', { exact: true })).toBeVisible();
      await expect(record.getByText('行业：未匹配提及行业', { exact: true })).toBeVisible();
      await expect(record.getByText('上游首次记录', { exact: true })).toBeVisible();
      await expect(record.getByText('上游最近记录', { exact: true })).toBeVisible();
      const timeHelp = record.getByRole('button', { name: '时间记录说明' });
      await activate(timeHelp);
      await expect(record.getByRole('tooltip')).toContainText(
        '来源发布时间未知时，不以采集时刻替代',
      );
      await timeHelp.press('Escape');
      await expect(record.getByRole('tooltip')).toBeHidden();
      await expect(record.getByText('货币政策：命中“降准”')).toBeVisible();
      const rulesHelp = record.getByRole('button', { name: '规则依据说明' });
      await controls.toggle(rulesHelp);
      await expect(record.getByRole('tooltip')).toContainText('规则版本 rules-v1');
      await rulesHelp.press('Escape');
      await expect(record).toBeVisible();
      await expect(record.getByText(/相似标题 · 待核对/)).toBeVisible();
      await expect(
        record.getByRole('heading', { name: '历史修订 · 1（仅列最近 30 版）' }),
      ).toBeVisible();
      const version = record.getByRole('link', { name: /第 1 版 · 首发标题.*归档/ });
      await Promise.all([
        popupMoved(page, '历史修订'),
        mobile ? version.getByText(/^归档/).tap() : version.press('Enter'),
      ]);
      const revisionPanel = page.getByRole('dialog', { name: '历史修订' });
      await expect(revisionPanel.getByText('首发正文')).toBeVisible();
      const archivedSource = revisionPanel.getByRole('link', {
        name: '当时的来源原文',
        exact: true,
      });
      const checkArchivedSource = {
        keyboard: () => expect(archivedSource).toHaveCount(0),
        touch: async () => {
          await expect(archivedSource).toHaveAttribute('href', 'https://example.org/first-version');
        },
      }[mode];
      await checkArchivedSource();
      await Promise.all([
        popupMoved(page, '历史修订'),
        mobile ? page.touchscreen.tap(4, 4) : page.keyboard.press('Escape'),
      ]);
      await expect(version).toBeFocused();
      const related = record.getByRole('link', { name: peer.title });
      const openRelated = {
        keyboard: () => related.press('Enter'),
        touch: () => related.getByText(/相似标题 · 待核对/).tap(),
      }[mode];
      await openRelated();
      await expect(article.getByText('来源未提供正文，仅保留标题。')).toBeVisible();
      await expect(article.getByText('发布时间未知')).toBeVisible();
      await expect(article.getByText('首次记录时间未知')).toBeVisible();
      await expect(header.getByText(/分类处理中|未分类/)).toHaveCount(0);
      await expect(article.getByText(/规则重要性/)).toHaveCount(0);
      await expect(article.getByRole('link', { name: '来源原文' })).toHaveCount(0);
      await expect(
        header.getByText(mobile ? '原文链接不可用' : '未提供原文链接', { exact: true }),
      ).toBeVisible();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await page.goBack();
      await expect(related).toBeFocused();
      await controls.dismiss(page);
      await expect(record).toBeHidden();
      await expect(toggle).toBeFocused();
    });

    test('无解读时直接显示状态，解读失败后可原地重试', async ({ page }) => {
      await feed(page);
      let enabled = false;
      let status = 'http_error';
      const requests: unknown[] = [];
      await page.route('**/api/v1/ai', (r) =>
        r.fulfill({ json: { configured: true, settings: { enabled }, model: '测试模型' } }),
      );
      await page.route('**/api/v1/news/1/analysis', async (r) => {
        if (r.request().method() === 'POST') {
          requests.push(r.request().postDataJSON());
          status = 'running';
          return r.fulfill({ json: { id: 'sample' } });
        }
        return r.fulfill({
          json: {
            job: enabled
              ? {
                  id: 'sample',
                  status,
                  attempts: 1,
                  model: '测试模型',
                  created: report(1).first_seen,
                  result: null,
                  evidence: [],
                  error: status === 'running' ? '' : '样例服务超时',
                  calls:
                    status === 'running' ? [] : [{ ...sampleCall, status, estimated_nano: null }],
                }
              : null,
          },
        });
      });
      await page.goto('./news/1');
      const area = page.getByRole('region', { name: 'AI解读' });
      const alert = area.getByRole('alert');
      const toggle = area.getByRole('button', { name: 'AI解读', exact: true });
      await expect(alert).toContainText('AI 解读尚未启用');
      await expect(area.getByRole('button')).toHaveCount(0);
      enabled = true;
      await page.reload();
      await expect(alert).toContainText('解读失败');
      await expect(alert).toContainText('样例服务超时');
      await expect(toggle).toHaveCount(0);
      const fees = alert.getByRole('button', { name: '调用与费用记录' });
      await fees.click();
      await expect(page.getByRole('dialog', { name: '调用与费用记录' })).toContainText(
        '费用未结，保留预留',
      );
      await page.goBack();
      await expect(fees).toBeFocused();
      const retry = alert.getByRole('button', { name: '重试解读' });
      await activate(retry);
      await expect(alert).toContainText('正在解读');
      await expect(area.getByRole('button')).toHaveCount(0);
      expect(requests).toEqual([{ retry: true }]);
    });

    test('主动请求解读，从各引用进入完整快照并返回原编号', async ({ page }) => {
      await feed(page);
      const item = { ...report(1), version: 2 };
      await page.route('**/api/v1/news/1', (r) => r.fulfill({ json: { item } }));
      await page.route('**/api/v1/ai', (r) =>
        r.fulfill({ json: { configured: true, settings: { enabled: true }, model: '测试模型' } }),
      );
      const requests: unknown[] = [];
      const submitted = Promise.withResolvers<void>();
      let stale = false;
      await page.route('**/api/v1/news/1/analysis', async (r) => {
        if (r.request().method() === 'POST') {
          requests.push(r.request().postDataJSON());
          await submitted.promise;
          return r.fulfill({ json: { id: 'sample' } });
        }
        return r.fulfill({
          json: {
            job: requests.length
              ? {
                  id: 'sample',
                  status: 'succeeded',
                  model: '测试模型',
                  stale,
                  prompt_version: 'v2',
                  expires: item.first_seen + 86400,
                  created: item.first_seen,
                  calls: [sampleCall],
                  evidence: [
                    {
                      id: 'e1',
                      news_id: 1,
                      version: 2,
                      source: item.source,
                      published_at: item.published_at,
                      title: item.title,
                      text: item.content,
                    },
                    {
                      id: 'e2',
                      news_id: 2,
                      version: 1,
                      source: 'other',
                      title: '资料摘录',
                      published_at: item.published_at,
                      text: '上期共 3 篇。',
                    },
                  ],
                  result: {
                    facts: [
                      { text: '第一处引用', quote: '第 1 篇', evidence: 'e1' },
                      { text: '第二处引用', quote: '完整正文', evidence: 'e1' },
                      { text: '资料摘录的篇数', quote: '上期共 3 篇', evidence: 'e2' },
                    ],
                    impacts: [
                      {
                        target: '样例行业',
                        market: '国内',
                        industry: '制造业',
                        horizon: '短期',
                        direction: 'mixed',
                        path: '传导路径样例',
                        conditions: ['条件样例'],
                        counterfactors: ['反向因素样例'],
                        evidence: ['e2'],
                      },
                    ],
                    metrics: [
                      {
                        name: '报道篇数',
                        actual: { value: '1 篇', evidence: 'e1', quote: '第 1 篇' },
                        expected: null,
                        previous: null,
                      },
                    ],
                    uncertainty: '待核对',
                  },
                }
              : null,
          },
        });
      });
      await page.goto('./news/1');
      const area = page.getByRole('region', { name: 'AI解读' });
      const open = area.getByRole('button', { name: 'AI解读', exact: true });
      await expect(area.getByRole('alert')).toContainText('这篇报道尚无 AI 解读');
      await expect(open).toHaveCount(0);
      expect(requests).toEqual([]);
      const request = area.getByRole('button', { name: '请求解读' });
      await controls.toggle(request);
      await expect(area.getByRole('button', { name: '正在安排…' })).toBeDisabled();
      submitted.resolve();
      const facts = area.getByRole('heading', { name: /事实摘要/ });
      await expect(facts).toBeVisible();
      await controls.toggle(open);
      await expect(open).toHaveAttribute('aria-expanded', 'false');
      await expect(facts).toBeHidden();
      await open.press('Enter');
      for (const [label, value] of [
        ['市场', '国内'],
        ['行业', '制造业'],
        ['时机', '短期'],
      ]) {
        await expect(area.locator('dt').filter({ hasText: label }).locator('+ dd')).toHaveText(
          value,
        );
      }
      await expect(area.getByText('混合', { exact: true })).toBeVisible();
      await expect(area.getByText('反向因素样例', { exact: true })).toBeVisible();
      await expect(area.getByRole('alert')).toHaveText('待核对');
      const metrics = area.getByRole('region', { name: '指标与口径' });
      await expect(metrics.getByText('来源未提供', { exact: true })).toHaveCount(2);
      const metricCitation = metrics.getByRole('button', { name: '查看引用 1' });
      const snapshot = page.getByRole('dialog', { name: '引用快照' });
      const mark = snapshot.locator('mark');
      await metricCitation.click();
      await expect(mark).toHaveText('第 1 篇');
      await expect(mark).toBeFocused();
      await expect(snapshot.getByRole('heading')).toHaveCount(2);
      await expect(snapshot.locator('blockquote')).toHaveCount(3);
      await page.goBack();
      await expect(metricCitation).toBeFocused();
      const citation = area.getByRole('button', { name: '查看引用 1' }).nth(1);
      await citation.click();
      await expect(mark).toHaveText('完整正文');
      await expect(mark).toBeFocused();
      await page.goBack();
      await expect(citation).toBeFocused();
      const external = area.getByRole('button', { name: '查看引用 2' }).first();
      await expect(snapshot).toBeHidden();
      const revealCitation = {
        keyboard: () => external.scrollIntoViewIfNeeded(),
        touch: async () => {
          await page.setViewportSize({ width: 640, height: 320 });
          await external.scrollIntoViewIfNeeded();
        },
      }[mode];
      await revealCitation();
      // 上一层遮罩退场时，点击重试可能滚动页面。用实际可点击的位置作为返回基准。
      await external.click({ trial: true });
      const externalTop = await external.evaluate((el) => el.getBoundingClientRect().top);
      await external.click();
      await expect(mark).toHaveText('上期共 3 篇');
      await expect(mark).toBeFocused();
      await expect(mark).toBeInViewport({ ratio: 1 });
      await expect(snapshot.locator('blockquote')).toHaveCount(3);
      await page.goBack();
      await expect(external).toBeFocused();
      expect(
        Math.abs((await external.evaluate((el) => el.getBoundingClientRect().top)) - externalTop),
      ).toBeLessThan(2);
      const basis = area.getByRole('button', { name: '查看引用 2' }).last();
      await basis.click();
      const sourceTitle = snapshot.getByRole('heading', { name: '[2] 资料摘录' });
      await expect(sourceTitle).toBeFocused();
      await expect(sourceTitle).toBeInViewport({ ratio: 1 });
      await expect(mark).toHaveCount(0);
      await page.goBack();
      await expect(basis).toBeFocused();
      stale = true;
      await page.reload();
      await expect(open).toHaveAttribute('aria-expanded', 'false');
      await open.click();
      await expect(area.getByText(/基于旧版本/)).toBeVisible();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      const [outerScroll] = await Promise.all([popupMoved(page, '引用快照'), citation.click()]);
      expect(outerScroll).toBe(0);
      await expect(snapshot.locator('header')).toHaveCount(0);
      await expect(mark).toBeFocused();
      await expect(mark).toHaveText('完整正文');
      await expect(snapshot.locator('blockquote')).toHaveCount(3);
      await expect(
        snapshot.getByText(/提示词 v2.*缓存复用保留首次解读使用的来源版本/),
      ).toBeVisible();
      await Promise.all([popupMoved(page, '引用快照'), page.keyboard.press('Escape')]);
      await expect(citation).toBeFocused();
      const all = area.getByRole('button', { name: /引用快照/ });
      await all.click();
      await expect(snapshot.getByText('完整正文', { exact: true })).toBeVisible();
      await expect(snapshot.getByText('第 1 篇', { exact: true })).toBeVisible();
      await expect(mark).toHaveCount(0);
      await expect(snapshot.getByRole('heading').first()).toBeInViewport();
      await page.goBack();
      await expect(all).toBeFocused();
      const fees = area.getByRole('button', { name: '调用与费用记录' });
      const costs = page.getByRole('dialog', { name: '调用与费用记录' });
      await Promise.all([popupMoved(page, '调用与费用记录'), fees.click()]);
      await expect(costs).toContainText('输入 320 / 输出 160 token');
      await expect(costs).toContainText('用量估算 ¥0.0019');
      await Promise.all([popupMoved(page, '调用与费用记录'), page.goBack()]);
      await expect(fees).toBeFocused();
      await fees.click();
      await expect(costs).toBeVisible();
      await page.reload();
      await expect(costs).toContainText('用量估算 ¥0.0019');
      await page.goBack();
      await expect(fees).toBeFocused();
      const loading = Promise.withResolvers<void>();
      await page.route('**/api/v1/news/1/analysis', async (r) => {
        await loading.promise;
        await r.fallback();
      });
      await page.goto('./news/1?panel=' + (mobile ? 'snapshot' : 'quote') + '&item=sample:e1:1');
      await expect(snapshot.getByText(/正在读取引用/)).toBeVisible();
      loading.resolve();
      await expect(mark).toBeFocused();
      await expect(mark).toHaveText('完整正文');
      await page.keyboard.press('Escape');
      const latest = area.getByRole('button', { name: '解读最新版本' });
      const submittedAgain = page.waitForResponse(
        (r) => r.request().method() === 'POST' && r.url().endsWith('/news/1/analysis'),
      );
      await activate(latest);
      await submittedAgain;
      expect(requests).toEqual([{ retry: false }, { retry: false }]);
    });

    test('事件人工确认保留冲突草稿，查看关联事件再返回并解除', async ({ page }) => {
      await feed(page);
      const item = { ...report(1), version: 1 };
      const event = {
        id: 'event-1',
        title: '核对信贷资料',
        status: 'scheduled',
        precision: 'date',
        source: 'manual',
        start: '2026-11-20',
        end: '2026-11-20',
        version: 1,
        evidence: '核对信贷安排',
        conditions: '以当日公布的资料为准',
        url: 'https://example.org/schedule-v2',
      };
      let confirmedEvent = { ...event };
      let links: { id: number; note: string }[] = [];
      let conflict = true;
      await page.route('**/api/v1/news/1', (r) => r.fulfill({ json: { item } }));
      await page.route('**/api/v1/news/1/analysis', (r) =>
        r.fulfill({
          json: {
            job: {
              id: 'long-analysis',
              status: 'succeeded',
              model: '测试模型',
              created: item.first_seen,
              calls: [],
              evidence: [],
              result: {
                facts: [],
                impacts: [],
                metrics: [],
                uncertainty: '信贷安排仍待核对。'.repeat(80),
              },
            },
          },
        }),
      );
      const records = () => ({
        items: links.map(({ id, note }) => ({
          id,
          news: item,
          event,
          note,
          news_snapshot: item,
          event_snapshot: confirmedEvent,
          changed: event.version !== confirmedEvent.version,
          confirmed_at: item.first_seen,
        })),
        next: 0,
      });
      await page.route('**/api/v1/news/1/calendar-links', (r) => r.fulfill({ json: records() }));
      await page.route('**/api/v1/calendar/event-1/news-links?**', (r) =>
        r.fulfill({ json: records() }),
      );
      await page.route('**/api/v1/calendar/event-1', (r) =>
        r.fulfill({ json: { event, revisions: [] } }),
      );
      const events = Array.from({ length: 20 }, (_, i) => ({
        ...event,
        id: 'other-' + i,
        title: '信贷安排 ' + i,
      }));
      await page.route('**/api/v1/calendar-link-search?**', (r) =>
        r.fulfill({ json: { items: [...events, event], more: false } }),
      );
      const writes: unknown[] = [];
      const conflictResponse = Promise.withResolvers<void>();
      await page.route('**/api/v1/news/1/calendar-links/event-1', async (r) => {
        const body = r.request().postDataJSON();
        writes.push(body);
        const revision = links[0]?.id ?? 0;
        if (r.request().method() === 'DELETE') {
          if (revision === 8) {
            links[0].id = 9;
            return r.fulfill({ status: 409, json: { error: '关联依据已修订' } });
          }
          links = [];
        } else if (body.revision !== revision) {
          return r.fulfill({ status: 409, json: { error: '关联依据已修订' } });
        } else if (conflict) {
          await conflictResponse.promise;
          conflict = false;
          event.version++;
          return r.fulfill({ status: 409, json: { error: '事件已修订' } });
        } else {
          links = [{ id: 7, note: body.note }];
          confirmedEvent = { ...event };
        }
        return r.fulfill({ json: { saved: true } });
      });
      await page.goto('./news/1');
      const area = page.getByRole('region', { name: '关联事件' });
      const analysis = page.getByRole('button', { name: 'AI解读', exact: true });
      const add = area.getByRole('button', { name: '关联已有事件' });
      const dialog = page.getByRole('dialog');
      await expect(area.getByRole('status', { name: '尚无关联事件' })).toHaveText('（空）');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await Promise.all([popupMoved(page, '查找事件'), activate(add)]);
      const query = dialog.getByRole('textbox', { name: '事件标题或基金代码' });
      await query.fill('信贷');
      await expect(dialog.locator('header')).toHaveCount(0);
      const range = dialog.getByRole('textbox', { name: '日期范围' });
      await expect(range).toHaveValue(/\d{4}-\d{2}-\d{2} 至 \d{4}-\d{2}-\d{2}/);
      await range.click();
      await page.getByRole('button', { name: '16', exact: true }).click();
      await page.getByRole('button', { name: '23', exact: true }).click();
      await expect(range).toHaveValue('2026-11-16 至 2026-11-23');
      await range.press('Escape');
      await expect(dialog).toBeVisible();
      await Promise.all([
        page.waitForRequest((req) => {
          const url = new URL(req.url());
          return (
            url.pathname.endsWith('/calendar-link-search') &&
            url.searchParams.get('from') === '2026-11-16' &&
            url.searchParams.get('to') === '2026-11-23' &&
            url.searchParams.get('q') === '信贷'
          );
        }),
        query.press('Enter'),
      ]);
      const choice = dialog.getByRole('button', { name: event.title });
      await expect(choice).toContainText('手工补录 · 预定 · 2026-11-20 · 仅日期');
      await choice.scrollIntoViewIfNeeded();
      const resultTop = await choice.evaluate((el) => el.getBoundingClientRect().top);
      await Promise.all([popupMoved(page, '核对关联'), choice.click()]);
      await expect(dialog.getByRole('textbox', { name: '关联依据' })).toBeVisible();
      await page.reload();
      await expect(dialog.getByRole('textbox', { name: '关联依据' })).toBeVisible();
      await page.goBack();
      await expect(choice).toBeFocused();
      await expect
        .poll(async () =>
          Math.abs((await choice.evaluate((el) => el.getBoundingClientRect().top)) - resultTop),
        )
        .toBeLessThan(2);
      await expect(query).toHaveValue('信贷');
      await expect(range).toHaveValue('2026-11-16 至 2026-11-23');
      await Promise.all([popupMoved(page, '查找事件'), page.goBack()]);
      await expect(add).toBeFocused();
      await add.click();
      await choice.click();
      const input = dialog.getByRole('textbox', { name: '关联依据' });
      const save = dialog.getByRole('button', { name: '确认关联' });
      await expect(save).toBeDisabled();
      const basis = '两份材料都列有信贷安排。';
      await input.fill(basis);
      await save.click();
      await expect(save).toBeDisabled();
      await page.goBack();
      await expect(page).toHaveURL(/panel=link-confirm/);
      await expect(input).toHaveValue(basis);
      conflictResponse.resolve();
      await expect(dialog.getByRole('alert')).toContainText('事件已修订');
      await dialog.getByRole('alert').getByRole('button', { name: '刷新' }).click();
      await expect(input).toHaveValue(basis);
      await save.click();
      const target = area.getByRole('link', { name: event.title });
      await expect(target).toContainText('手工补录 · 预定 · 2026-11-20 · 仅日期');
      await expect(target).toContainText(basis);
      const confirmed = page.getByRole('status').filter({ hasText: '关联已确认' });
      await expect(confirmed).toBeVisible();
      await expect(confirmed).toBeHidden({ timeout: 6000 });
      await add.click();
      await expect(choice).toBeDisabled();
      await expect(choice).toContainText('已关联');
      await page.goBack();
      await expect(analysis).toHaveAttribute('aria-expanded', 'false');
      await analysis.click();
      await expect(analysis).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText('本次解读没有可核对的数值指标。')).toBeVisible();
      await target.scrollIntoViewIfNeeded();
      const targetTop = await target.evaluate((el) => el.getBoundingClientRect().top);
      await target.click();
      await expect(page.getByRole('heading', { name: event.title })).toBeVisible();
      event.version++;
      event.url = 'https://example.org/schedule-v3';
      await page.reload();
      await page.getByRole('link', { name: item.title }).click();
      await expect(target).toBeFocused();
      await expect(analysis).toHaveAttribute('aria-expanded', 'true');
      expect(
        Math.abs((await target.evaluate((el) => el.getBoundingClientRect().top)) - targetTop),
      ).toBeLessThan(2);
      const more = area.getByRole('button', { name: /更多关联操作/ });
      await expect(area.getByRole('alert')).toContainText('关联待重新核对');
      await more.click();
      const menu = page.getByRole('menu', { name: '关联操作' });
      const edit = menu.getByRole('menuitem', { name: '编辑', exact: true });
      const remove = menu.getByRole('menuitem', { name: '解除', exact: true });
      const confirmation = page.getByRole('alertdialog', { name: '解除关联' });
      await expect(edit).toBeFocused();
      await expect(edit.locator('.finevent-pencil-outline')).toBeVisible();
      await expect(remove.locator('.var-icon-trash-can-outline')).toBeVisible();
      await edit.press('ArrowDown');
      await expect(remove).toBeFocused();
      await remove.press('ArrowUp');
      await expect(edit).toBeFocused();
      await Promise.all([popupMoved(page, '编辑关联'), edit.press('Enter')]);
      await expect(input).toHaveValue(basis);
      await expect(dialog.getByRole('link', { name: '核对事件原文' })).toHaveAttribute(
        'href',
        event.url,
      );
      await input.fill('保留尚未提交的核对草稿');
      const evidence = page.getByRole('button', { name: /确认时的依据/ });
      await Promise.all([popupMoved(page, '确认时的依据'), evidence.click()]);
      const snapshot = page.getByRole('dialog', { name: '确认时的依据' });
      await expect(snapshot).toContainText('报道第 1 版');
      await expect(snapshot).toContainText('第 2 版');
      await expect(snapshot).toContainText(confirmedEvent.conditions);
      await expect(snapshot.getByRole('link', { name: '确认时的事件原文' })).toHaveAttribute(
        'href',
        confirmedEvent.url,
      );
      await Promise.all([popupMoved(page, '确认时的依据'), page.goBack()]);
      await expect(evidence).toBeFocused();
      await expect(input).toHaveValue('保留尚未提交的核对草稿');
      const note = '另一位读者已经更新了关联依据。';
      links[0] = { id: 8, note };
      await save.click();
      await expect(dialog.getByRole('alert')).toContainText('关联依据已修订');
      await dialog.getByRole('alert').getByRole('button', { name: '刷新' }).click();
      await expect(input).toHaveValue(note);
      await evidence.click();
      await expect(snapshot).toContainText(note);
      await page.goBack();
      await expect(input).toHaveValue(note);
      await page.goBack();
      await expect(edit).toBeFocused();
      await remove.click();
      await confirmation.getByRole('button', { name: '保留关联' }).click();
      await expect(remove).toBeFocused();
      await remove.click();
      const confirmRemoval = confirmation.getByRole('button', { name: '确认解除' });
      await confirmRemoval.click();
      await expect(confirmation.getByRole('alert')).toContainText('关联依据已修订');
      await expect(confirmRemoval).toBeDisabled();
      await confirmation.getByRole('alert').getByRole('button', { name: '刷新' }).click();
      await confirmRemoval.click();
      await expect(area.getByRole('status', { name: '尚无关联事件' })).toBeVisible();
      const unlinked = page.getByRole('status').filter({ hasText: '关联已解除' });
      await expect(unlinked).toBeVisible();
      await expect(unlinked).toBeHidden({ timeout: 6000 });
      expect(writes).toEqual([
        { revision: 0, news_version: 1, event_version: 1, note: basis },
        { revision: 0, news_version: 1, event_version: 2, note: basis },
        { revision: 7, news_version: 1, event_version: 3, note: '保留尚未提交的核对草稿' },
        { revision: 8 },
        { revision: 9 },
      ]);
    });

    test('从财经日历筛选事件，读完相关报道后返回原视图和事件行', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-26T02:00:00Z') });
      const event = {
        id: 'credit-review',
        title: '信贷资料核对',
        kind: 'other',
        source: 'manual',
        start: '2026-10-23',
        end: '2026-10-23',
        precision: 'date',
        status: { keyboard: 'confirmed', touch: 'rescheduled' }[mode],
        version: 1,
        evidence: '核对资料',
      };
      const events = Array.from({ length: 29 }, (_, i) => {
        const date = '2026-10-' + String(i + 1).padStart(2, '0');
        return i === 22
          ? event
          : { ...event, id: 'event-' + i, title: '例行核对 ' + i, start: date, end: date };
      });
      await page.route('**/api/v1/calendar?**', (r) =>
        r.fulfill({
          json: {
            events: [
              ...events,
              ...Array.from({ length: 18 }, (_, i) => ({
                ...events[0],
                id: 'release-' + i,
                title: '同日公告 ' + i,
              })),
              { ...event, id: 'macro', title: '经济数据发布', kind: 'macro' },
              {
                ...event,
                id: 'window',
                title: '货币政策窗口',
                kind: 'monetary',
                start: '2026-10-22',
                status: 'cancelled',
              },
            ],
          },
        }),
      );
      await page.route('**/api/v1/calendar/credit-review', (r) =>
        r.fulfill({ json: { event, revisions: [] } }),
      );
      await page.route('**/api/v1/calendar/credit-review/news-links?**', (r) =>
        r.fulfill({
          json: {
            items: [
              {
                id: 1,
                news: report(1),
                event,
                news_snapshot: report(1),
                event_snapshot: event,
                note: '已核对',
                confirmed_at: 1795000010,
              },
            ],
            next: 0,
          },
        }),
      );
      await page.goto('./news');
      const nav = page.getByRole('navigation', { name: '主导航' });
      const calendar = nav.getByRole(navRole, { name: '财经日历' });
      await activate(calendar);
      const view = page.getByRole('tab', {
        name: mobile ? '事件' : '月历',
        exact: true,
      });
      await expect(view).toHaveAttribute('aria-selected', 'true');
      const picker = page.getByRole('group', { name: '月历选日' });
      const checkInitialCalendar = {
        keyboard: async () => {
          await expect(picker.getByRole('button').first()).toHaveAccessibleName(/^2026-11-01/);
        },
        touch: () => expect(page.getByRole('tabpanel', { name: '事件' })).toBeVisible(),
      }[mode];
      await checkInitialCalendar();
      const trigger = page.getByRole('button', { name: /^选择月份，/ });
      await expect(trigger).toHaveText('2026-11');
      await Promise.all([popupMoved(page, '选择月份'), trigger.click()]);
      await Promise.all([popupMoved(page, '选择月份'), controls.dismiss(page)]);
      await expect(trigger).toBeFocused();
      await trigger.click();
      const monthDialog = page.getByRole('dialog', { name: '选择月份' });
      await monthDialog.getByRole('button', { name: /^(10月|十月|Oct)$/i }).click();
      await expect(trigger).toHaveText('2026-10');
      await expect(trigger).toBeFocused();
      const firstDay = picker.getByRole('button', { name: /^2026-10-01，/ });
      const selectFirstDay = {
        keyboard: () => firstDay.click(),
        touch: async () => {
          await page.getByRole('tab', { name: '月历' }).click();
          await firstDay.tap();
          await expect(firstDay).toHaveCSS('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)');
        },
      }[mode];
      await selectFirstDay();
      const gridY = (await picker.boundingBox())!.y;
      await expect(
        page
          .getByRole('listitem')
          .filter({ has: page.getByRole('link', { name: /同日公告 9\b/ }) }),
      ).toHaveCSS('border-block-start-width', '0px');
      await page.getByRole('link', { name: /同日公告 9\b/ }).scrollIntoViewIfNeeded();
      expect((await picker.boundingBox())!.y).toBeCloseTo(gridY, 0);
      await expect(firstDay).toBeInViewport();
      const showEvents = {
        keyboard: async () => {
          const busyDay = picker.getByRole('button', { name: '2026-10-23，3 个事件' });
          await expect(picker.getByRole('button').first()).toHaveAccessibleName(/^2026-09-27/);
          await expect(busyDay).toContainText('货币政策窗口');
          await expect(busyDay).toContainText('+1');
          await busyDay.press('Enter');
          const cancelled = page.getByRole('link', { name: /货币政策窗口/ });
          await expect(cancelled).toContainText('已取消');
          await expect(cancelled).toContainText('2026-10-22 至 2026-10-23');
        },
        touch: () => view.click(),
      }[mode];
      await showEvents();
      const all = page.getByRole('button', { name: '全部', exact: true });
      const other = page.getByRole('button', { name: '其他事件', exact: true });
      const macro = page.getByRole('button', { name: '宏观经济', exact: true });
      await all.click();
      await expect(
        page.getByRole('tabpanel', { name: mobile ? '事件' : '月历' }).getByText('（空）'),
      ).toBeVisible();
      await other.click();
      await macro.click();
      await expect(page.getByRole('link', { name: /经济数据发布/ })).toBeVisible();
      await macro.click();
      await nav.getByRole(navRole, { name: '报道', exact: true }).click();
      await expect(page).toHaveURL(/\/news$/);
      await calendar.click();
      await expect(trigger).toHaveText('2026-10');
      await expect(view).toHaveAttribute('aria-selected', 'true');
      await expect(other).toHaveAttribute('aria-pressed', 'true');
      await expect(macro).toHaveAttribute('aria-pressed', 'false');
      const checkFilteredCalendar = {
        keyboard: async () => {
          const filteredDate = picker.getByRole('button', { name: '2026-10-23，1 个事件' });
          await expect(filteredDate).toHaveText(/信贷资料核对/);
          await filteredDate.press('ArrowLeft');
          await expect(picker.getByRole('button', { name: /^2026-10-22，/ })).toBeFocused();
          await expect(
            page.getByRole('region', { name: '2026-10-22 事件' }).getByRole('heading'),
          ).toHaveCount(0);
          await page.keyboard.press('ArrowRight');
          await expect(filteredDate).toBeFocused();
        },
        touch: () => expect(page.getByRole('tabpanel', { name: '事件' })).toBeVisible(),
      }[mode];
      await checkFilteredCalendar();
      await expect(page.getByRole('link', { name: /经济数据发布/ })).toHaveCount(0);
      const row = page.getByRole('link', { name: /信贷资料核对/ });
      await row.scrollIntoViewIfNeeded();
      const top = (await row.boundingBox())!.y;
      const openSettings = {
        keyboard: async () => {
          await page.getByRole('button', { name: '账户菜单' }).click();
          await page.getByRole('menuitem', { name: '设置' }).click();
        },
        touch: () => nav.getByRole('button', { name: '设置' }).tap(),
      }[mode];
      await openSettings();
      await page.getByRole('link', { name: '阅读与外观' }).click();
      await page.getByRole('slider', { name: '字号' }).press('End');
      const readingSize = await page
        .getByRole('figure', { name: '正文预览' })
        .getByRole('paragraph')
        .evaluate((el) => getComputedStyle(el).fontSize);
      await page.reload();
      await page.getByRole(navRole, { name: '返回设置' }).click();
      await calendar.click();
      await expect(trigger).toHaveText('2026-10');
      await expect(other).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(async () => (await row.boundingBox())?.y).toBeCloseTo(top, 0);
      await activate(row);
      const detail = page.getByRole('main', { name: '事件详情' });
      await expect(detail.getByRole('heading', { name: event.title })).toBeVisible();
      await expect(detail.locator('.report-copy')).toHaveCSS('font-size', readingSize);
      expect(await page.evaluate(() => history.state.back)).toBe('/calendar');
      await expect(detail.locator('.report-category + h1')).toHaveText(event.title);
      await expect(detail.locator('.report-category')).toHaveText(mobile ? '已改期' : '已确认');
      await detail.getByRole('link', { name: '报道 1', exact: true }).click();
      await expect(page.getByText(report(1).content)).toBeVisible();
      await page.goBack();
      await expect(detail.getByRole('link', { name: '报道 1', exact: true })).toBeFocused();
      await controls.back(page, '返回财经日历');
      await expect(row).toBeFocused();
      await expect(row).not.toContainText('刚读到这里');
      await expect(view).toHaveAttribute('aria-selected', 'true');
      await expect(other).toHaveAttribute('aria-pressed', 'true');
      await expect(macro).toHaveAttribute('aria-pressed', 'false');
      expect((await row.boundingBox())!.y).toBeCloseTo(top, 0);
      await page.reload();
      await expect(row).toBeFocused();
      await page.getByRole('button', { name: '今天', exact: true }).click();
      const checkToday = {
        keyboard: async () => {
          await expect(picker.getByRole('button', { name: /^2026-11-26，/ })).toHaveAttribute(
            'aria-pressed',
            'true',
          );
        },
        touch: async () => {
          await expect(view).toHaveAttribute('aria-selected', 'true');
          await expect(
            page.getByRole('tabpanel', { name: '事件' }).getByText('（空）'),
          ).toBeVisible();
          await expect(page.getByRole('heading', { name: /2026-11-26/ })).toHaveCount(0);
        },
      }[mode];
      await checkToday();
      await all.click();
      await expect(macro).toHaveAttribute('aria-pressed', 'true');
    });

    test('事件在前台改期和取消，故障保留内容，返回后仍能接着读', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-27T02:00:00Z') });
      const event = {
        id: 'demo',
        title: '资料发布会',
        source: 'manual',
        kind: 'other',
        status: 'confirmed',
        precision: 'date',
        start: '2026-11-28',
        end: '2026-11-28',
        version: 1,
      };
      const span = {
        ...event,
        id: 'window',
        title: '跨日申购',
        start: '2026-11-25',
        end: '2026-11-27',
      };
      let listFails = false;
      let detailFails = false;
      await page.route('**/api/v1/calendar?**', (r) => {
        const params = new URL(r.request().url()).searchParams;
        const events = [span, event].filter(
          (e) => e.start <= params.get('to')! && e.end >= params.get('from')!,
        );
        return listFails
          ? r.fulfill({ status: 503, json: { error: '暂不可用' } })
          : r.fulfill({ json: { events } });
      });
      await page.route('**/api/v1/calendar/demo', (r) =>
        detailFails
          ? r.fulfill({ status: 503, json: { error: '暂不可用' } })
          : r.fulfill({ json: { event, revisions: [] } }),
      );
      await page.route('**/api/v1/calendar/demo/news-links?**', (r) =>
        r.fulfill({ json: { items: [], next: 0 } }),
      );
      await page.goto('./calendar');
      await page.getByRole('tab', { name: '事件', exact: true }).click();
      const todayGroup = page.getByRole('region', { name: '2026-11-27 事件' });
      await expect(todayGroup).toHaveCount(0);
      const row = page.getByRole('link', { name: /资料发布会/ });
      const openEvent = {
        keyboard: async () => {
          await page.getByRole('tab', { name: '月历' }).click();
          await page.getByRole('button', { name: '2026-11-28，1 个事件' }).click();
          await row.click();
        },
        touch: () => row.click(),
      }[mode];
      await openEvent();
      const category = page.locator('.report-heading .report-category');
      await expect(category).toHaveText('已确认');
      detailFails = true;
      await page.clock.fastForward(31000);
      await expect(page.getByRole('alert').filter({ hasText: '事件更新失败' })).toContainText(
        '已保留当前版本',
      );
      await expect(category).toHaveText('已确认');
      detailFails = false;
      const notice = page
        .getByRole('alert')
        .filter({ has: page.getByRole('button', { name: '刷新', exact: true }) });
      const refresh = notice.getByRole('button', { name: '刷新', exact: true });
      const close = notice.getByRole('button', { name: '关闭事件更新提示' });
      Object.assign(event, { version: 2 });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(notice).toContainText('事件有新版本');
      await controls.toggle(close);
      await expect(notice).toHaveCount(0);
      await expect(page.getByRole('heading', { name: '资料发布会' })).toBeFocused();
      await Promise.all([
        page.waitForResponse((r) => r.url().endsWith('/calendar/demo')),
        page.clock.fastForward(31000),
      ]);
      await expect(notice).toHaveCount(0);
      await expect(page.locator('.report-times').first()).toContainText('第 1 版');
      const { nextDay, lastDay } = {
        keyboard: { nextDay: '2026-12-12', lastDay: '2026-12-13' },
        touch: { nextDay: '2026-11-29', lastDay: '2026-11-30' },
      }[mode];
      Object.assign(event, { start: nextDay, end: nextDay, status: 'rescheduled', version: 3 });
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(notice).toContainText('已改期至 ' + nextDay);
      await expect(category).toHaveText('已确认');
      await expect(page.locator('.report-times').first()).toContainText('2026-11-28');
      detailFails = true;
      await refresh.click();
      await expect(notice).toContainText('已保留当前版本');
      detailFails = false;
      Object.assign(event, { version: 4 });
      await activate(refresh);
      await expect(notice).toHaveCount(0);
      await expect(category).toHaveText('已改期');
      await expect(page.locator('.report-times').first()).toContainText(nextDay);
      await expect(page.locator('.report-times').first()).toContainText('第 4 版');
      await page.goBack();
      await expect(row).toBeFocused();
      await expect(row).toContainText(nextDay);
      await expect(row).toBeInViewport();
      const checkRescheduledDate = {
        keyboard: async () => {
          await expect(page.getByRole('button', { name: nextDay + '，1 个事件' })).toHaveAttribute(
            'aria-pressed',
            'true',
          );
        },
        touch: () =>
          expect(page.getByRole('tab', { name: '事件', exact: true })).toHaveAttribute(
            'aria-selected',
            'true',
          ),
      }[mode];
      await checkRescheduledDate();
      listFails = true;
      await page.clock.fastForward(31000);
      await expect(page.getByRole('alert')).toContainText('已保留上次读取的事件');
      await expect(row).toContainText('已改期');
      listFails = false;
      Object.assign(event, { title: '资料发布会（更新）', version: 5 });
      await page.clock.fastForward(31000);
      await expect(page.getByRole('alert')).toHaveCount(0);
      await expect(row).toContainText('资料发布会（更新）');
      await expect(row).toBeFocused();
      await row.click();
      await expect(category).toHaveText('已改期');
      Object.assign(event, { start: lastDay, end: lastDay, version: 6 });
      await page.clock.fastForward(31000);
      await expect(notice).toContainText('已改期至 ' + lastDay);
      Object.assign(event, { status: 'cancelled', version: 7 });
      await page.clock.fastForward(31000);
      await expect(notice).toContainText('事件已取消');
      await expect(category).toHaveText('已改期');
      const handleCancellation = {
        keyboard: async () => {
          await refresh.press('Enter');
          await expect(category).toHaveText('已取消');
          await expect(page.locator('.report-times').first()).toContainText('第 7 版');
        },
        touch: async () => {
          await close.tap();
          await expect(page.locator('.report-times').first()).toContainText(nextDay);
        },
      }[mode];
      await handleCancellation();
      await page.goBack();
      await expect(row).toBeFocused();
      await expect(row).toContainText('已取消');
      await expect(row).toContainText(lastDay);
    });

    test('事件核对关联快照，从第二页报道点回原事件可接着读', async ({ page }) => {
      await feed(page, false);
      await page.clock.install();
      const event = {
        id: 'credit-review',
        title: '信贷核对事件',
        source: 'manual',
        status: 'scheduled',
        precision: 'date',
        start: '2026-11-20',
        end: '2026-11-20',
        version: 2,
        evidence: '新版信贷清单',
        url: '',
      };
      let note = '核对当期信贷资料。';
      const link = (id: number) => ({
        id: 100 - id,
        event,
        news: report(id),
        confirmed_at: 1795000010,
        note,
        changed: true,
        event_snapshot: { ...event, version: 1, evidence: '确认时的信贷清单' },
        news_snapshot: { ...report(id), version: 1, content: '确认时的报道正文' },
      });
      await page.route('**/api/v1/calendar/credit-review', (r) =>
        r.fulfill({
          json: { event, revisions: [{ event: { ...event, version: 1 }, saved_at: 1795000000 }] },
        }),
      );
      await page.route('**/api/v1/calendar/credit-review/news-links?**', (r) => {
        const more = new URL(r.request().url()).searchParams.get('before') === '70';
        return r.fulfill({
          json: more
            ? { items: [link(31)], next: 0 }
            : { items: Array.from({ length: 30 }, (_, i) => link(i + 1)), next: 70 },
        });
      });
      await page.route('**/api/v1/news/31/calendar-links', (r) =>
        r.fulfill({ json: { items: [link(31)], next: 0 } }),
      );
      await page.goto('./calendar/events/credit-review?source=shared');
      const first = page.getByRole('link', { name: '报道 1', exact: true });
      await expect(first).toContainText('华尔街见闻快讯 · 来源发布');
      note = '后台已重新确认信贷资料。';
      await page.clock.fastForward(31000);
      await expect(first).toContainText(note);
      const revisions = page.getByRole('button', { name: '历史修订' });
      const history = page.getByRole('dialog', { name: '历史修订' });
      await Promise.all([popupMoved(page, '历史修订'), activate(revisions)]);
      await expect(history.getByRole('heading', { name: '第 1 版 · 信贷核对事件' })).toBeVisible();
      await Promise.all([popupMoved(page, '历史修订'), controls.dismiss(page)]);
      await expect(revisions).toBeFocused();
      const loadEarlierLinks = {
        keyboard: () => page.getByRole('button', { name: '加载更早关联' }).click(),
        touch: async () => {
          const bar = page.getByRole('banner');
          await expect(bar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expect(bar).toContainText('事件');
          await expect(bar.getByRole('button', { name: '搜索报道' })).toHaveCount(0);
          await bar.getByRole('button', { name: '编辑事件' }).tap();
          const editor = page.getByRole('dialog', { name: '编辑事件' });
          await expect(editor).toBeVisible();
          await page.goBack();
          await expect(editor).toBeHidden();
          await expect(bar.getByRole('button', { name: '编辑事件' })).toBeFocused();
          await page.getByRole('button', { name: '加载更早关联' }).click();
        },
      }[mode];
      await loadEarlierLinks();
      const row = page
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: '报道 31' }) });
      const evidence = row.getByRole('button', { name: '确认时的依据' });
      await expect(row).toContainText('关联待重新核对');
      note = '另一设备随后修改了依据。';
      await page.clock.fastForward(31000);
      await expect(row).toContainText('后台已重新确认信贷资料。');
      await Promise.all([popupMoved(page, '确认时的依据'), evidence.press('Enter')]);
      const panel = page.getByRole('dialog', { name: '确认时的依据' });
      await expect(panel).toContainText('确认时的信贷清单');
      await expect(panel).toContainText('确认时的报道正文');
      await page.reload();
      await expect(panel).toContainText('确认时的信贷清单');
      await page.keyboard.press('Escape');
      await expect(evidence).toBeFocused();
      await expect(panel).toBeHidden();
      const article = row.getByRole('link', { name: '报道 31' });
      // 弹层退场时遮罩仍可能拦截点击。等链接可点后再记录返回位置，避免重试滚动改变基准。
      await article.click({ trial: true });
      const top = await article.evaluate((el) => el.getBoundingClientRect().top);
      const entry = await historyEntry(page);
      await article.click();
      await expect(page.getByRole('heading', { name: '报道 31' })).toBeVisible();
      await page.getByRole('link', { name: event.title }).click();
      await expect(article).toBeFocused();
      await expect(page).toHaveURL(/credit-review\?source=shared$/);
      expect((await historyEntry(page)).position).toBe(entry.position);
      expect(
        Math.abs((await article.evaluate((el) => el.getBoundingClientRect().top)) - top),
      ).toBeLessThan(2);
      await page.goForward();
      await expect(page.getByRole('heading', { name: '报道 31' })).toBeVisible();
    });

    test('按来源顺序跨页换篇，刷新后仍可换篇并一次返回进入时的条目', async ({ page }) => {
      await feed(page, false);
      const ids = Array.from({ length: 30 }, (_, i) => 300 - i * 3);
      const continuation = [47, 186];
      const nextQueries: URLSearchParams[] = [];
      await page.route(/\/api\/v1\/news\?/, (route) => {
        const params = new URL(route.request().url()).searchParams;
        if (!params.has('q') && params.get('importance') !== '3') return route.fallback();
        if (params.has('cursor')) {
          nextQueries.push(params);
          if (nextQueries.length === 1)
            return route.fulfill({ status: 503, json: { error: '暂时无法续载' } });
          return route.fulfill({ json: { items: continuation.map(report), next: '' } });
        }
        return route.fulfill({ json: { items: ids.map(report), next: 'cursor-at-entry' } });
      });
      const important = page.getByRole('tab', { name: '重要', exact: true });
      const openSource = {
        keyboard: () => page.goto('./news/results?q=能源&source=wallstreetcn&order=discovered_asc'),
        touch: async () => {
          await page.goto('./news');
          await important.tap();
        },
      }[mode];
      await openSource();
      const source = page.url();
      const row = page.getByRole('link', { name: /^报道 240\b/ });
      await row.scrollIntoViewIfNeeded();
      const top = () => row.evaluate((el) => el.getBoundingClientRect().top);
      const before = await top();
      await activate(row);
      const previous = page.getByRole('button', { name: '上一篇' });
      const next = page.getByRole('button', { name: '下一篇' });
      const read = async (id: number) => {
        await expect(page).toHaveURL(new RegExp('/news/' + id + '$'));
        await expect(page.getByText(report(id).content)).toBeVisible();
      };
      const turnPage = {
        keyboard: {
          next: () => page.keyboard.press('j'),
          previous: () => page.keyboard.press('k'),
        },
        touch: { next: () => next.tap(), previous: () => previous.tap() },
      }[mode];
      async function turn(direction: 'next' | 'previous', id: number) {
        await turnPage[direction]();
        await read(id);
      }
      await read(240);
      const checkPager = {
        keyboard: () => expect(next).toBeEnabled(),
        touch: async () => {
          const pager = page.getByRole('navigation', { name: '报道换篇' });
          const [bar, left, right] = await Promise.all([
            pager.boundingBox(),
            previous.boundingBox(),
            next.boundingBox(),
          ]);
          expect(bar!.width).toBe(page.viewportSize()!.width);
          expect(bar!.y + bar!.height).toBeCloseTo(page.viewportSize()!.height, 0);
          expect(left!.x).toBe(bar!.x);
          expect(left!.width).toBeCloseTo(bar!.width / 2, 0);
          expect(right!.x).toBeCloseTo(bar!.x + bar!.width / 2, 0);
          expect(right!.width).toBeCloseTo(bar!.width / 2, 0);
          expect(left!.height).toBeGreaterThanOrEqual(44);
          await page.touchscreen.tap(bar!.x + bar!.width - 2, right!.y + 2);
          await read(ids[21]);
          await page.touchscreen.tap(bar!.x + 2, left!.y + 2);
          await read(240);
        },
      }[mode];
      await checkPager();
      for (const id of ids.slice(21)) await turn('next', id);
      await page.reload();
      await read(ids[29]);
      await next.click();
      await expect(
        page.getByRole('navigation', { name: '报道换篇' }).getByRole('alert'),
      ).toContainText('重试');
      await read(ids[29]);
      await turn('next', 47);
      await turn('next', 186);
      await expect(next).toBeDisabled();
      await turn('previous', 47);
      const checkHeading = {
        keyboard: () => expect(page.getByRole('heading', { name: '报道 47' })).toBeFocused(),
        touch: () => expect(page.getByRole('heading', { name: '报道 47' })).toBeVisible(),
      }[mode];
      await checkHeading();
      expect(nextQueries).toHaveLength(2);
      const expectedFilters = {
        keyboard: { q: '能源', source: 'wallstreetcn', order: 'discovered_asc' },
        touch: { importance: '3' },
      }[mode];
      for (const params of nextQueries) {
        expect(params.get('cursor')).toBe('cursor-at-entry');
        for (const [name, value] of Object.entries(expectedFilters))
          expect(params.get(name)).toBe(value);
      }
      await page.goBack();
      await expect(page).toHaveURL(source);
      const checkSource = {
        keyboard: () => expect(page.getByRole('main', { name: '搜索结果' })).toBeVisible(),
        touch: () => expect(important).toHaveAttribute('aria-selected', 'true'),
      }[mode];
      await checkSource();
      await expect(row.getByText('刚读到这里')).toHaveCount(0);
      await expect(row).toBeFocused();
      await expect.poll(top).toBeCloseTo(before, 0);
      await page.getByRole('main').getByRole('link').last().scrollIntoViewIfNeeded();
      await expect(
        page.getByRole('link', { name: /^报道 47\b/ }).getByText('刚读到这里'),
      ).toBeVisible();
      await expect(page.getByText('刚读到这里')).toHaveCount(1);
      await expect(page.getByText('刚读到这里')).toHaveCSS(
        'color',
        await paletteColor(page, 'light', 'primary'),
      );
      await page.goForward();
      await read(47);
      await turn('previous', ids[29]);
    });

    test('两个栏目各自恢复分页和位置，从重要详情返回仍能接着读', async ({ page }) => {
      await feed(page, false);
      await page.clock.install({ time: new Date('2026-11-21T12:00:00+08:00') });
      await page.goto('./');
      const all = page.getByRole('tab', { name: '全部', exact: true });
      const important = page.getByRole('tab', { name: '重要', exact: true });
      const rows = page.getByRole('main').getByRole('link');
      await expect(all).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByRole('heading', { name: '今天' })).toHaveCount(1);
      await expect(page.getByRole('heading', { name: '昨天' })).toHaveCount(1);
      await expect(rows.first()).toContainText('来源摘要 1');
      await expect(rows.nth(1)).not.toContainText('来源摘要');
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows).toHaveCount(60);
      const allRow = page.getByRole('link', { name: /^报道 41\b/ });
      const top = (row: typeof allRow) => row.evaluate((el) => el.getBoundingClientRect().top);
      await allRow.scrollIntoViewIfNeeded();
      const allTop = await top(allRow);
      // Switching must be possible from page two without first scrolling to the top.
      await expect(important).toBeInViewport();
      await activate(important);
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect(rows.first()).toContainText('报道 16');
      await expect(page.getByRole('heading', { name: '今天' })).toHaveCount(0);
      await expect(page.getByText('刚读到这里')).toHaveCount(0);
      await rows.last().scrollIntoViewIfNeeded();
      await expect(rows).toHaveCount(40);
      const importantRow = page.getByRole('link', { name: /^报道 49\b/ });
      await importantRow.scrollIntoViewIfNeeded();
      const importantTop = await top(importantRow);
      await activate(importantRow);
      await expect(page.getByText(report(49).content)).toBeVisible();
      // Reloading the detail discards both in-memory feeds.
      await page.reload();
      await expect(page.getByText(report(49).content)).toBeVisible();
      await page.goBack();
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect(importantRow).toBeFocused();
      await expect.poll(() => top(importantRow)).toBeCloseTo(importantTop, 0);
      const restoreAll = {
        keyboard: async () => {
          await page.route(
            '**/api/v1/news?cursor=second',
            (route) => route.fulfill({ status: 503, json: { error: '恢复第二页失败' } }),
            { times: 1 },
          );
          await activate(all);
          await expect(page.getByRole('alert')).toContainText('恢复第二页失败');
          await page.getByRole('button', { name: '重试' }).press('Enter');
        },
        touch: () => all.tap(),
      }[mode];
      await restoreAll();
      await expect(rows).toHaveCount(60);
      await expect.poll(() => top(allRow)).toBeCloseTo(allTop, 0);
      await expect(page.getByText('刚读到这里')).toHaveCount(0);
      await activate(allRow);
      await expect(page.getByText(report(41).content)).toBeVisible();
      await page.goBack();
      await expect(allRow.getByText('刚读到这里')).toBeVisible();
      await activate(important);
      await expect(rows).toHaveCount(40);
      await expect(importantRow.getByText('刚读到这里')).toBeVisible();
      await expect.poll(() => top(importantRow)).toBeCloseTo(importantTop, 0);
    });

    test('第二页失败后重试，详情刷新返回到原报道', async ({ page }) => {
      const requests = await feed(page);
      await page.goto('./');
      const rows = page.getByRole('link', { name: /报道 \d+/ });
      await expect(rows).toHaveCount(30);
      await expect(page).toHaveURL(/\/finevent\/news$/);
      await expect(page.getByText(/^\d+\s*篇$/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: '阅读外观' })).toBeHidden();
      const checkInitialLoad = {
        keyboard: async () => {
          await page.getByRole('button', { name: '刷新报道' }).press('Enter');
          await expect.poll(requests).toBe(2);
        },
        touch: () => expect.poll(requests).toBe(1),
      }[mode];
      await checkInitialLoad();
      await rows.last().scrollIntoViewIfNeeded();
      await expect(page.getByRole('alert')).toContainText('续载失败');
      await page.getByRole('button', { name: '重试' }).click();
      await expect(rows).toHaveCount(60);
      await expect(page.getByText(/^\d+\s*篇$/)).toHaveCount(0);
      const selected = page.getByRole('link', { name: /报道 41\b/ });
      await expect(selected).toHaveAttribute('href', '/finevent/news/41');
      await selected.scrollIntoViewIfNeeded();
      const top = await selected.evaluate((el) => el.getBoundingClientRect().top);
      await activate(selected);
      const title = page.getByRole('heading', { name: '报道 41' });
      await expect(page.getByText(report(41).content)).toBeVisible();
      await expect(page).toHaveURL(/\/finevent\/news\/41$/);
      const checkHeading = {
        keyboard: () => expect(title).toBeFocused(),
        touch: () => expect(title).not.toBeFocused(),
      }[mode];
      await checkHeading();
      await page.goBack();
      await expect(page).toHaveURL(/\/finevent\/news$/);
      await expect(selected).toBeFocused();
      await expect
        .poll(() => selected.evaluate((el) => el.getBoundingClientRect().top))
        .toBeCloseTo(top, 0);
      await selected.press('Enter');
      await page.reload();
      await expect(page.getByRole('heading', { name: '报道 41' })).toBeVisible();
      await controls.back(page, '返回报道列表');
      await expect(selected).toBeFocused();
      await expect
        .poll(() => selected.evaluate((el) => el.getBoundingClientRect().top))
        .toBeCloseTo(top, 0);
    });

    test('从栏目打开搜索，结果先返回已提交的搜索页，再返回原栏目', async ({ page }) => {
      await feed(page, false);
      await page.goto('./news');
      const list = page.getByRole('main', { name: '报道列表' });
      const important = list.getByRole('tab', { name: '重要' });
      await important.click();
      await expect(list.getByRole('link').first()).toContainText('报道 16');
      const entry = page.getByRole('button', { name: '搜索报道标题或正文' });
      const placeholder = { keyboard: '按 / 搜索报道', touch: '搜索报道标题或正文' }[mode];
      const listInput = page.getByPlaceholder(placeholder);
      const inputTop = (await listInput.boundingBox())!.y;
      const placeholderColor = await listInput.evaluate(
        (el) => getComputedStyle(el, '::placeholder').color,
      );
      await expect(entry).not.toBeFocused();
      const enterSearch = {
        keyboard: async () => {
          await entry.focus();
          await expect(page).toHaveURL(/\/news$/);
          await entry.press('Enter');
        },
        touch: () => entry.tap(),
      }[mode];
      await enterSearch();
      await expect(page).toHaveURL(/\/news\/search$/);
      const form = page.getByRole('search');
      const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
      await expect(field).toBeFocused();
      await expect(field).toHaveAttribute('placeholder', placeholder);
      expect((await field.boundingBox())!.y).toBeCloseTo(inputTop, 0);
      expect(await field.evaluate((el) => getComputedStyle(el, '::placeholder').color)).toBe(
        placeholderColor,
      );
      await field.pressSequentially('a'.repeat(101));
      await expect(field).toHaveValue('a'.repeat(100));
      await expect(page.getByText(/100\s*\/\s*100/)).toHaveCount(0);
      await field.fill('');
      await page.keyboard.insertText('旧词');
      const clear = page.getByRole('button', { name: '清空关键词' });
      await activate(clear);
      await expect(field).toBeFocused();
      await expect(field).toHaveValue('');
      await page.keyboard.insertText(' 利率 ');
      const response = page.waitForResponse(
        (r) => new URL(r.url()).searchParams.get('q') === '利率',
      );
      await field.press('Enter');
      expect(new URL((await response).url()).searchParams.get('importance')).toBe('0');
      const results = page.getByRole('main', { name: '搜索结果' });
      await expect(results.getByRole('link').first()).toContainText('报道 1');
      const resultField = page.getByPlaceholder(placeholder);
      await expect(resultField).toHaveValue('利率');
      expect((await resultField.boundingBox())!.y).toBeCloseTo(inputTop, 0);
      await page.goBack();
      await expect(field).toHaveValue('利率');
      const checkRestoredField = {
        keyboard: () => expect(field).toBeVisible(),
        touch: () => expect(field).not.toBeFocused(),
      }[mode];
      await checkRestoredField();
      await page.goBack();
      await expect(page).toHaveURL(/\/news$/);
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect(entry).toBeFocused();
      await entry.click();
      await expect(field).toBeFocused();
      await expect(field).toHaveValue('');
      await expect(
        page
          .getByRole('list', { name: '最近搜索' })
          .getByRole('button', { name: '利率', exact: true }),
      ).toBeVisible();
      const back = form.getByRole('button', { name: '返回报道列表' });
      const exitSearch = {
        keyboard: async () => {
          await expect(back).toHaveCount(0);
          await field.press('Escape');
          await expect(page.getByRole('list', { name: '最近搜索' })).toBeHidden();
          await field.press('Escape');
        },
        touch: () => back.tap(),
      }[mode];
      await exitSearch();
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect(entry).toBeFocused();
    });

    test('从重要第二页搜索全部，读完详情再修改搜索并回到原栏目', async ({ page }) => {
      await feed(page, false);
      await page.route('**/api/v1/news/meta', (route) =>
        route.fulfill({
          json: {
            sources: ['wallstreetcn'],
            categories: [],
            industries: [],
          },
        }),
      );
      await page.goto('./news');
      const top = (row: ReturnType<typeof page.getByRole>) =>
        row.evaluate((el) => el.getBoundingClientRect().top);
      const rows = page.getByRole('main').getByRole('link');
      const important = page.getByRole('tab', { name: '重要', exact: true });
      await activate(important);
      await expect(rows.first()).toContainText('报道 16');
      await rows.last().scrollIntoViewIfNeeded();
      const sourceRow = page.getByRole('link', { name: /^报道 49\b/ });
      await sourceRow.scrollIntoViewIfNeeded();
      const sourceTop = await top(sourceRow);
      const search = page.getByRole(
        'button',
        { keyboard: { name: '搜索报道标题或正文' }, touch: { name: '搜索报道', exact: true } }[
          mode
        ],
      );
      const openSearch = { keyboard: () => page.keyboard.press('/'), touch: () => search.tap() }[
        mode
      ];
      await openSearch();
      const keyword = page.getByRole('textbox', { name: '搜索报道标题或正文' });
      await expect(keyword).toBeFocused();
      await keyword.fill('报道');
      await activate(page.getByRole('button', { name: '高级筛选' }));
      const source = page.getByRole('button', { name: /^来源，/ });
      await expect(source).toBeVisible();
      const layout = await page.locator('#reader-filters').evaluate((grid) => {
        const rows = new Map<number, string[]>();
        for (const field of grid.children) {
          const label =
            field.getAttribute('aria-label')?.split('，')[0] ??
            field.querySelector('input')?.getAttribute('aria-label');
          const top = field.getBoundingClientRect().top;
          rows.set(top, [...(rows.get(top) ?? []), label ?? '']);
        }
        return [...rows.values()];
      });
      expect(layout).toEqual(
        mobile
          ? [['类别', '提及行业'], ['规则重要性', '来源'], ['首次记录日期范围'], ['排序']]
          : [
              ['类别', '提及行业', '规则重要性'],
              ['来源', '首次记录日期范围', '排序'],
            ],
      );
      await activate(source);
      const option = page.getByRole('button', { name: '华尔街见闻快讯', exact: true });
      const chooseSource = {
        keyboard: async () => {
          await expect(option).toBeVisible();
          await page.keyboard.press('ArrowDown');
          await page.keyboard.press('ArrowDown');
          await expect(option).toBeFocused();
          await page.keyboard.press('Enter');
        },
        touch: () => option.tap(),
      }[mode];
      await chooseSource();
      await expect(source).toHaveAccessibleName('来源，华尔街见闻快讯');
      const dates = page.getByRole('textbox', { name: '首次记录日期范围' });
      await dates.fill('2026-11-19 至 2026-11-21');
      const response = page.waitForResponse(
        (r) => new URL(r.url()).searchParams.get('q') === '报道',
      );
      await keyword.press('Enter');
      const params = new URL((await response).url()).searchParams;
      expect(params.get('importance')).toBe('0');
      expect(params.get('source')).toBe('wallstreetcn');
      expect(params.get('since')).toBe(String(Date.parse('2026-11-19T00:00:00+08:00') / 1000));
      expect(params.get('until')).toBe(String(Date.parse('2026-11-22T00:00:00+08:00') / 1000));
      const resultsUrl = page.url();
      await expect(rows.first()).toContainText('报道 1');
      await rows.last().scrollIntoViewIfNeeded();
      const resultRow = page.getByRole('link', { name: /^报道 41\b/ });
      await resultRow.scrollIntoViewIfNeeded();
      const resultTop = await top(resultRow);
      await activate(resultRow);
      await page.reload();
      await expect(page.getByText(report(41).content)).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(resultsUrl);
      await expect(resultRow).toBeFocused();
      await expect.poll(() => top(resultRow)).toBeCloseTo(resultTop, 0);
      const edit = page.getByRole('button', { name: '修改搜索，当前关键词：报道', exact: true });
      await expect(edit).toBeInViewport();
      const resultEntry = await historyEntry(page);
      await activate(edit);
      await expect(keyword).toBeFocused();
      expect(await historyEntry(page)).toEqual({
        ...resultEntry,
        position: resultEntry.position - 1,
      });
      await expect(keyword).toHaveValue('报道');
      await expect(source).toHaveAccessibleName('来源，华尔街见闻快讯');
      await expect(dates).toHaveValue('2026-11-19 至 2026-11-21');
      await expect(
        page
          .getByRole('list', { name: '最近搜索' })
          .getByRole('button', { name: '报道', exact: true }),
      ).toBeVisible();
      const exitSearch = {
        keyboard: async () => {
          await keyword.press('Escape');
          await expect(page.getByRole('list', { name: '最近搜索' })).toBeHidden();
          await keyword.press('Escape');
        },
        touch: async () => {
          await page.getByRole('button', { name: '返回报道列表' }).tap();
        },
      }[mode];
      await exitSearch();
      await expect(important).toHaveAttribute('aria-selected', 'true');
      await expect.poll(() => top(sourceRow)).toBeCloseTo(sourceTop, 0);
      await expect(search).toBeFocused();
      expect(await historyEntry(page)).toEqual({
        ...resultEntry,
        position: resultEntry.position - 2,
      });
      await page.goForward();
      await expect(keyword).toHaveValue('报道');
      await expect(dates).toHaveValue('2026-11-19 至 2026-11-21');
      await page.goForward();
      await expect(page).toHaveURL(resultsUrl);
      await expect.poll(() => top(resultRow)).toBeCloseTo(resultTop, 0);
    });
  });
}

test('栏目标签支持方向键切换，Tab 可离开栏目继续操作', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news');
  const tabs = page.getByRole('tablist', { name: '报道栏目' });
  const all = tabs.getByRole('tab', { name: '全部' });
  const important = tabs.getByRole('tab', { name: '重要' });
  await all.press('ArrowRight');
  await expect(important).toBeFocused();
  await expect(
    page.getByRole('tabpanel', { name: '重要' }).getByRole('link').first(),
  ).toContainText('报道 16');
  await important.press('ArrowLeft');
  await expect(all).toBeFocused();
  await expect(
    page.getByRole('tabpanel', { name: '全部' }).getByRole('link').first(),
  ).toContainText('报道 1');
  await all.press('Tab');
  await expect(tabs.getByRole('tab').and(page.locator(':focus'))).toHaveCount(0);
});

test('长文换篇从篇首开始，等待跨页续载时可以直接返回', async ({ page }) => {
  await feed(page, false);
  const waiting = Promise.withResolvers<void>();
  await page.route('**/api/v1/news?cursor=second', async (route) => {
    await waiting.promise;
    await route.fulfill({ json: { items: [report(31)], next: '' } });
  });
  await page.route('**/api/v1/news/29', (route) =>
    route.fulfill({
      json: { item: { ...report(29), content: '很长的报道正文。\n'.repeat(120) } },
    }),
  );
  await page.goto('./news');
  const origin = page.getByRole('link', { name: /^报道 24\b/ });
  await origin.press('Enter');
  const next = page.getByRole('button', { name: '下一篇' });
  for (let i = 25; i <= 29; i++) {
    await expect(next).toBeEnabled();
    await next.press('Enter');
    await expect(page.getByRole('heading', { name: '报道 ' + i, exact: true })).toBeFocused();
  }
  const heading = page.getByRole('heading', { name: '报道 29' });
  await expect(next).toBeEnabled();
  const pagerBox = (await next.boundingBox())!;
  const articleBox = (await page.locator('.report-page').boundingBox())!;
  expect(pagerBox.x + pagerBox.width).toBeCloseTo(articleBox.x + articleBox.width, 0);
  expect(pagerBox.y).toBeGreaterThan(page.viewportSize()!.height * 0.8);
  await heading.press('End');
  await expect(heading).not.toBeInViewport();
  await expect(next).toBeInViewport();
  expect((await next.boundingBox())!.y).toBeCloseTo(pagerBox.y, 0);
  await next.press('Enter');
  await expect(page.getByRole('heading', { name: '报道 30' })).toBeInViewport();
  await expect(next).toBeEnabled();
  const request = page.waitForRequest('**/api/v1/news?cursor=second');
  await next.press('Enter');
  await request;
  await page.goBack();
  await expect(origin).toBeFocused();
  const response = page.waitForResponse('**/api/v1/news?cursor=second');
  waiting.resolve();
  await response;
  await expect(page).toHaveURL(/\/news$/);
  await expect(origin).toBeFocused();
});

test('恢复栏目时，新到的报道把原条目挤到下一页仍可续读', async ({ page }) => {
  await feed(page, false);
  let latest = 60;
  await page.route(/\/api\/v1\/news\?(?:cursor=\d+)?$/, (route) => {
    const query = new URL(route.request().url()).searchParams;
    const start = Number(query.get('cursor') ?? latest);
    const items = Array.from({ length: Math.min(start, 30) }, (_, i) => ({
      ...report(start - i),
      first_seen: 1795000000,
    }));
    return route.fulfill({
      json: { items, total: latest, next: start > 30 ? String(start - 30) : '' },
    });
  });
  await page.goto('./');
  const row = page.getByRole('link', { name: /^报道 44\b/ });
  await row.evaluate((el) => el.scrollIntoView({ block: 'start' }));
  const top = () => row.evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  await page.getByRole('tab', { name: '重要', exact: true }).click();
  await expect(page.getByRole('link', { name: /^报道 16\b/ })).toBeVisible();
  latest = 85;
  await page.reload();
  await page.getByRole('tab', { name: '全部', exact: true }).click();
  await expect.poll(top).toBeCloseTo(before, 0);
});

test('快速切回全部时，迟到的重要栏目响应只更新自己的列表', async ({ page }) => {
  await feed(page, false);
  const waiting = Promise.withResolvers<void>();
  await page.route('**/api/v1/news?importance=3', async (route) => {
    await waiting.promise;
    await route.fulfill({ json: { items: [], next: '', total: 0 } });
  });
  await page.goto('./');
  const first = page.getByRole('link', { name: /^报道 1\b/ });
  await expect(first).toBeVisible();
  await page.getByRole('tab', { name: '重要', exact: true }).click();
  await expect(first).toHaveCount(0);
  await page.getByRole('tab', { name: '全部', exact: true }).click();
  const done = page.waitForResponse('**/api/v1/news?importance=3');
  waiting.resolve();
  await done;
  await expect(first).toBeVisible();
  await page.getByRole('tab', { name: '重要', exact: true }).click();
  await expect(page.getByText('暂无报道')).toBeVisible();
});

test('日夜模式下普通及刚读过的报道均能读清分类、来源和时间', async ({ page }) => {
  await feed(page, false);
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto('./news');
    const first = page.getByRole('link', { name: /^报道 1\b/ });
    await first.click();
    await expect(page.getByRole('heading', { name: '报道 1', exact: true })).toBeVisible();
    await page.goBack();
    await expect(first).toContainText('刚读到这里');
    const metadata = page.locator(
      '[data-report-id="1"] .report-metadata, [data-report-id="2"] .report-metadata',
    );
    await expect(metadata).toHaveCount(2);
    for (const row of await metadata.all()) {
      expect(await row.evaluate(textContrast), theme).toBeGreaterThanOrEqual(4.5);
    }
  }
});

// A live theme switch animates the popup surface before reaching its new color.
async function expectReadable(text: Locator) {
  await expect.poll(() => text.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5);
}
function textContrast(row: Element) {
  // Paint ancestor backgrounds in order to include the translucent last-read highlight.
  const ctx = document.createElement('canvas').getContext('2d')!;
  const backgrounds: string[] = [];
  for (let el: Element | null = row; el; el = el.parentElement) {
    backgrounds.unshift(getComputedStyle(el).backgroundColor);
  }
  function paint(color: string) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  }
  function luminance() {
    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data, (byte) => {
      const v = byte / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  paint('white');
  backgrounds.forEach(paint);
  const background = luminance();
  paint(getComputedStyle(row).color);
  const text = luminance();
  return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
}

test('正式策略下使用同源字体，颜色跟随系统并尊重已保存的外观', async ({ page }) => {
  await feed(page);
  await page.addInitScript(() => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => (document.documentElement.dataset.cspError = event.violatedDirective),
    );
  });
  const response = await page.goto('./');
  expect(response?.headers()['content-security-policy']).toContain("style-src 'self'");
  await expect(page.getByRole('link', { name: /报道 1\b/ })).toBeVisible();
  const light = await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
  const activeTab = page.getByRole('tab', { selected: true });
  const dayPrimary = await paletteColor(page, 'light', 'primary');
  const nightPrimary = await paletteColor(page, 'dark', 'primary');
  const headerSearch = page
    .getByRole('banner')
    .locator('.report-search-field .var-field-decorator__controller');
  await expect(headerSearch).toHaveCSS(
    'background-color',
    await paletteColor(page, 'light', 'surface-container-lowest'),
  );
  await expect(headerSearch).toHaveCSS('border-top-width', '0px');
  await expect(activeTab).toHaveCSS('color', dayPrimary);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).not.toHaveCSS('background-color', light);
  const navSurface = await paletteColor(page, 'dark', 'surface-container-high');
  await expect(page.locator('.desktop-header')).toHaveCSS('background-color', navSurface);
  await expect(page.locator('.desktop-topbar')).toHaveCSS('background-color', navSurface);
  await expect(headerSearch).toHaveCSS(
    'background-color',
    await paletteColor(page, 'dark', 'surface-container-highest'),
  );
  await expect(activeTab).toHaveCSS('color', nightPrimary);
  for (const family of ['varlet-icons', 'finevent-icons']) {
    expect(
      await page.evaluate(
        async (name) =>
          (await document.fonts.load('16px ' + name)).some((font) => font.status === 'loaded'),
        family,
      ),
    ).toBe(true);
  }
  await expect(page.locator('html')).not.toHaveAttribute('data-csp-error', /.+/);
  await page.evaluate(() => localStorage.setItem('finevent.appearance', 'light'));
  await page.reload();
  await expect(page.getByRole('link', { name: /报道 1\b/ })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', light);
  await expect(activeTab).toHaveCSS('color', dayPrimary);
  await page.getByRole('button', { name: '搜索报道标题或正文' }).click();
  await expect(headerSearch).toHaveCSS(
    'background-color',
    await paletteColor(page, 'light', 'surface-container-lowest'),
  );
  const filter = page.getByRole('button', { name: '高级筛选' });
  const overlay = filter.locator('.var-hover-overlay');
  await filter.hover();
  const hoverOpacity = await overlay.evaluate((el) =>
    getComputedStyle(el).getPropertyValue('--hover-overlay-opacity').trim(),
  );
  await expect(overlay).toHaveCSS('opacity', String(Number(hoverOpacity)));
  await filter.click();
  await page.getByRole('textbox', { name: '首次记录日期范围' }).focus();
  await page.mouse.move(0, 0);
  await expect(overlay).toHaveCSS('opacity', String(Number(hoverOpacity)));
  await expect(filter).toHaveCSS('border-top-width', '0px');
  await page.getByRole('textbox', { name: '首次记录日期范围' }).fill('2026-11-10 至 2026-11-12');
  await filter.click();
  await page.mouse.move(0, 0);
  await expect(filter).toHaveAttribute('aria-expanded', 'false');
  await expect(filter).toBeFocused();
  await expect(overlay).toHaveCSS('opacity', '0');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(filter).toBeFocused();
  await expect(overlay).not.toHaveCSS('opacity', '0');
  await filter.press('Enter');
  await expect(filter).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('html')).not.toHaveAttribute('data-csp-error', /.+/);
});

test('冷启动列表和直接打开、刷新详情均保留地址和初始焦点', async ({ page }) => {
  await feed(page);
  await page.goto('./index.html');
  await expect(page).toHaveURL(/\/finevent\/news$/);
  await expect(page.getByRole('link', { name: /报道 1\b/ })).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.locator(
      'a[href]:focus-visible, button:focus-visible, input:focus-visible, [role="tab"]:focus-visible',
    ),
  ).toBeVisible();
  await page.goto('about:blank');
  const direct = await page.goto('./news/41');
  expect(direct?.status()).toBe(200);
  expect(direct?.headers()['content-security-policy']).toContain("style-src 'self'");
  await expect(page.getByText(report(41).content)).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
  await page.keyboard.press('j');
  await expect(page).toHaveURL(/\/news\/41$/);
  await page.reload();
  await expect(page.getByText(report(41).content)).toBeVisible();
  await expect(page).toHaveURL(/\/finevent\/news\/41$/);
  await page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name: '报道' })
    .click();
  await expect(page).toHaveURL(/\/finevent\/news$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('预览的页面回退保留缺失资源和 API 的错误响应', async ({ request }) => {
  for (const path of [
    'assets/missing.js',
    'api/v1/missing',
    'news/search/missing',
    'news/results-extra',
    'calendar/events/missing/nested',
    'settings/appearance/nested',
    'settings/news-notifications/nested',
    'settings/reminder-history-extra',
    'settings/missing',
  ]) {
    const response = await request.get(path, { headers: { Accept: 'text/html' } });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain('id="app"');
  }
  const event = await request.get('calendar/events/0123456789abcdef0123456789abcdef');
  expect(event.status()).toBe(200);
  expect(await event.text()).toContain('id="app"');
  const calendar = await request.get('calendar');
  expect(calendar.status()).toBe(200);
  expect(calendar.headers()['content-security-policy']).toContain("style-src 'self'");
  expect(await calendar.text()).toContain('id="app"');
  const collection = await request.delete('api/v1/calendar');
  expect(collection.status()).toBe(405);
  expect(collection.headers().allow).toBe('GET, HEAD, POST');
  const record = await request.post('api/v1/calendar/0123456789abcdef0123456789abcdef');
  expect(record.status()).toBe(405);
  expect(record.headers().allow).toBe('GET, HEAD, PUT, DELETE');
  const snapshot = await request.put('api/v1/calendar-snapshots/file-1');
  expect(snapshot.status()).toBe(405);
  expect(snapshot.headers().allow).toBe('GET, HEAD');
  const draftURL = 'api/v1/fund-drafts/' + 'ab'.repeat(32);
  for (const [path, allowed] of [
    ['api/v1/fund-drafts', 'GET, HEAD, POST'],
    [draftURL, 'GET, HEAD'],
    [draftURL + '/confirm', 'POST'],
  ]) {
    const response = await request.put(path);
    expect(response.status()).toBe(405);
    expect(response.headers().allow).toBe(allowed);
  }
});

test('搜索直达、日期校验、空结果与重试保留条件', async ({ page }) => {
  await feed(page, false);
  await page.route('**/api/v1/news/meta', (route) =>
    route.fulfill({ json: { categories: [], industries: [], sources: [] } }),
  );
  await page.route(/\/api\/v1\/news\?.*q=absent/, (route) =>
    route.fulfill({ json: { items: [], next: '' } }),
  );
  await page.goto('./news/results?q=absent&from=2026-11-20');
  const dates = page.getByRole('textbox', { name: '首次记录日期范围' });
  const keyword = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(dates).toBeFocused();
  await expect(dates).toHaveValue('2026-11-20');
  await dates.fill('2026-11-20 至 2026-11-19');
  await keyword.press('Enter');
  await expect(dates).toBeFocused();
  await expect(dates).toHaveValue('2026-11-20 至 2026-11-19');
  await expect(dates).toHaveAccessibleDescription(/不早于开始日期/);
  await expect(page.getByRole('alert')).toContainText('不早于开始日期');
  await page.getByRole('button', { name: '清除筛选' }).click();
  await expect(page.getByRole('textbox', { name: '搜索报道标题或正文' })).toHaveValue('absent');
  await page.route(
    /\/api\/v1\/news\?.*q=absent/,
    (route) => route.fulfill({ status: 503, json: { error: '读取失败' } }),
    { times: 1 },
  );
  await keyword.press('Enter');
  await expect(page.getByRole('alert')).toContainText('读取失败');
  await page.getByRole('button', { name: '重试' }).click();
  await expect(page.getByText('没有匹配的报道')).toBeVisible();
  const response = await page.reload();
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/news\/results\?q=absent$/);
  await expect(page.getByText('没有匹配的报道')).toBeVisible();
  await page.getByRole('button', { name: '修改搜索' }).click();
  await keyword.press('ArrowDown');
  const word = page.getByRole('button', { name: 'absent', exact: true });
  await expect(word).toBeFocused();
  await word.press('Delete');
  await expect(keyword).toBeFocused();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await page.reload();
  await expect(keyword).toBeFocused();
  await expect(word).toBeHidden();
});

test('重新提交后，两次后退依次恢复最新表单和栏目，前进可重开结果', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news');
  await page.getByRole('button', { name: '搜索报道标题或正文' }).click();
  const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  const filter = page.getByRole('button', { name: '高级筛选' });
  await field.fill('利率');
  await field.press('Enter');
  const edit = page.getByRole('button', { name: '修改搜索' });
  await edit.evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  });
  await expect(field).toHaveValue('利率');
  await field.fill('降准');
  await filter.click();
  await field.press('Enter');
  await expect(page.getByRole('main', { name: '搜索结果' })).toBeVisible();
  const resultUrl = page.url();
  await page.reload();
  await expect(page.getByRole('main', { name: '搜索结果' })).toBeVisible();
  await page.goBack();
  await expect(field).toHaveValue('降准');
  await expect(filter).toHaveAttribute('aria-expanded', 'true');
  await page.goBack();
  await expect(page).toHaveURL(/\/news$/);
  await page.goForward();
  await expect(field).toHaveValue('降准');
  await page.goForward();
  await expect(page).toHaveURL(resultUrl);
});

test('直接打开结果链接时原地换成带条件的搜索页，退出回到报道列表', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news/results?q=abc&importance=3');
  const results = page.getByRole('main', { name: '搜索结果' });
  await expect(results).toBeVisible();
  const directEntry = await historyEntry(page);
  await expect(results.getByRole('button', { name: '返回搜索页' })).toHaveCount(0);
  await page.getByRole('banner').getByRole('button', { name: '修改搜索，当前关键词：abc' }).click();
  const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(field).toHaveValue('abc');
  expect(await historyEntry(page)).toEqual(directEntry);
  await expect(page.getByRole('button', { name: '规则重要性，重要' })).toBeVisible();
  await field.fill('abcd');
  await field.press('Escape');
  await expect(page).toHaveURL(/\/news$/);
  expect(await historyEntry(page)).toEqual(directEntry);
});

test('只按条件搜索时，结果页保留空的关键词入口并可直接编辑原筛选', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news/results?importance=3');
  const header = page.getByRole('banner');
  await expect(header.getByPlaceholder('按 / 搜索报道')).toHaveValue('');
  await header.getByRole('button', { name: '修改搜索条件' }).press('Enter');
  const input = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue('');
  await expect(page.getByRole('button', { name: '规则重要性，重要' })).toBeVisible();
});

test('桌面斜杠打开或聚焦搜索，保留弹层、文字输入和原历史记录', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news/1');
  const header = page.getByRole('banner');
  await expect(header.getByPlaceholder('按 / 搜索报道')).toBeVisible();
  const record = page.getByRole('link', { name: '查看详情' });
  await record.click();
  const dialog = page.getByRole('dialog', { name: '收录记录' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('/');
  await expect(dialog).toBeVisible();
  await page.goBack();
  await expect(record).toBeFocused();
  await page.keyboard.press('/');
  const keyword = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(keyword).toBeFocused();
  const searchEntry = await historyEntry(page);
  await keyword.fill('降准');
  const filters = page.getByRole('button', { name: '高级筛选' });
  await filters.press('Enter');
  await filters.press('/');
  await expect(keyword).toBeFocused();
  await expect(keyword).toHaveValue('降准');
  expect(await historyEntry(page)).toEqual(searchEntry);
  await keyword.press('/');
  await expect(keyword).toHaveValue('降准/');
  await keyword.press('Enter');
  await expect(page.getByRole('main', { name: '搜索结果' })).toBeVisible();
  await page.keyboard.press('/');
  await expect(keyword).toBeFocused();
  await expect(keyword).toHaveValue('降准/');
  expect(await historyEntry(page)).toEqual({ ...searchEntry, length: searchEntry.length + 1 });
  await page.goBack();
  await expect(page).toHaveURL(/\/news\/1$/);
});

test('桌面可从历史词行末直接删除，保留搜索输入和其他记录', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news');
  await page.evaluate(() =>
    localStorage.setItem('finevent.recent-searches', JSON.stringify(['降准观察', '降准公告'])),
  );
  await page.getByRole('button', { name: '搜索报道标题或正文' }).click();
  const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  const history = page.getByRole('list', { name: '最近搜索' });
  await field.fill('降准');
  await field.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(history.getByRole('button', { name: '降准公告', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  const row = history.getByRole('listitem').filter({
    has: page.getByRole('button', { name: '降准观察', exact: true }),
  });
  const remove = row.getByRole('button', { name: '删除关键词「降准观察」' });
  await expect(remove).toBeFocused();
  await remove.click();
  await expect(page).toHaveURL(/\/news\/search$/);
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('降准');
  await expect(history.getByRole('button', { name: '降准观察', exact: true })).toBeHidden();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await history.getByRole('button', { name: '降准公告', exact: true }).click();
  await expect(page).toHaveURL(/news\/results\?q=/);
  expect(new URL(page.url()).searchParams.get('q')).toBe('降准公告');
});

test('桌面按钮刷新过程中仅在按钮上反馈，列表顶端不显示下拉控件', async ({ page }) => {
  await feed(page, false);
  await page.goto('./news');
  const button = page.getByRole('button', { name: '刷新报道' });
  await expect(button).toBeEnabled();
  const response = Promise.withResolvers<void>();
  await page.route(
    /\/api\/v1\/news(?:\?.*)?$/,
    async (r) => {
      await response.promise;
      await r.fallback();
    },
    { times: 1 },
  );
  const indicatorVisible = page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const start = performance.now();
        function check() {
          const control = document.querySelector('.var-pull-refresh__control');
          if (
            control &&
            control.getBoundingClientRect().bottom >
              control.parentElement!.getBoundingClientRect().top + 1
          )
            resolve(true);
          else if (performance.now() - start > 1600) resolve(false);
          else requestAnimationFrame(check);
        }
        check();
      }),
  );
  await button.click();
  try {
    await expect(button).toBeDisabled();
  } finally {
    response.resolve();
  }
  await expect(button).toBeEnabled();
  expect(await indicatorVisible).toBe(false);
});

test('桌面列表在滚动区右下角刷新，主导航跨列表、搜索和详情保持可用', async ({ page }) => {
  const requests = await feed(page, false);
  await page.goto('./news');
  const nav = page.getByRole('navigation', { name: '主导航' });
  const header = page.getByRole('banner');
  const search = header.getByRole('button', { name: '搜索报道标题或正文' });
  const list = page.getByRole('main', { name: '报道列表' });
  const refresh = list.getByRole('button', { name: '刷新报道' });
  await expect(refresh).toBeEnabled();
  const box = (await refresh.boundingBox())!;
  expect(box.y).toBeGreaterThan(page.viewportSize()!.height * 0.8);
  const row = list.getByRole('link').nth(17);
  const brand = header.getByRole('link', { name: /返回报道/ });
  const category = nav.getByRole('link', { name: '报道' });
  for (const width of [850, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(row).toHaveCSS('width', Math.min(880, width - 48) + 'px');
    const [mark, link, field, content] = await Promise.all([
      brand.boundingBox(),
      category.boundingBox(),
      search.boundingBox(),
      row.boundingBox(),
    ]);
    expect(mark!.x).toBeCloseTo(content!.x, 0);
    expect(link!.x).toBeGreaterThan(mark!.x + mark!.width);
    expect(field!.x).toBeGreaterThan(link!.x + link!.width);
    expect(field!.y).toBeLessThan(mark!.y + mark!.height);
  }
  const alignedBox = (await refresh.boundingBox())!;
  await row.scrollIntoViewIfNeeded();
  const column = (await row.boundingBox())!;
  expect(alignedBox.x + alignedBox.width).toBeCloseTo(column.x + column.width, 0);
  expect((await refresh.boundingBox())!.y).toBeCloseTo(alignedBox.y, 0);
  await refresh.click();
  await expect.poll(requests).toBe(2);
  await row.scrollIntoViewIfNeeded();
  const offset = await list.evaluate((el) => el.scrollTop);
  await search.press('Enter');
  const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(field).toBeFocused();
  await expect(header.getByRole('textbox', { name: '搜索报道标题或正文' })).toBeFocused();
  await expect(category).not.toHaveAttribute('aria-current');
  await field.fill('报道');
  await field.press('Enter');
  await expect(page.getByRole('main', { name: '搜索结果' })).toBeVisible();
  await header.getByRole('button', { name: /修改搜索/ }).click();
  await expect(field).toHaveValue('报道');
  await page.goBack();
  await expect(list).toBeVisible();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(offset, 0);
  await row.click();
  await expect(nav.getByRole('link', { name: '报道' })).toHaveAttribute('aria-current', 'location');
  await expect(page.getByRole('button', { name: '返回报道列表' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '下一篇' })).toHaveText('');
});

test('从设置打开桌面搜索后立即退出可以继续使用目录', async ({ page }) => {
  await feed(page, false);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('./settings');
  const entry = page.getByRole('link', { name: '阅读与外观' });
  await expect(entry).toBeVisible();
  await page.keyboard.press('/');
  const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
  await expect(field).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(entry).toBeVisible();
  await entry.press('Enter');
  await expect(page.getByRole('figure', { name: '正文预览' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('正文迟到时保留读者已移至桌面主导航的焦点', async ({ page }) => {
  await feed(page);
  const response = Promise.withResolvers<void>();
  await page.route('**/api/v1/news/1', async (route) => {
    await response.promise;
    await route.fulfill({ json: { item: report(1) } });
  });
  await page.goto('./');
  const row = page.getByRole('link', { name: /报道 1\b/ });
  await row.press('Enter');
  await expect(page.getByRole('heading', { name: report(1).title })).toBeFocused();
  const back = page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '报道' });
  await back.focus();
  response.resolve();
  await expect(page.getByText(report(1).content)).toBeVisible();
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(row).toBeFocused();
});

test('键盘重试详情后可从标题继续阅读', async ({ page }) => {
  await feed(page);
  await page.route(
    '**/api/v1/news/3',
    (route) => route.fulfill({ status: 503, json: { error: '暂时无法读取报道，请重试。' } }),
    { times: 1 },
  );
  await page.goto('./news/3');
  await expect(page.getByRole('alert')).toHaveText('暂时无法读取报道，请重试。');
  await page.getByRole('button', { name: '重试' }).press('Enter');
  await expect(page.getByText(report(3).content)).toBeVisible();
  await expect(page.getByRole('heading', { name: report(3).title })).toBeFocused();
});

test.describe('触摸登录', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('从详情直达时可点密码框登录并继续读同一篇', async ({ page }) => {
    await feed(page);
    await page.route('**/api/v1/session', (route) =>
      route.fulfill({ json: { authenticated: false } }),
    );
    await page.goto('./news/41');
    await page.route('**/api/v1/login', (route) => route.fulfill({ json: {} }));
    await expect(page.getByRole('button', { name: '阅读外观' })).toBeHidden();
    const password = page.getByRole('textbox', { name: '访问密码' });
    await password.tap();
    await expect(password).toBeFocused();
    await page.keyboard.type('abc');
    await expect(password).toHaveValue('abc');
    await page.getByRole('button', { name: '登录' }).tap();
    await expect(page.getByText(report(41).content)).toBeVisible();
    await expect(page).toHaveURL(/\/finevent\/news\/41$/);
  });
});

test.describe('手机报道详情顶栏', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('底栏选中指示和日历标签使用全局明暗品牌色', async ({ page }) => {
    await feed(page, false);
    await page.route('**/api/v1/calendar?**', (r) => r.fulfill({ json: { events: [] } }));
    await page.goto('./calendar');
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      const ink = await paletteColor(page, colorScheme, 'on-info-container');
      const container = await paletteColor(page, colorScheme, 'info-container');
      await expect(page.locator('.var-bottom-navigation')).toHaveCSS(
        'background-color',
        await paletteColor(
          page,
          colorScheme,
          colorScheme === 'dark' ? 'surface-container-high' : 'surface-container',
        ),
      );
      const monthPicker = page.getByRole('button', { name: /^选择月份，/ });
      await expect(monthPicker).not.toHaveCSS(
        'color',
        await paletteColor(page, colorScheme, 'primary'),
      );
      await expect(monthPicker).toHaveCSS(
        'background-color',
        await paletteColor(
          page,
          colorScheme,
          colorScheme === 'light' ? 'surface-container-high' : 'surface-container-highest',
        ),
      );
      const pill = page
        .getByRole('navigation', { name: '主导航' })
        .locator('.var-bottom-navigation-item--variant-active');
      await expect(pill).toHaveCSS('color', ink);
      await expect(pill).toHaveCSS('background-color', container);
      await expect(page.getByRole('tab', { name: '事件' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    }
  });

  test('日夜顶栏融入状态栏，从右侧搜索后可返回原文和列表', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    await page.getByRole('link', { name: /报道 1\b/ }).tap();
    const bar = page.getByRole('banner');
    const back = bar.getByRole('button', { name: '返回报道列表' });
    const search = bar.getByRole('button', { name: '搜索报道' });
    const title = bar.getByText('报道', { exact: true });
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await expect(bar).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      const background = await page
        .locator('body')
        .evaluate((el) => getComputedStyle(el).backgroundColor);
      await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', background);
    }
    const center = await title.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      const { left, right } = text.getBoundingClientRect();
      return (left + right) / 2;
    });
    expect(Math.abs(center - (await page.evaluate(() => innerWidth)) / 2)).toBeLessThan(1);
    expect(await back.evaluate((el) => el.getBoundingClientRect().right)).toBeLessThan(center);
    expect(await search.evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThan(center);

    const article = page.getByRole('heading', { name: '报道 1', exact: true });
    await search.tap();
    const keyword = page.getByRole('textbox', { name: '搜索报道标题或正文' });
    await expect(keyword).toBeFocused();
    await keyword.fill('降准');
    await page.getByRole('button', { name: '返回报道详情' }).tap();
    await expect(article).toBeVisible();
    await search.press('Enter');
    await expect(keyword).toBeFocused();
    await page.goBack();
    await expect(article).toBeVisible();
    await back.tap();
    await expect(page.getByRole('link', { name: /报道 1\b/ })).toBeInViewport();
  });
});

test.describe('手机列表手势', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  async function drag(page: Page, from: number, to: number, y = 360) {
    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: from, y }],
    });
    for (let i = 1; i <= 8; i++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: from + ((to - from) * i) / 8, y }],
      });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach();
  }

  test('日期分组完整落在阅读区内', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    const card = page.locator('.feed-day-card').first();
    const bounds = await card.evaluate((el) => {
      const group = el.getBoundingClientRect();
      const reader = el.closest('.reader-scroll')!.getBoundingClientRect();
      return { leftInset: group.left - reader.left, rightInset: reader.right - group.right };
    });
    expect(bounds.leftInset).toBeGreaterThanOrEqual(0);
    expect(bounds.rightInset).toBeGreaterThanOrEqual(0);
  });

  test('最近搜索可点选，长按只删除当前词，清空时确认', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    await page.evaluate(() =>
      localStorage.setItem('finevent.recent-searches', JSON.stringify(['降准', '利率'])),
    );
    await page.getByRole('button', { name: '搜索报道标题或正文' }).tap();
    const field = page.getByRole('textbox', { name: '搜索报道标题或正文' });
    const history = page.getByRole('list', { name: '最近搜索' });
    const word = history.getByRole('button', { name: '降准' });
    const dialog = page.getByRole('alertdialog', { name: '清空最近搜索' });
    const touch = await page.context().newCDPSession(page);
    await expect(word).toBeVisible();
    await expect(history.getByRole('button', { name: /^删除关键词/ })).toHaveCount(0);
    await page.clock.install();
    const box = (await word.boundingBox())!;
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await page.clock.fastForward(700);
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(dialog).toBeHidden();
    await expect(field).toBeFocused();
    await expect(word).toBeHidden();
    await history.getByRole('button', { name: '利率' }).tap();
    await expect(page).toHaveURL(/news\/results\?q=/);
    expect(new URL(page.url()).searchParams.get('q')).toBe('利率');
    await page.getByRole('button', { name: '修改搜索' }).tap();
    const clear = history.getByRole('button', { name: '清空最近搜索' });
    await clear.tap();
    await dialog.getByRole('button', { name: '取消' }).tap();
    await expect(field).toBeFocused();
    await clear.tap();
    await page.goBack();
    await expect(field).toBeFocused();
    await expect(history.getByRole('button', { name: '利率' })).toBeVisible();
    await clear.tap();
    await expect(dialog).toContainText('清空全部最近搜索');
    await dialog.getByRole('button', { name: '清空' }).tap();
    await expect(field).toBeFocused();
    await expect(history).toBeHidden();
  });

  test('悬浮搜索随阅读位置从停靠侧滑入和滑出，减少动态效果时直接切换', async ({ page }) => {
    await feed(page, false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto('./news');
    const list = page.getByRole('main', { name: '报道列表' });
    const search = list.getByRole('button', { name: '搜索报道', exact: true });
    const motion = list.locator('.report-search-fab-motion');
    const row = list.getByRole('link').nth(16);
    const toTop = () => list.evaluate((el) => el.scrollTo(0, 0));
    await motion.evaluate((el) => {
      el.addEventListener('transitionrun', (event) => {
        if ((event as TransitionEvent).propertyName === 'translate') {
          for (const animation of el.getAnimations()) animation.pause();
        }
      });
    });

    const slideIn = { entering: true, start: () => row.scrollIntoViewIfNeeded() };
    const slideOut = { entering: false, start: toTop };
    async function measureSlide({ entering, start }: typeof slideIn) {
      await start();
      await expect(search).toHaveCount(entering ? 1 : 0);
      await expect
        .poll(() =>
          motion.evaluate((el) => el.getAnimations().some((a) => a.playState === 'paused')),
        )
        .toBe(true);
      const path = await motion.evaluate((el, entering) => {
        const animations = el.getAnimations();
        const frame = (fraction: number) => {
          for (const animation of animations) {
            animation.currentTime =
              Number(animation.effect!.getComputedTiming().endTime) * fraction;
          }
          return el.getBoundingClientRect();
        };
        const dock = el.closest('.report-search-fab')!.getBoundingClientRect();
        const hitsDock = () =>
          !!document
            .elementFromPoint(dock.left + dock.width / 2, dock.top + dock.height / 2)
            ?.closest('.report-search-fab');
        const start = frame(0).left;
        const hitsStart = hitsDock();
        const middle = frame(0.5).left;
        const end = frame(1).left;
        for (const animation of animations) animation.finish();
        return {
          offscreen: entering ? start : end,
          middle,
          docked: entering ? end : start,
          width: dock.width,
          hitsStart,
        };
      }, entering);
      expect(path.hitsStart).toBe(false);
      return path;
    }
    async function checkRight(slide: typeof slideIn) {
      const path = await measureSlide(slide);
      expect(path.offscreen).toBeGreaterThanOrEqual(page.viewportSize()!.width);
      expect(path.middle).toBeLessThan(path.offscreen);
      expect(path.middle).toBeGreaterThan(path.docked);
    }
    async function checkLeft(slide: typeof slideIn) {
      const path = await measureSlide(slide);
      expect(path.offscreen + path.width).toBeLessThanOrEqual(0);
      expect(path.middle).toBeGreaterThan(path.offscreen);
      expect(path.middle).toBeLessThan(path.docked);
    }

    await checkRight(slideIn);
    await checkRight(slideOut);
    await checkRight(slideIn);
    const box = (await search.boundingBox())!;
    await drag(page, box.x + box.width / 2, 100, box.y + box.height / 2);
    await expect
      .poll(() => search.evaluate((el) => el.getBoundingClientRect().left))
      .toBeCloseTo(page.viewportSize()!.width - box.x - box.width, 0);
    await checkLeft(slideOut);
    await checkLeft(slideIn);
    await checkLeft(slideOut);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await row.scrollIntoViewIfNeeded();
    await expect(search).toBeInViewport({ ratio: 1 });
    await expect(motion).toHaveCSS('visibility', 'visible');
    await toTop();
    await expect(search).toHaveCount(0);
    await expect(motion).toHaveCSS('visibility', 'hidden');
    expect(await motion.evaluate((el) => el.getAnimations().length)).toBe(0);
  });

  test('深读时搜索按钮在底栏上方左右吸附，搜索返回保留停靠侧、阅读位置和焦点', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    const list = page.getByRole('main', { name: '报道列表' });
    const search = list.getByRole('button', { name: '搜索报道', exact: true });
    const entry = list.getByRole('button', { name: '搜索报道标题或正文' });
    const tabs = list.getByRole('tablist');
    const keyword = page.getByRole('textbox', { name: '搜索报道标题或正文' });
    await expect(search).toHaveCount(0);
    await entry.tap();
    await expect(keyword).toBeFocused();
    await page.goBack();
    await expect(entry).toBeFocused();
    await list.getByRole('link').nth(16).scrollIntoViewIfNeeded();
    const offset = await list.evaluate((el) => el.scrollTop);
    await expect(search).toBeFocused();
    await expect(tabs).toBeInViewport();
    await search.tap({ trial: true });
    const compact = await search.boundingBox();
    const nav = page.getByRole('navigation', { name: '主导航' });
    const bottomBar = (await nav.boundingBox())!;
    const gap = bottomBar.y - compact!.y - compact!.height;
    const inset = bottomBar.width - compact!.x - compact!.width;
    expect(inset).toBeGreaterThan(0);
    expect(gap).toBeGreaterThan(0);
    expect(gap).toBeLessThan(compact!.height);
    const buttonX = () => search.evaluate((el) => el.getBoundingClientRect().left);
    const y = compact!.y + compact!.height / 2;
    await drag(page, compact!.x + compact!.width / 2, 110, y);
    await expect.poll(buttonX).toBeCloseTo(inset, 0);
    expect((await search.boundingBox())!.y).toBeCloseTo(compact!.y, 0);
    await expect(tabs.getByRole('tab', { name: '全部' })).toHaveAttribute('aria-selected', 'true');
    await expect(page).toHaveURL(/\/news$/);
    expect(await list.evaluate((el) => el.scrollTop)).toBe(offset);
    const [leftTab, rightTab] = await Promise.all([
      tabs.getByRole('tab', { name: '全部' }).boundingBox(),
      tabs.getByRole('tab', { name: '重要' }).boundingBox(),
    ]);
    expect(leftTab!.x).toBe(0);
    expect(leftTab!.width).toBeCloseTo(rightTab!.width, 0);
    expect(rightTab!.x + rightTab!.width).toBeCloseTo(page.viewportSize()!.width, 0);
    await search.tap();
    await expect(keyword).toBeFocused();
    await page.goBack();
    await expect(search).toBeFocused();
    await expect.poll(buttonX).toBeCloseTo(inset, 0);
    await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeCloseTo(offset, 0);
    await list.evaluate((el) => el.scrollBy(0, -60));
    await expect(search).toBeInViewport();
    await list.evaluate((el) => el.scrollTo(0, 0));
    await expect(entry).toBeFocused();
    await expect(page).toHaveURL(/\/news$/);
    await expect(search).toHaveCount(0);
    await list.getByRole('link').nth(16).scrollIntoViewIfNeeded();
    await expect.poll(buttonX).toBeCloseTo(inset, 0);
    await drag(page, inset + compact!.width / 2, 290, y);
    await expect.poll(buttonX).toBeCloseTo(compact!.x, 0);
    await page.setViewportSize({ width: 460, height: 750 });
    await expect.poll(buttonX).toBeCloseTo(460 - inset - compact!.width, 0);
    await expect
      .poll(async () => {
        const button = (await search.boundingBox())!;
        return (await nav.boundingBox())!.y - button.y - button.height;
      })
      .toBeCloseTo(gap, 0);
    await search.press('Enter');
    await expect(keyword).toBeFocused();
  });

  test('横滑切换报道栏目，保留各自的第二页位置并避开系统返回边缘', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    const all = page.getByRole('tab', { name: '全部' });
    const important = page.getByRole('tab', { name: '重要' });
    const report = (id: number) =>
      page.getByRole('link', { name: new RegExp('^报道 ' + id + '\\b') });
    const position = (row: Locator) => row.evaluate((el) => el.getBoundingClientRect().top);
    await report(30).scrollIntoViewIfNeeded();
    await report(41).scrollIntoViewIfNeeded();
    const allTop = await position(report(41));
    await drag(page, 310, 60);
    await expect(important).toHaveAttribute('aria-selected', 'true');
    await report(45).scrollIntoViewIfNeeded();
    await report(50).scrollIntoViewIfNeeded();
    const importantTop = await position(report(50));
    await drag(page, 5, 280);
    await expect(important).toHaveAttribute('aria-selected', 'true');
    await drag(page, 60, 310);
    await expect(all).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => position(report(41))).toBeCloseTo(allTop, 0);
    const bar = (await page.getByRole('tablist').boundingBox())!;
    await drag(page, 310, 60, bar.y + bar.height / 2);
    await expect(all).toHaveAttribute('aria-selected', 'true');
    await drag(page, 310, 60);
    await expect(important).toHaveAttribute('aria-selected', 'true');
    await expect.poll(() => position(report(50))).toBeCloseTo(importantTop, 0);
  });

  test('触摸过的报道经过吸顶栏时，仍可点中上方的栏目', async ({ page }) => {
    await feed(page, false);
    await page.goto('./news');
    const list = page.getByRole('main', { name: '报道列表' });
    const row = list.getByRole('link').nth(10);
    const tab = list.getByRole('tab', { name: '重要' });
    await row.scrollIntoViewIfNeeded();
    const box = (await row.boundingBox())!;
    const input = await page.context().newCDPSession(page);
    await input.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
    });
    await expect(row.locator('.var-ripple')).toBeAttached();
    await input.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await input.detach();
    const button = (await tab.boundingBox())!;
    const x = button.x + button.width / 2;
    const y = button.y + button.height / 2;
    await list.evaluate((el, delta) => el.scrollBy(0, delta), box.y + box.height / 2 - y);
    const covered = (await row.boundingBox())!;
    expect(covered.y).toBeLessThan(y);
    expect(covered.y + covered.height).toBeGreaterThan(y);
    expect(
      await tab.evaluate((el, point) => el.contains(document.elementFromPoint(...point)), [
        x,
        y,
      ] as const),
    ).toBe(true);
    await page.touchscreen.tap(x, y);
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  });

  test('短拉和斜滑不刷新，顶部完整下拉只发一次请求', async ({ page }) => {
    const requests = await feed(page);
    await page.goto('./');
    const rows = page.getByRole('link', { name: /报道 \d+/ });
    await expect(rows).toHaveCount(30);
    await expect(page.getByRole('button', { name: '刷新报道' })).toBeHidden();
    const input = await page.context().newCDPSession(page);
    async function swipe(dx: number, dy: number) {
      const { x, y } = await rows.first().evaluate((el) => {
        const rect = el.getBoundingClientRect();
        return { x: rect.left + rect.width / 4, y: rect.top + rect.height / 2 };
      });
      await input.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 12; i++) {
        await input.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ x: x + (dx * i) / 12, y: y + (dy * i) / 12 }],
        });
      }
      await input.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await swipe(180, 90);
    await swipe(0, 35);
    expect(requests()).toBe(1);
    await swipe(0, 220);
    await expect.poll(requests).toBe(2);
    await expect(rows).toHaveCount(30);
    await input.detach();
  });
});
