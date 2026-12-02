import { createECDH, randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

test('同名的其他浏览器无法登记，本机改名后可重复连接', async ({ page }) => {
  const ec = createECDH('prime256v1');
  ec.generateKeys();
  const key = randomUUID();
  const label = '设备查重 ' + key.slice(0, 8);
  const subscription = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/name-' + key,
    keys: {
      p256dh: ec.getPublicKey().toString('base64url'),
      auth: Buffer.alloc(16).toString('base64url'),
    },
  };
  await page.goto('./settings/notification-devices');
  await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  const target = 'api/v1/push/subscriptions';
  await expect(page.getByRole('textbox', { name: '设备名称' })).toBeVisible();
  const remote = await page.request.post(target, {
    headers: { Origin: new URL(page.url()).origin },
    data: { label, subscription: { ...subscription, endpoint: subscription.endpoint + '-other' } },
  });
  expect(remote.status()).toBe(200);
  await page.reload();
  await page.evaluate((sub) => {
    Object.defineProperty(Notification, 'permission', { get: () => 'granted' });
    Object.defineProperty(Notification, 'requestPermission', {
      value: () => Promise.resolve('granted'),
    });
    Object.defineProperty(navigator.serviceWorker, 'ready', {
      value: Promise.resolve({
        pushManager: { getSubscription: () => Promise.resolve({ ...sub, toJSON: () => sub }) },
      }),
    });
  }, subscription);
  const field = page.getByRole('textbox', { name: '设备名称', exact: true });
  const button = page.getByRole('button', { name: '连接这台设备' });
  const register = async () => {
    const response = page.waitForResponse(
      (r) => r.url().endsWith('/' + target) && r.request().method() === 'POST',
    );
    await button.press('Enter');
    return await response;
  };
  await field.fill(label);
  expect((await register()).status()).toBe(409);
  await expect(page.getByRole('alert')).toContainText('设备名称已被使用');
  await expect(field).toHaveValue(label);
  await field.fill(label + ' 本机');
  const first = await register();
  expect(first.status()).toBe(200);
  const second = await register();
  expect(second.status()).toBe(200);
  expect(await second.json()).toEqual(await first.json());
});

test('通知连接显示进度与超时，后台刷新保留错误，迟到成功不自动登记', async ({ page }) => {
  await page.goto('./settings/notification-devices');
  await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await page.getByRole('textbox', { name: '设备名称', exact: true }).fill('连接超时验收设备');
  await page.clock.install();
  await page.evaluate(() => {
    // This test isolates subscription timeout handling, not native OS permission prompts.
    Object.defineProperty(Notification, 'requestPermission', {
      configurable: true,
      value: () => Promise.resolve('granted'),
    });
    let finish!: (value: null) => void;
    const operation = new Promise<null>((resolve) => {
      finish = resolve;
    });
    Object.defineProperty(navigator.serviceWorker, 'ready', {
      configurable: true,
      value: Promise.resolve({
        pushManager: {
          getSubscription: () => operation,
          subscribe: () => {
            throw new Error('迟到结果不应登记');
          },
        },
      }),
    });
    Object.assign(window, { finishNewsConnectionTest: finish });
  });
  let registrations = 0;
  await page.route('**/api/v1/push/subscriptions', (route) => {
    registrations++;
    return route.fulfill({ status: 500, json: { error: '不应发起登记' } });
  });
  await page.getByRole('button', { name: '连接这台设备' }).click();
  await expect(page.getByRole('status')).toContainText('正在连接浏览器推送服务');
  await page.clock.fastForward(45000);
  await expect(page.getByRole('alert')).toContainText('连接浏览器推送服务超时');
  await expect(page.getByRole('button', { name: '连接这台设备' })).toBeEnabled();
  await page.clock.fastForward(30000);
  await expect(page.getByRole('alert')).toContainText('连接浏览器推送服务超时');
  await page.evaluate(() =>
    (
      window as unknown as { finishNewsConnectionTest: (value: null) => void }
    ).finishNewsConnectionTest(null),
  );
  await expect(page.getByRole('alert')).toContainText('连接浏览器推送服务超时');
  expect(registrations).toBe(0);
});
