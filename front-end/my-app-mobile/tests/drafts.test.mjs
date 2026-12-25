import assert from 'node:assert/strict';
import test from 'node:test';
import { chunkText, compareVersions, MAX_CHUNKS } from '../src/features/journal/draft-rules.ts';

test('chia bản nháp không cắt đôi emoji và ghép lại đúng nguyên văn', () => {
  for (const lead of [0, 1, 499, 500]) {
    const text = 'a'.repeat(lead) + '🌧️😀ộ'.repeat(700);
    const chunks = chunkText(text);
    assert.equal(chunks.join(''), text);
    for (const chunk of chunks) {
      assert.ok(chunk.isWellFormed(), 'mảnh có nửa emoji');
      assert.ok(Buffer.byteLength(chunk) < 2048);
    }
  }
  assert.deepEqual(chunkText(''), []);
});

test('bài dài nhất cho phép, nhiều đoạn và định dạng, vẫn lưu nháp được', () => {
  const text = 'x'.repeat(50);
  const doc = { type: 'doc', content: Array.from({ length: 400 }, () => ({ type: 'paragraph', attrs: { textAlign: null },
    content: [{ type: 'text', marks: [{ type: 'bold' }], text }] })) };
  assert.ok(chunkText(JSON.stringify({ title: '', body: '', doc })).length <= MAX_CHUNKS);
});

test('chỉ báo xung đột khi nội dung đổi ở nơi khác', () => {
  const remote = { rowVersion: 5, contentVersion: 2 };
  assert.equal(compareVersions({ version: 5, contentVersion: 2 }, remote), 'current');
  assert.equal(compareVersions({ version: 4, contentVersion: 2 }, remote), 'touched');
  assert.equal(compareVersions({ version: 4, contentVersion: 1 }, remote), 'edited');
  assert.equal(compareVersions({ version: 4 }, remote), 'edited');
});
