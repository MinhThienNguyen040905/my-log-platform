import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bubbleAt, bubblePlace, lostAir, newBubble } from '../src/features/calming/play-logic.ts';

const middle = () => 0.5;

test('a bubble drifts up slowly and comes back from the bottom', () => {
  const bubble = newBubble(1, 300, 1000, 100, middle);
  const start = bubblePlace(bubble, 1000, 300, false), later = bubblePlace(bubble, 6000, 300, false);
  assert.ok(later.y < start.y && start.y - later.y < 120, 'at most 22 px per second');
  for (let time = 1000; time < 200_000; time += 777) {
    const { x, y } = bubblePlace(bubble, time, 300, false);
    assert.ok(y >= -bubble.radius && y <= 300 + bubble.radius && x > 0 && x < 300);
  }
});

test('with reduced motion bubbles stay where they are', () => {
  const bubble = newBubble(1, 300, 0, 150, middle);
  assert.deepEqual(bubblePlace(bubble, 0, 300, true), bubblePlace(bubble, 60_000, 300, true));
});

test('a touch finds the top bubble under the finger, and nothing elsewhere', () => {
  const low = newBubble(1, 300, 0, 150, middle), top = newBubble(2, 300, 0, 150, middle);
  const { x, y } = bubblePlace(top, 0, 300, true);
  assert.equal(bubbleAt([low, top], x + top.radius, y, 0, 300, true)?.id, 2);
  assert.equal(bubbleAt([low, top], x + top.radius + 20, y, 0, 300, true), undefined);
});

test('the pillow is flat after 60 hits or a minute, whichever comes first', () => {
  assert.equal(lostAir(1, 0) < 1, true);
  assert.equal(lostAir(60, 5000), 1);
  assert.equal(lostAir(3, 60_000), 1);
  assert.equal(lostAir(500, 90_000), 1);
});
