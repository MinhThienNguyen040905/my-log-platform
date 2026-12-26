import { test, expect, type Page } from '@playwright/test';

/** Settings → "Dữ liệu" → "Xuất dữ liệu tài khoản" (UC-22). The API is mocked in the browser; synthetic content only. */
const USER_ID = '01950000-0000-7000-8000-000000000001';
const EXPORT_ID = '01950000-0000-7000-8000-000000000401';
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const problem = (status: number, detail: string) => ({
  status, contentType: 'application/problem+json', body: JSON.stringify({ code: 'FORBIDDEN', detail }),
});

async function mockApp(page: Page, hasPassword: boolean) {
  const state = { recentLogin: false, limited: false, bodies: [] as unknown[] };
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  await page.route('**/api/backend/**', (route) => route.fulfill(problem(404, 'Not mocked')));
  await page.route('**/api/journal-entries**', (route) => route.fulfill(json({ items: [], nextCursor: null })));
  await page.route('**/api/me/consents**', (route) => route.fulfill(json([])));
  // Reaching the real route would answer 401 and drop the synthetic session.
  await page.route('**/api/me/sessions**', (route) => route.fulfill(json([])));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: USER_ID, email: 'synthetic-user@example.test', displayName: 'Minh Anh', penName: 'Minh Anh', timezone: 'UTC',
    locale: 'vi', onboardingCompleted: true, onboardingGoals: [], canChangePassword: hasPassword, version: 1,
  })));
  const job = { id: EXPORT_ID, format: 'CSV', status: 'READY', createdAt: '2026-10-01T00:00:00Z',
    completedAt: '2026-10-01T00:00:00Z', expiresAt: new Date(Date.now() + 80_000_000).toISOString() };
  await page.route('**/api/backend/exports', (route) => route.fulfill(json(job, 202)));
  await page.route(`**/api/backend/exports/${EXPORT_ID}`, (route) => route.fulfill(json(job)));
  await page.route(`**/api/backend/exports/${EXPORT_ID}:authorize-download`, (route) => {
    const body = route.request().postDataJSON() as { password?: string };
    state.bodies.push(body);
    if (state.limited) return route.fulfill(problem(429, 'Too many attempts.'));
    if (hasPassword && body.password !== 'synthetic-right') return route.fulfill(problem(403, 'PASSWORD_INCORRECT'));
    if (!hasPassword && !state.recentLogin) return route.fulfill(problem(403, 'RECENT_LOGIN_REQUIRED'));
    return route.fulfill(json({ url: `/api/v1/exports/${EXPORT_ID}/file?expires=1&signature=z`, expiresAt: job.expiresAt }));
  });
  await page.route('**/api/backend/export-download', (route) => route.fulfill({ status: 200, contentType: 'text/csv', body: 'a,b' }));
  return state;
}

test('a Google account downloads without a password after signing in again', async ({ page }) => {
  const state = await mockApp(page, false);
  await page.goto('/setting?tab=data');
  await page.getByRole('button', { name: 'Tạo bản xuất dữ liệu' }).click();
  await expect(page.getByText('tải được trong vòng 10 phút sau khi đăng nhập')).toBeVisible();
  await expect(page.getByLabel('Mật khẩu tài khoản')).toHaveCount(0);
  const save = page.getByRole('button', { name: 'Xác nhận và tải tệp' });
  await save.click();
  await expect(page.getByText('hãy đăng xuất, đăng nhập lại bằng Google')).toBeVisible();

  // Signing in again reloads the app in the same tab; the file made earlier is still offered.
  state.recentLogin = true;
  await page.goto('/setting?tab=data');
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toBe('mylog-export.csv');
  await expect(page.getByText('Đã tải tệp dữ liệu xuống thiết bị.')).toBeVisible();
  expect(state.bodies).toEqual([{}, {}]);
});

test('an account with a password must enter it, and is told about wrong or too many attempts', async ({ page }) => {
  const state = await mockApp(page, true);
  await page.goto('/setting?tab=data');
  await page.getByRole('button', { name: 'Tạo bản xuất dữ liệu' }).click();
  const password = page.getByLabel('Mật khẩu tài khoản');
  const save = page.getByRole('button', { name: 'Xác nhận và tải tệp' });
  await expect(save).toBeDisabled();
  await password.fill('synthetic-wrong');
  await save.click();
  await expect(page.getByText('Mật khẩu không đúng.')).toBeVisible();
  state.limited = true;
  await password.fill('synthetic-right');
  await save.click();
  await expect(page.getByText('Bạn đã nhập sai quá nhiều lần')).toBeVisible();
  state.limited = false;
  await password.fill('synthetic-right');
  const [download] = await Promise.all([page.waitForEvent('download'), save.click()]);
  expect(download.suggestedFilename()).toBe('mylog-export.csv');
});
