import { expect, test, type Page } from '@playwright/test';

function report(id: number) {
  return {
    id,
    source: 'wallstreetcn',
    title: '报道 ' + id,
    content: '第 ' + id + ' 篇的完整正文。',
    first_seen: 1795000000,
    published_at: 1795000000,
    url: '',
  };
}
async function feed(page: Page) {
  let failMore = true;
  let refreshCount = 0;
  await page.route('**/api/v1/session', (route) =>
    route.fulfill({ json: { authenticated: true } }),
  );
  await page.route(/\/api\/v1\/news(?:\?.*)?$/, (route) => {
    const cursor = new URL(route.request().url()).searchParams.get('cursor');
    if (cursor && failMore) {
      failMore = false;
      return route.fulfill({ status: 503, json: { error: '续载失败' } });
    }
    if (!cursor) refreshCount++;
    const start = cursor ? 31 : 1;
    return route.fulfill({
      json: {
        total: 60,
        items: Array.from({ length: 30 }, (_, i) => report(start + i)),
        next: cursor ? '' : 'second',
      },
    });
  });
  await page.route(/\/api\/v1\/news\/\d+$/, (route) =>
    route.fulfill({ json: { item: report(Number(route.request().url().split('/').at(-1))) } }),
  );
  return () => refreshCount;
}

for (const mobile of [false, true]) {
  test.describe(mobile ? '触摸' : '键盘', () => {
    test.use({
      viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 900 },
      hasTouch: mobile,
    });
    test('第二页失败后重试，详情刷新返回到原报道', async ({ page }) => {
      await feed(page);
      await page.goto('./');
      const rows = page.locator('.report-link');
      await expect(rows).toHaveCount(30);
      await rows.last().scrollIntoViewIfNeeded();
      await expect(page.getByRole('alert')).toContainText('续载失败');
      await page.getByRole('button', { name: '重试' }).click();
      await expect(rows).toHaveCount(60);
      const selected = rows.nth(40);
      await selected.scrollIntoViewIfNeeded();
      const top = await selected.evaluate((el) => el.getBoundingClientRect().top);
      if (mobile) await selected.tap();
      else await selected.press('Enter');
      const title = page.getByRole('heading', { name: '报道 41' });
      await expect(page.getByText(report(41).content)).toBeVisible();
      if (mobile) await expect(title).not.toBeFocused();
      else await expect(title).toBeFocused();
      await page.goBack();
      await expect(selected).toBeFocused();
      await expect
        .poll(() => selected.evaluate((el) => el.getBoundingClientRect().top))
        .toBeCloseTo(top, 0);
      await selected.press('Enter');
      await page.reload();
      await expect(page.getByRole('heading', { name: '报道 41' })).toBeVisible();
      await page.getByRole('button', { name: '返回报道列表' }).click();
      await expect(selected).toBeFocused();
      await expect
        .poll(() => selected.evaluate((el) => el.getBoundingClientRect().top))
        .toBeCloseTo(top, 0);
    });
  });
}
test('正式策略下使用同源字体和实际明暗色，菜单可用键盘关闭', async ({ page }) => {
  await feed(page);
  await page.addInitScript(() => {
    document.addEventListener(
      'securitypolicyviolation',
      (event) => (document.documentElement.dataset.cspError = event.violatedDirective),
    );
  });
  const response = await page.goto('./');
  expect(response?.headers()['content-security-policy']).toContain("style-src 'self'");
  const trigger = page.getByRole('button', { name: '阅读外观' });
  await expect(page.locator('.report-link')).toHaveCount(30);
  const light = await page.locator('body').evaluate((el) => getComputedStyle(el).backgroundColor);
  await trigger.press('Enter');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: '跟随系统' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('menuitemradio', { name: '夜间' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('body')).not.toHaveCSS('background-color', light);
  expect(
    await page.evaluate(async () =>
      (await document.fonts.load('16px varlet-icons')).some((font) => font.status === 'loaded'),
    ),
  ).toBe(true);
  await expect(page.locator('html')).not.toHaveAttribute('data-csp-error', /.+/);
});

test('已登录冷启动和旧通知直达详情保留浏览器初始焦点', async ({ page }) => {
  await feed(page);
  await page.goto('./');
  await expect(page.getByRole('link').first()).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '阅读外观' })).toBeFocused();
  await page.goto('about:blank');
  await page.goto('./#news=41');
  await expect(page.getByText(report(41).content)).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
});

test('正文迟到时保留读者正在操作的菜单焦点', async ({ page }) => {
  await feed(page);
  const response = Promise.withResolvers<void>();
  await page.route('**/api/v1/news/1', async (route) => {
    await response.promise;
    await route.fulfill({ json: { item: report(1) } });
  });
  await page.goto('./');
  await page.getByRole('link').first().press('Enter');
  await expect(page.getByRole('heading', { name: report(1).title })).toBeFocused();
  const trigger = page.getByRole('button', { name: '阅读外观' });
  await trigger.press('Enter');
  await page.keyboard.press('ArrowDown');
  const item = page.getByRole('menuitemradio', { name: '跟随系统' });
  await expect(item).toBeFocused();
  response.resolve();
  await expect(page.getByText(report(1).content)).toBeVisible();
  await expect(item).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
});

test('键盘重试详情后可从标题继续阅读', async ({ page }) => {
  await feed(page);
  await page.route(
    '**/api/v1/news/3',
    (route) => route.fulfill({ status: 503, json: { error: '暂时无法读取报道' } }),
    { times: 1 },
  );
  await page.goto('./#/news/3');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: '重试' }).press('Enter');
  await expect(page.getByText(report(3).content)).toBeVisible();
  await expect(page.getByRole('heading', { name: report(3).title })).toBeFocused();
});

test.describe('触摸登录', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('点密码框关闭外观菜单时可以直接输入', async ({ page }) => {
    await page.route('**/api/v1/session', (route) =>
      route.fulfill({ json: { authenticated: false } }),
    );
    await page.goto('./');
    await page.getByRole('button', { name: '阅读外观' }).tap();
    await expect(page.getByRole('menu')).toBeVisible();
    const password = page.locator('input[type=password]');
    await password.tap();
    await expect(page.getByRole('menu')).toBeHidden();
    await expect(password).toBeFocused();
    await page.keyboard.type('abc');
    await expect(password).toHaveValue('abc');
  });
});

test.describe('手机下拉', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('短拉和斜滑不刷新，顶部完整下拉只发一次请求', async ({ page }) => {
    const requests = await feed(page);
    await page.goto('./');
    await expect(page.locator('.report-link')).toHaveCount(30);
    const input = await page.context().newCDPSession(page);
    async function swipe(dx: number, dy: number) {
      const x = 90,
        y = 100;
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
    await expect(page.locator('.report-link')).toHaveCount(30);
    await input.detach();
  });
});
