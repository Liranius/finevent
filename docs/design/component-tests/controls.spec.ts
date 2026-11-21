import { expect, test } from '@playwright/test';

test('桌面账户菜单 · 焦点、按键和主题', async ({ page }, info) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const account = page.getByRole('button', { name: '账户菜单' });
  const settings = page.getByRole('menuitem', { name: '设置' });
  const theme = page.getByRole('menuitem', { name: /切换到/ });
  await account.press('Enter');
  await expect(settings).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(theme).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(settings).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(theme).toBeFocused();
  await page.keyboard.press('Home');
  await expect(settings).toBeFocused();
  await page.keyboard.press('End');
  await expect(theme).toBeFocused();
  await page.screenshot({ path: info.outputPath('desktop.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(account).toBeFocused();
  await account.press('ArrowDown');
  await expect(settings).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('menuitem')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '全部' })).toBeFocused();
  await account.press('Enter');
  await theme.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(account).toBeFocused();
  await expect(settings).toBeHidden();
  await account.press('Enter');
  await settings.click();
  await expect(page.getByRole('heading', { name: '设置' })).toBeFocused();
});

test('手机一级底栏、日夜与系统模式', async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: '底部导航' });
  for (const name of ['报道', '财经日历', '设置']) {
    const item = nav.getByRole('button', { name, exact: true });
    await item.click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(item).toHaveAttribute('aria-current', 'page');
  }
  await page.getByRole('button', { name: '夜间', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: '日间', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.getByRole('button', { name: '跟随系统' }).click();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await nav.getByRole('button', { name: '报道' }).click();
  // Capture the same system-dark initial view without a pointer ripple on either sample.
  await page.reload();
  await expect(nav.getByRole('button', { name: '报道' })).toHaveAttribute('aria-current', 'page');
  await page.screenshot({ path: info.outputPath('phone.png'), animations: 'disabled' });
});

for (const width of [1280, 390]) {
  test('搜索和日期范围 · ' + width + 'px', async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: '搜索报道' }).click();
    const keyword = page.getByRole('textbox', { name: '搜索标题或正文' });
    await expect(keyword).toBeFocused();
    await expect(page.getByRole('navigation', { name: '底部导航' })).toBeHidden();
    const from = page.getByLabel('开始日期');
    const to = page.getByLabel('结束日期');
    const submit = page.getByRole('button', { name: '查看结果' });
    await keyword.fill('央行');
    await to.fill('2026-11-18');
    await page.getByRole('button', { name: '首次记录范围' }).click();
    await submit.click();
    await expect(from).toBeFocused();
    await expect(page.getByRole('alert')).toHaveText('请选择开始日期。');
    await from.fill('2026-11-19');
    await submit.click();
    await expect(to).toBeFocused();
    await expect(page.getByRole('alert')).toHaveText('结束日期不能早于开始日期。');
    await to.fill('');
    await submit.click();
    await expect(to).toBeFocused();
    await expect(page.getByRole('alert')).toHaveText('请选择结束日期。');
    await expect(keyword).toHaveValue('央行');
    await to.fill('2026-11-19');
    await submit.click();
    const story = page.getByRole('button', { name: /央行开展 1800/ });
    await story.click();
    await page.getByRole('button', { name: '返回搜索结果' }).click();
    await expect(story).toBeFocused();
    await page.getByRole('button', { name: /修改搜索/ }).click();
    await expect(keyword).toHaveValue('央行');
    await expect(from).toHaveValue('2026-11-19');
    await expect(to).toHaveValue('2026-11-19');
  });
}
