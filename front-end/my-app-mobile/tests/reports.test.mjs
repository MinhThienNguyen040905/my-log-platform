import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookSize, coverIndex, groupByMonth, neighbours, spineLabel } from '../src/features/insights/bookshelf.ts';
import { lastFinishedPeriodStart, newestFirst } from '../src/features/insights/report-summary.ts';

const week = (id, from, to, version = 1, journalDays = 3) => ({ id, type: 'WEEKLY', from, to, version, metrics: { journalDays } });
const weeks = [week('c', '2026-12-07', '2026-12-13'), week('b', '2026-11-30', '2026-12-06'), week('a', '2026-11-23', '2026-11-29')];

test('a week belongs to the month of its first day', () => {
  assert.deepEqual(groupByMonth(weeks).map((month) => [month.key, month.reports.map((report) => report.id)]),
    [['2026-12', ['c']], ['2026-11', ['b', 'a']]]);
});

test('only the latest version of a period is kept, newest period first', () => {
  const list = newestFirst([weeks[2], week('b2', '2026-11-30', '2026-12-06', 2), weeks[1], weeks[0]]);
  assert.deepEqual(list.map((report) => report.id), ['c', 'b2', 'a']);
});

test('neighbours follow the shelf and stop at its ends', () => {
  assert.deepEqual(neighbours(weeks, 'b'), { older: 'a', newer: 'c' });
  assert.deepEqual(neighbours(weeks, 'c'), { older: 'b', newer: undefined });
  assert.deepEqual(neighbours(weeks, 'missing'), {});
});

test('book looks are stable and stay within the shelf', () => {
  assert.equal(spineLabel(weeks[1]), '30–6');
  assert.equal((coverIndex('2026-12-07') - coverIndex('2026-11-30') + 6) % 6, 1);
  assert.equal(bookSize(week('x', '2026-12-07', '2026-12-13', 1, 7)).width, 51);
  assert.equal(bookSize({ ...weeks[0], metrics: {} }).width, 44);
  for (let day = 1; day <= 28; day++) {
    const { height } = bookSize(week('x', `2026-12-${String(day).padStart(2, '0')}`, '2026-12-31'));
    assert.ok(height >= 140 && height < 176);
  }
});

test('the last finished period uses the profile timezone', () => {
  // Chủ nhật 20/12 lúc 18:00 UTC đã là thứ Hai 21/12 ở Việt Nam.
  const now = new Date('2026-12-20T18:00:00Z');
  assert.equal(lastFinishedPeriodStart('WEEKLY', now, 'Asia/Ho_Chi_Minh'), '2026-12-14');
  assert.equal(lastFinishedPeriodStart('WEEKLY', now, 'UTC'), '2026-12-07');
  assert.equal(lastFinishedPeriodStart('MONTHLY', new Date('2027-01-05T00:00:00Z'), 'UTC'), '2026-12-01');
});
