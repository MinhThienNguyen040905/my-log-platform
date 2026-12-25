import { test, expect, type Page } from '@playwright/test';

/** Góc thấu hiểu: pinned notes, habits (UC-15, UC-16) and app themes (UC-04). Synthetic data through browser routes. */
const pattern = (n: number, name: string) => ({
  id: `pattern-${n}`, type: 'THINKING', direction: null, topicLabel: null, code: null, name, narrative: `Synthetic pattern ${n}?`, explanation: null,
  steps: ['Synthetic step one', 'Synthetic step two'], quotes: [{ text: `Synthetic quote ${n}`, date: '2026-12-10' }], entryCount: 4, weekCount: 3,
  from: '2026-11-17', to: '2026-12-16', stats: null, progress: null, feedback: null as string | null, planGoalId: null, planStartedAt: null,
  generatedBy: 'TEMPLATE', contentReviewed: true,
});

const habit = (id: string, title: string, status: string, completedDates: string[]) => ({ id, goalId: 'goal', title, targetValue: 15, unit: 'minutes',
  frequencyType: 'WEEKLY', daysOfWeek: [1, 3, 5], timezone: 'Asia/Ho_Chi_Minh', toolCode: null, status, version: 1, streak: 1, completionCount: 1, completedDates, moodAssociation: null, createdOn: '2026-12-04' });

async function setup(page: Page, options: { consent?: boolean; empty?: boolean; theme?: string; themeFails?: boolean } = {}) {
  const profile = { userId: '00000000-0000-7000-8000-000000000001', email: 'case@example.test', displayName: 'Synthetic', penName: 'Synthetic', locale: 'vi',
    timezone: 'Asia/Ho_Chi_Minh', onboardingCompletedAt: '2026-01-01T00:00:00Z', onboardingGoals: [], mascot: 'cat', theme: options.theme ?? 'paper', version: 1 };
  let consent = options.consent ?? true;
  let patterns = [pattern(1, 'Synthetic mind reading'), pattern(2, 'Synthetic worst case')];
  const completed = new Set(['2026-12-07', '2026-12-14']);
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
    if (path === 'patterns') return route.fulfill({ json: { items: consent && !options.empty ? patterns : [], consentScope: consent ? 'JOURNEY' : 'NONE' } });
    if (path.startsWith('patterns/')) {
      const body = route.request().postData() ?? '';
      calls.push(`${method} ${path} ${body}`);
      if (/HIDDEN|NOT_REALLY/.test(body)) patterns = patterns.filter((item) => !path.includes(item.id));
      else patterns[0].feedback = 'CONFIRMED';
      return route.fulfill({ json: patterns[0] });
    }
    const completion = path.match(/completions\/(.+)$/);
    if (completion) {
      calls.push(`${method} completions/${completion[1]}`);
      if (method === 'PUT') completed.add(completion[1]); else completed.delete(completion[1]);
      return route.fulfill({ json: {} });
    }
    if (path === 'self-care/goals') return route.fulfill({ json: [{ id: 'goal', category: 'SLEEP', title: 'Synthetic sleep goal', description: null, status: 'ACTIVE', startDate: null,
      targetDate: null, version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
      habits: [habit('walk', 'Synthetic walk', 'ACTIVE', [...completed]), habit('tea', 'Synthetic tea', 'PAUSED', [])] }] });
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  return calls;
}

const notesOf = (page: Page) => page.getByRole('region', { name: 'AI nhận định về bạn' });
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);

test('notes, habits and goals stand on the page; numbers and shelves do not', async ({ page }) => {
  await setup(page);
  await page.goto('/insight');
  await expect(page.getByRole('heading', { name: 'Góc thấu hiểu', level: 1 })).toBeVisible();
  await expect(notesOf(page).getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('region', { name: 'Thói quen tuần này' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Mục tiêu của bạn' })).toBeVisible();
  await expect(page.getByText('Nhịp của bạn trong 30 ngày')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Mở Hộp lưu giữ' })).toHaveAttribute('href', '/keepsakes');
  expect(await noSideScroll(page)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('insight.png'), fullPage: true });
});

test('a note opens as a book kept in the URL, with its neighbours', async ({ page }) => {
  await setup(page);
  await page.goto('/insight');
  const open = notesOf(page).getByRole('button', { name: 'Xem câu bạn đã viết: Synthetic mind reading' });
  await open.click();
  const book = page.getByRole('dialog');
  await expect(book).toContainText('Synthetic quote 1');
  await expect(page).toHaveURL(/book=pattern-1/);
  await expect(book.getByRole('button', { name: 'Note trước' })).toBeDisabled();
  await book.getByRole('button', { name: 'Note sau' }).click();
  await expect(book).toContainText('Synthetic quote 2');
  await page.keyboard.press('Escape');
  await expect(book).toHaveCount(0);
  await expect(page).toHaveURL(/\/insight$/);
});

test('confirming a note opens its three-week steps', async ({ page }) => {
  await setup(page);
  await page.goto('/insight');
  const note = notesOf(page).getByRole('article').first();
  await note.getByRole('button', { name: 'Đúng vậy' }).click();
  const book = page.getByRole('dialog');
  await expect(book.getByText('Synthetic step one')).toBeVisible();
  await expect(book.getByRole('button', { name: 'Bắt đầu kế hoạch 3 tuần' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(note.getByRole('button', { name: 'Xem kế hoạch 3 tuần' })).toBeVisible();
});

test('"not really" asks for a reason and sends it', async ({ page }) => {
  const calls = await setup(page);
  await page.goto('/insight');
  await notesOf(page).getByRole('article').first().getByRole('button', { name: 'Không hẳn' }).click();
  await page.getByRole('dialog').getByRole('group').getByRole('button').first().click();
  await expect.poll(() => calls.some((call) => call.includes('NOT_LIKE_ME'))).toBe(true);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('pulling a pin takes the note down, with time to undo', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-16T05:00:00Z') });
  const calls = await setup(page);
  await page.goto('/insight');
  const notes = notesOf(page);
  const pin = notes.getByRole('button', { name: 'Gỡ note Synthetic worst case' });
  await pin.click();
  await expect(notes.getByRole('article')).toHaveCount(1);
  await notes.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(notes.getByText('Synthetic pattern 2?')).toBeVisible();
  await page.clock.runFor(7000);
  expect(calls.filter((call) => call.includes('HIDDEN'))).toEqual([]);
  await pin.click();
  await page.clock.runFor(7000);
  await expect.poll(() => calls.filter((call) => call.includes('HIDDEN')).length).toBe(1);
  await page.reload();
  await expect(notes.getByRole('article')).toHaveCount(1);
});

test('consent is asked where the notes hang', async ({ page }) => {
  const calls = await setup(page, { consent: false, empty: true });
  await page.goto('/insight');
  await page.getByRole('button', { name: 'Bật tính năng' }).click();
  await expect(page.getByText('Chưa thấy điều gì lặp lại đủ rõ')).toBeVisible();
  expect(calls).toContain('CONSENT true');
});

test('the week and the month show and save the same ticks', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-16T05:00:00Z') });
  const calls = await setup(page);
  await page.goto('/insight');
  const habits = page.getByRole('region', { name: 'Thói quen tuần này' });
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Hai' })).toHaveAttribute('aria-pressed', 'true');
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Ba' })).toBeDisabled();
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Sáu' })).toBeDisabled();
  await habits.getByRole('button', { name: 'Synthetic walk, Thứ Tư' }).click();
  await expect(habits.getByText('Hôm nay: 1/1')).toBeVisible();
  await expect(habits.getByText('Tạm dừng')).toBeVisible();
  await habits.getByRole('button', { name: 'Xem cả tháng' }).click();
  const month = habits.getByRole('region', { name: /cuộn ngang/ });
  const day = (n: number) => month.getByRole('button', { name: `Synthetic walk, ngày ${n}`, exact: true });
  await expect(day(16)).toHaveAttribute('aria-pressed', 'true');
  await expect(day(8)).toBeDisabled();
  await expect(day(2)).toBeDisabled(); // a scheduled Wednesday, before the habit was created
  await day(4).click();
  await expect(day(4)).toHaveAttribute('aria-pressed', 'true');
  expect(calls.filter((call) => call.includes('completions'))).toEqual(['PUT 2026-12-16', 'PUT 2026-12-04'].map((call) => call.replace(' ', ' completions/')));
  expect(await noSideScroll(page)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: test.info().outputPath('month.png'), fullPage: true });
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
  await expect(page.getByRole('region', { name: 'Mục tiêu của bạn' })).toBeVisible();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--theme-shelf').trim().toUpperCase())).toBe('#2F4F3A');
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
