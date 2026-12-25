import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACHIEVEMENTS, announcement } from '../src/features/keepsakes/achievements.ts';
import { addDays, addMonths, resolveOpenOn } from '../src/features/keepsakes/open-date.ts';

test('adding months keeps the day or uses the last day of a shorter month', () => {
  assert.equal(addMonths('2026-12-25', 1), '2027-01-25');
  assert.equal(addMonths('2027-01-31', 1), '2027-02-28');
  assert.equal(addMonths('2027-08-31', 6), '2028-02-29');
  assert.equal(addMonths('2027-03-31', -12), '2026-03-31');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('a letter opens after today and within ten years', () => {
  const today = '2026-12-25';
  assert.equal(resolveOpenOn('anytime', '', today), null);
  assert.equal(resolveOpenOn('halfYear', '', today), '2027-06-25');
  assert.equal(resolveOpenOn('date', '', today), undefined);
  assert.equal(resolveOpenOn('date', today, today), undefined);
  assert.equal(resolveOpenOn('date', '2026-12-26', today), '2026-12-26');
  assert.equal(resolveOpenOn('date', '2036-12-25', today), '2036-12-25');
  assert.equal(resolveOpenOn('date', '2036-12-26', today), undefined);
});

test('new achievements are announced once as a whole, unknown codes are left out', () => {
  const earned = (...codes) => codes.map((code) => ({ code }));
  assert.equal(announcement([], earned('DAYS_7')), null);
  assert.equal(announcement(['FUTURE_CODE'], earned('FUTURE_CODE')), null);
  assert.match(announcement(['DAYS_7'], earned('DAYS_7', 'FIRST_ENTRY')), /: 7 ngày viết\.$/);
  assert.match(announcement(['DAYS_7', 'FIRST_ENTRY'], earned('DAYS_7', 'FIRST_ENTRY', 'FUTURE_CODE')), /từ trước đến nay/);
  assert.match(announcement(['DAYS_7', 'HABIT_10'], earned('DAYS_7', 'HABIT_10', 'FIRST_ENTRY')), /thêm 2 huy chương/);
  assert.equal(Object.keys(ACHIEVEMENTS).length, 13);
});
