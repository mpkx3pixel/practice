const test = require('node:test');
const assert = require('node:assert');
const R = require('../reinforce.js');

test('normalizeText gộp khoảng trắng và trim', () => {
  assert.strictEqual(R.normalizeText('  a   b\n c '), 'a b c');
  assert.strictEqual(R.normalizeText(undefined), '');
});

test('hashText ổn định và đổi khi nội dung đổi', () => {
  assert.strictEqual(R.hashText('abc'), R.hashText('abc'));
  assert.notStrictEqual(R.hashText('abc'), R.hashText('abd'));
  assert.match(R.hashText('abc'), /^[0-9a-z]+$/);
});

test('timerSeconds kẹp 15–30, dài hơn thì lâu hơn, có ảnh +5', () => {
  assert.strictEqual(R.timerSeconds({ length: 0, hasImage: false }), 15);
  assert.strictEqual(R.timerSeconds({ length: 244, hasImage: false }), 20);
  assert.strictEqual(R.timerSeconds({ length: 1073, hasImage: false }), 30);
  assert.strictEqual(R.timerSeconds({ length: 244, hasImage: true }), 25);
  assert.strictEqual(R.timerSeconds({ length: 1073, hasImage: true }), 30);
  assert.ok(R.timerSeconds({ length: 500, hasImage: false }) > R.timerSeconds({ length: 100, hasImage: false }));
});

const mcq = { q: 'Câu   hỏi?', options: ['A', 'B', 'img:x.png', 'D'], a: 'B' };
const tf = {
  title: 'Đọc đoạn tư liệu sau: abc',
  items: [
    { t: 'Ý một', a: true },
    { t: 'Ý hai', a: false },
    { t: 'Ý ba', a: true },
    { t: 'Ý bốn', a: false },
  ],
};
const sections = [
  { section: { title: 'Phần 1: Trắc nghiệm' }, list: [mcq, { q: 'Ngắn', a: 'x' }] },
  { section: { title: 'Phần 2: Đúng sai' }, list: [tf] },
  { section: { title: 'Phần 3: Tự luận' }, list: [{ q: 'tự luận?', a: 'y' }] },
  { section: { title: 'SQL' }, list: [{ type: 'sql', q: 'select 1', setupSql: '', answer: '1' }] },
];

test('buildPool chỉ lấy mcq + tách tf thành từng ý, bỏ qa/essay/sql', () => {
  const pool = R.buildPool(sections);
  assert.strictEqual(pool.length, 5); // 1 mcq + 4 ý tf
  assert.deepStrictEqual(pool.map((e) => e.kind), ['mcq', 'tf', 'tf', 'tf', 'tf']);
  assert.deepStrictEqual(pool.slice(1).map((e) => e.tfIndex), [0, 1, 2, 3]);
  assert.strictEqual(new Set(pool.map((e) => e.hash)).size, 5);
  const m = pool[0];
  assert.strictEqual(m.length, mcq.q.length + mcq.options.reduce((n, o) => n + o.length, 0));
  assert.strictEqual(m.hasImage, true); // có option 'img:x.png'
  const t0 = pool[1];
  assert.strictEqual(t0.length, tf.title.length + tf.items[0].t.length);
  assert.strictEqual(t0.hasImage, false);
});

test('buildPool: hash đổi khi sửa đáp án, ảnh, đoạn dẫn; không đổi khi đổi khoảng trắng', () => {
  const h = (s) => R.buildPool(s).map((e) => e.hash);
  assert.deepStrictEqual(h([{ section: { title: 'x' }, list: [mcq] }]),
                         h([{ section: { title: 'x' }, list: [{ ...mcq, q: 'Câu hỏi?' }] }]));
  assert.notStrictEqual(h([{ section: { title: 'x' }, list: [mcq] }])[0],
                        h([{ section: { title: 'x' }, list: [{ ...mcq, a: 'A' }] }])[0]);
  assert.notStrictEqual(h([{ section: { title: 'x' }, list: [mcq] }])[0],
                        h([{ section: { title: 'x' }, list: [{ ...mcq, img: 'exercises/001/q.png' }] }])[0]);
  assert.notStrictEqual(h([{ section: { title: 'x' }, list: [tf] }])[0],
                        h([{ section: { title: 'x' }, list: [{ ...tf, items: tf.items.map((it, i) => i === 0 ? { ...it, a: false } : it) }] }])[0]);
  assert.notStrictEqual(h([{ section: { title: 'x' }, list: [tf] }])[0],
                        h([{ section: { title: 'x' }, list: [{ ...tf, title: 'Đoạn khác' }] }])[0]);
});

test('buildPool chịu item thiếu field', () => {
  const pool = R.buildPool([
    { section: { title: '' }, list: [null, { q: 'x', options: [] }, { title: 't', items: [{ t: 'y', a: true }] }] },
  ]);
  assert.strictEqual(pool.length, 1);
  assert.strictEqual(pool[0].kind, 'tf');
  assert.strictEqual(R.buildPool([{ section: {}, list: [{ type: 'sql', q: 'q' }] }]).length, 0);
});
