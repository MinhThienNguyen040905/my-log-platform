import { test, expect } from '@playwright/test';

/**
 * Trang nhìn lại chỉ tự tạo bản mới khi đọc được `reports/availability`. Các test giao diện giả lập API
 * trong trình duyệt nên không thấy được đường dẫn bị proxy chặn. Không đăng nhập: đường dẫn được phép trả
 * 401, đường dẫn bị chặn trả 404.
 */
test('proxy lets the report reads through and still blocks unknown paths', async ({ request }) => {
  for (const path of ['reports/availability', 'reports/regeneration'])
    expect((await request.get(`/api/backend/${path}`)).status(), path).toBe(401);
  expect((await request.get('/api/backend/reports/unknown')).status()).toBe(404);
  expect((await request.post('/api/backend/reports/availability')).status()).toBe(404);
});
