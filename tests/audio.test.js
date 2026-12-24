const test = require('node:test');
const assert = require('node:assert');
const A = require('../audio.js');

test('sourceList nhận chuỗi hoặc mảng, bỏ rỗng và trim', () => {
  assert.deepStrictEqual(A.sourceList('  a.mp3 '), ['a.mp3']);
  assert.deepStrictEqual(A.sourceList(['a.mp3', '', '  ', 'b.mp3']), ['a.mp3', 'b.mp3']);
  assert.deepStrictEqual(A.sourceList(null), []);
  assert.deepStrictEqual(A.sourceList(undefined), []);
  assert.deepStrictEqual(A.sourceList([]), []);
});

test('groupKey rỗng khi không audio, khớp khi cùng danh sách', () => {
  assert.strictEqual(A.groupKey({ q: 'x' }), '');
  assert.strictEqual(A.groupKey({ audio: 'a.mp3' }), A.groupKey({ audio: ['a.mp3'] }));
  assert.notStrictEqual(A.groupKey({ audio: 'a.mp3' }), A.groupKey({ audio: 'b.mp3' }));
});

test('groupConsecutive gom câu liền nhau cùng audio, không gom câu không audio', () => {
  const a = { id: 1, audio: 'a.mp3' };
  const b = { id: 2, audio: 'a.mp3' };
  const c = { id: 3 };
  const d = { id: 4 };
  const e = { id: 5, audio: 'b.mp3' };
  const f = { id: 6, audio: 'a.mp3' };
  const groups = A.groupConsecutive([a, b, c, d, e, f]);
  assert.deepStrictEqual(groups.map((g) => g.map((it) => it.id)), [[1, 2], [3], [4], [5], [6]]);
});

test('formatTime định dạng m:ss', () => {
  assert.strictEqual(A.formatTime(0), '0:00');
  assert.strictEqual(A.formatTime(65), '1:05');
  assert.strictEqual(A.formatTime(NaN), '0:00');
});

test('streamKey tách nhóm theo section, rỗng khi không audio', () => {
  const item = { audio: 'a.mp3' };
  assert.notStrictEqual(A.streamKey(0, item), A.streamKey(1, item));
  assert.strictEqual(A.streamKey(0, item), A.streamKey(0, { audio: ['a.mp3'] }));
  assert.strictEqual(A.streamKey(0, {}), '');
});

test('resultAudioStep không gộp nhóm qua câu không audio', () => {
  const a = { audio: 'a.mp3' };
  const none = {};
  const a2 = { audio: 'a.mp3' };
  const s0 = A.resultAudioStep('', a);
  assert.strictEqual(s0.key, A.groupKey(a));
  assert.strictEqual(s0.show, true);
  const s1 = A.resultAudioStep(s0.key, a2);
  assert.strictEqual(s1.show, false);
  const s2 = A.resultAudioStep(s1.key, none);
  assert.deepStrictEqual(s2, { key: '', show: false });
  const s3 = A.resultAudioStep(s2.key, a2);
  assert.strictEqual(s3.show, true);
});
