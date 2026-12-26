import { test, expect, type Page } from '@playwright/test';
import { createOnboardedAccount, localStackAvailable, waitForEmail } from './helpers/mailpit';

/** UC-23: closing the account from Settings and taking it back by signing in. All data is synthetic. */
const USER_ID = '01950000-0000-7000-8000-000000000001';
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const problem = (status: number, detail: string) =>
  ({ status, contentType: 'application/problem+json', body: JSON.stringify({ status, detail }) });

async function openDataTab(page: Page, profile: Record<string, unknown> = {}) {
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  // Nothing may reach the real BFF: it would drop the synthetic cookie.
  await page.route('**/api/**', (route) => route.fulfill(problem(404, 'Not mocked')));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: USER_ID, email: 'synthetic@example.test', displayName: 'Synthetic', penName: 'Synthetic', timezone: 'Asia/Ho_Chi_Minh',
    locale: 'vi', onboardingCompletedAt: '2026-11-01T00:00:00Z', onboardingGoals: [], canChangePassword: true, version: 1,
    accountDeletionEnabled: true, ...profile,
  })));
  await page.goto('/setting?tab=data');
  await expect(page.getByTestId('start-over-open')).toBeVisible();
}

async function fillDialog(page: Page, password: string | null) {
  await page.getByTestId('delete-account-open').click();
  const dialog = page.getByRole('dialog', { name: 'Xóa tài khoản của bạn?' });
  await dialog.getByRole('checkbox').check();
  await dialog.getByLabel('Cụm từ xác nhận xóa tài khoản').fill('xoá tài khoản');
  if (password !== null) await dialog.getByLabel('Mật khẩu hiện tại').fill(password);
  return { dialog, submit: dialog.getByRole('button', { name: 'Xóa tài khoản sau 7 ngày' }) };
}

test.describe('account deletion (UC-23)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Run once on chromium.');
  });

  test('the card is hidden while the backend has the feature off', async ({ page }) => {
    await openDataTab(page, { accountDeletionEnabled: false });
    await expect(page.getByTestId('delete-account-open')).toHaveCount(0);
  });

  test('refusals are explained and nothing is sent before every confirmation', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await openDataTab(page);
    let refusal = problem(403, 'PASSWORD_INCORRECT');
    const sent: unknown[] = [];
    await page.route('**/api/me/account-deletion', (route) => { sent.push(route.request().postDataJSON()); return route.fulfill(refusal); });
    const { dialog, submit } = await fillDialog(page, '');
    await expect(submit).toBeDisabled();
    await dialog.getByLabel('Mật khẩu hiện tại').fill('synthetic-password');
    await submit.click();
    await expect(dialog.getByRole('alert')).toHaveText('Mật khẩu không đúng.');
    refusal = problem(409, 'LAST_ADMIN');
    await submit.click();
    await expect(dialog.getByRole('alert')).toContainText('quản trị viên duy nhất');
    refusal = problem(429, 'RATE_LIMITED');
    await submit.click();
    await expect(dialog.getByRole('alert')).toContainText('thử sai quá nhiều lần');
    expect(sent).toEqual(Array(3).fill({ password: 'synthetic-password' }));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await dialog.getByRole('button', { name: 'Giữ tài khoản' }).click();
    await expect(dialog).toBeHidden();
    await expect(page).toHaveURL(/tab=data/);
  });

  test('a Google account is asked to sign in again instead of a password', async ({ page }) => {
    await openDataTab(page, { canChangePassword: false });
    await page.route('**/api/me/account-deletion', (route) => route.fulfill(problem(403, 'RECENT_LOGIN_REQUIRED')));
    const { dialog, submit } = await fillDialog(page, null);
    await expect(dialog.getByLabel('Mật khẩu hiện tại')).toHaveCount(0);
    await submit.click();
    await expect(dialog.getByRole('alert')).toContainText('đăng nhập lại rồi thử trong vòng 10 phút');
  });

  test('real backend: closing signs out, emails the date, and signing in again cancels it', async ({ page, request }) => {
    test.slow();
    test.skip(!(await localStackAvailable(request)), 'Needs local backend and Mailpit.');
    const account = await createOnboardedAccount(request, 'account-deletion');
    const signIn = async () => {
      await page.locator('#login-email').fill(account.email);
      await page.locator('#login-password').fill(account.password);
      await page.locator('#login-password').press('Enter');
      await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
    };
    await page.goto('/auth/login');
    await signIn();
    await expect(page.getByText('Yêu cầu xóa tài khoản đã được hủy')).toHaveCount(0);

    await page.goto('/setting?tab=data');
    const { submit } = await fillDialog(page, account.password);
    await submit.click();
    await page.waitForURL(/\/auth\/login/);
    await expect(page.getByTestId('deletion-notice')).toContainText('sẽ bị xóa vĩnh viễn vào');
    expect((await page.context().cookies()).filter((cookie) => /^mylog_(access|refresh)$/.test(cookie.name))).toEqual([]);
    expect(await waitForEmail(request, account.email, 'sẽ bị xóa')).toContain('đăng nhập lại trước thời điểm đó');

    await signIn();
    await expect(page.getByText('Yêu cầu xóa tài khoản đã được hủy')).toBeVisible();
    await page.goto('/auth/login');
    await expect(page.getByTestId('deletion-notice')).toHaveCount(0);
  });
});
