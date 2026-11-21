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
        // A report can arrive ahead of the cursor between the two requests.
        total: cursor ? 61 : 60,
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
      const requests = await feed(page);
      await page.goto('./');
      const rows = page.getByRole('link', { name: /报道 \d+/ });
      await expect(rows).toHaveCount(30);
      await expect(page).toHaveURL(/\/finevent\/news$/);
      await expect(page.getByText(/^\d+\s*篇$/)).toHaveCount(0);
      await expect(page.getByRole('button', { name: '阅读外观' })).toBeHidden();
      if (!mobile) {
        await page.getByRole('button', { name: '刷新报道' }).press('Enter');
        await expect.poll(requests).toBe(2);
      }
      await rows.last().scrollIntoViewIfNeeded();
      await expect(page.getByRole('alert')).toContainText('续载失败');
      await page.getByRole('button', { name: '重试' }).click();
      await expect(rows).toHaveCount(60);
      await expect(page.getByText(/^\d+\s*篇$/)).toHaveCount(0);
      const selected = page.getByRole('link', { name: /报道 41\b/ });
      await expect(selected).toHaveAttribute('href', '/finevent/news/41');
      await selected.scrollIntoViewIfNeeded();
      const top = await selected.evaluate((el) => el.getBoundingClientRect().top);
      if (mobile) await selected.tap();
      else await selected.press('Enter');
      const title = page.getByRole('heading', { name: '报道 41' });
      await expect(page.getByText(report(41).content)).toBeVisible();
      await expect(page).toHaveURL(/\/finevent\/news\/41$/);
      if (mobile) await expect(title).not.toBeFocused();
      else await expect(title).toBeFocused();
      await page.goBack();
      await expect(page).toHaveURL(/\/finevent\/news$/);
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
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('body')).not.toHaveCSS('background-color', light);
  expect(
    await page.evaluate(async () =>
      (await document.fonts.load('16px varlet-icons')).some((font) => font.status === 'loaded'),
    ),
  ).toBe(true);
  await expect(page.locator('html')).not.toHaveAttribute('data-csp-error', /.+/);
  await page.evaluate(() => localStorage.setItem('finevent.appearance', 'light'));
  await page.reload();
  await expect(page.getByRole('link', { name: /报道 1\b/ })).toBeVisible();
  await expect(page.locator('body')).toHaveCSS('background-color', light);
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
    page.locator('a[href]:focus-visible, button:focus-visible, input:focus-visible'),
  ).toBeVisible();
  await page.goto('about:blank');
  const direct = await page.goto('./news/41');
  expect(direct?.status()).toBe(200);
  expect(direct?.headers()['content-security-policy']).toContain("style-src 'self'");
  await expect(page.getByText(report(41).content)).toBeVisible();
  await expect(page.locator('body')).toBeFocused();
  await page.reload();
  await expect(page.getByText(report(41).content)).toBeVisible();
  await expect(page).toHaveURL(/\/finevent\/news\/41$/);
  await page.getByRole('button', { name: '返回报道列表' }).click();
  await expect(page).toHaveURL(/\/finevent\/news$/);
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('预览的页面回退保留缺失资源和 API 的错误响应', async ({ request }) => {
  for (const path of ['assets/missing.js', 'api/v1/missing']) {
    const response = await request.get(path, { headers: { Accept: 'text/html' } });
    expect(response.status()).toBe(404);
    expect(await response.text()).not.toContain('id="app"');
  }
});

test('正文迟到时保留读者已移至返回按钮的焦点', async ({ page }) => {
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
  const back = page.getByRole('button', { name: '返回报道列表' });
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
    (route) => route.fulfill({ status: 503, json: { error: '暂时无法读取报道' } }),
    { times: 1 },
  );
  await page.goto('./news/3');
  await expect(page.getByRole('alert')).toBeVisible();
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

test.describe('手机下拉', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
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
