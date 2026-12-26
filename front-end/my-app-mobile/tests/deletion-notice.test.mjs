import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearDeletionNotice, isDeletePhrase, readDeletionNotice, rememberDeletionNotice } from '../src/features/auth/deletion-notice.ts';

test('the notice shows the date in the device time until the deletion or the next sign-in', () => {
  const at = new Date(2027, 0, 2, 9, 5);
  assert.equal(readDeletionNotice(at.getTime() - 1), null);
  rememberDeletionNotice(at.toISOString());
  assert.match(readDeletionNotice(at.getTime() - 1), /vào 09:05 ngày 02\/01\/2027\./);
  assert.equal(readDeletionNotice(at.getTime()), null);
  clearDeletionNotice();
  assert.equal(readDeletionNotice(at.getTime() - 1), null);
});

test('the phrase accepts both tone placements, any case and decomposed text', () => {
  for (const typed of ['XÓA TÀI KHOẢN', ' xóa tài khoản ', 'xoá tài khoản', 'Xóa tài khoản'.normalize('NFD')]) assert.ok(isDeletePhrase(typed), typed);
  for (const typed of ['', 'xoa tai khoan', 'XÓA']) assert.ok(!isDeletePhrase(typed), typed);
});
