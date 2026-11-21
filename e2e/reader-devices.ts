import { type Page, type Locator } from '@playwright/test';

export const readerDevices = [
  {
    name: '桌面',
    viewport: { width: 1366, height: 900 },
    hasTouch: false,
    activate: (target: Locator) => target.press('Enter'),
  },
  {
    name: '手机',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    activate: (target: Locator) => target.tap(),
  },
];

export async function openSettings(page: Page, activate = (target: Locator) => target.click()) {
  if ((page.viewportSize()?.width ?? 1280) >= 850) {
    await activate(page.getByRole('button', { name: '账户菜单' }));
    await activate(page.getByRole('menuitem', { name: '设置', exact: true }));
    return;
  }
  await mobilePrimary(page, '设置', activate);
}

export async function mobilePrimary(
  page: Page,
  name: string,
  activate = (target: Locator) => target.click(),
) {
  const dest = page
    .getByRole('navigation', { name: '主导航' })
    .getByRole('link', { name, exact: true });
  const back = page.locator('.mobile-back');
  await dest.or(back).waitFor();
  if (await back.isVisible()) await activate(back);
  await activate(dest);
}

export async function returnFromDetail(page: Page, label: string) {
  if ((page.viewportSize()?.width ?? 1280) >= 850) await page.goBack();
  else await page.getByRole('button', { name: label, exact: true }).click();
}

export async function openCalendar(page: Page) {
  if ((page.viewportSize()?.width ?? 1280) < 850) await mobilePrimary(page, '财经日历');
  else await page.getByRole('link', { name: '财经日历', exact: true }).click();
}
