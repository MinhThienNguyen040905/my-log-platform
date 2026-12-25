import { test, expect, type Page } from '@playwright/test';

const id = (n: number) => `01950000-0000-7000-8000-${String(n).padStart(12, '0')}`;
const user = (n: number, status = 'ACTIVE') => ({
  id: id(n), status, createdAt: '2026-11-01T00:00:00Z', lastLoginAt: null, version: 1,
  plan: 'FREE', planExpiresAt: null, effectivePlan: 'FREE',
});
const json = (body: unknown, status = 200) => ({ status, contentType: 'application/json', body: JSON.stringify(body) });
const problem = (status: number, detail: string) =>
  ({ status, contentType: 'application/problem+json', body: JSON.stringify({ status, detail }) });

async function signIn(page: Page, adminPermissions: string[]) {
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  // Requests a test does not mock must not reach the real BFF: it would drop the synthetic cookie.
  await page.route('**/api/backend/**', (route) => route.fulfill(problem(404, 'Not mocked')));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: id(1), email: 'synthetic-admin@example.test', displayName: 'Admin', penName: 'Admin',
    timezone: 'Asia/Ho_Chi_Minh', locale: 'vi', onboardingCompleted: true, onboardingGoals: ['SELF_CARE'],
    canChangePassword: true, version: 1, isAdmin: true, adminPermissions,
  })));
}

const stuckJob = {
  id: id(63), type: 'DELETION', userId: id(2), state: 'STUCK', attempt: 6, errorCode: 'CLEANUP_RETRY',
  createdAt: '2026-11-01T00:00:00Z', nextRunAt: null,
};
const scheduledJob = { ...stuckJob, id: id(62), state: 'SCHEDULED', attempt: 0, errorCode: null, nextRunAt: '2026-11-08T00:00:00Z' };
const article = (n: number, version: number, status: string) => ({
  itemId: id(n), versionId: id(100 + version), version, slug: `bai-${n}`, topicCode: 'TP_RUMINATION', locale: 'vi', title: `Bài ${n}`,
  content: 'Nội dung synthetic.', status, checksum: 'x', chunkStrategyVersion: 'v1', effectiveFrom: null, effectiveTo: null,
  sourceName: 'Nguồn synthetic', sourceUrl: 'https://example.org/nguon',
});
const row = (n: number, version: number, status: string) => ({
  itemId: id(n), slug: `bai-${n}`, topicCode: 'TP_RUMINATION', locale: 'vi', title: `Bài ${n}`, version, status,
  latestVersion: version, approvedVersion: null as number | null, updatedAt: '2026-11-10T08:00:00Z',
});
const SOON = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const resource = (n: number, status: string, change: Partial<{ [key: string]: unknown }> = {}) => ({
  id: id(n), resourceType: 'HOTLINE', name: `Nguồn ${n}`, contactValue: '1900 0000', description: null, sourceUrl: 'https://example.test/lien-he',
  locale: 'vi-VN', countryCode: 'VN', status, version: 1, replacesId: null as string | null, visible: status === 'APPROVED',
  verifiedAt: status === 'APPROVED' ? SOON(-10) : null, verifyDueAt: status === 'APPROVED' ? SOON(170) : null,
  createdAt: '2026-11-10T08:00:00Z', updatedAt: '2026-11-10T08:00:00Z', ...change,
});
const policy = (n: number, status: string, change: Partial<{ [key: string]: unknown }> = {}) => ({
  id: id(n), version: `policy-20261224-${n}`, status, ruleVersion: 'rules-v1', classifierProvider: 'MYLOG_INTERNAL', classifierVersion: 'model-v1',
  minConfidence: 0.9, evaluationRef: 'Báo cáo synthetic', approvedAt: null as string | null, retiredAt: null as string | null, createdAt: '2026-12-24T08:00:00Z', ...change,
});
/** `GET /admin/safety/status` and `/policies` for the current lists, as the backend derives them. */
async function mockSafety(page: Page, resources: () => ReturnType<typeof resource>[], policies: () => ReturnType<typeof policy>[] = () => [], waitingEntries = 0) {
  await page.route('**/api/backend/admin/safety/status', (route) => {
    const active = policies().find((item) => item.status === 'APPROVED') ?? null;
    return route.fulfill(json({
      ruleVersion: 'rules-v1', activePolicy: active, policyState: active ? 'ACTIVE' : 'NONE', waitingEntries,
      visibleResources: resources().filter((item) => item.visible).length,
      dueResources: resources().filter((item) => item.verifyDueAt && Date.parse(item.verifyDueAt) <= Date.now()).length,
    }));
  });
  await page.route('**/api/backend/admin/safety/policies', (route) => route.fulfill(json({ items: policies() })));
}
const USERS = ['users:read-metadata', 'users:suspend', 'users:manage-plan'];

test.describe('Admin console (spec 14-admin)', () => {
  test.beforeEach(async ({}, testInfo) => {
    test.skip(testInfo.project.name !== 'chromium', 'Run once on chromium.');
  });

  test('BFF forwards the admin routes instead of answering 404 (UC-30, UC-31)', async ({ request, baseURL }) => {
    const put = (path: string) => request.put(`${baseURL}/api/backend/${path}`, {
      headers: { Origin: baseURL! }, data: { plan: 'FREE', expiresAt: null, reasonCode: 'PLAN_ENDED' },
    });
    // No session: an allowed route answers 401, a route missing from the allowlist answers 404.
    expect((await put(`admin/users/${id(2)}/plan`)).status()).toBe(401);
    expect((await put(`admin/users/${id(2)}/not-a-route`)).status()).toBe(404);
    for (const path of ['admin/usage?days=7', 'admin/system-status', `admin/users/${id(2)}/usage?days=7`,
      `admin/users/${id(2)}/actions?limit=20`, 'admin/system-jobs?limit=50', 'admin/system-jobs/summary',
      'admin/knowledge-items?limit=20', `admin/knowledge-items/${id(9)}/versions`, `admin/knowledge-items/${id(9)}/versions/1`,
      'admin/safety/resources', 'admin/safety/status', 'admin/safety/policies'])
      expect((await request.get(`${baseURL}/api/backend/${path}`)).status(), path).toBe(401);
    const lookup = await request.post(`${baseURL}/api/backend/admin/users:lookup`, { headers: { Origin: baseURL! }, data: { email: 'a@example.test' } });
    expect(lookup.status()).toBe(401);
    for (const [action, status] of [['approve', 401], ['verify', 401], ['retire', 401], ['delete', 404]] as const)
      expect((await request.post(`${baseURL}/api/backend/admin/safety/resources/${id(9)}:${action}`, { headers: { Origin: baseURL! }, data: {} })).status(), action).toBe(status);
    for (const [path, status] of [['classifier:check', 401], ['policies', 401], [`policies/${id(9)}:approve`, 401], [`policies/${id(9)}:retire`, 401], [`policies/${id(9)}:delete`, 404]] as const)
      expect((await request.post(`${baseURL}/api/backend/admin/safety/${path}`, { headers: { Origin: baseURL! }, data: {} })).status(), path).toBe(status);
  });

  test('lookup by exact email shows only that account and keeps the address out of URLs (UC-24)', async ({ page }) => {
    await signIn(page, USERS);
    const email = 'synthetic-member@example.test';
    const urls: string[] = [];
    page.on('request', (request) => urls.push(request.url()));
    let found = user(77);
    const sent: unknown[] = [];
    let answer: 'found' | 'missing' | 'limited' = 'missing';
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2), user(3)], nextCursor: null })));
    await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(found)));
    await page.route('**/api/backend/admin/users:lookup', (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill(answer === 'found' ? json(found) : problem(answer === 'missing' ? 404 : 429, 'x'));
    });
    await page.route(/\/admin\/users\/[^/]+:suspend$/, (route) => { found = user(77, 'SUSPENDED'); return route.fulfill(json(found)); });
    await page.goto('/admin/users');
    const field = page.getByLabel('Tìm bằng email chính xác');
    const search = page.getByRole('button', { name: 'Tìm tài khoản' });
    await field.fill(email);
    await search.click();
    await expect(page.getByText('Không có tài khoản nào dùng email này.')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    answer = 'limited';
    await search.click();
    await expect(page.getByText('Bạn đã tìm quá nhiều lần. Vui lòng thử lại sau.')).toBeVisible();

    answer = 'found';
    await search.click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.getByRole('button', { name: `Sao chép mã ${id(77)}` })).toBeVisible();
    await expect(field).toHaveValue('');
    expect(sent).toEqual([{ email }, { email }, { email }]);
    expect(urls.filter((url) => url.includes('synthetic-member'))).toEqual([]);

    // The found row has the normal actions and follows them.
    await page.getByRole('button', { name: 'Đình chỉ' }).click();
    await page.getByRole('button', { name: 'Xác nhận đình chỉ' }).click();
    await expect(page.getByRole('button', { name: 'Khôi phục' })).toBeVisible();
    await page.getByRole('button', { name: 'Hiện tất cả' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);
  });

  test('the drawer lists admin actions, page by page, only with audit:read (UC-24)', async ({ page }) => {
    await signIn(page, [...USERS, 'audit:read']);
    const action = (n: number, code: string, reasonCode: string | null) => ({
      id: id(n), actorUserId: id(1), action: code, reasonCode, occurredAt: '2026-11-10T08:00:00Z',
    });
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2)], nextCursor: null })));
    await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(user(2))));
    await page.route('**/api/backend/admin/users/*/actions?**', (route) => route.fulfill(json(route.request().url().includes('cursor=')
      ? { items: [action(50, 'SOMETHING_NEW', null)], nextCursor: null }
      : { items: [action(52, 'USER_RESTORED', 'APPEAL_APPROVED'), action(51, 'USER_USAGE_READ', null)], nextCursor: id(51) })));
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Chi tiết' }).click();
    const history = page.getByRole('region', { name: 'Lịch sử thao tác' });
    await expect(history.getByRole('listitem')).toHaveCount(2);
    await expect(history.getByRole('listitem').first()).toContainText('Khôi phục tài khoản');
    await expect(history.getByRole('listitem').first()).toContainText('Chấp thuận khiếu nại của người dùng');
    await history.getByRole('button', { name: 'Xem thao tác cũ hơn' }).click();
    await expect(history.getByText('SOMETHING_NEW')).toBeVisible();
    await expect(history.getByRole('button')).toHaveCount(0);

    await page.unrouteAll({ behavior: 'wait' });
    await signIn(page, USERS);
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2)], nextCursor: null })));
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Chi tiết' }).click();
    await expect(page.getByTestId('admin-user-plan')).toBeVisible();
    await expect(history).toHaveCount(0);
  });

  test('other jobs: opened from the overview, filtered by the backend, read-only (UC-25)', async ({ page }) => {
    await signIn(page, ['jobs:read', 'jobs:retry']);
    const filters: string[] = [];
    let aiCalls = 0;
    await page.route('**/api/backend/admin/ai-jobs?**', (route) => { aiCalls += 1; return route.fulfill(json({ items: [], nextCursor: null })); });
    await page.route('**/api/backend/admin/system-jobs/summary', (route) => route.fulfill(json({ attention: 1 })));
    await page.route('**/api/backend/admin/system-jobs?**', (route) => {
      const params = new URL(route.request().url()).searchParams;
      filters.push(`${params.get('type') ?? ''}/${params.get('state') ?? ''}/${params.get('cursor') ?? ''}`);
      return route.fulfill(json(params.get('cursor') ? { items: [{ ...scheduledJob, id: id(61) }], nextCursor: null }
        : params.get('state') ? { items: [stuckJob], nextCursor: null } : { items: [stuckJob, scheduledJob], nextCursor: id(62) }));
    });
    await page.goto('/admin');
    const card = page.getByRole('link', { name: /Tác vụ khác cần chú ý/ });
    await expect(card).toContainText('1');
    const before = aiCalls;
    await card.click();
    await expect(page.getByLabel('Trạng thái')).toHaveValue('ATTENTION');
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText('Bị kẹt');
    await expect(page.locator('tbody tr')).toContainText('Chưa dọn hết dữ liệu hoặc ảnh');
    await expect(page.getByRole('button', { name: /Thử lại/ })).toHaveCount(0);
    expect(aiCalls).toBe(before);

    await page.getByLabel('Trạng thái').selectOption('');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await page.getByRole('button', { name: 'Tải thêm' }).click();
    await expect(page.getByText('Đã tải hết 3 dòng.')).toBeVisible();
    await page.getByRole('combobox', { name: /^Loại/ }).selectOption('DELETION');
    await expect.poll(() => filters).toEqual(['/ATTENTION/', '//', `//${id(62)}`, 'DELETION//']);
    await page.getByRole('navigation', { name: 'Loại tác vụ' }).getByRole('link', { name: 'Tác vụ AI' }).click();
    await expect(page.getByText('Không có tác vụ nào phù hợp.')).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/jobs$/);
  });

  test('account statuses, allowed actions and the restore reason (UC-24)', async ({ page }) => {
    await signIn(page, USERS);
    // Ids differ in the first 18 characters so each row can be found.
    const list = [
      { ...user(2), id: '01950000-0002-7000-8000-000000000002' },
      { ...user(3, 'SUSPENDED'), id: '01950000-0003-7000-8000-000000000003' },
      { ...user(4, 'DELETION_PENDING'), id: '01950000-0004-7000-8000-000000000004' },
      { ...user(5, 'PENDING'), id: '01950000-0005-7000-8000-000000000005' },
    ];
    const rowOf = (n: number) => page.getByRole('row').filter({ hasText: `01950000-000${n}` });
    const posted: { url: string; reasonCode: string }[] = [];
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: list, nextCursor: null })));
    await page.route(/\/admin\/users\/[^/]+:(suspend|restore)$/, (route) => {
      posted.push({ url: route.request().url().split(':').pop()!, reasonCode: route.request().postDataJSON().reasonCode });
      return route.request().url().endsWith(':suspend')
        ? route.fulfill(problem(409, 'Không thể tự đình chỉ tài khoản.'))
        : route.fulfill(json({ ...list[1], status: 'ACTIVE' }));
    });
    await page.goto('/admin/users');

    await expect(rowOf(2)).toContainText('Hoạt động');
    await expect(rowOf(3)).toContainText('Đình chỉ');
    await expect(rowOf(4)).toContainText('Đang xóa');
    await expect(rowOf(5)).toContainText('Chờ xác minh');
    await expect(page.getByRole('button', { name: 'Đình chỉ' })).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Khôi phục' })).toHaveCount(1);

    await rowOf(3).getByRole('button', { name: 'Khôi phục' }).click();
    await page.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
    await expect.poll(() => posted).toEqual([{ url: 'restore', reasonCode: 'APPEAL_APPROVED' }]);

    await rowOf(2).getByRole('button', { name: 'Đình chỉ' }).click();
    await page.getByRole('button', { name: 'Xác nhận đình chỉ' }).click();
    await expect(page.getByText('Không thể tự đình chỉ tài khoản.')).toBeVisible();
    expect(posted[1]).toEqual({ url: 'suspend', reasonCode: 'SECURITY_VIOLATION' });
  });

  test('users load page by page; a failed page keeps the loaded rows', async ({ page }) => {
    await signIn(page, USERS);
    const first = Array.from({ length: 20 }, (_, i) => user(100 + i));
    let failNext = true;
    await page.route('**/api/backend/admin/users?**', (route) => {
      const cursor = new URL(route.request().url()).searchParams.get('cursor');
      if (!cursor) return route.fulfill(json({ items: first, nextCursor: id(119) }));
      expect(cursor).toBe(id(119));
      if (failNext) return route.fulfill({ status: 503, body: '' });
      return route.fulfill(json({ items: [user(200), user(201)], nextCursor: null }));
    });
    await page.goto('/admin/users');
    await expect(page.getByText(/Đã tải 20 dòng/)).toBeVisible();

    await page.getByRole('button', { name: 'Tải thêm' }).click();
    // React Query retries before it reports the failure.
    await expect(page.getByText('Không tải thêm được. Vui lòng thử lại.')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('tbody tr')).toHaveCount(20);

    failNext = false;
    await page.getByRole('button', { name: 'Tải thêm' }).click();
    await expect(page.getByText('Đã tải hết 22 dòng.')).toBeVisible();
    await expect(page.locator('tbody tr')).toHaveCount(22);
    await expect(page.getByRole('button', { name: 'Tải thêm' })).toHaveCount(0);
  });

  test('plan change from the drawer (UC-30)', async ({ page }) => {
    await signIn(page, USERS);
    let current: ReturnType<typeof user> | Record<string, unknown> = user(2);
    const sent: Record<string, unknown>[] = [];
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [current], nextCursor: null })));
    await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(current)));
    await page.route('**/api/backend/admin/users/*/plan', (route) => {
      sent.push(route.request().postDataJSON());
      current = { ...user(2), version: 2, plan: 'PRO', effectivePlan: 'PRO' };
      return route.fulfill(json(current));
    });
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Chi tiết' }).click();
    await page.getByRole('button', { name: 'Lưu gói' }).click();
    await expect(page.getByTestId('admin-user-plan')).toContainText('Không thời hạn');
    expect(sent).toEqual([{ plan: 'PRO', expiresAt: null, reasonCode: 'PROMOTION' }]);
  });

  for (const [name, permissions, status] of [
    ['without users:manage-plan', ['users:read-metadata'], 'ACTIVE'],
    ['while the account is being deleted', USERS, 'DELETION_PENDING'],
  ] as const) {
    test(`plan form is hidden ${name} (UC-30)`, async ({ page }) => {
      await signIn(page, [...permissions]);
      await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2, status)], nextCursor: null })));
      await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(user(2, status))));
      await page.goto('/admin/users');
      await page.getByRole('button', { name: 'Chi tiết' }).click();
      await expect(page.getByTestId('admin-user-plan')).toBeVisible();
      await expect(page.getByTestId('admin-plan-form')).toHaveCount(0);
    });
  }

  test('jobs load page by page, also one without a user (UC-25)', async ({ page }) => {
    await signIn(page, ['jobs:read']);
    const job = (n: number, extra = {}) => ({
      id: id(n), userId: id(2), type: 'JOURNAL_ANALYSIS', status: 'SUCCEEDED', attempt: 1, errorCode: null,
      createdAt: '2026-11-10T00:00:00Z', availableAt: '2026-11-10T00:00:00Z', ...extra,
    });
    await page.route('**/api/backend/admin/ai-jobs?**', (route) => route.fulfill(json(
      route.request().url().includes('cursor=')
        ? { items: [job(300, { userId: null, status: 'DEAD', errorCode: 'PROVIDER_UNAVAILABLE' })], nextCursor: null }
        : { items: Array.from({ length: 20 }, (_, i) => job(100 + i)), nextCursor: id(119) },
    )));
    await page.goto('/admin/jobs');
    await page.getByRole('button', { name: 'Tải thêm' }).click();
    await expect(page.getByText('Đã tải hết 21 dòng.')).toBeVisible();
    await expect(page.getByText('Không gắn người dùng')).toBeVisible();
    await expect(page.getByText('Dịch vụ AI không phản hồi')).toBeVisible();
    // Only jobs:read: no retry button even for a retryable failure.
    await expect(page.getByRole('button', { name: 'Thử lại', exact: true })).toHaveCount(0);
  });

  test('a thinking-pattern article can be drafted in the profile locale (UC-27)', async ({ page }) => {
    await signIn(page, ['knowledge:write']);
    let sent: Record<string, unknown> = {};
    const created = () => ({ ...article(9, 1, 'DRAFT'), ...sent });
    await page.route('**/api/backend/admin/knowledge-items/**', (route) => route.fulfill(json(
      route.request().url().endsWith('/versions') ? { items: [] } : created())));
    await page.route('**/api/backend/admin/knowledge-items', (route) => {
      sent = route.request().postDataJSON();
      return route.fulfill(json(created(), 201));
    });
    await page.goto('/admin/knowledge?view=new');
    await page.getByLabel('Slug định danh').fill('nghi-di-nghi-lai');
    await page.getByLabel('Chủ đề kiến thức').selectOption('TP_RUMINATION');
    await page.getByLabel('Tên nguồn trích dẫn').fill('Nguồn synthetic');
    await page.getByLabel('Tiêu đề phiên bản').fill('Nghĩ đi nghĩ lại');
    await page.getByLabel('Nội dung kiến thức').fill('Nội dung synthetic.');
    await page.getByRole('button', { name: 'Tạo bản nháp kiến thức' }).click();
    await expect(page.getByText('Bản nháp', { exact: true })).toBeVisible();
    await expect(page).toHaveURL(`/admin/knowledge?item=${id(9)}&version=1`);
    expect(sent).toMatchObject({ topicCode: 'TP_RUMINATION', locale: 'vi' });
  });

  test('articles are filtered by the backend, opened from the list and keep their filter (UC-27)', async ({ page }) => {
    await signIn(page, ['knowledge:write', 'knowledge:review']);
    const queries: string[] = [];
    await page.route('**/api/backend/admin/knowledge-items?**', (route) => {
      const query = new URL(route.request().url()).searchParams;
      queries.push([query.get('status'), query.get('topicCode'), query.get('cursor')].join('|'));
      return route.fulfill(json(query.get('cursor') ? { items: [row(7, 1, 'DRAFT')], nextCursor: null }
        : { items: [{ ...row(9, 2, 'IN_REVIEW'), latestVersion: 3, approvedVersion: 1 }, row(8, 1, 'APPROVED')], nextCursor: id(8) }));
    });
    await page.route(/knowledge-items\/[^/?]+\/versions(\/\d+)?$/, (route) => {
      const version = Number(/versions\/(\d+)$/.exec(route.request().url())?.[1]);
      const states = ['APPROVED', 'IN_REVIEW', 'DRAFT'];
      return route.fulfill(json(version ? article(9, version, states[version - 1]) : { items: [3, 2, 1].map((n) => (
        { version: n, title: 'Bài 9', status: states[n - 1], reasonCode: null, updatedAt: '2026-11-10T08:00:00Z' })) }));
    });
    await page.goto('/admin/knowledge');
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(page.locator('tbody tr').first()).toContainText('Mới nhất: v3');
    await expect(page.locator('tbody tr').first()).toContainText('Đã duyệt: v1');
    await page.getByRole('button', { name: 'Tải thêm' }).click();
    await expect(page.getByText('Đã tải hết 3 bài.')).toBeVisible();
    await page.getByRole('combobox', { name: 'Trạng thái' }).selectOption('IN_REVIEW');
    await page.getByRole('combobox', { name: 'Chủ đề' }).selectOption('TP_RUMINATION');
    await expect.poll(() => queries.at(-1)).toBe('IN_REVIEW|TP_RUMINATION|');
    expect(queries).toContain(`||${id(8)}`);

    // The article shows its source, and says why it cannot be approved yet.
    await page.getByRole('link', { name: 'Mở bài Bài 9' }).click();
    await expect(page.getByRole('link', { name: 'https://example.org/nguon' })).toBeVisible();
    await page.getByLabel('Tôi đã đọc lại nội dung và kiểm tra nguồn.').check();
    await expect(page.getByText(/Hãy mở và lưu trữ bản đó trước/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Phê duyệt' })).toBeDisabled();
    await page.getByRole('button', { name: /^v1: đã duyệt/ }).click();
    await expect(page.getByRole('button', { name: 'Lưu trữ' })).toBeEnabled();
    await page.getByRole('link', { name: 'Về danh sách' }).click();
    await expect(page.getByRole('combobox', { name: 'Trạng thái' })).toHaveValue('IN_REVIEW');
  });

  test('unsaved text blocks submitting, and a rejected save keeps it (UC-27)', async ({ page }) => {
    await signIn(page, ['knowledge:write']);
    let saved = article(9, 1, 'DRAFT');
    let fail = true;
    await page.route(/knowledge-items\/[^/?]+\/versions(\/\d+)?$/, (route) => {
      if (route.request().url().endsWith('/versions')) return route.fulfill(json({ items: [] }));
      if (route.request().method() !== 'PATCH') return route.fulfill(json(saved));
      if (fail) return route.fulfill(problem(409, 'Synthetic conflict'));
      saved = { ...saved, ...route.request().postDataJSON(), checksum: 'y' };
      return route.fulfill(json(saved));
    });
    await page.goto(`/admin/knowledge?item=${id(9)}&version=1`);
    const text = page.getByLabel('Chỉnh sửa nội dung phiên bản');
    await expect(page.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled();
    await text.fill('Nội dung mới.');
    await expect(page.getByRole('button', { name: 'Gửi duyệt' })).toBeDisabled();
    await page.getByRole('button', { name: 'Cập nhật bản nháp' }).click();
    await expect(page.getByRole('alert').filter({ hasText: /./ })).toBeVisible();
    await expect(text).toHaveValue('Nội dung mới.');
    fail = false;
    await page.getByRole('button', { name: 'Cập nhật bản nháp' }).click();
    await expect(page.getByText('Đã lưu cập nhật bản nháp.')).toBeVisible();
    await expect(text).toHaveValue('Nội dung mới.');
    await expect(page.getByRole('button', { name: 'Gửi duyệt' })).toBeEnabled();
    // Only knowledge:write: no review actions.
    await expect(page.getByRole('button', { name: 'Phê duyệt' })).toHaveCount(0);
  });

  const failedJob = {
    id: id(30), userId: id(2), type: 'JOURNAL_ANALYSIS', status: 'DEAD', attempt: 5, errorCode: 'PROVIDER_UNAVAILABLE',
    createdAt: '2026-11-10T00:00:00Z', availableAt: '2026-11-10T00:00:00Z',
  };

  const systemStatus = {
    checkedAt: '2026-12-24T03:00:00Z', ai: { level: 'PROBLEM', failedCalls: 3 },
    queue: { level: 'ATTENTION', waiting: 2, oldestWaitSeconds: 1200 },
    aiLimit: { level: 'NOT_CONFIGURED', usedTokens: 800, limitTokens: 0, resetsAt: '2026-12-25T00:00:00Z' },
    api: { level: 'OK', requests: 0, serverErrors: 0 },
  };
  const zero = { requests: 0, serverErrors: 0, rateLimited: 0, aiCalls: 0, tokens: 0, estimatedCostUsd: 0 };
  const usageOf = (days: number, empty = false) => {
    const daily = Array.from({ length: days }, (_, i) => ({
      date: new Date(Date.UTC(2026, 11, 24 - (days - 1 - i))).toISOString().slice(0, 10),
      ...(empty ? zero : { requests: 100 + i * 10, serverErrors: 1, rateLimited: 2, aiCalls: 5 + i, tokens: 4000, estimatedCostUsd: 0.0125 }),
    }));
    return {
      days, from: daily[0].date, to: '2026-12-24', daily,
      totals: empty ? zero : { requests: 1000, serverErrors: 10, rateLimited: 14, aiCalls: 56, tokens: 28_000, estimatedCostUsd: 0.0875 },
      operations: empty ? [] : [{ operation: 'COMPANION_TURN', model: '@cf/synthetic/model', aiCalls: 56, tokens: 28_000, estimatedCostUsd: 0.0875 }],
      topUsers: empty ? [] : [{ userId: id(2), effectivePlan: 'PRO', ...zero, requests: 640, aiCalls: 40 }],
    };
  };

  test('usage page: totals, period, sorting, table view and an audited detail (UC-31)', async ({ page }) => {
    await signIn(page, ['usage:read']);
    const lists: string[] = [];
    const opened: string[] = [];
    await page.route('**/api/backend/admin/usage?**', (route) => {
      const query = new URL(route.request().url()).searchParams;
      lists.push(`${query.get('days')} ${query.get('sort')}`);
      return route.fulfill(json(usageOf(Number(query.get('days')))));
    });
    await page.route('**/api/backend/admin/users/*/usage?**', (route) => { opened.push(route.request().url()); return route.fulfill(json(usageOf(7))); });
    await page.goto('/admin/usage');

    await expect(page.getByRole('region', { name: 'Tổng cộng' })).toContainText('1.000');
    await expect(page.getByRole('region', { name: 'Tổng cộng' })).toContainText('$0,0875');
    await expect(page.getByText('Gợi ý viết')).toBeVisible();
    await expect(page.getByRole('listitem', { name: '24/12: 160' })).toBeVisible();
    await page.getByRole('button', { name: 'Lượt AI' }).click();
    await expect(page.getByRole('listitem', { name: '24/12: 11' })).toBeVisible();
    await page.getByText('Xem dạng bảng').click();
    await expect(page.getByRole('row', { name: /24\/12 160 11/ })).toBeVisible();

    await page.getByRole('button', { name: '30 ngày' }).click();
    await page.getByLabel('Sắp xếp theo').selectOption('requests');
    await expect.poll(() => lists).toEqual(['7 cost', '30 cost', '30 requests']);

    // Each opening is audited, so nothing is fetched before the admin asks.
    expect(opened).toEqual([]);
    await page.getByRole('button', { name: `Chi tiết mức sử dụng ${id(2)}` }).click();
    await expect(page.getByText('Hệ thống đã ghi lại việc bạn mở số liệu này.')).toBeVisible();
    expect(opened).toHaveLength(1);
  });

  test('usage page without any data', async ({ page }) => {
    await signIn(page, ['usage:read']);
    await page.route('**/api/backend/admin/usage?**', (route) => route.fulfill(json(usageOf(7, true))));
    await page.goto('/admin/usage');
    await expect(page.getByText('Chưa có số liệu trong khoảng này.')).toHaveCount(2);
    await expect(page.getByText('Chưa có lượt AI nào trong khoảng này.')).toBeVisible();
  });

  test('user drawer loads usage only on request and only with usage:read (UC-31)', async ({ page }) => {
    await signIn(page, [...USERS, 'usage:read']);
    let calls = 0;
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2)], nextCursor: null })));
    await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(user(2))));
    await page.route('**/api/backend/admin/users/*/usage?**', (route) => { calls += 1; return route.fulfill(json(usageOf(7))); });
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Chi tiết' }).click();
    const open = page.getByRole('button', { name: 'Xem mức sử dụng 7 ngày' });
    await expect(open).toBeVisible();
    expect(calls).toBe(0);
    await open.click();
    await expect(page.getByRole('region', { name: 'Mức sử dụng 7 ngày' })).toContainText('28.000');
    expect(calls).toBe(1);
  });

  test('overview counts failed jobs, leads to them, and never lists feedback', async ({ page }) => {
    await signIn(page, ['admin:dashboard', 'jobs:read', 'feedback:read']);
    const feedbackCalls: string[] = [];
    await page.route('**/api/backend/admin/feedback**', (route) => { feedbackCalls.push(route.request().url()); return route.fulfill(json([])); });
    await page.route('**/api/backend/admin/dashboard', (route) => route.fulfill(json({
      suppressed: true, activeUsers: null, journalEntries: null, dailyCheckins: null, minimumCohortSize: 20,
    })));
    await page.route('**/api/backend/admin/ai-jobs?**', (route) => route.fulfill(json({
      items: [failedJob, { ...failedJob, id: id(31), status: 'SUCCEEDED', errorCode: null }], nextCursor: null,
    })));
    await page.route('**/api/backend/admin/system-status', (route) => route.fulfill(json(systemStatus)));
    await page.goto('/admin');
    await expect(page.getByText('Đã ẩn')).toHaveCount(3);
    const health = page.getByRole('region', { name: 'Tình trạng hệ thống' });
    await expect(health.getByText('3 lần lỗi trong 1 giờ qua')).toBeVisible();
    await expect(health.getByText('2 việc đang chờ, lâu nhất 20 phút')).toBeVisible();
    await expect(health.getByText('Đã dùng 800 token, chưa đặt mốc cảnh báo')).toBeVisible();
    // The heading shows the worst level.
    await expect(health.getByText('Có sự cố')).toHaveCount(2);
    const card = page.getByRole('link', { name: /Tác vụ AI thất bại/ });
    await expect(card).toContainText('1');
    // Listing feedback writes one audit row per item, so the overview must not do it (UC-26 §5).
    expect(feedbackCalls).toEqual([]);

    await card.click();
    await expect(page).toHaveURL(/\/admin\/jobs\?status=DEAD$/);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.getByLabel('Trạng thái')).toHaveValue('DEAD');
    // The menu link drops the filter from the URL, so the table shows everything again.
    const menu = page.getByRole('navigation', { name: 'Mục quản trị' });
    await menu.getByRole('link', { name: 'Tác vụ nền' }).click();
    await expect(page.locator('tbody tr')).toHaveCount(2);
    await expect(menu.getByRole('link', { name: 'Tác vụ nền' })).toHaveAttribute('aria-current', 'page');
  });

  test('a support resource is drafted, checked, replaced and taken down (UC-28)', async ({ page }) => {
    await signIn(page, ['safety:manage']);
    let items: ReturnType<typeof resource>[] = [];
    await mockSafety(page, () => items);
    const sent: unknown[] = [];
    await page.route('**/api/backend/admin/safety/resources**', (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill(json({ items }));
      const body = request.postDataJSON();
      const [, target, action] = /resources(?:\/([0-9a-f-]+))?(?::(\w+))?$/.exec(request.url())!;
      sent.push([request.method(), action ?? null, body]);
      let saved = items.find((item) => item.id === target)!;
      if (!target) saved = resource(80 + items.length, 'DRAFT', { ...body, version: body.replacesId ? 2 : 1 });
      else if (request.method() === 'PATCH') saved = { ...saved, ...body };
      else if (action === 'retire') saved = { ...saved, status: 'RETIRED', visible: false };
      else saved = { ...saved, status: 'APPROVED', visible: true, verifiedAt: SOON(-1), verifyDueAt: SOON(179) };
      items = [saved, ...items.filter((item) => item.id !== saved.id)
        .map((item) => (action === 'approve' && item.id === saved.replacesId ? { ...item, status: 'RETIRED', visible: false } : item))];
      return route.fulfill(json(saved, target ? 200 : 201));
    });

    await page.goto('/admin');
    await expect(page.getByRole('link', { name: /Nguồn hỗ trợ đang hiện/ })).toContainText('0');
    await page.getByRole('link', { name: /Nguồn hỗ trợ đang hiện/ }).click();
    await expect(page.getByText('Người dùng chưa thấy liên hệ cụ thể nào')).toBeVisible();
    await page.getByRole('link', { name: 'Thêm nguồn' }).click();

    const save = page.getByRole('button', { name: 'Lưu bản nháp' });
    await page.getByLabel('Tên', { exact: true }).fill('Đường dây synthetic');
    await page.getByLabel('Số điện thoại').fill('gọi chúng tôi');
    await page.getByLabel('Trang chính thức để xác minh').fill('https://example.test/lien-he');
    await expect(page.getByText('Loại này cần đúng một số điện thoại.')).toBeVisible();
    await expect(save).toBeDisabled();
    await page.getByLabel('Số điện thoại').fill('(024) 0000-0000');
    await expect(page.getByRole('region', { name: 'Xem trước' }).getByRole('link', { name: /Gọi/ })).toHaveAttribute('href', 'tel:02400000000');
    await save.click();
    await expect(page).toHaveURL(/item=/);

    const approve = page.getByRole('button', { name: 'Duyệt và hiện cho người dùng' });
    const confirm = page.getByLabel('Tôi đã đối chiếu thông tin liên hệ với trang chính thức.');
    await expect(approve).toBeDisabled();
    await confirm.check();
    await expect(approve).toBeEnabled();
    // A change after the check must be saved and checked again.
    await page.getByLabel('Số điện thoại').fill('024 0000 0001');
    await expect(approve).toBeDisabled();
    await save.click();
    await expect(confirm).not.toBeChecked();
    await expect(confirm).toBeEnabled();
    await confirm.check();
    await approve.click();
    await expect(page.getByText('Người dùng đang thấy')).toBeVisible();
    await expect(page.getByText('Đã duyệt. Người dùng thấy nguồn này từ bây giờ.')).toBeVisible();

    await page.getByRole('link', { name: 'Sửa bằng bản thay thế' }).click();
    await expect(page.getByLabel('Số điện thoại')).toHaveValue('024 0000 0001');
    await page.getByLabel('Tên', { exact: true }).fill('Đường dây mới');
    await save.click();
    await confirm.check();
    await approve.click();
    await expect(page.getByRole('heading', { name: 'Đường dây mới' })).toBeVisible();

    await expect(page.getByText('Đây là nguồn duy nhất đang hiện.')).toBeVisible();
    const retire = page.getByRole('button', { name: 'Rút khỏi màn hỗ trợ' });
    await expect(retire).toBeDisabled();
    await page.getByLabel('Lý do').selectOption('SERVICE_CLOSED');
    await retire.click();
    await expect(retire).toHaveCount(0);
    await page.getByRole('link', { name: 'Về danh sách' }).click();
    await page.getByText('Đã rút hoặc đã được thay (2)').click();
    await expect(page.locator('tbody tr')).toHaveCount(2);

    const content = { resourceType: 'HOTLINE', name: 'Đường dây synthetic', contactValue: '(024) 0000-0000', description: null, sourceUrl: 'https://example.test/lien-he' };
    const changed = { ...content, contactValue: '024 0000 0001' };
    expect(sent).toEqual([
      ['POST', null, { ...content, replacesId: null }], ['PATCH', null, changed], ['POST', 'approve', { reviewConfirmed: true }],
      ['POST', null, { ...changed, name: 'Đường dây mới', replacesId: id(80) }], ['POST', 'approve', { reviewConfirmed: true }],
      ['POST', 'retire', { reasonCode: 'SERVICE_CLOSED' }],
    ]);
  });

  test('an overdue resource stays visible, is counted and can be confirmed; a refusal keeps the page (UC-28)', async ({ page }) => {
    await signIn(page, ['safety:manage']);
    const overdue = resource(80, 'APPROVED', { verifyDueAt: SOON(-1), resourceType: 'SUPPORT' });
    let refuse = true;
    let items = [resource(81, 'APPROVED'), overdue];
    await mockSafety(page, () => items);
    await page.route('**/api/backend/admin/safety/resources**', (route) => {
      if (route.request().method() === 'GET') return route.fulfill(json({ items }));
      if (refuse) return route.fulfill(problem(409, 'Chỉ xác nhận lại được nguồn đang dùng.'));
      items = [items[0], { ...overdue, verifyDueAt: SOON(180) }];
      return route.fulfill(json(items[1]));
    });
    await page.goto('/admin');
    const card = page.getByRole('link', { name: /Nguồn hỗ trợ cần kiểm tra lại/ });
    await expect(card).toContainText('1');
    await card.click();
    // Overdue first, whatever the backend's order.
    const first = page.locator('tbody tr').first();
    await expect(first).toContainText('Nguồn 80');
    await expect(first).toContainText('Người dùng đang thấy');
    await expect(first).toContainText('Cần kiểm tra lại');
    await page.getByRole('link', { name: 'Mở nguồn Nguồn 80' }).click();
    await page.getByLabel('Tôi đã đối chiếu').check();
    await page.getByRole('button', { name: 'Vẫn đúng' }).click();
    await expect(page.getByText('Chỉ xác nhận lại được nguồn đang dùng.')).toBeVisible();
    refuse = false;
    await page.getByLabel('Tôi đã đối chiếu').check();
    await page.getByRole('button', { name: 'Vẫn đúng' }).click();
    await expect(page.getByText('Cần kiểm tra lại', { exact: true })).toHaveCount(0);
    await expect(page.getByText('Đây là nguồn duy nhất đang hiện.')).toHaveCount(0);

    await page.goto(`/admin/safety?item=${id(99)}`);
    await expect(page.getByText('Không tìm thấy nguồn hỗ trợ này.')).toBeVisible();
  });

  test('a policy is drafted from the running classifier, approved with its effects shown, and stopped (UC-28)', async ({ page }) => {
    await signIn(page, ['safety:manage', 'admin:dashboard']);
    let policies = [policy(90, 'APPROVED', { classifierVersion: 'model-v0' })];
    let resources: ReturnType<typeof resource>[] = [];
    const sent: unknown[] = [];
    let refuse = true;
    await mockSafety(page, () => resources, () => policies, 1234);
    await page.route('**/api/backend/admin/system-status', (route) => route.fulfill(json(systemStatus)));
    await page.route('**/api/backend/admin/safety/resources', (route) => route.fulfill(json({ items: resources })));
    await page.route('**/api/backend/admin/safety/classifier:check', (route) => route.fulfill(json({ state: 'READY', provider: 'MYLOG_INTERNAL', version: 'model-v1' })));
    await page.route(/\/admin\/safety\/policies(\/[^/]+)?$/, (route) => {
      const request = route.request();
      if (request.method() === 'GET') return route.fallback();
      const body = request.postDataJSON();
      const [, target, action] = /policies(?:\/([0-9a-f-]+):(\w+))?$/.exec(request.url())!;
      sent.push([action ?? null, body]);
      if (!target) { policies = [policy(91, 'DRAFT', body), ...policies]; return route.fulfill(json(policies[0], 201)); }
      if (action === 'approve' && refuse) return route.fulfill(problem(409, 'Classifier không phản hồi. Hãy thử lại sau.'));
      policies = policies.map((item) => (item.id === target ? { ...item, status: action === 'approve' ? 'APPROVED' : 'RETIRED' }
        : action === 'approve' && item.status === 'APPROVED' ? { ...item, status: 'RETIRED' } : item));
      return route.fulfill(json(policies.find((item) => item.id === target)));
    });

    await page.goto('/admin/safety');
    await expect(page.getByText('Policy đang có hiệu lực.')).toBeVisible();
    await page.getByRole('button', { name: 'Kiểm tra classifier' }).click();
    await expect(page.getByText('Phiên bản: model-v1.')).toBeVisible();
    await expect(page.getByText('Policy không khớp model đang chạy')).toBeVisible();

    await page.getByRole('link', { name: 'Tạo policy' }).click();
    const threshold = page.getByLabel('Ngưỡng tin cậy tối thiểu');
    const create = page.getByRole('button', { name: 'Tạo bản nháp' });
    // The threshold is the admin's decision, so nothing is filled in or suggested.
    await expect(threshold).toHaveValue('');
    await page.getByLabel('Báo cáo đánh giá').fill('Báo cáo synthetic');
    for (const wrong of ['', '0', '1,1', '0,123456', 'cao']) {
      await threshold.fill(wrong);
      await expect(create).toBeDisabled();
    }
    await threshold.fill('0,95');
    await create.click();
    await expect(page).toHaveURL(new RegExp(`policy=${id(91)}`));
    await expect(page.getByText('0,95')).toBeVisible();

    // Without a visible contact the backend refuses, so the button says it first.
    const approve = page.getByRole('button', { name: 'Duyệt policy' });
    const confirm = page.getByLabel('Tôi đã đọc báo cáo đánh giá');
    await confirm.check();
    await expect(page.getByText('Cần có ít nhất một nguồn hỗ trợ')).toBeVisible();
    await expect(approve).toBeDisabled();
    resources = [resource(80, 'APPROVED')];
    await page.getByRole('button', { name: 'Làm mới' }).click();
    await expect(approve).toBeEnabled();
    await expect(page.getByText('1.234 bài đang chờ')).toBeVisible();
    await expect(page.getByText('Chưa đặt mốc cảnh báo token mỗi ngày.')).toBeVisible();
    await expect(page.getByRole('listitem').filter({ hasText: 'policy-20261224-90' })).toContainText('đang dùng sẽ được thay');
    await approve.click();
    await expect(page.getByText('Classifier không phản hồi. Hãy thử lại sau.')).toBeVisible();
    refuse = false;
    await approve.click();

    const retire = page.getByRole('button', { name: 'Rút policy' });
    await expect(retire).toBeDisabled();
    await page.getByLabel('Lý do').selectOption('SAFETY_INCIDENT');
    await retire.click();
    await expect(retire).toHaveCount(0);
    await page.getByRole('link', { name: 'Về danh sách' }).click();
    await expect(page.getByText('AI đang bị chặn vì chưa có policy nào có hiệu lực. 1.234 bài đang chờ.')).toBeVisible();
    await expect(page.getByText('Policy đã rút (2)')).toBeVisible();
    expect(sent).toEqual([[null, { minConfidence: 0.95, evaluationRef: 'Báo cáo synthetic' }],
      ['approve', { reviewConfirmed: true }], ['approve', { reviewConfirmed: true }], ['retire', { reasonCode: 'SAFETY_INCIDENT' }]]);

    await page.goto('/admin');
    await expect(page.getByRole('link', { name: /Bài chờ policy an toàn/ })).toContainText('1.234');
  });

  test('a typed URL without the permission shows no data and calls no API', async ({ page }) => {
    await signIn(page, ['knowledge:write']);
    const calls: string[] = [];
    await page.route('**/api/backend/admin/**', (route) => { calls.push(route.request().url()); return route.fulfill(json({}, 403)); });
    for (const [path, label] of [['users', 'Người dùng'], ['jobs', 'Tác vụ nền'], ['feedback', 'Góp ý'], ['safety', 'Nội dung an toàn']]) {
      await page.goto(`/admin/${path}`);
      await expect(page.getByText(`Bạn không có quyền xem mục ${label}.`)).toBeVisible();
    }
    expect(calls).toEqual([]);
  });

  test('an account without admin permissions sees no part of /admin', async ({ page }) => {
    await signIn(page, []);
    await page.goto('/admin/users');
    await expect(page.getByText('Không có quyền truy cập quản trị')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Mục quản trị' })).toHaveCount(0);
  });

  test('the drawer keeps the keyboard inside and gives focus back', async ({ page }) => {
    await signIn(page, USERS);
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2)], nextCursor: null })));
    await page.route('**/api/backend/admin/users/*/metadata', (route) => route.fulfill(json(user(2))));
    await page.goto('/admin/users');
    const opener = page.getByRole('button', { name: 'Chi tiết' });
    await opener.click();
    const dialog = page.getByRole('dialog', { name: 'Chi tiết tài khoản' });
    await expect(dialog).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(dialog.getByRole('button', { name: 'Lưu gói' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: 'Đóng bảng chi tiết' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
  });

  /** A session whose `adminMfa` the test changes; permissions follow it as in the backend. `/api/me` is the re-read. */
  async function signInWithMfa(page: Page, state: { mfa: string; until?: string | null; google?: boolean }) {
    await signIn(page, []);
    const profile = () => json({
      userId: id(1), email: 'synthetic-admin@example.test', displayName: 'Admin', penName: 'Admin', timezone: 'Asia/Ho_Chi_Minh',
      locale: 'vi', onboardingCompletedAt: '2026-11-01T00:00:00Z', onboardingGoals: [], canChangePassword: !state.google, version: 1,
      isAdmin: true, adminPermissions: state.mfa === 'VERIFIED' ? USERS : [], adminMfa: state.mfa,
      adminMfaVerifiedUntil: state.mfa === 'VERIFIED' ? state.until ?? SOON(0.5) : null,
    });
    await page.route('**/api/auth/session', (route) => route.fulfill(profile()));
    await page.route('**/api/me', (route) => route.fulfill(profile()));
    const adminCalls: string[] = [];
    await page.route('**/api/backend/admin/**', (route) => {
      adminCalls.push(route.request().url());
      if (state.mfa !== 'VERIFIED') return route.fulfill(problem(403, 'Forbidden'));
      return route.fulfill(json({ items: [user(2)], nextCursor: null }));
    });
    return adminCalls;
  }
  const RECOVERY = Array.from({ length: 10 }, (_, n) => `abcd${n}-fghjk`.replace('0', 'x').replace('1', 'y'));
  const SETUP_TEXT = 'ABCD'.repeat(8);
  const setupReply = json({ secret: SETUP_TEXT, otpauthUri: `otpauth://totp/MyLog:admin?secret=${SETUP_TEXT}&issuer=MyLog` });
  const noOverflow = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

  test('MFA routes pass the BFF (UC-32)', async ({ request, baseURL }) => {
    const send = async (path: string) => (await request.post(`${baseURL}/api/backend/me/${path}`, { headers: { Origin: baseURL! }, data: {} })).status();
    for (const path of ['admin-mfa/setup', 'admin-mfa/setup:confirm', 'admin-mfa:verify', 'admin-mfa/recovery-codes:regenerate'])
      expect(await send(path), path).toBe(401);
    expect(await send('admin-mfa')).toBe(404);
    expect(await send('admin-mfa:disable')).toBe(404);
  });

  test('first visit sets up MFA before any admin request', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    const state = { mfa: 'SETUP_REQUIRED' };
    const adminCalls = await signInWithMfa(page, state);
    const outside: string[] = [];
    page.on('request', (request) => { if (!/^(http:\/\/localhost|data:|blob:|https:\/\/fonts\.)/.test(request.url())) outside.push(request.url()); });
    await page.route('**/api/backend/me/admin-mfa/setup', (route) =>
      route.fulfill(route.request().postDataJSON().password === 'synthetic-password' ? setupReply : problem(403, 'PASSWORD_INCORRECT')));
    await page.route('**/api/backend/me/admin-mfa/setup:confirm', (route) => {
      if (route.request().postDataJSON().code !== '123456') return route.fulfill(problem(400, 'MFA_CODE_INVALID'));
      state.mfa = 'VERIFIED';
      return route.fulfill(json({ recoveryCodes: RECOVERY }));
    });
    await page.goto('/admin/users');
    const password = page.getByLabel('Nhập lại mật khẩu của bạn');
    await password.fill('wrong');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await expect(page.getByText('Mật khẩu không đúng.')).toBeVisible();
    await password.fill('synthetic-password');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await expect(page.getByRole('img', { name: 'Mã QR' })).toBeVisible();
    await page.getByText('Không quét được?').click();
    await expect(page.getByText('ABCD ABCD')).toBeVisible();
    await noOverflow(page);
    const code = page.getByLabel('Mã 6 số trong ứng dụng');
    await expect(code).toHaveAttribute('autocomplete', 'one-time-code');
    await code.fill('000000');
    await page.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.getByText('Mã không đúng')).toBeVisible();
    await code.fill('123 456');
    await page.getByRole('button', { name: 'Xác nhận' }).click();
    await expect(page.getByRole('list', { name: 'Mã khôi phục' }).getByRole('listitem')).toHaveCount(10);
    await noOverflow(page);
    const done = page.getByRole('button', { name: 'Xong' });
    await expect(done).toBeDisabled();
    expect(adminCalls).toEqual([]);
    await page.getByLabel('Tôi đã lưu các mã này').check();
    await done.click();
    await expect(page.getByRole('heading', { name: 'Người dùng' })).toBeVisible();
    await expect(page.getByText(RECOVERY[5])).toHaveCount(0);
    expect(outside, 'the key goes to no QR service').toEqual([]);
  });

  test('a Google account is told to sign in again when the sign-in is old', async ({ page }) => {
    await signInWithMfa(page, { mfa: 'SETUP_REQUIRED', google: true });
    await page.route('**/api/backend/me/admin-mfa/setup', (route) => route.fulfill(problem(403, 'RECENT_LOGIN_REQUIRED')));
    await page.goto('/admin');
    await page.getByRole('button', { name: 'Tiếp tục' }).click();
    await expect(page.getByText('đăng nhập lại bằng Google')).toBeVisible();
    await expect(page.locator('input[type="password"]')).toHaveCount(0);
  });

  test('later visits ask for a code, or a recovery code', async ({ page }) => {
    const state = { mfa: 'CODE_REQUIRED' };
    const adminCalls = await signInWithMfa(page, state);
    let attempts = 0;
    await page.route('**/api/backend/me/admin-mfa:verify', (route) => {
      const body = route.request().postDataJSON();
      if (body.recoveryCode !== RECOVERY[0]) return route.fulfill(++attempts > 1 ? problem(429, 'x') : problem(400, 'MFA_CODE_INVALID'));
      state.mfa = 'VERIFIED';
      return route.fulfill(json({ verifiedUntil: SOON(0.5), recoveryCodesLeft: 9 }));
    });
    await page.goto('/admin/users');
    const code = page.getByLabel('Mã 6 số trong ứng dụng');
    await expect(code).toBeFocused();
    for (const message of ['Mã không đúng', 'thử lại sau 15 phút']) {
      await code.fill('111111');
      await page.keyboard.press('Enter');
      await expect(page.getByText(message)).toBeVisible();
      await expect(code).toHaveValue('');
    }
    expect(adminCalls).toEqual([]);
    await page.getByRole('button', { name: 'Mất điện thoại?' }).click();
    await page.getByLabel('Mã khôi phục').fill(RECOVERY[0]);
    await page.keyboard.press('Enter');
    await expect(page.getByText('Còn 9 mã khôi phục')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Người dùng' })).toBeVisible();
  });

  test('when the 12 hours run out the open page and its text stay', async ({ page }) => {
    const state = { mfa: 'VERIFIED', until: null as string | null };
    await signInWithMfa(page, state);
    await page.route('**/api/backend/me/admin-mfa:verify', (route) => {
      state.mfa = 'VERIFIED';
      return route.fulfill(json({ verifiedUntil: SOON(0.5), recoveryCodesLeft: 10 }));
    });
    await page.goto('/admin/users');
    await page.getByRole('button', { name: 'Đình chỉ' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    state.mfa = 'CODE_REQUIRED';
    // A refetch behind the open dialog is refused with 403.
    await page.evaluate(() => [...document.querySelectorAll('button')].find((item) => item.textContent?.includes('Làm mới'))?.click());
    await expect(page.getByText('Đã quá 12 giờ')).toBeVisible();
    await expect(dialog).toBeHidden();
    // The hidden dialog no longer reacts to the keyboard.
    const code = page.getByLabel('Mã 6 số trong ứng dụng');
    await expect(code).toBeFocused();
    await page.keyboard.press('Escape');
    await code.fill('123456');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await expect(page.getByText('Đã quá 12 giờ')).toHaveCount(0);
  });

  test('the prompt appears by itself at the known time', async ({ page }) => {
    const state = { mfa: 'VERIFIED', until: new Date(Date.now() + 15_000).toISOString() };
    await signInWithMfa(page, state);
    await page.goto('/admin/users');
    await expect(page.getByRole('heading', { name: 'Người dùng' })).toBeVisible();
    state.mfa = 'CODE_REQUIRED';
    await expect(page.getByText('Đã quá 12 giờ')).toBeVisible({ timeout: 25_000 });
  });

  test('security page changes the phone and the recovery codes', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await signInWithMfa(page, { mfa: 'VERIFIED' });
    const sent: unknown[] = [];
    await page.route('**/api/backend/me/admin-mfa/**', (route) => {
      sent.push([new URL(route.request().url()).pathname.split('admin-mfa')[1], route.request().postDataJSON()]);
      return route.fulfill(route.request().url().endsWith('/setup') ? setupReply : json({ recoveryCodes: RECOVERY }));
    });
    await page.goto('/admin');
    await page.getByRole('navigation', { name: 'Mục quản trị' }).getByRole('link', { name: 'Bảo mật' }).click();
    await page.getByLabel('Mã 6 số từ điện thoại hiện tại').fill('123456');
    await page.getByRole('button', { name: 'Đổi điện thoại' }).click();
    await page.getByLabel('Mã 6 số trong ứng dụng').first().fill('222222');
    await page.getByRole('button', { name: 'Xác nhận' }).click();
    await page.getByLabel('Tôi đã lưu các mã này').check();
    await page.getByRole('button', { name: 'Xong' }).click();
    await page.getByLabel('Mã 6 số trong ứng dụng').fill('333333');
    await page.getByRole('button', { name: 'Tạo bộ mã mới' }).click();
    await expect(page.getByText(RECOVERY[3])).toBeVisible();
    await noOverflow(page);
    expect(sent).toEqual([['/setup', { code: '123456' }], ['/setup:confirm', { code: '222222' }], ['/recovery-codes:regenerate', { code: '333333' }]]);
  });

  test('no page scrolls sideways on a phone', async ({ page }) => {
    test.slow(); // Opens every admin page; the dev server compiles each one on first use.
    await page.setViewportSize({ width: 375, height: 740 });
    await signIn(page, ['admin:dashboard', ...USERS, 'usage:read', 'jobs:read', 'jobs:retry', 'feedback:read', 'feedback:manage', 'knowledge:write', 'knowledge:review', 'safety:manage']);
    const long = 'x'.repeat(200);
    await mockSafety(page, () => [resource(80, 'APPROVED')], () => [policy(90, 'APPROVED', { version: long }), policy(91, 'DRAFT', { classifierVersion: long, evaluationRef: `https://example.test/${long}` })], 5);
    await page.route('**/api/backend/admin/safety/resources', (route) => route.fulfill(json({ items: [
      resource(80, 'APPROVED', { name: 'Ten'.repeat(40), sourceUrl: `https://example.test/${'a'.repeat(200)}` }),
      resource(81, 'DRAFT', { sourceUrl: `https://example.test/${'a'.repeat(200)}` })] })));
    await page.route('**/api/backend/admin/system-jobs/summary', (route) => route.fulfill(json({ attention: 1 })));
    await page.route('**/api/backend/admin/system-jobs?**', (route) => route.fulfill(json({ items: [stuckJob, scheduledJob], nextCursor: null })));
    await page.route('**/api/backend/admin/dashboard', (route) => route.fulfill(json({
      suppressed: false, activeUsers: 1240, journalEntries: 18230, dailyCheckins: 9120, minimumCohortSize: 20,
    })));
    await page.route('**/api/backend/admin/users?**', (route) => route.fulfill(json({ items: [user(2), user(3, 'SUSPENDED')], nextCursor: null })));
    await page.route('**/api/backend/admin/ai-jobs?**', (route) => route.fulfill(json({ items: [failedJob], nextCursor: null })));
    await page.route('**/api/backend/admin/feedback**', (route) => route.fulfill(json([{
      id: id(40), userId: id(2), category: 'BUG', status: 'OPEN', message: 'Góp ý synthetic', assignedTo: null,
      createdAt: '2026-11-11T08:00:00Z', updatedAt: '2026-11-11T08:00:00Z', resolvedAt: null, version: 1,
    }])));
    await page.route('**/api/backend/admin/system-status', (route) => route.fulfill(json(systemStatus)));
    await page.route('**/api/backend/admin/usage?**', (route) => route.fulfill(json(usageOf(30))));
    await page.route('**/api/backend/admin/knowledge-items?**', (route) => route.fulfill(json({
      items: [{ ...row(9, 1, 'IN_REVIEW'), slug: 'mot-slug-rat-dai-'.repeat(8) + 'het' }], nextCursor: null })));
    await page.route('**/api/backend/admin/knowledge-items/*/versions', (route) => route.fulfill(json({ items: [] })));
    await page.route('**/api/backend/admin/knowledge-items/*/versions/1', (route) => route.fulfill(json(article(9, 1, 'IN_REVIEW'))));
    for (const [path, ready] of [['', '18.230'], ['/usage', 'Gợi ý viết'], ['/users', 'Đình chỉ'], ['/jobs', 'Phân tích nhật ký'], ['/jobs?view=system', 'Bị kẹt là việc trễ'], ['/feedback', 'Mở góp ý'], ['/knowledge', 'Mở bài'],
      [`/knowledge?item=${id(9)}&version=1`, 'https://example.org/nguon'], ['/knowledge?view=new', 'Viết bài mới'], ['/safety', 'Thêm nguồn'], [`/safety?item=${id(80)}`, 'Rút nguồn này'], [`/safety?item=${id(81)}`, 'Hủy bản nháp'],
      ['/safety?view=new-policy', 'Ngưỡng tin cậy tối thiểu'], [`/safety?policy=${id(90)}`, 'Dừng AI bằng cách rút policy'], [`/safety?policy=${id(91)}`, 'bài đang chờ']]) {
      await page.goto(`/admin${path}`);
      await expect(page.getByText(ready).first()).toBeVisible();
      await expect(page.locator('nav[aria-label="Mục quản trị"] [aria-current]')).toBeInViewport({ ratio: 1 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `/admin${path}`).toBeLessThanOrEqual(0);
    }
  });
});
