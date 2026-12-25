import { test, expect, type Page, type Route } from '@playwright/test';
import { openToolsDrawerIfNeeded } from './helpers/tools-drawer';

/** Hộp lưu giữ, thẻ báo thư và thẻ Lời nhắn (UC-18, UC-19, UC-33). API giả lập trong trình duyệt, chỉ dùng nội dung synthetic. */
const USER_ID = '01950000-0000-7000-8000-000000000001';
const letterId = (n: number) => `01950000-0000-7000-8000-0000000001${String(n).padStart(2, '0')}`;

type Letter = {
  id: string; title: string | null; body: string; openOn: string | null; openedAt: string | null; dismissed: boolean; version: number;
};
const letter = (n: number, values: Partial<Letter>): Letter => ({
  id: letterId(n), title: `Thư ${n}`, body: `Nội dung ${n}`, openOn: null, openedAt: null, dismissed: false, version: 0, ...values,
});
type Win = { id: string; text: string; occurredOn: string; journalEntryId: string | null; version: number; source: string };
const win = (n: number, values: Partial<Win> = {}): Win => ({
  id: `01950000-0000-7000-8000-0000000002${String(n).padStart(2, '0')}`, text: `Việc ${n}`, occurredOn: '2026-10-01', journalEntryId: null, version: 0, source: 'USER', ...values,
});
const ENTRY = { id: '01950000-0000-7000-8000-000000000301', title: 'Buổi sáng', occurredAt: '2026-10-01T01:00:00Z', localDate: '2026-10-01',
  moodCode: null, favorite: false, riskLevel: 'NORMAL', analysisStatus: 'PENDING', rowVersion: 0 };
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const problem = (status: number, detail: string) => ({
  status, contentType: 'application/problem+json', body: JSON.stringify({ code: 'CONFLICT', detail }),
});

/** A small in-memory copy of the backend rules the page relies on. */
async function mockApp(page: Page, letters: Letter[], options: { failCreate?: string; support?: boolean; wins?: Win[]; pageSize?: number; earned?: string[]; recorded?: string[]; fromJournal?: boolean; aiOff?: boolean } = {}) {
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
  await page.route('**/api/journal-entries**', (route) => route.fulfill(json({ items: [ENTRY], nextCursor: null })));
  await page.route('**/api/backend/dashboard**', (route) => route.fulfill(json({
    range: '30d', from: '2026-10-12', to: '2026-11-11', timezone: 'UTC', timeline: [], topMoods: [], topEmotions: [], topTopics: [],
    currentJournalStreak: 0, longestJournalStreak: 0, journalEntryCount: 0, moodSampleSize: 0,
  })));
  await page.route('**/api/backend/keepsakes/preferences', (route) => {
    if (route.request().method() === 'PUT') dueCard = route.request().postDataJSON().letterDueCard;
    return route.fulfill(json({ letterDueCard: dueCard, journalWinsAvailable: !!options.fromJournal }));
  });
  // Like the server: sentences from the journal are visible only while the user agrees to it.
  let journalWins = false;
  await page.route('**/api/me/consents**', (route) => {
    if (route.request().method() === 'PUT') {
      requests.push(`consent ${route.request().url().split('/').pop()} ${route.request().postData()}`);
      journalWins = route.request().postDataJSON().granted;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill(json([{ type: 'AI_PROCESSING', documentVersion: 'v1', granted: !options.aiOff, decidedAt: '2026-10-01T00:00:00Z' },
      { type: 'SMALL_WINS', documentVersion: 'sw-v1', granted: journalWins, decidedAt: '2026-10-01T00:00:00Z' }]));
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
  // Achievements: what was reached, and what an earlier visit has already recorded.
  const recorded = new Set(options.recorded ?? []);
  const items = () => [...recorded].map((code) => ({ code, earnedOn: '2026-10-05' }));
  await page.route('**/api/backend/keepsakes/achievements', (route) => route.fulfill(json({ earned: items() })));
  await page.route('**/api/backend/keepsakes/achievements:refresh', (route) => {
    const newlyEarned = (options.earned ?? []).filter((code) => !recorded.has(code));
    newlyEarned.forEach((code) => recorded.add(code));
    return route.fulfill(json({ earned: items(), newlyEarned, summary: { firstEntryOn: recorded.size ? '2026-10-05' : null,
      writingDays: recorded.size ? 7 : 0, habitCompletions: 0, wins: 0 } }));
  });
  const motivation = { text: null as string | null, version: 0 };
  await page.route('**/api/backend/keepsakes/motivation', (route) => {
    if (route.request().method() === 'PUT') {
      if (route.request().headers()['if-match'] !== `"${motivation.version}"`) return route.fulfill(problem(409, 'Stale'));
      motivation.text = route.request().postDataJSON().text.trim() || null;
      motivation.version += 1;
    }
    return route.fulfill(json(motivation));
  });
  const wins = options.wins ?? [];
  await page.route('**/api/backend/keepsakes/wins**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    const id = url.pathname.match(/wins\/(.+)$/)?.[1];
    if (request.method() === 'GET') {
      const start = Number(url.searchParams.get('cursor') ?? 0);
      const end = start + (options.pageSize ?? 50);
      const shown = wins.filter((item) => item.source === 'USER' || journalWins);
      return route.fulfill(json({ items: shown.slice(start, end), nextCursor: end < shown.length ? String(end) : null }));
    }
    const input = request.postDataJSON();
    requests.push(`${request.method()} win ${JSON.stringify(input)}`);
    if (!id) {
      if (options.failCreate) return route.fulfill(problem(409, options.failCreate));
      wins.unshift(win(50 + wins.length, input));
      return route.fulfill(json(wins[0], 201));
    }
    const item = wins.find((candidate) => candidate.id === id);
    if (!item) return route.fulfill(problem(404, 'Not found'));
    if (request.method() === 'DELETE') { wins.splice(wins.indexOf(item), 1); return route.fulfill({ status: 204 }); }
    const { unlinkEntry, ...changes } = input;
    Object.assign(item, changes, unlinkEntry ? { journalEntryId: null } : {}, { version: item.version + 1, source: 'USER' });
    return route.fulfill(json(item));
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
  await openToolsDrawerIfNeeded(page);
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

test('tiến bộ nhỏ: ghi, gắn bài, sửa, gỡ liên kết và xóa', async ({ page }) => {
  const requests = await mockApp(page, []);
  await page.goto('/keepsakes');
  await page.getByLabel('Lá thư', { exact: true }).fill('Thư viết dở');
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  await expect(page.getByText('Chưa có gì ở đây.')).toBeVisible();
  await page.getByRole('button', { name: 'Lưu lại' }).click();
  await expect(page.getByText('Bạn viết vài chữ rồi hãy lưu nhé.')).toBeVisible();

  await page.getByLabel('Bạn đã làm được gì?').fill('Đi bộ mười phút');
  await page.getByLabel('Ngày', { exact: true }).fill('2099-01-01');
  await page.getByRole('button', { name: 'Lưu lại' }).click();
  await expect(page.getByText('Chọn hôm nay hoặc một ngày đã qua.')).toBeVisible();
  expect(requests).toEqual([]);
  await page.getByLabel('Ngày', { exact: true }).fill('2026-10-02');
  await page.getByRole('button', { name: 'Gắn với bài nhật ký' }).click();
  await page.getByRole('combobox', { name: 'Bài nhật ký' }).selectOption(ENTRY.id);
  await page.getByRole('button', { name: 'Lưu lại' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu.' })).toBeVisible();
  await expect(page.getByLabel('Bạn đã làm được gì?')).toHaveValue('');

  const item = page.getByRole('listitem').filter({ hasText: 'Đi bộ mười phút' });
  await expect(item.getByRole('link', { name: 'Xem bài nhật ký' })).toHaveAttribute('href', `/journal-editor?id=${ENTRY.id}`);
  await item.getByRole('button', { name: 'Sửa' }).click();
  const edited = page.getByRole('listitem');
  await edited.getByLabel('Bạn đã làm được gì?').fill('Đi bộ hai mươi phút');
  await edited.getByRole('combobox', { name: 'Bài nhật ký' }).selectOption('');
  await edited.getByRole('button', { name: 'Lưu' }).click();
  await expect(edited.getByText('Đi bộ hai mươi phút')).toBeVisible();
  await expect(edited.getByRole('link')).toHaveCount(0);
  expect(requests.at(-1)).toContain('"unlinkEntry":true');

  await edited.getByRole('button', { name: 'Xóa' }).click();
  await edited.getByRole('button', { name: 'Giữ lại' }).click();
  await edited.getByRole('button', { name: 'Xóa' }).click();
  await edited.getByRole('button', { name: 'Xóa' }).click();
  await expect(page.getByText('Chưa có gì ở đây.')).toBeVisible();

  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).press('ArrowLeft');
  await expect(page.getByLabel('Lá thư', { exact: true })).toHaveValue('Thư viết dở');
});

test('chữ gõ trong lúc đang lưu không bị xóa', async ({ page }) => {
  await mockApp(page, []);
  let release = () => {};
  const saving = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/backend/keepsakes/**', async (route) => {
    if (route.request().method() === 'POST') await saving;
    await route.fallback();
  });
  await page.goto('/keepsakes');
  const body = page.getByLabel('Lá thư', { exact: true });
  await body.fill('Thư một');
  await page.getByRole('button', { name: 'Cất thư' }).click();
  await body.fill('Thư hai');
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  const text = page.getByLabel('Bạn đã làm được gì?');
  await text.fill('Việc một');
  await page.getByRole('button', { name: 'Lưu lại' }).click();
  await text.fill('Việc hai');
  release();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu.' })).toBeVisible();
  await expect(text).toHaveValue('Việc hai');
  await page.getByRole('tab', { name: 'Thư' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã cất thư.' })).toBeVisible();
  await expect(body).toHaveValue('Thư hai');
});

test('tiến bộ nhỏ: xem thêm trang sau, lưu lỗi giữ nguyên chữ, không tràn ngang ở 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 760 });
  await mockApp(page, [], { wins: [win(1), win(2, { text: 'x'.repeat(500) }), win(3)], pageSize: 2, failCreate: 'WIN_LIMIT_REACHED' });
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Xem thêm' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('button', { name: 'Xem thêm' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gắn với bài nhật ký' }).click();
  await page.getByLabel('Bạn đã làm được gì?').fill('Đừng mất nhé');
  await page.getByRole('button', { name: 'Lưu lại' }).click();
  await expect(page.getByText('Hộp đã đủ 1.000 điều.')).toBeVisible();
  await expect(page.getByLabel('Bạn đã làm được gì?')).toHaveValue('Đừng mất nhé');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});

test('thẻ Lời nhắn hiện từng tiến bộ nhỏ một và ẩn phần thư khi không có thư', async ({ page }) => {
  await mockApp(page, [], { wins: [win(1), win(2)] });
  await page.goto('/journal-editor');
  const tools = page.getByRole('button', { name: 'Công cụ dịu', exact: true });
  await openToolsDrawerIfNeeded(page);
  await tools.click();
  await page.getByRole('tab', { name: 'Lời nhắn' }).click();
  const note = page.getByRole('tabpanel').getByRole('region', { name: 'Một điều bạn đã làm được' });
  await expect(note.getByText(/^Việc [12]$/)).toHaveCount(1);
  const first = await note.getByText(/^Việc [12]$/).innerText();
  await note.getByRole('button', { name: 'Xem điều khác' }).click();
  await expect(note.getByText(first === 'Việc 1' ? 'Việc 2' : 'Việc 1', { exact: true })).toBeVisible();
  await expect(page.getByText('Thư mở được hôm nay')).toHaveCount(0);
});

test('thành tựu: chỉ hiện cái đã đạt, lần đầu một lời chúc mừng, không báo lại', async ({ page }) => {
  await mockApp(page, [], { earned: ['FIRST_ENTRY', 'DAYS_7', 'CODE_FROM_THE_FUTURE'] });
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Thành tựu' });
  await expect(panel.getByRole('status')).toHaveCount(1);
  await expect(panel.getByRole('status')).toContainText('Đây là những gì bạn đã làm được từ trước đến nay.');
  await expect(panel.getByText('Trang đầu tiên')).toBeVisible();
  await expect(panel.getByText('7 ngày viết', { exact: true })).toBeVisible();
  await expect(panel.getByText('7 ngày bạn đã viết.')).toBeVisible();
  await expect(panel).not.toContainText(/30 ngày|còn \d+|0 lần|CODE_FROM/);
  await page.getByRole('tab', { name: 'Thư' }).click();
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  await expect(panel.getByRole('status')).toBeEmpty();
  await expect(panel.getByText('Trang đầu tiên')).toBeVisible();
});

test('thành tựu: chưa có gì thì chào, thêm một cái thì gọi tên', async ({ page }) => {
  const earned: string[] = [];
  await mockApp(page, [], { earned, recorded: [] });
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Thành tựu' });
  await expect(panel.getByText('Chào bạn.')).toBeVisible();
  await expect(panel.getByRole('listitem')).toHaveCount(0);
  earned.push('FIRST_LETTER');
  await page.getByRole('tab', { name: 'Thư' }).click();
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  await expect(panel.getByRole('status')).toHaveText('Bạn vừa có thêm một huy chương: Lá thư đầu tiên.');
});

test('câu "Vì sao mình bắt đầu": viết, sửa, bản ở nơi khác thì giữ chữ, xóa trắng thì bỏ', async ({ page }) => {
  await mockApp(page, []);
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  const panel = page.getByRole('tabpanel', { name: 'Thành tựu' });
  await panel.getByRole('button', { name: 'Viết một câu' }).click();
  const field = panel.getByRole('textbox', { name: 'Vì sao mình bắt đầu' });
  await field.fill('Để hiểu mình hơn');
  await panel.getByRole('button', { name: 'Lưu' }).click();
  await expect(panel.getByText('Để hiểu mình hơn')).toBeVisible();
  await panel.getByRole('button', { name: 'Sửa câu này' }).click();
  await page.evaluate(() => fetch('/api/backend/keepsakes/motivation', { method: 'PUT', headers: { 'If-Match': '"1"' }, body: '{"text":"Nơi khác"}' }));
  await field.fill('Bản của mình');
  await panel.getByRole('button', { name: 'Lưu' }).click();
  await expect(panel.getByRole('alert')).toContainText('thay đổi ở nơi khác');
  await expect(field).toHaveValue('Bản của mình');
  await panel.getByRole('button', { name: 'Lưu' }).click();
  await expect(panel.getByText('Bản của mình')).toBeVisible();
  await panel.getByRole('button', { name: 'Sửa câu này' }).click();
  await field.fill('');
  await panel.getByRole('button', { name: 'Lưu' }).click();
  await expect(panel.getByRole('button', { name: 'Viết một câu' })).toBeVisible();
});

test('thẻ Lời nhắn hiện thành tựu đã ghi nhận mà không làm mất lời chúc mừng', async ({ page }) => {
  await mockApp(page, [], { recorded: ['FIRST_ENTRY'], earned: ['FIRST_ENTRY', 'WINS_5'] });
  await page.goto('/journal-editor');
  await openToolsDrawerIfNeeded(page);
  await page.getByRole('button', { name: 'Công cụ dịu', exact: true }).click();
  await page.getByRole('tab', { name: 'Lời nhắn' }).click();
  const notes = page.getByRole('tabpanel').getByRole('region', { name: 'Thành tựu' });
  await expect(notes.getByRole('listitem')).toHaveCount(1);
  await expect(notes.getByText('Trang đầu tiên')).toBeVisible();
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Thành tựu' }).click();
  await expect(page.getByRole('status').filter({ hasText: '5 tiến bộ nhỏ' })).toBeVisible();
});

test('tiến bộ nhỏ từ nhật ký: bật thì hiện thẳng, sửa thành của mình, bỏ được, tắt thì mất', async ({ page }) => {
  const requests = await mockApp(page, [], { fromJournal: true, wins: [
    win(1, { text: 'Mình đã nói không với việc thêm.', journalEntryId: ENTRY.id, source: 'JOURNAL' }),
    win(2, { text: 'Mình đã ngủ sớm.', source: 'JOURNAL' }), win(3, { text: 'Tự ghi' }), win(4, { text: 'Mình đã gọi cho mẹ.', source: 'JOURNAL' })] });
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  const box = page.getByRole('checkbox', { name: 'Hiện tiến bộ nhỏ từ nhật ký' });
  await expect(box).not.toBeChecked();
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await box.click();
  await expect(box).toBeChecked();
  expect(requests.at(-1)).toBe('consent SMALL_WINS {"documentVersion":"sw-v1","granted":true}');
  await expect(page.getByRole('listitem')).toHaveCount(4);
  const found = page.getByRole('listitem').filter({ hasText: 'nói không' });
  await expect(found.getByText('Từ nhật ký')).toBeVisible();
  await expect(found.getByRole('link', { name: 'Xem bài nhật ký' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Tự ghi' }).getByText('Từ nhật ký')).toHaveCount(0);
  // Không có bước xác nhận nào.
  await expect(page.getByRole('button', { name: /Bỏ qua|Xác nhận/ })).toHaveCount(0);

  await found.getByRole('button', { name: 'Sửa' }).click();
  await page.getByRole('listitem').getByLabel('Bạn đã làm được gì?').fill('Mình biết nói không.');
  await page.getByRole('listitem').getByRole('button', { name: 'Lưu' }).click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Mình biết nói không.' }).getByText('Từ nhật ký')).toHaveCount(0);

  const other = page.getByRole('listitem').filter({ hasText: 'ngủ sớm' });
  await other.getByRole('button', { name: 'Xóa' }).click();
  await expect(other.getByText('không lấy câu nào từ bài đó nữa')).toBeVisible();
  await other.getByRole('button', { name: 'Xóa' }).click();
  await expect(other).toHaveCount(0);

  await box.click();
  await expect(box).not.toBeChecked();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByText('Mình đã gọi cho mẹ.')).toHaveCount(0);
});

test('tiến bộ nhỏ từ nhật ký: máy chủ chưa có thì không hiện công tắc; thiếu quyền phân tích thì nhắc', async ({ page }) => {
  await mockApp(page, []);
  await page.goto('/keepsakes');
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  await expect(page.getByText('Chưa có gì ở đây.')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Hiện tiến bộ nhỏ từ nhật ký' })).toHaveCount(0);
  await page.unrouteAll();
  await mockApp(page, [], { fromJournal: true, aiOff: true });
  await page.reload();
  await page.getByRole('tab', { name: 'Tiến bộ nhỏ' }).click();
  await page.getByRole('checkbox', { name: 'Hiện tiến bộ nhỏ từ nhật ký' }).click();
  await expect(page.getByText('Phần này cần bật thêm Phân tích bài viết.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Mở Cài đặt' })).toBeVisible();
});
