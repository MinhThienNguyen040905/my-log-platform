import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inkPath } from '../src/components/ui/ink-path.ts';

test('the same seed always draws the same outline, another seed draws another one', () => {
  assert.equal(inkPath(300, 90, 'a1'), inkPath(300, 90, 'a1'));
  assert.notEqual(inkPath(300, 90, 'a1'), inkPath(300, 90, 'a2'));
});

test('the outline stays inside the frame, also when it is tiny or tall', () => {
  for (const [width, height] of [[300, 90], [340, 1200], [20, 10], [44, 44], [1, 1]])
    for (let seed = 0; seed < 200; seed += 1) {
      const numbers = inkPath(width, height, `s${seed}`).match(/-?[\d.]+/g).map(Number);
      numbers.forEach((value, index) => assert.ok(Number.isFinite(value) && value >= -3 && value <= (index % 2 ? height : width) + 3, `${width}x${height}: ${value}`));
    }
});
