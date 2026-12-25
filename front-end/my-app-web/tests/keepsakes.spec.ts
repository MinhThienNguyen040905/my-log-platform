import { test, expect, type Page, type Route } from '@playwright/test';

/** Hộp lưu giữ, thẻ báo thư và thẻ Lời nhắn (UC-18). API giả lập trong trình duyệt, chỉ dùng thư synthetic. */
const USER_ID = '01950000-0000-7000-8000-000000000001';
const letterId = (n: number) => `01950000-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`;

type Letter = {
  id: string; title: string | null; body: string; openOn: string | null; openedAt: string | null; dismissed: boolean; version: number;
};
const letter = (n: number, values: Partial<Letter>): Letter => ({
  id: letterId(n), title: `Thư ${n}`, body: `Nội dung ${n}`, openOn: null, openedAt: null, dismissed: false, version: 0, ...values,
});
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const problem = (status: number, detail: string) => ({
  status, contentType: 'application/problem+json', body: JSON.stringify({ code: 'CONFLICT', detail }),
});

/** A small in-memory copy of the backend rules the page relies on. */
async function mockApp(page: Page, letters: Letter[], options: { failCreate?: string; support?: boolean } = {}) {
  const requests: string[] = [];
  let dueCard = true;
  const today = new Date().toISOString().slice(0, 10);
  const summary = (item: Letter) => {
    const state = item.openedAt ? 'OPENED' : !item.openOn || item.openOn <= today ? 'READY' : 'SEALED';
    return { id: item.id, title: item.title, openOn: item.openOn, state, openedAt: item.openedAt, version: item.version,
      createdAt: '2026-10-01T00:00:00Z', showDueCard: dueCard && state === 'READY' && !!item.openOn && !item.dismissed };
  };
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  await page.route('**/api/backend/**', (route) => route.fulfill(problem(404, 'Not mocked')));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: USER_ID, email: 'synthetic-user@example.test', displayName: 'Minh Anh', penName: 'Minh Anh', timezone: 'UTC',
    locale: 'vi', onboardingCompleted: true, onboardingGoals: [], canChangePassword: true, version: 1,
  })));
  // Để lọt ra máy chủ thật thì token giả bị từ chối và phiên bị xóa giữa chừng.
  await page.route('**/api/journal-entries**', (route) => route.fulfill(json({ items: [], nextCursor: null })));
  await page.route('**/api/backend/dashboard**', (route) => route.fulfill(json({
    range: '30d', from: '2026-10-12', to: '2026-11-11', timezone: 'UTC', timeline: [], topMoods: [], topEmotions: [], topTopics: [],
    currentJournalStreak: 0, longestJournalStreak: 0, journalEntryCount: 0, moodSampleSize: 0,
  })));
  await page.route('**/api/backend/keepsakes/preferences', (route) => {
    if (route.request().method() === 'PUT') dueCard = route.request().postDataJSON().letterDueCard;
    return route.fulfill(json({ letterDueCard: dueCard }));
  });
  await page.route('**/api/backend/keepsakes/letters**', async (route: Route) => {
    const request = route.request();
    const [, id, action] = new URL(request.url()).pathname.match(/letters(?:\/([^:]+))?(?::(.+))?$/) ?? [];
    const item = letters.find((candidate) => candidate.id === id);
    if (request.method() !== 'GET') requests.push(`${request.method()} ${action ?? ''}`.trim());
    if (!id && request.method() === 'GET') return route.fulfill(json({ items: letters.map(summary) }));
    if (!id) {
      if (options.failCreate) return route.fulfill(problem(409, options.failCreate));
      const input = request.postDataJSON();
      const created = letter(50 + letters.length, { title: input.title ?? null, body: input.body, openOn: input.openOn });
      letters.unshift(created);
      return route.fulfill(json({ letter: summary(created), body: null, showSupport: !!options.support }, 201));
    }
    if (!item) return route.fulfill(problem(404, 'Not found'));
    if (action === 'open') {
      if (summary(item).state === 'SEALED' && !request.postDataJSON().early) return route.fulfill(problem(409, 'LETTER_NOT_DUE'));
      item.openedAt ??= '2026-11-11T00:00:00Z';
      return route.fulfill(json({ letter: summary(item), body: item.body, showSupport: !!options.support }));
    }
    if (action === 'dismiss-card') { item.dismissed = true; return route.fulfill({ status: 204 }); }
    if (request.method() === 'DELETE') { letters.splice(letters.indexOf(item), 1); return route.fulfill({ status: 204 }); }
    if (request.headers()['if-match'] !== `"${item.version}"`) return route.fulfill(problem(409, 'Stale'));
    const input = request.postDataJSON();
    if (input.title !== undefined) item.title = input.title || null;
    if (input.body !== undefined) item.body = input.body;
    if (input.openOn) item.openOn = input.openOn;
    if (input.anytime) item.openOn = null;
    item.version += 1;
    return route.fulfill(json({ letter: summary(item), body: item.openedAt ? item.body : null, showSupport: false }));
  });
  return requests;
}

test('viết thư, cất vào phong bì, mở sớm có hỏi lại, sửa và xóa', async ({ page }) => {
  const requests = await mockApp(page, []);
  await page.goto('/keepsakes');
  await expect(page.getByText('Chưa có lá thư nào.')).toBeVisible();

  await page.getByRole('button', { name: 'Cất thư' }).click();
  await expect(page.getByText('Bạn viết vài chữ rồi hãy cất nhé.')).toBeVisible();
  await page.getByLabel('Tiêu đề phong bì').fill('Gửi mùa hè');
  await page.getByLabel('Lá thư', { exact: true }).fill('Dòng một\nDòng hai');
  await page.getByRole('button', { name: 'Chọn ngày' }).click();
  await page.getByRole('button', { name: 'Cất thư' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Chọn một ngày sau hôm nay' })).toBeVisible();
  await page.getByRole('button', { name: '1 năm nữa' }).click();
  await page.getByRole('button', { name: 'Cất thư' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã cất thư. Hẹn bạn' })).toBeVisible();
  await expect(page.getByLabel('Lá thư', { exact: true })).toHaveValue('');

  const card = page.getByRole('listitem').filter({ hasText: 'Gửi mùa hè' });
  await expect(card.getByText('Dòng một')).toHaveCount(0);
  await card.getByRole('button', { name: 'Mở sớm' }).click();
  await expect(card.getByText(/Vẫn mở bây giờ chứ/)).toBeVisible();
  await card.getByRole('button', { name: 'Để dành' }).click();
  expect(requests).toEqual(['POST']);
  await card.getByRole('button', { name: 'Mở sớm' }).click();
  await card.getByRole('button', { name: 'Mở luôn' }).click();
  await expect(card.getByText('Dòng hai')).toBeVisible();

  await card.getByRole('button', { name: 'Sửa thư' }).click();
  await card.getByLabel('Lá thư', { exact: true }).fill('Bản đã sửa');
  await card.getByRole('button', { name: 'Lưu' }).click();
  await expect(card.getByText('Bản đã sửa')).toBeVisible();
  await card.getByRole('button', { name: 'Gấp lại' }).click();
  await expect(card.getByText('Bản đã sửa')).toHaveCount(0);

  await card.getByRole('button', { name: 'Xóa' }).click();
  await card.getByRole('button', { name: 'Xóa' }).click();
  await expect(card).toHaveCount(0);
});

test('lưu lỗi thì giữ nguyên chữ đang viết', async ({ page }) => {
  await mockApp(page, [], { failCreate: 'LETTER_LIMIT_REACHED' });
  await page.goto('/keepsakes');
  await page.getByLabel('Lá thư', { exact: true }).fill('Đừng mất nhé');
  await page.getByRole('button', { name: 'Cất thư' }).click();
  await expect(page.getByText('Hộp đã đủ 200 lá thư.')).toBeVisible();
  await expect(page.getByLabel('Lá thư', { exact: true })).toHaveValue('Đừng mất nhé');
});

test('thư có dấu hiệu nguy cơ vẫn được cất và hiện hỗ trợ ngay; nguồn hỗ trợ luôn mở được', async ({ page }) => {
  await mockApp(page, [], { support: true });
  await page.route('**/api/v1/safety/resources**', (route) => route.fulfill(json([])));
  await page.goto('/keepsakes');
  await page.getByRole('button', { name: 'Nguồn hỗ trợ' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
  await page.getByLabel('Lá thư', { exact: true }).fill('Thư giả định');
  await page.getByRole('button', { name: 'Cất thư' }).click();
  await expect(page.getByRole('dialog', { name: 'Bạn không phải đơn độc lúc này' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng', exact: true }).click();
  await expect(page.getByRole('listitem')).toHaveCount(1);
});

test('đổi ngày mở mà không mở thư', async ({ page }) => {
  const requests = await mockApp(page, [letter(1, { openOn: '2030-01-31' })]);
  await page.goto('/keepsakes');
  const card = page.getByRole('listitem');
  await card.getByRole('button', { name: 'Đổi ngày' }).click();
  await expect(card.getByLabel('Ngày mở')).toHaveValue('2030-01-31');
  await card.getByRole('button', { name: 'Lúc nào cũng được' }).click();
  await card.getByRole('button', { name: 'Lưu' }).click();
  await expect(card.getByText('Mở lúc nào cũng được.')).toBeVisible();
  expect(requests).toEqual(['PATCH']);
});

test('Tổng quan báo thư đến ngày, đóng được và tắt hẳn được', async ({ page }) => {
  await mockApp(page, [letter(1, { title: 'Đến hẹn', openOn: '2026-01-01' }), letter(2, { openOn: '2099-01-01' })]);
  await page.goto('/dashboard');
  const card = page.getByRole('complementary', { name: 'Bạn có một lá thư đã đến ngày mở.' });
  await expect(card).toContainText('Đến hẹn');
  await card.getByRole('button', { name: 'Đóng thẻ báo thư' }).click();
  await expect(card).toHaveCount(0);
  await page.goto('/keepsakes');
  const setting = page.getByLabel('Báo trên Tổng quan khi thư đến ngày mở');
  await setting.click();
  await expect(setting).not.toBeChecked();
  await expect(setting).toBeEnabled();
});

test('thẻ Lời nhắn chỉ có thư mở được hôm nay và giữ nguyên bài đang viết', async ({ page }) => {
  await mockApp(page, [letter(1, { title: 'Còn niêm phong', openOn: '2099-01-01' }),
    letter(2, { title: 'Mở sớm rồi', openOn: '2099-01-01', openedAt: '2026-10-02T00:00:00Z' }), letter(3, { title: 'Tùy lúc', body: 'Chào mình' })]);
  await page.goto('/journal-editor');
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await editor.click();
  await page.keyboard.type('Đang viết dở');
  const tools = page.getByRole('button', { name: 'Công cụ dịu', exact: true });
  if (!(await tools.isVisible())) await page.getByRole('button', { name: /công cụ/i }).first().click();
  await tools.click();
  await page.getByRole('tab', { name: 'Lời nhắn' }).click();
  const panel = page.getByRole('tabpanel');
  await panel.getByRole('button', { name: /Tùy lúc/ }).click();
  await expect(panel.getByText('Chào mình')).toBeVisible();
  await expect(panel.getByText('Còn niêm phong')).toHaveCount(0);
  await expect(panel.getByText('Mở sớm rồi')).toHaveCount(0);
  await expect(panel.getByRole('link', { name: /Mở Hộp lưu giữ/ })).toHaveAttribute('target', '_blank');
  await expect(editor).toContainText('Đang viết dở');
});
