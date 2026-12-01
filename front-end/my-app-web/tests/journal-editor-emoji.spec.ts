import { test, expect } from '@playwright/test';
import { createOnboardedAccount, localStackAvailable } from './helpers/mailpit';
import { openToolsDrawerIfNeeded } from './helpers/tools-drawer';

/**
 * Chèn emoji trên trang viết (spec UC-08 mục 7): nút "Chèn emoji" mở hộp chọn theo nhóm, chọn một emoji thì
 * chèn vào trang viết tại con trỏ và hộp chọn đóng. Không lưu bài. Tài khoản synthetic.
 */
test.describe('journal editor emoji', () => {
  test.beforeEach(async ({ request }) => {
    test.skip(!(await localStackAvailable(request)), 'Needs local backend and Mailpit.');
  });

  test('picks an emoji from a group and inserts it at the cursor', async ({ page, request }) => {
    const account = await createOnboardedAccount(request, 'emoji');
    await page.goto('/auth/login');
    await page.locator('#login-email').fill(account.email);
    await page.locator('#login-password').fill(account.password);
    await page.locator('#login-password').locator('xpath=ancestor::form[1]').locator('button[type="submit"]').click();
    await page.waitForURL(/\/dashboard/, { timeout: 20000 });
    await page.goto('/journal-editor');
    const editor = page.locator('.ProseMirror[contenteditable="true"]');
    await expect(editor).toBeVisible();
    await editor.click();
    await page.keyboard.type('Synthetic line ');

    await openToolsDrawerIfNeeded(page);
    await page.getByRole('button', { name: 'Chèn emoji' }).click();
    const dialog = page.getByRole('dialog', { name: 'Chèn emoji' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('tab', { name: 'Trời' }).click();
    await dialog.getByRole('button', { name: 'Chèn ☀️' }).click();

    await expect(dialog).toBeHidden();
    await expect(editor).toContainText('Synthetic line ☀️');
  });

  test('Escape closes the picker without inserting', async ({ page, request }) => {
    const account = await createOnboardedAccount(request, 'emoji-esc');
    await page.goto('/auth/login');
    await page.locator('#login-email').fill(account.email);
    await page.locator('#login-password').fill(account.password);
    await page.locator('#login-password').locator('xpath=ancestor::form[1]').locator('button[type="submit"]').click();
    await page.waitForURL(/\/dashboard/, { timeout: 20000 });
    await page.goto('/journal-editor');
    const editor = page.locator('.ProseMirror[contenteditable="true"]');
    await expect(editor).toBeVisible();

    await openToolsDrawerIfNeeded(page);
    await page.getByRole('button', { name: 'Chèn emoji' }).click();
    await expect(page.getByRole('dialog', { name: 'Chèn emoji' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Chèn emoji' })).toBeHidden();
    await expect(editor).not.toContainText('😊');
  });
});
