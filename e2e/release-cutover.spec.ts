import { randomUUID } from 'node:crypto';
import { appendFile, cp, mkdir, readFile, rm, utimes } from 'node:fs/promises';
import { resolve } from 'node:path';

import { expect, test } from '@playwright/test';

import { blankEvent } from '../apps/web/src/calendar.js';
import { startOfflineServer } from './offline-server.js';
import { unpackPreviousClient } from './previous-client.js';

test.use({ serviceWorkers: 'allow' });

// The release rehearsal supplies the verified, unpacked archive here. CI uses the same build output.
const release = process.env.FINEVENT_TEST_WEB_DIST || 'apps/web/dist';

test('旧版登录后确认升级，正式入口保留会话，下一次更新等待确认并能离线重开', async ({
  page,
  context,
  baseURL,
  browserName,
}, testInfo) => {
  const root = resolve(testInfo.outputDir, randomUUID());
  await mkdir(root, { recursive: true });
  unpackPreviousClient(root);
  const oldTime = new Date(Date.now() - 60000);
  for (const file of ['sw.js', 'precache.json', 'index.html'])
    await utimes(resolve(root, file), oldTime, oldTime);
  const server = await startOfflineServer(baseURL, root);
  try {
    await page.goto(server.url);
    // The old client can reload when its first worker takes control, discarding form input.
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.getByLabel('访问密码').fill('finevent-e2e-password-only');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page).toHaveURL(/#\/news$/);
    // The old client also uses #/news before authentication.
    await expect(page.getByRole('button', { name: '搜索报道', exact: true })).toBeVisible();
    const oldCaches = await page.evaluate(() => caches.keys());
    await cp(release, root, { recursive: true });
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    await page.getByRole('button', { name: '更新应用' }).press('Enter');
    await expect(page).toHaveURL(/\/finevent\/news$/);
    await expect(page.getByRole('button', { name: '账户菜单' })).toBeVisible();
    expect(await page.evaluate(() => caches.keys())).not.toEqual(oldCaches);

    await page.goto(server.url + 'settings/notification-devices');
    const input = page.getByRole('textbox', { name: '设备名称' });
    await input.fill('核对更新时保留输入');
    // A worker-only update exercises the next release without changing the application code.
    await appendFile(resolve(root, 'sw.js'), '\n// next worker revision\n');
    await utimes(resolve(root, 'sw.js'), new Date(Date.now() + 2000), new Date(Date.now() + 2000));
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update());
    const update = page.getByRole('button', { name: '更新应用' });
    await expect(update).toBeVisible();
    await expect(input).toHaveValue('核对更新时保留输入');
    await expect(input).toBeFocused();
    // A second open tab must also get to decide when to reload its current form.
    const second = await context.newPage();
    await second.setViewportSize({ width: 390, height: 844 });
    await second.goto(page.url());
    const draft = second.getByRole('textbox', { name: '设备名称' });
    await draft.fill('另一窗口的输入');
    await expect(second.getByRole('button', { name: '更新应用' })).toBeVisible();
    await update.press('Enter');
    await expect(input).toHaveValue('');
    await expect(draft).toHaveValue('另一窗口的输入');
    await second.getByRole('button', { name: '更新应用' }).click();
    await expect(draft).toHaveValue('');
    await second.close();
    await server.stop();
    await context.setOffline(browserName !== 'webkit');
    await page.reload();
    await expect(page).toHaveURL(/\/settings\/notification-devices$/);
    await expect(page.getByRole('alert')).toContainText('暂时无法连接');
    await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  } finally {
    await context.setOffline(false);
    await server.stop();
    await rm(root, { recursive: true, force: true });
  }
});

test('正式包在窄屏登录后打开事件提醒，刷新原地址并进入测试通知记录', async ({ page, baseURL }) => {
  const server = await startOfflineServer(baseURL, release);
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    const url = server.url;
    const headers = { Origin: new URL(url).origin };
    const login = await page.request.post(url + 'api/v1/login', {
      headers,
      data: { password: 'finevent-e2e-password-only' },
    });
    expect(login.ok()).toBe(true);
    const response = await page.request.post(url + 'api/v1/calendar', {
      headers,
      data: {
        ...blankEvent(),
        title: '切换验收事件',
        start: '2026-12-02',
        end: '2026-12-02',
        evidence: '正式包回归',
        url: 'https://example.org/calendar',
      },
    });
    expect(response.ok()).toBe(true);
    const { id } = await response.json();
    await page.context().clearCookies();
    await page.goto(url + 'calendar/events/' + id);
    await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    const heading = page.getByRole('heading', { name: '切换验收事件' });
    await expect(heading).toBeVisible();
    await page.reload();
    await expect(heading).toBeVisible();
    await page.goto(url + 'verification/push?delivery=42');
    await expect(page.getByRole('heading', { name: '送达记录' })).toBeFocused();
    await expect(page.getByRole('status')).toContainText('这条测试提醒已不在');
    const manifest = JSON.parse(await readFile(resolve(release, 'precache.json'), 'utf8')) as {
      urls: string[];
    };
    for (const asset of manifest.urls)
      expect((await page.request.get(new URL(asset, url).href)).ok()).toBe(true);
    for (const file of ['demo-bls-calendar.ics', 'preview/analysis-states.html'])
      expect((await page.request.get(url + file)).status()).toBe(404);
  } finally {
    await server.stop();
  }
});
