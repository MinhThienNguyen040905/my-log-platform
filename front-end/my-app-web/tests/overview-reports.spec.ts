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

async function setup(page: Page, options: { enabled?: boolean; pending?: boolean; empty?: boolean; availabilityError?: boolean; dashboard?: (range: string) => object | null; mascot?: string; insights?: object[] } = {}) {
  const profile = { userId: '00000000-0000-7000-8000-000000000001', email: 'overview@example.test',
    displayName: 'Synthetic', penName: 'Synthetic', locale: 'vi', timezone: 'Asia/Ho_Chi_Minh',
    onboardingCompletedAt: '2026-12-01T00:00:00Z', onboardingGoals: [], mascot: options.mascot ?? 'off', version: 1 };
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
    const extra = path === 'dashboard' ? options.dashboard?.(url.searchParams.get('range') ?? '') : {};
    if (extra === null) return route.fulfill({ status: 500, json: {} });
    if (path === 'dashboard') return route.fulfill({ json: {
      range: url.searchParams.get('range'), timezone: profile.timezone, from: '2026-11-17', to: '2026-12-16',
      timeline: [1, 2, 3].map((day) => ({ date: `2026-12-0${day}`, journalCount: 1, moodScore: 9, stressScore: 2, energyScore: 8, sleepMinutes: 480 })),
      topMoods: [], topEmotions: [], topTopics: [], journalEntryCount: 3, currentJournalStreak: 0, longestJournalStreak: 3, moodSampleSize: 3, ...extra,
    } });
    if (path === 'insights/mascot') return route.fulfill({ json: { mood: 'happy', moodCount: 2, entryCount: 3, from: '2026-12-10', to: '2026-12-16', calm: false } });
    if (path === 'insights') return route.fulfill({ json: { items: options.insights ?? [], nextCursor: null } });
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

test('overview shows the shelf and the numbers together, and keeps the open book on reload', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const calls = await setup(page);
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Kệ sách của bạn' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
  await expect(page.getByText('9,0', { exact: false }).first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByLabel('Khoảng thời gian').selectOption('7d');
  await expect(page).toHaveURL(/range=7d/);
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
  await expect(page.getByRole('heading', { name: 'Kệ sách của bạn' })).toHaveCount(0);
  expect(calls.creates).toBe(0);
  expect(errors).toEqual([]);
  await page.getByRole('button', { name: 'Về Tổng quan' }).click();
  await expect(page.getByRole('heading', { name: 'Kệ sách của bạn' })).toBeVisible();
  await expect(page).not.toHaveURL(/view=/);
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

test('closing the book stops its polling', async ({ page }) => {
  const calls = await setup(page, { pending: true });
  await page.goto(`/dashboard?view=weekly&report=${ID}`);
  await expect(page.getByText('Nhìn lại tuần qua cùng MyLog', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Đóng sách' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).not.toHaveURL(/report=/);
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

const day = (date: string, scores: object = {}) => ({ date, journalCount: 1, moodScore: null, stressScore: null, energyScore: null, sleepMinutes: null, ...scores });

test('a full overview fits the screen, with the mascot speaking beside the shelf', async ({ page }) => {
  await setup(page, { mascot: 'cat',
    dashboard: () => ({ timeline: Array.from({ length: 28 }, (_, i) => day(`2026-12-${String(i + 1).padStart(2, '0')}`, { moodScore: 5 + (i % 4), stressScore: 6 - (i % 3), energyScore: 6, sleepMinutes: 400 })).slice(0, 16),
      topMoods: [{ code: 'happy', count: 6, averageScore: 8 }, { code: 'sad', count: 2, averageScore: 3 }], topEmotions: [{ code: 'CALM', count: 5, averageScore: 0.8 }], topTopics: [{ code: 'WORK', count: 4, averageScore: 0.9 }] }),
    insights: [{ id: 'insight-1', type: 'WEEKDAY_PATTERN', from: '2026-11-16', to: '2026-12-15', timezone: 'Asia/Ho_Chi_Minh', direction: 'UP', strength: 0.5, sampleSize: 26,
      algorithmVersion: 'pattern-30d-v1', generatedBy: 'STATISTICAL', narrative: 'Synthetic Monday', evidence: [{ source: 'CHECKIN', date: '2026-12-07', metric: 'STRESS_SCORE', value: 7 }] }] });
  await page.goto('/dashboard');
  await expect(page.getByTestId('mascot-card')).toContainText('7 ngày qua bạn thường thấy: vui · 2/3 bài');
  const rhythm = page.getByRole('region', { name: 'Nhịp của bạn trong 30 ngày' });
  await expect(rhythm.getByText('Synthetic Monday')).toBeVisible();
  await expect(rhythm.getByText('Lời nhắn nhỏ:')).toBeVisible();
  await rhythm.getByRole('button', { name: 'Xem căn cứ' }).click();
  await expect(rhythm.getByRole('img', { name: '2026-12-07: 7' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('overview.png'), fullPage: true });
});

test('parts without data are left out and missing measures get one hint', async ({ page }) => {
  await setup(page, { dashboard: () => ({ timeline: [day('2026-12-14', { moodScore: 7 }), day('2026-12-15', { moodScore: 8 })] }) });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
  await expect(page.getByText('Check-in thêm stress, năng lượng, giấc ngủ để xem ở đây.')).toBeVisible();
  for (const name of ['Phổ cảm xúc', 'Sắc thái trong bài viết', 'Chủ đề nổi bật']) await expect(page.getByRole('heading', { name })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cả hai' })).toHaveCount(0);
  // No rhythm yet: one line, but the only way to compute it stays reachable.
  await expect(page.getByRole('region', { name: 'Nhịp của bạn trong 30 ngày' }).getByRole('button', { name: 'Làm mới' })).toBeVisible();
});

test('an empty range keeps the dropdown and offers a longer one', async ({ page }) => {
  await setup(page, { dashboard: (range) => ({ timeline: range === '7d' ? [] : [day('2026-12-01', { moodScore: 7 })] }) });
  await page.goto('/dashboard?range=7d');
  await expect(page.getByText('Chưa có dữ liệu trong 7 ngày gần nhất.')).toBeVisible();
  await page.getByRole('button', { name: 'Xem 30 ngày' }).click();
  await expect(page.getByLabel('Khoảng thời gian')).toHaveValue('30d');
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
});

test('a new user sees an invitation and an explained shelf instead of empty tables', async ({ page }) => {
  await setup(page, { empty: true, dashboard: () => ({ timeline: [] }) });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Số liệu của bạn sẽ hiện ở đây' })).toBeVisible();
  await expect(page.getByTestId('insight-unlock-hint')).toHaveText('Viết thêm 3 ngày nữa là có cuốn sách tuần đầu tiên.');
  await expect(page.getByLabel('Khoảng thời gian')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Nhịp của bạn trong 30 ngày' })).toHaveCount(0);
});

test('a loading error is shown, never hidden as "no data"', async ({ page }) => {
  let broken = true;
  await setup(page, { dashboard: () => broken ? null : {} });
  await page.goto('/dashboard');
  const alert = page.getByRole('alert').filter({ hasText: 'Không thể tải chỉ số.' });
  await expect(alert).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Số liệu của bạn sẽ hiện ở đây' })).toHaveCount(0);
  broken = false;
  await alert.getByRole('button').click();
  await expect(page.getByRole('heading', { name: 'Xu hướng', exact: true })).toBeVisible();
});
