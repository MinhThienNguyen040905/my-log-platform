import { test, expect, type Page } from '@playwright/test';
import { openToolsDrawerIfNeeded } from './helpers/tools-drawer';

/** Tâm trạng và chỉ số của bài (UC-08, UC-10): web chỉ lưu những gì người dùng tự chọn. API giả lập, nội dung synthetic. */
const ENTRY_ID = '01950000-0000-7000-8000-000000000301';
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

const USER_ID = '01950000-0000-7000-8000-000000000001';

async function mockApp(page: Page, moodCode: string | null, moodScore: number | null, metrics: object = {}) {
  const saved: Record<string, unknown>[] = [];
  const entry = { id: ENTRY_ID, title: 'Buổi sáng', occurredAt: '2026-10-01T01:00:00Z', localDate: '2026-10-01', timezone: 'UTC', location: null,
    contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Một ngày yên' }] }] },
    moodCode, moodScore, stressScore: null, energyScore: null, sleepMinutes: null, ...metrics, favorite: false, riskLevel: 'NONE', analysisStatus: 'PENDING',
    contentVersion: 1, rowVersion: 3, tags: [], photoUrl: null };
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  await page.route('**/api/backend/**', (route) => route.fulfill(json({ items: [] })));
  await page.route('**/api/me/consents**', (route) => route.fulfill(json([])));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: USER_ID, email: 'synthetic-user@example.test', displayName: 'Minh Anh', penName: 'Minh Anh',
    timezone: 'UTC', locale: 'vi', onboardingCompleted: true, onboardingGoals: [], canChangePassword: true, version: 1,
  })));
  await page.route('**/api/journal-tags**', (route) => route.fulfill(json([])));
  await page.route('**/api/journal-entries**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') { saved.push(request.postDataJSON()); return route.fulfill(json({ ...entry, rowVersion: 4 })); }
    return route.fulfill(json(new URL(request.url()).pathname.endsWith(ENTRY_ID) ? entry : { items: [entry], nextCursor: null }));
  });
  return saved;
}
async function openEntry(page: Page, moodCode: string | null, moodScore: number | null, metrics: object = {}) {
  const saved = await mockApp(page, moodCode, moodScore, metrics);
  await page.goto(`/journal-editor?id=${ENTRY_ID}`);
  await expect(page.locator('.ProseMirror')).toContainText('Một ngày yên');
  return saved;
}
const METRICS = ['moodScore', 'stressScore', 'energyScore', 'sleepMinutes'];
const slider = (page: Page) => page.getByRole('slider', { name: 'Cảm xúc hôm nay' });
async function save(page: Page) {
  await openToolsDrawerIfNeeded(page);
  await page.getByRole('button', { name: /Cất|Lưu|Cập nhật/ }).first().click();
}

for (const moodCode of [null, 'calm']) {
  test(`an entry with mood ${moodCode} shows no level and keeps its mood when saved`, async ({ page }) => {
    const saved = await openEntry(page, moodCode, null);
    await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Chưa chọn');
    await save(page);
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0]).not.toHaveProperty('moodCode');
    for (const field of METRICS) expect(saved[0]).not.toHaveProperty(field);
  });
}

test('a chosen mood is sent together with its score', async ({ page }) => {
  const saved = await openEntry(page, 'happy', 8);
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Vui');
  await slider(page).focus();
  await page.keyboard.press('Home');
  await save(page);
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ moodCode: 'very-bad', moodScore: 1.5 });
});

async function openMetrics(page: Page) {
  await openToolsDrawerIfNeeded(page);
  await page.getByRole('button', { name: /chỉ số/i }).first().click();
  return page.getByRole('dialog', { name: 'Chỉ số nhật ký' });
}

test('pressing the chosen mood again removes it from a saved entry', async ({ page }) => {
  const saved = await openEntry(page, 'happy', 8);
  await page.getByRole('button', { name: 'Vui', exact: true }).click();
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Chưa chọn');
  await save(page);
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ moodCode: '' });
  expect(saved[0]).not.toHaveProperty('moodScore');
});

test('a new entry saves no mood or numbers until the user picks them', async ({ page }) => {
  const saved = await mockApp(page, null, null);
  await page.goto('/journal-editor');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Chưa chọn');
  await page.locator('.ProseMirror').click();
  await page.keyboard.type('Synthetic page');
  await save(page);
  await expect.poll(() => saved.length).toBe(1);
  for (const field of ['moodCode', ...METRICS]) expect(saved[0]).not.toHaveProperty(field);
});

test('only the chosen number is sent, even when it is where the handle already stands', async ({ page }) => {
  const saved = await openEntry(page, null, null, { sleepMinutes: 420 });
  const dialog = await openMetrics(page);
  await expect(dialog.getByText('Chưa chọn')).toHaveCount(2);
  await expect(dialog.getByRole('button', { name: 'Bỏ chọn Giấc ngủ' })).toHaveCount(0);
  await dialog.getByRole('slider', { name: 'Năng lượng' }).fill('9');
  await dialog.getByRole('button', { name: 'Bỏ chọn Năng lượng' }).click();
  await dialog.getByRole('slider', { name: 'Áp lực' }).click();
  await expect(dialog.getByText('5.5/10')).toBeVisible();
  await dialog.getByRole('button', { name: 'Đóng chỉ số' }).click();
  await save(page);
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ stressScore: 5.5, sleepMinutes: 420 });
  expect(saved[0]).not.toHaveProperty('energyScore');
});

test('a draft from before this change keeps its text but not the prefilled numbers', async ({ page }) => {
  const saved = await mockApp(page, null, null);
  await page.addInitScript((userId) => {
    localStorage.setItem(`mylog_${userId}_draft_journal`, JSON.stringify({
      title: 'Nháp cũ', content: '<p>Synthetic draft</p>', mood: 'calm-joy', moodScore: 8, emotion: 'happy',
      stressScore: 3, energyScore: 4, sleepHours: 7.5, topics: [] }));
  }, USER_ID);
  await page.goto('/journal-editor');
  await expect(page.locator('.ProseMirror')).toContainText('Synthetic draft');
  await expect(slider(page)).toHaveAttribute('aria-valuetext', 'Chưa chọn');
  await save(page);
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ title: 'Nháp cũ', energyScore: 4 });
  for (const field of ['moodCode', 'moodScore', 'stressScore', 'sleepMinutes']) expect(saved[0]).not.toHaveProperty(field);
});
