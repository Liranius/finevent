import { expect, test } from '@playwright/test';

import { startOfflineServer } from './offline-server.js';

test('真实 API：登录失败、键盘登录、三个验证页与退出', async ({ page }, testInfo) => {
  await page.goto('./');
  await page.getByRole('textbox', { name: '访问密码' }).fill('wrong');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('密码不正确');
  await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
  await page.getByRole('textbox', { name: '访问密码' }).press('Tab');
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: '账户菜单' }).click();
  await page.getByRole('menuitem', { name: '设置', exact: true }).click();
  await page.getByRole('link', { name: '开发者功能', exact: true }).click();
  await expect(page.getByRole('heading', { name: '开发者功能', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '发送测试提醒' })).toBeDisabled();
  await page.getByRole('tab', { name: '通知送达' }).press('ArrowRight');
  await expect(page.getByText('当前服务未开启来源采样', { exact: false })).toBeVisible();
  await page.getByRole('tab', { name: '采集时效' }).press('End');
  await expect(page.getByRole('tab', { name: '资源共存' })).toBeFocused();
  await expect(page.getByText('并发运行验证以服务器验收报告为准', { exact: false })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('desktop-resources.png'), fullPage: true });
  await page.getByRole('button', { name: '账户菜单' }).click();
  await page.getByRole('menuitem', { name: '退出登录' }).click();
  await expect(page.getByRole('textbox', { name: '访问密码' })).toBeVisible();
  const response = await page.request.get('api/v1/status');
  expect(response.status()).toBe(401);
});

test.describe('真实离线资源', () => {
  test.use({ serviceWorkers: 'allow' });

  test('窄屏：无横向溢出、切换场景及离线应用资源', async ({
    page,
    context,
    baseURL,
    browserName,
  }, testInfo) => {
    const server = await startOfflineServer(baseURL, process.env.FINEVENT_TEST_WEB_DIST);
    try {
      await page.setViewportSize({ width: 393, height: 852 });
      await page.goto(server.url + 'verification/push');
      await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
      await page.getByRole('button', { name: '登录', exact: true }).click();
      const form = page.getByRole('region', { name: '发送测试提醒' });
      for (const [label, option] of [
        ['测试场景', '断网后恢复'],
        ['发送延迟', '60 秒'],
      ]) {
        const field = form.getByRole('button', { name: new RegExp('^' + label + '，') });
        await field.click();
        await page.getByRole('button', { name: option, exact: true }).click();
        await expect(field).toHaveAccessibleName(label + '，' + option);
      }
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(overflow).toBe(false);
      await page.screenshot({ path: testInfo.outputPath('mobile-push.png'), fullPage: true });
      await page.getByRole('tab', { name: '资源共存' }).click();
      await expect(
        page.getByText('并发运行验证以服务器验收报告为准', { exact: false }),
      ).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
      ).toBe(false);
      await page.screenshot({ path: testInfo.outputPath('mobile-resources.png'), fullPage: true });
      await page.getByRole('tab', { name: '通知送达' }).click();
      const workerScope = await page.evaluate(
        async () => (await navigator.serviceWorker.ready).scope,
      );
      expect(workerScope).toBe(`${new URL(page.url()).origin}/finevent/`);
      await expect
        .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
        .toBe(true);
      const cacheURLs = await page.evaluate(async () => {
        const result: string[] = [];
        for (const name of await caches.keys()) {
          const cache = await caches.open(name);
          result.push(...(await cache.keys()).map((request) => request.url));
        }
        return result;
      });
      expect(cacheURLs.some((url) => url.includes('/api/'))).toBe(false);
      await server.stop();
      await expect
        .poll(() =>
          fetch(`${server.url}healthz`).then(
            () => true,
            () => false,
          ),
        )
        .toBe(false);
      // TODO: Restore WebKit offline emulation after https://github.com/microsoft/playwright/issues/42775 is fixed in our pinned version.
      // Its offline flag rejects even local SW responses; stopping this owned origin keeps the cache assertions real.
      await context.setOffline(browserName !== 'webkit');
      await page.reload();
      await expect(page.getByRole('alert')).toBeVisible();
      await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
      await context.setOffline(false);
    } finally {
      await server.stop();
    }
  });
});

test('通知记录：接受与接收分离，人工确认写入接口', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000);
  await page.route('**/api/v1/status', (route) =>
    route.fulfill({
      json: {
        vapid_public_key: '',
        server_time: now,
        devices: [],
        resources: [],
        polls: [],
        coverage: [],
        news: [],
        latencies: [],
        collection_enabled: false,
        trendradar_enabled: false,
        deliveries: [
          {
            id: 7,
            label: '测试设备',
            scenario: 'locked',
            status: 'accepted',
            due: now,
            accepted_at: now,
            received_at: 0,
            clicked_at: 0,
            error: '',
            manual_result: 'pending',
          },
        ],
      },
    }),
  );
  let recorded = '';
  await page.route('**/api/v1/push/results/7', async (route) => {
    recorded = (route.request().postDataJSON() as { result: string }).result;
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto('./verification/push?delivery=7');
  await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.locator('#delivery-7')).toBeFocused();
  await expect(page.getByText('服务已接受', { exact: true })).toBeVisible();
  await expect(
    page.locator('#delivery-7 dt').filter({ hasText: '设备接收' }).locator('..').getByText('—'),
  ).toBeVisible();
  await page.getByRole('button', { name: '记录第 7 条未看到通知' }).click();
  await expect(page.getByText('实际观察结果已保存。')).toBeVisible();
  expect(recorded).toBe('not_seen');
});
