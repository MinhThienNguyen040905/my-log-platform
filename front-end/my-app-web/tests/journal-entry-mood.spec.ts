import { test, expect, type Page } from '@playwright/test';
import { openToolsDrawerIfNeeded } from './helpers/tools-drawer';

/** Tâm trạng khi sửa bài (UC-10): bài không có tâm trạng không bị gán "Bình thường". API giả lập, nội dung synthetic. */
const ENTRY_ID = '01950000-0000-7000-8000-000000000301';
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function openEntry(page: Page, moodCode: string | null, moodScore: number | null) {
  const saved: Record<string, unknown>[] = [];
  const entry = { id: ENTRY_ID, title: 'Buổi sáng', occurredAt: '2026-10-01T01:00:00Z', localDate: '2026-10-01', timezone: 'UTC', location: null,
    contentJson: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Một ngày yên' }] }] },
    moodCode, moodScore, stressScore: null, energyScore: null, sleepMinutes: null, favorite: false, riskLevel: 'NONE', analysisStatus: 'PENDING',
    contentVersion: 1, rowVersion: 3, tags: [], photoUrl: null };
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  await page.route('**/api/backend/**', (route) => route.fulfill(json({ items: [] })));
  await page.route('**/api/me/consents**', (route) => route.fulfill(json([])));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: '01950000-0000-7000-8000-000000000001', email: 'synthetic-user@example.test', displayName: 'Minh Anh', penName: 'Minh Anh',
    timezone: 'UTC', locale: 'vi', onboardingCompleted: true, onboardingGoals: [], canChangePassword: true, version: 1,
  })));
  await page.route('**/api/journal-tags**', (route) => route.fulfill(json([])));
  await page.route('**/api/journal-entries**', (route) => {
    const request = route.request();
    if (request.method() !== 'GET') { saved.push(request.postDataJSON()); return route.fulfill(json({ ...entry, rowVersion: 4 })); }
    return route.fulfill(json(new URL(request.url()).pathname.endsWith(ENTRY_ID) ? entry : { items: [entry], nextCursor: null }));
  });
  await page.goto(`/journal-editor?id=${ENTRY_ID}`);
  await expect(page.locator('.ProseMirror')).toContainText('Một ngày yên');
  return saved;
}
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
    expect(saved[0]).not.toHaveProperty('moodScore');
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
