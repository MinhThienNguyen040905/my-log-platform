import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canTick, listHabits, monthWeeks, todayIn, weekOf, withTick } from '../src/features/selfcare/habit-days.ts';

const habit = (extra = {}) => ({ id: 'h', status: 'ACTIVE', frequencyType: 'DAILY', daysOfWeek: [], completedDates: [], createdOn: '2026-12-22', ...extra });

test('the week runs Monday to Sunday, also across a year', () => {
  assert.deepEqual([weekOf('2026-12-25')[0], weekOf('2026-12-25')[6]], ['2026-12-21', '2026-12-27']);
  assert.equal(weekOf('2026-12-27')[0], '2026-12-21');
  assert.deepEqual([weekOf('2027-01-01')[0], weekOf('2027-01-01')[6]], ['2026-12-28', '2027-01-03']);
});

test('month rows are full weeks holding every day once', () => {
  const december = monthWeeks('2026-12-25');
  assert.deepEqual(december[0], [null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  for (const today of ['2026-12-25', '2027-02-10', '2028-02-29', '2026-11-01']) {
    const rows = monthWeeks(today);
    assert.ok(rows.every((row) => row.length === 7));
    const [year, month] = today.split('-').map(Number);
    assert.equal(rows.flat().filter(Boolean).length, new Date(Date.UTC(year, month, 0)).getUTCDate());
  }
});

test('a day opens only when the backend would accept it', () => {
  const today = '2026-12-25';
  assert.equal(canTick(habit(), '2026-12-22', today), true);
  assert.equal(canTick(habit(), today, today), true);
  assert.equal(canTick(habit(), '2026-12-21', today), false, 'before it existed');
  assert.equal(canTick(habit(), '2026-12-26', today), false, 'future');
  assert.equal(canTick(habit({ createdOn: undefined }), '2026-12-21', today), true, 'older backend sends no createdOn');
  const weekly = habit({ frequencyType: 'WEEKLY', daysOfWeek: [2, 7], createdOn: '2026-12-01' });
  assert.equal(canTick(weekly, '2026-12-22', today), true);
  assert.equal(canTick(weekly, '2026-12-23', today), false, 'not scheduled');
  assert.equal(canTick(weekly, '2026-12-20', today), true, 'Sunday is 7');
  assert.equal(canTick({ ...weekly, completedDates: ['2026-12-23'] }, '2026-12-23', today), true, 'a ticked day can be unticked');
});

test('trackable habits come first', () => {
  const goals = [{ status: 'COMPLETED', habits: [habit({ id: 'a' })] }, { status: 'ACTIVE', habits: [habit({ id: 'b', status: 'PAUSED' }), habit({ id: 'c' })] }];
  assert.deepEqual(listHabits(goals).map((row) => [row.habit.id, row.trackable]), [['c', true], ['a', false], ['b', false]]);
});

test('ticking twice keeps one mark and leaves other habits alone', () => {
  const goals = [{ status: 'ACTIVE', habits: [habit(), habit({ id: 'other' })] }];
  const once = withTick(goals, 'h', '2026-12-25', true);
  assert.deepEqual(withTick(once, 'h', '2026-12-25', true)[0].habits.map((item) => item.completedDates), [['2026-12-25'], []]);
  assert.deepEqual(withTick(once, 'h', '2026-12-25', false)[0].habits[0].completedDates, []);
});

test('today follows the habit timezone', () => {
  const now = new Date('2026-12-24T18:00:00Z');
  assert.equal(todayIn('Asia/Ho_Chi_Minh', now), '2026-12-25');
  assert.equal(todayIn('UTC', now), '2026-12-24');
});
