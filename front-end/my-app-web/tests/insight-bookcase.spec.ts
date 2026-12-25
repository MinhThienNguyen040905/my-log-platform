import { test, expect, type Page } from '@playwright/test';

/** Góc thấu hiểu as a bookcase (UC-15) and app themes (UC-04). Synthetic data through browser routes. */
const insight = (n: number, type: string, narrative: string, evidence: object[]) => ({
  id: `insight-${n}`, type, from: '2026-11-16', to: '2026-12-15', timezone: 'Asia/Ho_Chi_Minh', direction: 'UP', strength: 0.5, sampleSize: 26,
  algorithmVersion: 'pattern-30d-v1', generatedBy: 'STATISTICAL', narrative, evidence,
});
const pattern = (n: number, name: string) => ({
  id: `pattern-${n}`, type: 'THINKING', direction: null, topicLabel: null, code: null, name, narrative: `Synthetic pattern ${n}?`, explanation: null,
  steps: ['Synthetic step one', 'Synthetic step two'], quotes: [{ text: `Synthetic quote ${n}`, date: '2026-12-10' }], entryCount: 4, weekCount: 3,
  from: '2026-11-17', to: '2026-12-16', stats: null, progress: null, feedback: null as string | null, planGoalId: null, planStartedAt: null,
  generatedBy: 'TEMPLATE', contentReviewed: true,
});

async function setup(page: Page, options: { consent?: boolean; empty?: boolean; theme?: string; themeFails?: boolean } = {}) {
  const profile = { userId: '00000000-0000-7000-8000-000000000001', email: 'case@example.test', displayName: 'Synthetic', penName: 'Synthetic', locale: 'vi',
    timezone: 'Asia/Ho_Chi_Minh', onboardingCompletedAt: '2026-01-01T00:00:00Z', onboardingGoals: [], mascot: 'cat', theme: options.theme ?? 'paper', version: 1 };
  let consent = options.consent ?? true;
  let insights = options.empty ? [] : [
    insight(1, 'WEEKDAY_PATTERN', 'Synthetic Monday', [{ source: 'CHECKIN', date: '2026-12-07', metric: 'STRESS_SCORE', value: 7 }, { source: 'CHECKIN', date: '2026-12-08', metric: 'STRESS_SCORE', value: 4 }]),
    insight(2, 'EMOTION_TOPIC_COOCCURRENCE', 'Synthetic tone', [{ source: 'JOURNAL', date: '2026-12-07', metric: 'EMOTION_HOPE', value: 1 }, { source: 'JOURNAL', date: '2026-12-08', metric: 'EMOTION_HOPE', value: 0 }]),
  ];
  const patterns = [pattern(1, 'Synthetic mind reading'), pattern(2, 'Synthetic worst case')];
  const calls: string[] = [];
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-case-session', url: test.info().project.use.baseURL as string }]);
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: profile }));
  await page.route('**/api/me', (route) => {
    if (route.request().method() !== 'PATCH') return route.fulfill({ json: profile });
    const body = route.request().postDataJSON();
    calls.push(`PROFILE ${JSON.stringify(body)}`);
    if (options.themeFails) return route.fulfill({ status: 500, json: { message: 'Synthetic failure' } });
    Object.assign(profile, body, { version: profile.version + 1 });
    return route.fulfill({ json: profile });
  });
  await page.route('**/api/me/consents**', (route) => route.fulfill({ json: ['AI_PROCESSING', 'THINKING_PATTERNS'].map((type) =>
    ({ type, documentVersion: 'jr-v1', granted: type === 'AI_PROCESSING' || consent, decidedAt: '2026-12-01T00:00:00Z' })) }));
  await page.route('**/api/me/consents/*', (route) => {
    consent = route.request().postDataJSON().granted;
    calls.push(`CONSENT ${consent}`);
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/journal-entries**', (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/backend/**', (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api/backend/', '');
    const method = route.request().method();
    if (path === 'insights/mascot') return route.fulfill({ json: { mood: 'happy', moodCount: 2, entryCount: 3, from: '2026-12-10', to: '2026-12-16', calm: false } });
    if (path === 'insights') return route.fulfill({ json: { items: insights, nextCursor: null } });
    if (path.startsWith('insights/') && method === 'PATCH') {
      calls.push(`HIDE ${path}`);
      insights = insights.filter((item) => !path.endsWith(item.id));
      return route.fulfill({ status: 204 });
    }
    if (path === 'patterns') return route.fulfill({ json: { items: consent && !options.empty ? patterns : [], consentScope: consent ? 'JOURNEY' : 'NONE' } });
    if (path.startsWith('patterns/')) {
      calls.push(`${method} ${path}`);
      patterns[0].feedback = 'CONFIRMED';
      return route.fulfill({ json: patterns[0] });
    }
    if (path === 'self-care/goals') return route.fulfill({ json: [{ id: 'goal', category: 'SLEEP', title: 'Synthetic sleep goal', description: null, status: 'ACTIVE', startDate: null,
      targetDate: null, version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', habits: [] }] });
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  return calls;
}

const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test('books open from both shelves while habits and goals stay outside', async ({ page }) => {
  await setup(page);
  await page.goto('/insight');
  const bookcase = page.getByRole('group', { name: 'Tủ sách của bạn' });
  await expect(bookcase.getByRole('button', { name: /^Mở sách/ })).toHaveCount(4);
  await expect(bookcase.getByText('Synthetic sleep goal')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Bảng theo dõi thói quen' })).toBeVisible();
  await expect(page.getByText('Synthetic sleep goal')).toBeVisible();
  await expect(bookcase.getByRole('link', { name: 'Mở Hộp lưu giữ' })).toHaveAttribute('href', '/keepsakes');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await bookcase.getByRole('button', { name: 'Mở sách: Nhịp trong tuần' }).click();
  const book = page.getByRole('dialog');
  await expect(book).toContainText('Synthetic Monday');
  await expect(book.getByRole('img', { name: /2026-12-07: 7/ })).toBeVisible();
  await expect(page).toHaveURL(/book=insight-1/);
  await expect(book.getByRole('button', { name: 'Cuốn trước' })).toBeDisabled();
  await book.getByRole('button', { name: 'Cuốn sau' }).click();
  await expect(book).toContainText('1/2 bài thuộc chủ đề');
  await expect(book.getByRole('button', { name: 'Cuốn sau' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  await expect(page).toHaveURL(/\/insight$/);
});

test('hiding an insight closes its book and takes it off the shelf', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/insight?book=insight-1');
  await page.getByRole('dialog').getByRole('button', { name: 'Ẩn nhận định này' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mở sách: Nhịp trong tuần' })).toHaveCount(0);
  expect(calls).toContain('HIDE insights/insight-1');
});

test('confirming a pattern shows the three-week steps in the same book', async ({ page }) => {
  await setup(page);
  await page.goto('/insight');
  await page.getByRole('button', { name: 'Mở sách: Synthetic mind reading' }).click();
  const book = page.getByRole('dialog');
  await expect(book).toContainText('Synthetic quote 1');
  await expect(book.getByText('Synthetic step one')).toHaveCount(0);
  await book.getByRole('button', { name: 'Đúng vậy' }).click();
  await expect(book.getByText('Synthetic step one')).toBeVisible();
  await expect(book.getByRole('button', { name: 'Bắt đầu kế hoạch 3 tuần' })).toBeVisible();
});

test('empty shelves explain themselves and consent is asked on the shelf', async ({ page }) => {
  const calls = await setup(page, { consent: false, empty: true });
  await page.goto('/insight');
  await expect(page.getByText('Chưa thấy nhịp nào đủ rõ')).toBeVisible();
  await expect(page.getByText('Lời nhắn nhỏ:')).toBeVisible();
  await page.getByRole('button', { name: 'Bật tính năng' }).click();
  await expect(page.getByText('Chưa thấy điều gì lặp lại đủ rõ')).toBeVisible();
  expect(calls).toContain('CONSENT true');
});

test('a theme applies at once, is saved to the profile and survives a reload', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/setting');
  await expect.poll(() => theme(page)).toBe('paper');
  await page.getByRole('radio', { name: /Vườn rêu/ }).click();
  await expect(page.getByRole('radio', { name: /Vườn rêu/ })).toHaveAttribute('aria-checked', 'true');
  expect(await theme(page)).toBe('moss');
  expect(calls).toContain('PROFILE {"theme":"moss"}');
  const html = await (await page.request.get('/insight')).text();
  expect(html).toContain('data-theme="moss"');
  await page.goto('/insight');
  await expect(page.getByRole('group', { name: 'Tủ sách của bạn' })).toHaveCSS('background-color', 'rgb(47, 79, 58)');
});

test('a theme that cannot be saved is put back', async ({ page }) => {
  await setup(page, { themeFails: true });
  await page.goto('/setting');
  await page.getByRole('radio', { name: /Trời đêm/ }).click();
  await expect(page.getByText('Chưa lưu được màu giao diện')).toBeVisible();
  expect(await theme(page)).toBe('paper');
  await expect(page.getByRole('radio', { name: /Giấy mực/ })).toHaveAttribute('aria-checked', 'true');
});

test('the profile theme wins over the cookie of this device', async ({ page }) => {
  await setup(page, { theme: 'night' });
  await page.goto('/insight');
  await expect.poll(() => theme(page)).toBe('night');
});
