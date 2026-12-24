import { test, expect, type Page } from '@playwright/test';
import type { Report } from '../features/reporting';
import { groupShelves } from '../features/reporting/utils/bookshelf';
import { weekOf } from '../features/selfcare/utils/habit-week';
import { todayTasks } from '../features/selfcare/utils/today-tasks';

/** Weekly bookshelf, pinned notes and habits on /dashboard?view=weekly. Synthetic data through browser routes. */
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const NEWEST = Date.UTC(2026, 11, 7);
const DAY = 86_400_000;
const id = (n: number) => `00000000-0000-7000-8000-${String(n).padStart(12, '0')}`;

/** `n` weeks before the newest one. */
function week(n: number): Report {
  const start = NEWEST - n * 7 * DAY;
  return {
    id: id(n + 1), type: 'WEEKLY', from: iso(start), to: iso(start + 6 * DAY), timezone: 'Asia/Ho_Chi_Minh', version: 1, status: 'READY',
    sampleSize: 7, narrative: `Synthetic week ${n}`, generatedBy: 'RULE',
    metrics: { averageMood: 6.5, averageStress: 4, averageEnergy: 6, averageSleepMinutes: 420, journalDays: n % 8, periodDays: 7, longestJournalStreak: 2,
      previous: { averageMood: 5, averageStress: 4 }, topEmotions: [{ code: 'CALM', count: 3, previousCount: 1 }], topTopics: [{ code: 'WORK', count: 2, previousCount: 2 }],
      bestDay: { date: iso(start + 5 * DAY), moodScore: 8, entryId: id(900) }, lowestDay: { date: iso(start + 2 * DAY), moodScore: 5, entryId: null } },
    evidence: Array.from({ length: 7 }, (_, i) => [
      { source: 'CHECKIN', date: iso(start + i * DAY), metric: 'MOOD_SCORE', value: 5 + (i % 4) },
      { source: 'CHECKIN', date: iso(start + i * DAY), metric: 'STRESS_SCORE', value: 6 - (i % 3) },
    ]).flat(),
    entryTitles: { [id(900)]: 'Synthetic picnic' }, createdAt: '2026-12-14T00:00:00Z', completedAt: '2026-12-14T00:00:01Z',
  };
}

const pattern = (n: number, type: 'THINKING' | 'EMOTION_LINK' | 'FADED', name: string, topicLabel: string | null = null) => ({
  id: `pattern-${n}`, type, direction: type === 'EMOTION_LINK' ? 'NEG' : null, topicLabel, code: null, name, narrative: `Synthetic note ${n}?`, explanation: null,
  steps: [], quotes: [{ text: 'Synthetic quote', date: '2026-12-10' }], entryCount: 4, weekCount: 3, from: '2026-11-17', to: '2026-12-16', stats: null, progress: null,
  feedback: null, planGoalId: null, planStartedAt: null, generatedBy: 'TEMPLATE', contentReviewed: false,
});

async function setup(page: Page, options: { weeks?: number; patternsOff?: boolean } = {}) {
  const profile = { userId: id(1), email: 'shelf@example.test', displayName: 'Synthetic', penName: 'Synthetic', locale: 'vi', timezone: 'Asia/Ho_Chi_Minh',
    onboardingCompletedAt: '2026-01-01T00:00:00Z', onboardingGoals: [], mascot: 'cat', version: 1 };
  const reports = Array.from({ length: options.weeks ?? 60 }, (_, n) => week(n));
  const completed = new Set(['2026-12-07', '2026-12-09', '2026-12-14']);
  const calls = { pages: 0, completions: [] as string[], hidden: [] as string[], goals: [] as string[] };
  const task = (n: number, title: string, status = 'ACTIVE') => ({ id: `task-${n}`, category: 'CUSTOM', title, description: null as string | null, status, startDate: null, targetDate: null,
    version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-16T04:00:00Z', habits: [] });
  const tasks = [task(1, 'Synthetic tidy desk')];
  let patterns = [pattern(1, 'THINKING', 'Synthetic habit'), pattern(2, 'EMOTION_LINK', 'Synthetic heavy topic', 'Synthetic work'), pattern(3, 'FADED', 'Synthetic quiet topic')];
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-shelf-session', url: test.info().project.use.baseURL as string }]);
  await page.clock.install({ time: new Date('2026-12-16T05:00:00Z') });
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: profile }));
  await page.route('**/api/me', (route) => route.fulfill({ json: profile }));
  await page.route('**/api/journal-entries**', (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/backend/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/backend/', '');
    if (path === 'dashboard') return route.fulfill({ json: { range: '90d', timezone: profile.timezone, from: '2026-09-18', to: '2026-12-16',
      timeline: [1, 2, 3].map((d) => ({ date: `2026-12-0${d}`, journalCount: 1, moodScore: 7, stressScore: 3, energyScore: 6, sleepMinutes: 420 })),
      topMoods: [], topEmotions: [], topTopics: [], journalEntryCount: 3, currentJournalStreak: 0, longestJournalStreak: 3, moodSampleSize: 3 } });
    if (path === 'reports/availability') return route.fulfill({ json: { enabled: true } });
    if (path === 'reports/regeneration') return route.fulfill({ json: { available: true, availableFrom: '2026-12-16' } });
    if (path === 'reports') {
      calls.pages++;
      const start = Number(url.searchParams.get('cursor') ?? 0);
      return route.fulfill({ json: { items: reports.slice(start, start + 50), nextCursor: reports.length > start + 50 ? String(start + 50) : null } });
    }
    if (path.startsWith('reports/')) return route.fulfill({ json: reports.find((report) => path.endsWith(report.id)) });
    if (path === 'insights/mascot') return route.fulfill({ json: { mood: 'happy', moodCount: 2, entryCount: 3, from: '2026-12-10', to: '2026-12-16', calm: false } });
    if (path === 'patterns') return route.fulfill({ json: options.patternsOff ? { items: [], consentScope: 'NONE' } : { items: patterns, consentScope: 'JOURNEY' } });
    if (path.startsWith('patterns/')) {
      calls.hidden.push(`${path.slice(9)} ${route.request().postDataJSON().status}`);
      patterns = patterns.filter((item) => !path.endsWith(item.id));
      return route.fulfill({ status: 204 });
    }
    if (path === 'self-care/goals' && route.request().method() === 'POST') {
      const created = task(tasks.length + 1, route.request().postDataJSON().title);
      tasks.push(created);
      return route.fulfill({ status: 201, json: created });
    }
    const goal = tasks.find((item) => path === `self-care/goals/${item.id}`);
    if (goal) {
      goal.status = route.request().postDataJSON().status;
      calls.goals.push(`${goal.id} ${goal.status}`);
      return route.fulfill({ json: goal });
    }
    if (path === 'self-care/goals') return route.fulfill({ json: [{ id: 'goal', category: 'EXERCISE', title: 'Synthetic goal', description: null, status: 'ACTIVE',
      startDate: null, targetDate: null, version: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
      habits: [{ id: 'habit', goalId: 'goal', title: 'Synthetic walk', targetValue: 15, unit: 'minutes', frequencyType: 'WEEKLY', daysOfWeek: [1, 3, 5],
        timezone: profile.timezone, toolCode: null, status: 'ACTIVE', version: 1, streak: 1, completionCount: 1, completedDates: [...completed], moodAssociation: null }] }, ...tasks] });
    const completion = path.match(/completions\/(.+)$/);
    if (completion) {
      calls.completions.push(`${route.request().method()} ${completion[1]}`);
      if (route.request().method() === 'PUT') completed.add(completion[1]); else completed.delete(completion[1]);
      return route.fulfill({ json: {} });
    }
    if (path.startsWith('check-ins/')) return route.fulfill({ status: 404, json: {} });
    if (path.includes('consent')) return route.fulfill({ json: [] });
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  return calls;
}

const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('shelves hold one quarter, or one month on narrow screens', () => {
  const reports = Array.from({ length: 60 }, (_, n) => week(n));
  expect(groupShelves(reports, 'quarter').map((shelf) => shelf.key).slice(0, 2)).toEqual(['2026-Q4', '2026-Q3']);
  expect(Math.max(...groupShelves(reports, 'quarter').map((shelf) => shelf.reports.length))).toBeLessThanOrEqual(14);
  expect(Math.max(...groupShelves(reports, 'month').map((shelf) => shelf.reports.length))).toBeLessThanOrEqual(5);
  expect(groupShelves([week(0), week(30)], 'quarter')).toHaveLength(2);
  expect(weekOf('2026-12-20')).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']);
});

test('tasks are started goals without habits, plus those finished today', () => {
  const goal = (id: string, extra: object) => ({ id, status: 'ACTIVE', startDate: null, updatedAt: '2026-12-16T01:00:00Z', habits: [], ...extra });
  const goals = [goal('open', {}), goal('later', { startDate: '2026-12-20' }), goal('with-habit', { habits: [{}] }), goal('paused', { status: 'PAUSED' }),
    goal('done-today', { status: 'COMPLETED' }), goal('done-before', { status: 'COMPLETED', updatedAt: '2026-12-15T16:00:00Z' })] as unknown as Parameters<typeof todayTasks>[0];
  expect(todayTasks(goals, '2026-12-16', 'Asia/Ho_Chi_Minh').map((item) => item.id)).toEqual(['open', 'done-today']);
});

test('changing shelves, loading older pages and reading across shelves', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error' && !/Failed to load resource/.test(message.text())) errors.push(message.text()); });
  const calls = await setup(page);
  await page.goto('/dashboard?view=weekly');
  const shelf = page.getByLabel('Chọn kệ sách');
  const wide = page.viewportSize()!.width >= 1024;
  await expect(shelf.locator('option:checked')).toHaveText(wide ? 'Quý 4 · 2026' : /tháng 12, 2026/i);
  await expect(page.getByRole('button', { name: /^Mở tuần/ })).toHaveCount(wide ? 10 : 1);
  expect(await noSideScroll(page)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('shelf.png'), fullPage: true });

  await page.getByRole('button', { name: 'Kệ cũ hơn' }).click();
  await expect(shelf.locator('option:checked')).toHaveText(wide ? 'Quý 3 · 2026' : /tháng 11, 2026/i);
  await expect(page.getByTestId('bookshelf-books')).toHaveCount(1);
  expect(calls.pages).toBe(1);
  await shelf.selectOption({ index: (await shelf.locator('option').count()) - 1 });
  await expect.poll(() => calls.pages).toBe(2);
  await shelf.selectOption({ index: 0 });
  await expect(page.getByTestId('bookshelf-books')).toHaveCount(1);

  // The last book on this shelf leads to the first one on the older shelf.
  await page.getByRole('button', { name: /^Mở tuần/ }).last().click();
  const book = page.getByRole('dialog');
  await expect(book.getByRole('heading', { name: 'Tuần của bạn' })).toBeVisible();
  await page.clock.runFor(1500);
  await page.waitForTimeout(1100);
  await page.screenshot({ path: test.info().outputPath('book.png') });
  await expect(book.getByRole('link', { name: 'Mở bài "Synthetic picnic"' })).toBeVisible();
  await book.getByRole('button', { name: 'Tuần trước đó' }).click();
  await expect(book.getByText(wide ? 'Synthetic week 10' : 'Synthetic week 1', { exact: true })).toBeVisible();
  expect(await book.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await book.getByRole('button', { name: 'Đóng sách' }).click();
  await expect(book).toHaveCount(0);
  await expect(shelf.locator('option:checked')).toHaveText(wide ? 'Quý 3 · 2026' : /tháng 11, 2026/i);
  expect(errors).toEqual([]);
});

test('a full quarter fits the narrowest quarter shelf', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Sets its own width.');
  await page.setViewportSize({ width: 1024, height: 800 });
  await setup(page);
  await page.goto('/dashboard?view=weekly');
  const books = page.getByTestId('bookshelf-books');
  await expect(books).toBeVisible();
  await page.getByRole('button', { name: 'Kệ cũ hơn' }).click();
  await expect(books).toHaveCount(1);
  await expect(books.getByRole('button')).toHaveCount(13);
  expect(await books.evaluate((element) => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('quarter.png'), fullPage: true });
});

test('keyboard opens and closes a book and focus returns to it', async ({ page }) => {
  await setup(page, { weeks: 3 });
  await page.goto('/dashboard?view=weekly');
  const newest = page.getByRole('button', { name: /^Mở tuần 7/ });
  await newest.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page).toHaveURL(/report=/);
  await expect(page.getByRole('region', { name: 'Thói quen trong tuần' })).toContainText('Synthetic walk2 ngày');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(newest).toBeFocused();
});

test('pulling a pin takes the note down, with time to undo', async ({ page }) => {
  const calls = await setup(page, { weeks: 2 });
  await page.goto('/dashboard?view=weekly');
  const notes = page.getByRole('region', { name: 'AI nhận định về bạn' });
  const pin = notes.getByRole('button', { name: 'Gỡ note Synthetic heavy topic' });
  await pin.click();
  await expect(notes.getByText('Synthetic note 2?')).toHaveCount(0);
  await expect(notes.getByRole('article')).toHaveCount(2);
  await notes.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(notes.getByText('Synthetic note 2?')).toBeVisible();
  await page.clock.runFor(7000);
  expect(calls.hidden).toEqual([]);
  await pin.click();
  await page.clock.runFor(7000);
  await expect.poll(() => calls.hidden).toEqual(['pattern-2 HIDDEN']);
  await page.reload();
  await expect(notes.getByRole('article')).toHaveCount(2);
  await expect(notes.getByText('Synthetic note 2?')).toHaveCount(0);
});

test('small tasks can be added and ticked', async ({ page }) => {
  const calls = await setup(page, { weeks: 2 });
  await page.goto('/dashboard?view=weekly');
  const tasks = page.getByRole('region', { name: 'Việc nhỏ hôm nay' });
  await expect(tasks.getByRole('checkbox')).toHaveCount(1);
  await tasks.getByLabel('Tên việc mới').fill('Synthetic tea');
  await tasks.getByRole('button', { name: 'Thêm' }).click();
  await expect(tasks.getByRole('checkbox')).toHaveCount(2);
  await tasks.getByText('Synthetic tidy desk').click();
  await expect(tasks.getByText('Xong 1/2')).toBeVisible();
  expect(calls.goals).toEqual(['task-1 COMPLETED']);
  await page.screenshot({ path: test.info().outputPath('tasks.png'), fullPage: true });
});

test('notes point to the consent screen while thinking patterns are off', async ({ page }) => {
  await setup(page, { weeks: 2, patternsOff: true });
  await page.goto('/dashboard?view=weekly');
  const notes = page.getByRole('region', { name: 'AI nhận định về bạn' });
  await expect(notes.getByText('Phần này đang tắt.')).toBeVisible();
  await expect(notes.getByRole('link', { name: 'Xem và bật ở Góc thấu hiểu' })).toHaveAttribute('href', '/insight');
  await expect(notes.getByRole('article')).toHaveCount(0);
});

test('habit days follow the schedule and save to the API', async ({ page }) => {
  const calls = await setup(page, { weeks: 2 });
  await page.goto('/dashboard?view=weekly');
  const habits = page.getByRole('region', { name: 'Thói quen tuần này' });
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Hai' })).toHaveAttribute('aria-pressed', 'true');
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Ba' })).toBeDisabled();
  await expect(habits.getByRole('button', { name: 'Synthetic walk, Thứ Sáu' })).toBeDisabled();
  const today = habits.getByRole('button', { name: 'Synthetic walk, Thứ Tư' });
  await today.click();
  await expect(today).toHaveAttribute('aria-pressed', 'true');
  await today.click();
  await expect(today).toHaveAttribute('aria-pressed', 'false');
  expect(calls.completions).toEqual(['PUT 2026-12-16', 'DELETE 2026-12-16']);
});
