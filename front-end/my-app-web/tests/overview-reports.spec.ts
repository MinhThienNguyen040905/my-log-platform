import { test, expect, type Page } from '@playwright/test';
import { lastFinishedPeriodStart } from '../features/reporting/utils/report-highlights';

const ID = '00000000-0000-7000-8000-000000000101';
const OLD = '00000000-0000-7000-8000-000000000102';
const MONTH = '00000000-0000-7000-8000-000000000103';
const snapshot = (id = ID, type = 'WEEKLY', from = '2026-12-07', to = '2026-12-13') => ({
  id, type, from, to, timezone: 'Asia/Ho_Chi_Minh', version: 1, status: 'READY', sampleSize: 3,
  narrative: `Synthetic reflection ${id}`, generatedBy: 'RULE',
  metrics: { averageMood: 6.5, averageStress: 3, averageEnergy: 7, averageSleepMinutes: 420,
    journalDays: 3, periodDays: type === 'MONTHLY' ? 30 : 7, longestJournalStreak: 3,
    previous: { averageMood: 5, averageStress: 4 }, topEmotions: [], topTopics: [] },
  evidence: [], entryTitles: {}, createdAt: '2026-12-14T00:00:00Z', completedAt: '2026-12-14T00:00:01Z',
});

async function setup(page: Page, options: { enabled?: boolean; pending?: boolean; empty?: boolean; availabilityError?: boolean } = {}) {
  const profile = { userId: '00000000-0000-7000-8000-000000000001', email: 'overview@example.test',
    displayName: 'Synthetic', penName: 'Synthetic', locale: 'vi', timezone: 'Asia/Ho_Chi_Minh',
    onboardingCompletedAt: '2026-12-01T00:00:00Z', onboardingGoals: [], mascot: 'off', version: 1 };
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-overview-session', url: test.info().project.use.baseURL as string }]);
  await page.clock.install({ time: new Date('2026-12-16T12:00:00Z') });
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: profile }));
  await page.route('**/api/me', (route) => route.fulfill({ json: profile }));
  await page.route('**/api/journal-entries**', (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  const calls = { creates: 0, details: 0, regenerates: 0 };
  await page.route('**/api/backend/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace('/api/backend/', '');
    if (path === 'dashboard') return route.fulfill({ json: {
      range: url.searchParams.get('range'), timezone: profile.timezone, from: '2026-11-17', to: '2026-12-16',
      timeline: [1, 2, 3].map((day) => ({ date: `2026-12-0${day}`, journalCount: 1, moodScore: 9, stressScore: 2, energyScore: 8, sleepMinutes: 480 })),
      topMoods: [], topEmotions: [], topTopics: [], journalEntryCount: 3, currentJournalStreak: 0, longestJournalStreak: 3, moodSampleSize: 3,
    } });
    if (path === 'reports/availability') return options.availabilityError
      ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: { enabled: options.enabled ?? true } });
    if (path === 'reports/regeneration') return route.fulfill({ json: { available: true, availableFrom: '2026-12-16' } });
    if (path === 'self-care/goals') return route.fulfill({ json: [] });
    if (path === 'reports' && request.method() === 'POST') { calls.creates++; return route.fulfill({ status: 202, json: snapshot() }); }
    if (path === 'reports') {
      const monthly = url.searchParams.get('type') === 'MONTHLY';
      return route.fulfill({ json: { items: options.empty && !calls.creates ? [] : monthly ? [snapshot(MONTH, 'MONTHLY', '2026-11-01', '2026-11-30')]
        : [{ ...snapshot(), status: options.pending ? 'PENDING' : 'READY' }, snapshot(OLD, 'WEEKLY', '2026-11-30', '2026-12-06')], nextCursor: null } });
    }
    if (path.endsWith(':regenerate')) { calls.regenerates++; return route.fulfill({ status: 503, json: {} }); }
    if (path.startsWith('reports/')) {
      calls.details++;
      const report = path.endsWith(MONTH) ? snapshot(MONTH, 'MONTHLY', '2026-11-01', '2026-11-30')
        : path.endsWith(OLD) ? snapshot(OLD, 'WEEKLY', '2026-11-30', '2026-12-06') : snapshot();
      return route.fulfill({ json: { ...report, status: options.pending ? 'PENDING' : 'READY' } });
    }
    if (path.startsWith('check-ins/')) return route.fulfill({ status: 404, json: {} });
    if (path.includes('consent')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  return calls;
}

test('overview switches recent/week/month without duplicate metrics and preserves the selected period on reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const calls = await setup(page);
  await page.goto('/dashboard');
  await expect(page.getByRole('button', { name: 'Gần đây', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
  await expect(page.getByText('9,0', { exact: false }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('overview-recent.png'), fullPage: true });
  await page.getByRole('button', { name: '7 ngày gần nhất', exact: true }).click();
  await expect(page).toHaveURL(/range=7d/);
  await page.getByRole('button', { name: 'Nhìn lại tuần', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kệ sách của bạn' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toHaveCount(0);
  await expect(page.getByTestId('checkin-open')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: /^Mở tuần 7/ }).click();
  await expect(page.getByRole('heading', { name: 'Tuần của bạn' })).toBeVisible();
  await expect(page.getByText('6,5/10', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Tuần trước đó' }).click();
  await expect(page).toHaveURL(new RegExp(`report=${OLD}`));
  await expect(page.getByText(`Synthetic reflection ${OLD}`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`Synthetic reflection ${OLD}`)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/report=/);
  await page.getByRole('button', { name: 'Nhìn lại tháng', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tháng của bạn' })).toBeVisible();
  await expect(page.getByText(`Synthetic reflection ${OLD}`)).toHaveCount(0);
  expect(calls.creates).toBe(0);
  expect(errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath('overview-monthly.png'), fullPage: true });
});

test('disabled reports keep saved snapshots readable and disable regeneration', async ({ page }) => {
  const calls = await setup(page, { enabled: false });
  await page.goto(`/dashboard?view=weekly&report=${ID}`);
  await expect(page.getByText('Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.', { exact: true })).toBeVisible();
  await expect(page.getByText(`Synthetic reflection ${ID}`)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tạo lại với dữ liệu mới' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Tải CSV bản nhìn lại' })).toBeEnabled();
  expect(calls.creates).toBe(0);
});

test('disabled pending snapshots stop polling', async ({ page }) => {
  const calls = await setup(page, { enabled: false, pending: true });
  await page.goto(`/dashboard?view=weekly&report=${ID}`);
  await expect(page.getByText('Nhìn lại tuần qua cùng MyLog', { exact: true })).toBeVisible();
  const before = calls.details;
  await page.clock.fastForward(20_000);
  expect(calls.details).toBe(before);
  expect(calls.creates).toBe(0);
});

test('pending snapshots stop after two minutes and can be checked manually', async ({ page }) => {
  const calls = await setup(page, { pending: true });
  await page.goto(`/dashboard?view=weekly&report=${ID}`);
  await expect(page.getByText('Nhìn lại tuần qua cùng MyLog', { exact: true })).toBeVisible();
  await page.clock.fastForward(121_000);
  await expect(page.getByText(/Bản nhìn lại đang mất nhiều thời gian/)).toBeVisible();
  const before = calls.details;
  await page.clock.fastForward(20_000);
  expect(calls.details).toBe(before);
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect.poll(() => calls.details).toBeGreaterThan(before);
});

test('unknown availability never creates reports', async ({ page }) => {
  const calls = await setup(page, { availabilityError: true, empty: true });
  await page.goto('/dashboard?view=weekly');
  await expect(page.getByRole('alert').filter({ hasText: 'Chưa kiểm tra được khả năng tạo bản nhìn lại.' })).toBeVisible();
  expect(calls.creates).toBe(0);
});

test('disabled generation with no saved report does not enqueue anything', async ({ page }) => {
  const calls = await setup(page, { enabled: false, empty: true });
  await page.goto('/dashboard?view=weekly');
  await expect(page.getByText('Tạm thời chưa thể tạo bản nhìn lại. Bạn vẫn có thể xem các bản đã lưu.', { exact: true })).toBeVisible();
  await expect(page.getByTestId('checkin-open')).toBeVisible();
  expect(calls.creates).toBe(0);
});

test('leaving the report view stops its polling', async ({ page }) => {
  const calls = await setup(page, { pending: true });
  await page.goto(`/dashboard?view=weekly&report=${ID}`);
  await expect(page.getByText('Nhìn lại tuần qua cùng MyLog', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng sách' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Gần đây', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
  const before = calls.details;
  await page.clock.fastForward(20_000);
  expect(calls.details).toBe(before);
});

test('missing completed period is requested once and put on the shelf without opening', async ({ page }) => {
  const calls = await setup(page, { empty: true });
  await page.goto('/dashboard?view=weekly');
  await expect(page.getByRole('button', { name: /^Mở tuần 7/ })).toBeVisible();
  expect(calls.creates).toBe(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/report=/);
});

test('completed periods use profile dates at local week and month boundaries', () => {
  const sundayUtc = new Date('2026-12-13T17:30:00Z');
  expect(lastFinishedPeriodStart('WEEKLY', sundayUtc, 'Asia/Ho_Chi_Minh')).toBe('2026-12-07');
  expect(lastFinishedPeriodStart('WEEKLY', sundayUtc, 'UTC')).toBe('2026-11-30');
  expect(lastFinishedPeriodStart('MONTHLY', new Date('2026-11-30T17:30:00Z'), 'Asia/Ho_Chi_Minh')).toBe('2026-11-01');
});

test('old detail links return to their exact period in Overview', async ({ page }) => {
  await setup(page);
  await page.goto(`/reports/${OLD}/print`);
  await page.getByRole('link', { name: '← Về Tổng quan' }).click();
  await expect(page).toHaveURL(new RegExp(`view=weekly&report=${OLD}`));
  await expect(page.getByText(`Synthetic reflection ${OLD}`)).toBeVisible();
});
