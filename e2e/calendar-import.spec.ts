import { expect, test } from '@playwright/test';

for (const width of [1280, 393]) {
  test(`BLS ICS · ${width}px 预览、放弃、导入、改期与重复文件`, async ({ page }) => {
    await page.setViewportSize({ width, height: 852 });
    await page.goto('./settings/calendar-sources');
    await page.getByRole('textbox', { name: '访问密码' }).fill('finevent-e2e-password-only');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    const file = page.getByRole('button', { name: '选择 ICS 文件' });
    const upload = async (text: string) => {
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), file.click()]);
      await picker.setFiles({
        name: 'calendar.ics',
        mimeType: 'text/calendar',
        buffer: Buffer.from(text),
      });
    };
    const body = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      `UID:preview-${width}`,
      `SUMMARY:Calendar preview ${width}`,
      'DTSTART;TZID=America/New_York:20280107T083000',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ].join('\r\n');
    await upload('<html>403</html>');
    await expect(page.getByRole('alert')).toContainText('未返回 iCalendar');
    await page.getByRole('button', { name: '关闭预览' }).click();
    await upload(body);
    await expect(page.getByRole('heading', { name: '导入预览 · calendar.ics' })).toBeFocused();
    await expect(page.getByText(`新增 · Calendar preview ${width}`)).toBeVisible();
    await page.getByRole('button', { name: '放弃本次导入' }).press('Enter');
    await expect(file).toBeFocused();
    await upload(body);
    const apply = page.getByRole('button', { name: '确认导入 1 项' });
    await apply.press('Enter');
    await expect(page.getByText('已导入 1 项事件变更。')).toBeVisible();
    await expect(file).toBeFocused();
    const changed = body.replace('20280107T083000', '20280110T083000');
    await upload(changed);
    await expect(page.getByText('原定 2028-01-07 21:30 · 北京时间')).toBeVisible();
    await expect(page.getByText('改为 2028-01-10 21:30 · 北京时间')).toBeVisible();
    await apply.click();
    await expect(page.getByText('已导入 1 项事件变更。')).toBeVisible();
    await upload(changed);
    await expect(page.getByText('此文件已导入。')).toBeVisible();
    await expect(apply).toHaveCount(0);
    await page.reload();
    const sources = page.getByRole('button', { name: /^美国 BLS/ });
    await sources.press('Enter');
    await expect(sources).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('link', { name: '下载已导入的 ICS' }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });
}
