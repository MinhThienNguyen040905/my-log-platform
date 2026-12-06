import { test, expect, type Page } from '@playwright/test';
import sharp from 'sharp';

test.use({ channel: 'chrome' });

let png: Buffer;
const avatarUrl = 'https://images.example.test/synthetic-avatar.jpg';
let jpeg: Buffer;
test.beforeAll(async () => {
  const image = sharp({ create: { width: 32, height: 32, channels: 3, background: '#b7ff32' } });
  png = await image.png().toBuffer();
  jpeg = await image.jpeg().toBuffer();
});

async function setup(page: Page, options: { existing?: boolean; fail?: boolean } = {}) {
  await page.route(avatarUrl, route => route.fulfill({ contentType: 'image/jpeg', body: jpeg }));
  const state = {
    userId: '01950000-0000-7000-8000-000000000999', displayName: 'Synthetic user', penName: 'Synthetic',
    email: 'avatar@example.test', onboardingGoals: [], timezone: 'Asia/Ho_Chi_Minh', locale: 'vi',
    onboardingCompletedAt: '2026-12-01T00:00:00Z', mascot: 'off', version: 1,
    avatarUrl: options.existing ? avatarUrl : null,
  };
  const calls: { method: string; version: string | undefined; multipart: boolean }[] = [];
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-avatar-session', url: test.info().project.use.baseURL as string }]);
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: state }));
  await page.route('**/api/me', (route) => route.fulfill({ json: state }));
  await page.route('**/api/journal-entries**', (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  await page.route('**/api/backend/dashboard**', (route) => route.fulfill({ json: {
    range: '30d', timezone: state.timezone, journalEntryCount: 0, currentJournalStreak: 0,
    timeline: [], topTopics: [], emotionDistribution: [],
  } }));
  await page.route('**/api/me/avatar', async (route) => {
    const request = route.request();
    calls.push({ method: request.method(), version: request.headers()['if-match'], multipart: (request.headers()['content-type'] ?? '').startsWith('multipart/form-data;') });
    if (options.fail) { await route.fulfill({ status: 409, json: { detail: 'Profile conflict' } }); return; }
    state.version++;
    state.avatarUrl = request.method() === 'DELETE' ? null : avatarUrl;
    await route.fulfill({ json: state });
  });
  await page.goto('/setting?tab=profile');
  const card = page.getByRole('region', { name: 'Ảnh đại diện', exact: true });
  await expect(card).toBeVisible();
  return { card, calls, state };
}

test('preview and cancel do not upload; saving updates the navbar and survives reload; removing restores the default', async ({ page }) => {
  const { card, calls } = await setup(page);
  const photo = card.getByRole('img', { name: 'Ảnh đại diện của bạn' });
  const file = { name: 'synthetic.png', mimeType: 'image/png', buffer: png };
  await card.getByLabel('Chọn ảnh', { exact: true }).setInputFiles(file);
  await expect(photo).toHaveAttribute('src', /^blob:/);
  expect(calls).toHaveLength(0);
  await card.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(photo).toHaveAttribute('src', /avatar\.png/);
  expect(calls).toHaveLength(0);
  await card.getByLabel('Chọn ảnh', { exact: true }).setInputFiles(file);
  await card.getByRole('button', { name: 'Lưu ảnh đại diện', exact: true }).click();
  await expect(card.getByRole('status')).toHaveText('Đã cập nhật ảnh đại diện.');
  await expect(photo).toHaveAttribute('src', avatarUrl);
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(32);
  await expect(page.locator('header').getByAltText('User Avatar').first()).toHaveAttribute('src', avatarUrl);
  expect(calls).toEqual([{ method: 'PUT', version: '"1"', multipart: true }]);
  await page.screenshot({ path: test.info().outputPath('profile-avatar.png'), fullPage: true });
  await page.reload();
  await expect(photo).toHaveAttribute('src', avatarUrl);
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(32);
  await card.getByRole('button', { name: 'Xóa ảnh đại diện', exact: true }).click();
  await expect(card.getByRole('status')).toHaveText('Đã trở về ảnh mặc định.');
  await expect(photo).toHaveAttribute('src', /avatar\.png/);
  expect(calls[1]).toMatchObject({ method: 'DELETE', version: '"2"' });
});

test('invalid type and oversized images are rejected before a request is sent', async ({ page }) => {
  const { card, calls } = await setup(page);
  for (const file of [
    { name: 'fake.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') },
    { name: 'oversized.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
  ]) {
    await card.getByLabel('Chọn ảnh', { exact: true }).setInputFiles(file);
    await expect(card.getByRole('alert')).toContainText('không quá 5 MB');
  }
  expect(calls).toHaveLength(0);
});

test('version conflict keeps the saved photo, reloads the profile and requires a new selection', async ({ page }) => {
  const { card, calls } = await setup(page, { existing: true, fail: true });
  await card.getByLabel('Chọn ảnh', { exact: true }).setInputFiles({ name: 'synthetic.png', mimeType: 'image/png', buffer: png });
  await card.getByRole('button', { name: 'Lưu ảnh đại diện', exact: true }).click();
  await expect(card.getByRole('alert')).toContainText('thay đổi ở nơi khác');
  await expect(card.getByRole('img', { name: 'Ảnh đại diện của bạn' })).toHaveAttribute('src', avatarUrl);
  await expect(card.getByRole('button', { name: 'Lưu ảnh đại diện', exact: true })).toHaveCount(0);
  expect(calls).toHaveLength(1);
});
