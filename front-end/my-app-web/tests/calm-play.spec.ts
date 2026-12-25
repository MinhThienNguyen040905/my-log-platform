import { test, expect, type Page } from '@playwright/test';
import { openToolsDrawerIfNeeded } from './helpers/tools-drawer';

/** Chơi dịu (UC-34). API giả lập trong trình duyệt, chỉ dùng nội dung synthetic. */
const DRAFT = 'Đang viết dở';
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function openEditor(page: Page) {
  await page.context().addCookies([{ name: 'mylog_refresh', value: 'synthetic-refresh-token', domain: 'localhost', path: '/' }]);
  await page.route('**/api/backend/**', (route) => route.fulfill({ status: 404, contentType: 'application/problem+json', body: '{}' }));
  await page.route('**/api/journal-entries**', (route) => route.fulfill(json({ items: [], nextCursor: null })));
  await page.route('**/api/auth/session', (route) => route.fulfill(json({
    userId: '01950000-0000-7000-8000-000000000001', email: 'synthetic-user@example.test', displayName: 'Minh Anh', penName: 'Minh Anh',
    timezone: 'UTC', locale: 'vi', onboardingCompleted: true, onboardingGoals: [], canChangePassword: true, version: 1,
  })));
  await page.goto('/journal-editor');
  const editor = page.locator('.ProseMirror[contenteditable="true"]');
  await editor.click();
  await page.keyboard.type(DRAFT);
  await openToolsDrawerIfNeeded(page);
  await page.getByRole('button', { name: 'Công cụ dịu', exact: true }).click();
  return editor;
}

async function openPlay(page: Page) {
  const editor = await openEditor(page);
  await page.getByRole('tab', { name: 'Chơi dịu' }).click();
  const play = page.locator('dialog');
  await expect(play.getByRole('button', { name: /^Bong bóng, nhấn/ })).toBeVisible();
  return { editor, play };
}

const picture = (page: Page) => page.locator('dialog canvas').evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());

test('bong bóng: chạm và phím đều làm vỡ; giảm chuyển động thì đứng yên; rời thẻ thì ngừng vẽ', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { play } = await openPlay(page);
  const field = play.getByRole('button', { name: /^Bong bóng, nhấn/ });
  await expect.poll(() => field.evaluate((canvas: HTMLCanvasElement) => canvas.width)).toBeGreaterThan(300);
  // Chờ panel đứng yên rồi mới so ảnh.
  await expect.poll(async () => { const before = await picture(page); await page.waitForTimeout(200); return before === await picture(page); }).toBe(true);

  let before = await picture(page);
  await field.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => picture(page)).not.toBe(before);

  await page.waitForTimeout(1500);
  before = await picture(page);
  const box = (await field.boundingBox())!;
  // Quả nằm đâu là ngẫu nhiên nên chạm theo lưới tới khi có quả vỡ.
  let changed = false;
  for (let y = 0.3; y < 0.95 && !changed; y += 0.1) {
    for (let x = 0.1; x < 0.95 && !changed; x += 0.12) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      changed = before !== await picture(page);
    }
  }
  expect(changed).toBe(true);

  await page.evaluate(() => {
    const original = window.requestAnimationFrame.bind(window);
    (window as unknown as { frames: number }).frames = 0;
    window.requestAnimationFrame = (callback) => { (window as unknown as { frames: number }).frames += 1; return original(callback); };
  });
  const frames = () => page.evaluate(() => (window as unknown as { frames: number }).frames);
  await expect.poll(frames).toBeGreaterThan(5);
  await page.getByRole('tab', { name: 'Nhạc dịu' }).click();
  await expect(play).toHaveCount(0);
  const stopped = await frames();
  await page.waitForTimeout(500);
  expect(await frames() - stopped).toBeLessThan(5);
});

test('bong bóng tự trôi khi không giảm chuyển động', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openPlay(page);
  const before = await picture(page);
  await expect.poll(() => picture(page)).not.toBe(before);
});

test('cục tức: đặt tên, đập tới xẹp, phồng lại, rồi sang thở chậm', async ({ page }) => {
  const { play, editor } = await openPlay(page);
  await play.getByRole('button', { name: 'Cục tức', exact: true }).click();
  const lump = play.getByRole('button', { name: /^Cục tức bằng gối/ });
  await expect(lump.locator('text')).toHaveCount(0);
  await play.getByRole('textbox', { name: 'Đặt tên cho nó' }).fill('Deadline');
  await expect(lump.locator('text')).toHaveText('Deadline');

  await lump.click();
  await expect(lump.locator('[data-face="hit"]')).toBeVisible();
  await expect(lump.locator('[data-face="angry"]')).toBeVisible();
  const hitMany = async () => { await lump.focus(); for (let i = 0; i < 60; i++) await page.keyboard.press('Space'); };
  await hitMany();
  await expect(play.getByText('Nó xẹp rồi.')).toBeVisible();
  await expect(lump.locator('[data-face="calm"]')).toBeVisible();

  await play.getByRole('button', { name: 'Phồng lại' }).click();
  await expect(play.getByText('Nó xẹp rồi.')).toHaveCount(0);
  await expect(lump).toBeFocused();
  await expect(lump.locator('text')).toHaveText('Deadline');
  await expect(play).not.toContainText(/điểm|\d+ lần|còn \d+/);

  await hitMany();
  await play.getByRole('button', { name: 'Thở chậm' }).click();
  await expect(page.getByRole('region', { name: 'Thở chậm 2 phút' })).toContainText('Hít vào');
  await expect(editor).toContainText(DRAFT);
});

test('câu hỏi cuối bỏ qua được; tên và câu trả lời không rời khỏi trang', async ({ page }) => {
  const { play, editor } = await openPlay(page);
  await page.waitForLoadState('networkidle');
  const sent: string[] = [];
  page.on('request', (request) => sent.push(`${request.method()} ${request.url()} ${request.postData() ?? ''}`));
  await play.getByRole('button', { name: 'Cục tức', exact: true }).click();
  await play.getByRole('textbox', { name: 'Đặt tên cho nó' }).fill('Tên bí mật');
  const done = play.getByRole('button', { name: 'Xong' });
  await done.click();
  await expect(play.getByText('Bạn thấy dịu hơn chút nào chưa?')).toBeVisible();
  await play.getByRole('button', { name: 'Bỏ qua' }).click();
  await expect(play.getByText('Bạn thấy dịu hơn chút nào chưa?')).toHaveCount(0);
  await expect(done).toBeFocused();
  await done.click();
  await play.getByRole('button', { name: 'Chưa' }).click();
  await expect(play.getByText('Không sao cả.')).toBeVisible();
  await expect(play.getByRole('button', { name: 'Thở chậm' })).toBeVisible();
  await play.getByRole('button', { name: 'Quay lại viết' }).click();
  await expect(page.getByRole('complementary', { name: 'Công cụ dịu' })).toHaveCount(0);
  await expect(editor).toContainText(DRAFT);
  expect(sent.filter((line) => !line.includes('/_next/') && !line.includes('_rsc='))).toEqual([]);
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain('Tên bí mật');
});

test('toàn màn hình: trò chơi giữ nguyên, Escape chỉ thu nhỏ, chữ đang viết còn nguyên', async ({ page }) => {
  const { play, editor } = await openPlay(page);
  await play.getByRole('button', { name: 'Cục tức', exact: true }).click();
  await play.getByRole('textbox', { name: 'Đặt tên cho nó' }).fill('Deadline');
  const sound = play.getByRole('button', { name: 'Âm thanh' });
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');

  await play.getByRole('button', { name: 'Mở toàn màn hình' }).click();
  const size = page.viewportSize()!;
  await expect.poll(async () => { const box = (await play.boundingBox())!; return [box.x, box.y, box.width, box.height]; }).toEqual([0, 0, size.width, size.height]);
  await expect(play.getByRole('button', { name: 'Thu nhỏ' })).toBeFocused();
  await expect(play.locator('svg text')).toHaveText('Deadline');
  await page.keyboard.press('Escape');
  await expect(play.getByRole('button', { name: 'Mở toàn màn hình' })).toBeFocused();
  await expect(play.locator('svg text')).toHaveText('Deadline');
  await play.getByRole('button', { name: 'Mở toàn màn hình' }).click();
  await play.getByRole('button', { name: 'Thu nhỏ' }).click();
  await expect(page.getByRole('complementary', { name: 'Công cụ dịu' })).toBeVisible();
  await expect(editor).toContainText(DRAFT);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('complementary', { name: 'Công cụ dịu' })).toHaveCount(0);
});

test('mất mạng lúc mở thẻ: báo ngay trong thẻ, thử lại được, không mất chữ', async ({ page }) => {
  const editor = await openEditor(page);
  await page.waitForLoadState('networkidle');
  await page.route('**/_next/static/**', (route) => route.abort());
  await page.getByRole('tab', { name: 'Chơi dịu' }).click();
  const failed = page.getByRole('tabpanel').getByRole('alert');
  await expect(failed).toContainText('Chưa tải được trò chơi');
  await expect(editor).toContainText(DRAFT);
  await page.unroute('**/_next/static/**');
  await failed.getByRole('button', { name: 'Thử lại' }).click();
  await expect(page.locator('dialog canvas')).toBeVisible();
});

test('bốn thẻ và hai trò không tràn ngang ở 360px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { play } = await openPlay(page);
  await play.getByRole('button', { name: 'Cục tức', exact: true }).click();
  await expect(page.getByRole('tab')).toHaveCount(4);
  const overflow = await page.getByRole('complementary', { name: 'Công cụ dịu' }).evaluate((panel) =>
    [panel, ...panel.querySelectorAll('*')].filter((node) => !node.closest('svg, .sr-only') && node.scrollWidth > node.clientWidth + 1 && node.clientWidth > 0).length);
  expect(overflow).toBe(0);
});
