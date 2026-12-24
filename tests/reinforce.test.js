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

function fakeStorage(initial) {
  const map = new Map(initial ? [[R.STORAGE_KEY, initial]] : []);
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, v),
    dump: () => map.get(R.STORAGE_KEY),
  };
}
const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;

test('recordResult: sai +1 kẹp 5, đúng -1 về 0 thì xoá, không mutate input', () => {
  let d = R.emptyProgress();
  const d0 = d;
  d = R.recordResult(d, 'h1', false, NOW);
  assert.deepStrictEqual(d0.wrong, {});
  assert.deepStrictEqual(d.wrong.h1, [1, NOW]);
  for (let i = 0; i < 10; i++) d = R.recordResult(d, 'h1', false, NOW + i);
  assert.strictEqual(R.scoreOf(d, 'h1'), 5);
  assert.deepStrictEqual(d.wrong.h1, [5, NOW + 9]);
  d = R.recordResult(d, 'h1', true, NOW + 10);
  assert.deepStrictEqual(d.wrong.h1, [4, NOW + 10]);
  d = R.recordResult(d, 'h2', true, NOW + 11);
  assert.strictEqual(R.scoreOf(d, 'h2'), 0); // đúng câu chưa từng sai -> không tạo mục
  let d2 = R.emptyProgress();
  d2 = R.recordResult(d2, 'x', false, NOW);
  d2 = R.recordResult(d2, 'x', true, NOW + 1);
  assert.deepStrictEqual(d2.wrong, {}); // 1 -> 0 thì xoá
});

test('load/saveProgress vòng tròn, lọc hết hạn 30 ngày và dữ liệu hỏng', () => {
  const s = fakeStorage();
  assert.strictEqual(R.saveProgress(s, { v: 1, wrong: { h1: [2, NOW], h2: [1, NOW - 31 * DAY] } }), true);
  const back = R.loadProgress(s, NOW + 1);
  assert.deepStrictEqual(back, { v: 1, wrong: { h1: [2, NOW] } });
  assert.deepStrictEqual(R.loadProgress(fakeStorage('{not json'), NOW), { v: 1, wrong: {} });
  assert.deepStrictEqual(R.loadProgress(fakeStorage(JSON.stringify({ v: 2, wrong: { h1: [1, NOW] } })), NOW), { v: 1, wrong: {} });
  assert.deepStrictEqual(R.loadProgress(fakeStorage(JSON.stringify({ v: 1, wrong: { h1: 'x', h2: [0, NOW], h3: [9, NOW], h4: [2] } })), NOW),
                         { v: 1, wrong: { h3: [5, NOW] } });
});

test('storage ném lỗi hoặc vắng mặt -> không ném, trả an toàn', () => {
  const boom = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.deepStrictEqual(R.loadProgress(boom, NOW), { v: 1, wrong: {} });
  assert.strictEqual(R.saveProgress(boom, R.emptyProgress()), false);
  assert.deepStrictEqual(R.loadProgress(null, NOW), { v: 1, wrong: {} });
  assert.strictEqual(R.saveProgress(undefined, R.emptyProgress()), false);
});

test('makeDeck giữ đủ phần tử, không trùng, câu score cao có xu hướng đứng trước', () => {
  const entries = Array.from({ length: 20 }, (_, i) => ({ hash: 'h' + i }));
  let progress = R.emptyProgress();
  for (let i = 0; i < 10; i++) progress = R.recordResult(progress, 'h' + i, false, NOW);
  // rng cố định: key = rng^(1/w); rng = 0.5 -> w càng lớn key càng lớn
  const rng = () => 0.5;
  const deck = R.makeDeck(entries, progress, rng);
  assert.strictEqual(deck.length, 20);
  assert.strictEqual(new Set(deck.map((e) => e.hash)).size, 20);
  assert.deepStrictEqual(deck.slice(0, 10).map((e) => e.hash).sort(), entries.slice(0, 10).map((e) => e.hash).sort());
  assert.strictEqual(entries[0].hash, 'h0'); // không đổi thứ tự mảng gốc
  // rng ngẫu nhiên thật: deck vẫn là hoán vị
  const d2 = R.makeDeck(entries, R.emptyProgress(), Math.random);
  assert.strictEqual(new Set(d2.map((e) => e.hash)).size, 20);
});

test('insertBack chèn cách 1–5 câu, deck rỗng thì đứng một mình', () => {
  const deck = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
  const e = { hash: 'x' };
  assert.deepStrictEqual(R.insertBack([], e, () => 0.99), [e]);
  assert.deepStrictEqual(R.insertBack(deck, e, () => 0), [deck[0], e, ...deck.slice(1)]);
  assert.deepStrictEqual(R.insertBack(deck, e, () => 0.9999), [...deck.slice(0, 5), e, ...deck.slice(5)]);
  assert.deepStrictEqual(R.insertBack(['a'], e, () => 0.5), ['a', e]);
  assert.strictEqual(deck.length, 7); // không mutate
});

test('isCorrect chấm mcq theo chỉ số và tf theo boolean', () => {
  const pool = R.buildPool([{ section: { title: '' }, list: [mcq, tf] }]);
  const m = pool[0];
  assert.strictEqual(R.isCorrect(m, 1), true);
  assert.strictEqual(R.isCorrect(m, 0), false);
  assert.strictEqual(R.isCorrect(m, 99), false);
  assert.strictEqual(R.isCorrect(pool[1], true), true);
  assert.strictEqual(R.isCorrect(pool[1], false), false);
  assert.strictEqual(R.isCorrect(pool[2], false), true);
});

test('formatClock trả mm:ss làm tròn lên, không âm', () => {
  assert.strictEqual(R.formatClock(0), '00:00');
  assert.strictEqual(R.formatClock(-500), '00:00');
  assert.strictEqual(R.formatClock(1), '00:01');
  assert.strictEqual(R.formatClock(59_001), '01:00');
  assert.strictEqual(R.formatClock(600_000), '10:00');
  assert.strictEqual(R.formatClock(1_800_000), '30:00');
});

test('index.html nối chế độ học tăng cường', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(html.includes("id: 'reinforce'"), 'thiếu mode reinforce trong MODES');
  assert.ok(html.includes('id="reinforce-view"'), 'thiếu section reinforce-view');
  assert.ok(html.includes('id="reinforce-back-btn"'), 'thiếu nút back');
  assert.ok(html.includes('id="reinforce-content"'), 'thiếu vùng nội dung');
  assert.ok(html.includes("'reinforce-view'"), 'showOnly chưa có reinforce-view');
  assert.ok(html.includes("mode === 'reinforce'"), 'route chưa có nhánh reinforce');
  assert.ok(html.includes('Reinforce.render'), 'route chưa gọi Reinforce.render');
  assert.ok(html.includes('Reinforce.destroy'), 'route chưa gọi Reinforce.destroy');
  const iScript = html.indexOf('<script src="reinforce.js"></script>');
  assert.ok(iScript !== -1, 'chưa nạp reinforce.js');
  assert.ok(iScript > html.indexOf('<script src="practice.js"></script>'), 'reinforce.js phải sau practice.js');
  assert.ok(iScript < html.indexOf('const MODES ='), 'reinforce.js phải trước script inline');
});

function makeFakeElement(tag, className) {
  const node = {
    tag,
    className: className || '',
    children: [],
    parentNode: null,
    style: {},
    dataset: {},
    textContent: '',
    disabled: false,
    type: '',
    attrs: {},
    setAttribute(name, value) { this.attrs[name] = String(value); },
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; },
    _listeners: {},
    classList: {
      add(c) {
        const set = new Set(String(node.className || '').split(/\s+/).filter(Boolean));
        set.add(c);
        node.className = [...set].join(' ');
      },
      remove(c) {
        const set = new Set(String(node.className || '').split(/\s+/).filter(Boolean));
        set.delete(c);
        node.className = [...set].join(' ');
      },
      toggle(c, f) {
        const has = String(node.className || '').split(/\s+/).includes(c);
        const on = f === undefined ? !has : !!f;
        if (on) this.add(c);
        else this.remove(c);
        return on;
      },
      contains(c) { return String(node.className || '').split(/\s+/).includes(c); },
    },
    addEventListener(ev, fn) { (this._listeners[ev] = this._listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) {
      const l = this._listeners[ev] || [];
      const i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
    appendChild(child) { child.parentNode = this; this.children.push(child); return child; },
    append(...kids) { for (const k of kids) { k.parentNode = this; this.children.push(k); } },
    remove() {
      const p = this.parentNode;
      if (!p) return;
      const i = p.children.indexOf(this);
      if (i >= 0) p.children.splice(i, 1);
    },
  };
  Object.defineProperty(node, 'innerHTML', {
    get() { return ''; },
    set(v) { if (v === '') node.children = []; },
  });
  return node;
}

function allText(node) {
  let out = node.textContent || '';
  for (const c of node.children || []) out += ' ' + allText(c);
  return out;
}

function makeFakeDocument() {
  const doc = {
    hidden: false,
    cookie: '',
    _listeners: {},
    addEventListener(ev, fn) { (doc._listeners[ev] = doc._listeners[ev] || []).push(fn); },
    removeEventListener(ev, fn) {
      const l = doc._listeners[ev] || [];
      const i = l.indexOf(fn);
      if (i >= 0) l.splice(i, 1);
    },
  };
  return doc;
}

test('render: tải đề cũ xong muộn không ghi đè đề mới đang mở', async () => {
  const saved = {
    document: global.document,
    localStorage: global.localStorage,
    el: global.el,
    fetch: global.fetch,
    appendQuestionImage: global.appendQuestionImage,
    stripNumbering: global.stripNumbering,
    location: global.location,
  };
  const pending = [];
  global.document = makeFakeDocument();
  global.localStorage = fakeStorage();
  global.location = { hash: '' };
  global.el = (tag, cls) => makeFakeElement(tag, cls);
  global.appendQuestionImage = () => {};
  global.stripNumbering = (t) => t;
  global.fetch = (url) => new Promise((resolve) => {
    pending.push({ url, resolve: (list) => resolve({ ok: true, json: async () => list }) });
  });
  try {
    const container = makeFakeElement('div');
    const exA = { id: 'A', title: 'Đề A', sections: [{ title: 'S', file_path: 'a.json' }] };
    const exB = { id: 'B', title: 'Đề B', sections: [{ title: 'S', file_path: 'b.json' }] };
    const pA = R.render(container, exA);
    const pB = R.render(container, exB);
    const aFetch = pending.find((p) => p.url === 'a.json');
    const bFetch = pending.find((p) => p.url === 'b.json');
    assert.ok(aFetch && bFetch, 'phải gọi fetch cho cả hai đề');
    // Đề mới (B) tải xong trước
    bFetch.resolve([{ title: 'S', items: [{ t: 'ý 1', a: true }, { t: 'ý 2', a: false }] }]);
    await pB;
    // Đề cũ (A) tải xong muộn
    aFetch.resolve([{ q: 'Câu A?', options: ['x', 'y'], a: 'x' }]);
    await pA;
    const text = allText(container);
    assert.ok(text.includes('0 câu trắc nghiệm · 2 ý đúng/sai'), `màn hình phải là của đề B: ${text}`);
    assert.ok(!text.includes('1 câu trắc nghiệm'), `đề A không được ghi đè: ${text}`);
  } finally {
    R.destroy();
    Object.assign(global, saved);
  }
});

/* ===== Tự động chuyển câu sau 2 giây ===== */

const Q1 = { q: 'Câu một?', options: ['Đáp án A1', 'Đáp án B1'], a: 'Đáp án A1' };
const Q2 = { q: 'Câu hai?', options: ['Đáp án A2', 'Đáp án B2'], a: 'Đáp án B2' };
const Q3 = { q: 'Câu ba?', options: ['Đáp án A3', 'Đáp án B3'], a: 'Đáp án A3' };

function findNodes(node, pred, out) {
  out = out || [];
  if (pred(node)) out.push(node);
  for (const c of node.children || []) findNodes(c, pred, out);
  return out;
}

function hasClass(node, cls) {
  if (String(node.className || '').split(/\s+/).includes(cls)) return true;
  return !!(node.classList && node.classList.contains(cls));
}

function findByClass(node, cls) {
  return findNodes(node, (n) => hasClass(n, cls))[0] || null;
}

function findButton(node, text) {
  return findNodes(node, (n) => n.tag === 'button' && n.textContent === text)[0] || null;
}

function click(node) {
  for (const fn of (node._listeners.click || []).slice()) fn({ currentTarget: node, preventDefault() {} });
}

function emit(doc, ev, data) {
  for (const fn of (doc._listeners[ev] || []).slice()) fn(Object.assign({ preventDefault() {} }, data || {}));
}

function mcqOption(container, index) {
  return findNodes(container, (n) => hasClass(n, 'practice-opt'))[index];
}

function setupFakePage(opts) {
  opts = opts || {};
  const saved = {};
  for (const k of ['document', 'localStorage', 'el', 'fetch', 'appendQuestionImage', 'stripNumbering', 'location']) {
    saved[k] = global[k];
  }
  saved.random = Math.random;
  Math.random = () => 0.5;
  const doc = opts.doc || makeFakeDocument();
  if (opts.cookie !== undefined && !opts.doc) doc.cookie = opts.cookie;
  if (opts.hidden) doc.hidden = true;
  global.document = doc;
  global.localStorage = fakeStorage();
  global.location = { hash: '' };
  global.el = (tag, cls) => makeFakeElement(tag, cls);
  global.appendQuestionImage = () => {};
  global.stripNumbering = (t) => t;
  global.fetch = async () => ({ ok: true, json: async () => opts.sections || [] });
  return {
    doc,
    restore() {
      R.destroy();
      for (const k of Object.keys(saved)) {
        if (k === 'random') Math.random = saved[k];
        else global[k] = saved[k];
      }
    },
  };
}

function makeFakeClock(start) {
  let now = start || 1000000;
  let nextId = 1;
  const timers = new Map();
  const real = {
    setTimeout: global.setTimeout,
    clearTimeout: global.clearTimeout,
    setInterval: global.setInterval,
    clearInterval: global.clearInterval,
    dateNow: Date.now,
  };
  global.setTimeout = (fn, ms) => {
    const id = nextId++;
    timers.set(id, { fn, at: now + Math.max(0, Number(ms) || 0), every: 0 });
    return id;
  };
  global.clearTimeout = (id) => { timers.delete(id); };
  global.setInterval = (fn, ms) => {
    const id = nextId++;
    const every = Math.max(1, Number(ms) || 0);
    timers.set(id, { fn, at: now + every, every });
    return id;
  };
  global.clearInterval = (id) => { timers.delete(id); };
  Date.now = () => now;
  function advance(ms) {
    const target = now + ms;
    for (;;) {
      let dueId = null;
      let due = null;
      for (const [id, t] of timers) {
        if (t.at <= target && (!due || t.at < due.at)) { dueId = id; due = t; }
      }
      if (!due) break;
      if (due.at > now) now = due.at;
      if (due.every) due.at = now + due.every;
      else timers.delete(dueId);
      due.fn();
    }
    now = target;
  }
  return {
    advance,
    jump(ms) { now += ms; },
    now: () => now,
    restore() {
      global.setTimeout = real.setTimeout;
      global.clearTimeout = real.clearTimeout;
      global.setInterval = real.setInterval;
      global.clearInterval = real.clearInterval;
      Date.now = real.dateNow;
    },
  };
}

async function startSessionWith(sections, opts) {
  const page = setupFakePage({ cookie: opts.cookie, sections });
  const container = makeFakeElement('div');
  await R.render(container, { id: 'T', title: 'Đề test', sections: [{ title: 'Trắc nghiệm', file_path: opts.file }] });
  const clock = makeFakeClock(1000000);
  click(findButton(container, '10 phút'));
  return {
    page,
    clock,
    container,
    restore() { clock.restore(); page.restore(); },
  };
}

test('cookie auto-next: mặc định tắt, đọc 1/0, ghi đúng định dạng', () => {
  assert.strictEqual(R.readAutoNextCookie(''), false);
  assert.strictEqual(R.readAutoNextCookie('foo=bar'), false);
  assert.strictEqual(R.readAutoNextCookie('reinforce_auto_next=1'), true);
  assert.strictEqual(R.readAutoNextCookie('a=1; reinforce_auto_next=0'), false);
  assert.strictEqual(R.readAutoNextCookie('reinforce_auto_next=yes'), false);
  const on = R.autoNextCookieString(true);
  assert.ok(on.startsWith('reinforce_auto_next=1; '), on);
  assert.ok(on.includes('path=/'), on);
  assert.ok(on.includes('SameSite=Lax'), on);
  assert.ok(on.includes('max-age=31536000'), on);
  const off = R.autoNextCookieString(false);
  assert.ok(off.startsWith('reinforce_auto_next=0; '), off);
});

test('picker: công tắc auto-next đọc cookie và ghi cookie khi bấm', async () => {
  const page = setupFakePage({ cookie: '', sections: [Q1] });
  try {
    const container = makeFakeElement('div');
    await R.render(container, { id: 'T', title: 'Đề', sections: [{ title: 'Trắc nghiệm', file_path: 'an-toggle.json' }] });
    const sw = findByClass(container, 'reinforce-switch');
    assert.ok(sw, 'có nút gạt');
    assert.strictEqual(sw.getAttribute('role'), 'switch');
    assert.strictEqual(sw.getAttribute('aria-label'), 'Tự động chuyển câu sau 2 giây');
    assert.strictEqual(sw.getAttribute('aria-checked'), 'false');
    assert.ok(allText(container).includes('Tự động chuyển câu sau 2 giây'));
    click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
    assert.ok(hasClass(sw, 'is-on'));
    assert.strictEqual(page.doc.cookie, 'reinforce_auto_next=1; path=/; max-age=31536000; SameSite=Lax');
    click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'false');
    assert.ok(!hasClass(sw, 'is-on'));
    assert.ok(page.doc.cookie.startsWith('reinforce_auto_next=0; '), page.doc.cookie);
    click(findByClass(container, 'reinforce-auto-label'));
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true', 'bấm nhãn cũng bật/tắt');
    assert.strictEqual(page.doc.cookie, 'reinforce_auto_next=1; path=/; max-age=31536000; SameSite=Lax');
  } finally {
    page.restore();
  }
});

test('picker: cookie đang bật thì công tắc hiện bật sẵn', async () => {
  const page = setupFakePage({ cookie: 'reinforce_auto_next=1', sections: [Q1] });
  try {
    const container = makeFakeElement('div');
    await R.render(container, { id: 'T', title: 'Đề', sections: [{ title: 'Trắc nghiệm', file_path: 'an-toggle-on.json' }] });
    const sw = findByClass(container, 'reinforce-switch');
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
    assert.ok(hasClass(sw, 'is-on'));
  } finally {
    page.restore();
  }
});

test('picker: không ghi được cookie vẫn bật/tắt và tự chuyển câu trong phiên', async () => {
  const doc = makeFakeDocument();
  let stored = '';
  Object.defineProperty(doc, 'cookie', {
    get() { return stored; },
    set() { throw new Error('cookie bị chặn'); },
  });
  const page = setupFakePage({ doc, sections: [Q1, Q2] });
  const clock = makeFakeClock(1000000);
  try {
    const container = makeFakeElement('div');
    await R.render(container, { id: 'T', title: 'Đề', sections: [{ title: 'Trắc nghiệm', file_path: 'an-toggle-blocked.json' }] });
    const sw = findByClass(container, 'reinforce-switch');
    click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
    assert.strictEqual(stored, '');
    click(findButton(container, '10 phút'));
    click(mcqOption(container, 0));
    clock.advance(2000);
    assert.ok(allText(container).includes('Câu hai?'), allText(container));
  } finally {
    clock.restore();
    page.restore();
  }
});

test('picker: đọc cookie ném lỗi vẫn hiện công tắc ở trạng thái tắt', async () => {
  const doc = makeFakeDocument();
  Object.defineProperty(doc, 'cookie', {
    get() { throw new Error('cookie bị chặn'); },
    set() {},
  });
  const page = setupFakePage({ doc, sections: [Q1] });
  try {
    const container = makeFakeElement('div');
    await R.render(container, { id: 'T', title: 'Đề', sections: [{ title: 'Trắc nghiệm', file_path: 'an-toggle-read-blocked.json' }] });
    const sw = findByClass(container, 'reinforce-switch');
    assert.ok(sw, 'vẫn dựng được màn chọn phiên');
    assert.strictEqual(sw.getAttribute('aria-checked'), 'false');
    click(sw);
    assert.strictEqual(sw.getAttribute('aria-checked'), 'true');
  } finally {
    page.restore();
  }
});

test('auto-next: bật cookie thì trả lời đúng xong 2 giây tự sang câu kế', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-basic.json' });
  try {
    assert.ok(allText(h.container).includes('Câu một?'), 'câu 1 hiện trước');
    click(mcqOption(h.container, 0));
    assert.ok(allText(h.container).includes('Chính xác!'));
    assert.ok(findByClass(h.container, 'reinforce-auto-hint'), 'có gợi ý tự chuyển');
    h.clock.advance(1999);
    assert.ok(allText(h.container).includes('Chính xác!'), 'chưa tới 2 giây thì chưa chuyển');
    h.clock.advance(1);
    const text = allText(h.container);
    assert.ok(text.includes('Câu hai?'), `phải sang câu 2: ${text}`);
    assert.ok(!text.includes('Chính xác!'), 'đã rời màn phản hồi');
  } finally {
    h.restore();
  }
});

test('auto-next: mặc định tắt thì không tự chuyển', async () => {
  const h = await startSessionWith([Q1, Q2], { file: 'an-off.json' });
  try {
    assert.ok(!findByClass(h.container, 'reinforce-auto-hint'));
    click(mcqOption(h.container, 0));
    h.clock.advance(5000);
    assert.ok(allText(h.container).includes('Chính xác!'));
    assert.ok(findButton(h.container, 'Câu tiếp theo'));
  } finally {
    h.restore();
  }
});

test('auto-next: trả lời sai cũng tự sang câu kế sau 2 giây', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-wrong.json' });
  try {
    click(mcqOption(h.container, 1));
    assert.ok(allText(h.container).includes('Sai rồi.'));
    h.clock.advance(1999);
    assert.ok(allText(h.container).includes('Sai rồi.'));
    h.clock.advance(1);
    const text = allText(h.container);
    assert.ok(text.includes('Câu hai?'), `phải sang câu 2: ${text}`);
  } finally {
    h.restore();
  }
});

test('auto-next: hết giờ câu cũng tự sang câu kế sau 2 giây', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-timeout.json' });
  try {
    h.clock.advance(15000);
    assert.ok(allText(h.container).includes('Hết giờ.'), allText(h.container));
    h.clock.advance(1999);
    assert.ok(allText(h.container).includes('Hết giờ.'));
    h.clock.advance(1);
    assert.ok(allText(h.container).includes('Câu hai?'), allText(h.container));
  } finally {
    h.restore();
  }
});

test('auto-next: bấm "Câu tiếp theo" ngay thì không tự nhảy thêm lần nữa', async () => {
  const h = await startSessionWith([Q1, Q2, Q3], { cookie: 'reinforce_auto_next=1', file: 'an-manual.json' });
  try {
    click(mcqOption(h.container, 0));
    click(findButton(h.container, 'Câu tiếp theo'));
    assert.ok(allText(h.container).includes('Câu hai?'));
    h.clock.advance(5000);
    const text = allText(h.container);
    assert.ok(text.includes('Câu hai?'), 'vẫn ở câu 2');
    assert.ok(!text.includes('Câu ba?'), 'không bị nhảy sang câu 3');
  } finally {
    h.restore();
  }
});

test('auto-next: bấm Enter ngay thì không tự nhảy thêm lần nữa', async () => {
  const h = await startSessionWith([Q1, Q2, Q3], { cookie: 'reinforce_auto_next=1', file: 'an-enter.json' });
  try {
    click(mcqOption(h.container, 0));
    emit(h.page.doc, 'keydown', { key: 'Enter' });
    assert.ok(allText(h.container).includes('Câu hai?'));
    h.clock.advance(5000);
    const text = allText(h.container);
    assert.ok(text.includes('Câu hai?'), 'vẫn ở câu 2');
    assert.ok(!text.includes('Câu ba?'), 'không bị nhảy sang câu 3');
  } finally {
    h.restore();
  }
});

test('auto-next: câu cuối đúng thì sau 2 giây hiện tổng kết', async () => {
  const h = await startSessionWith([Q1], { cookie: 'reinforce_auto_next=1', file: 'an-last.json' });
  try {
    click(mcqOption(h.container, 0));
    const hint = findByClass(h.container, 'reinforce-auto-hint');
    assert.ok(hint && hint.textContent.includes('tổng kết'), 'gợi ý nói rõ sẽ xem tổng kết');
    assert.ok(findButton(h.container, 'Xem tổng kết'));
    h.clock.advance(1999);
    assert.ok(allText(h.container).includes('Chính xác!'));
    h.clock.advance(1);
    assert.ok(allText(h.container).includes('Đã thuộc hết các câu trong đề!'), allText(h.container));
  } finally {
    h.restore();
  }
});

test('auto-next: ẩn tab thì tạm dừng, hiện lại chạy nốt 2 giây', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-hidden.json' });
  try {
    click(mcqOption(h.container, 0));
    h.clock.advance(1000);
    h.page.doc.hidden = true;
    emit(h.page.doc, 'visibilitychange');
    h.clock.advance(5000);
    assert.ok(allText(h.container).includes('Chính xác!'), 'ẩn tab không tự chuyển');
    h.page.doc.hidden = false;
    emit(h.page.doc, 'visibilitychange');
    h.clock.advance(999);
    assert.ok(allText(h.container).includes('Chính xác!'), 'phải chờ nốt 1 giây còn lại');
    h.clock.advance(1);
    assert.ok(allText(h.container).includes('Câu hai?'), 'hiện lại thì chạy nốt');
  } finally {
    h.restore();
  }
});

test('auto-next: hết giờ phiên khi đang xem phản hồi thì kết thúc, không sang câu mới', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-deadline.json' });
  try {
    click(mcqOption(h.container, 0));
    h.clock.jump(10 * 60 * 1000);
    h.clock.advance(2000);
    const text = allText(h.container);
    assert.ok(text.includes('Hết giờ phiên học'), text);
    assert.ok(!text.includes('Câu hai?'));
  } finally {
    h.restore();
  }
});

test('auto-next: destroy khi đang đếm thì hủy hẹn giờ', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-destroy.json' });
  try {
    click(mcqOption(h.container, 0));
    h.clock.advance(1000);
    R.destroy();
    h.clock.advance(5000);
    assert.ok(allText(h.container).includes('Chính xác!'));
    assert.ok(!allText(h.container).includes('Câu hai?'));
  } finally {
    h.restore();
  }
});

test('picker: không còn tô sáng mặc định 15 phút', async () => {
  const page = setupFakePage({ cookie: '', sections: [Q1] });
  try {
    const container = makeFakeElement('div');
    await R.render(container, { id: 'T', title: 'Đề', sections: [{ title: 'Trắc nghiệm', file_path: 'an-no-default.json' }] });
    const buttons = findNodes(container, (n) => n.tag === 'button' && hasClass(n, 'reinforce-duration-btn'));
    assert.deepStrictEqual(buttons.map((b) => b.textContent), ['10 phút', '15 phút', '25 phút', '30 phút']);
    assert.ok(buttons.every((b) => !hasClass(b, 'is-default')), 'không nút thời lượng nào được tô sáng mặc định');
  } finally {
    page.restore();
  }
});

test('auto-next: có thanh tiến trình 2 giây và tạm dừng khi ẩn tab', async () => {
  const h = await startSessionWith([Q1, Q2], { cookie: 'reinforce_auto_next=1', file: 'an-bar.json' });
  try {
    click(mcqOption(h.container, 0));
    const box = findByClass(h.container, 'reinforce-auto-next');
    const fill = findByClass(h.container, 'reinforce-auto-fill');
    const track = findByClass(h.container, 'reinforce-auto-track');
    assert.ok(box && fill && track, 'có thanh tiến trình tự chuyển');
    assert.strictEqual(fill.style.animationDuration, '2000ms');
    assert.ok(!hasClass(box, 'is-paused'));
    h.clock.advance(1000);
    h.page.doc.hidden = true;
    emit(h.page.doc, 'visibilitychange');
    assert.ok(hasClass(box, 'is-paused'), 'thanh tiến trình dừng khi ẩn tab');
    h.clock.advance(5000);
    assert.ok(allText(h.container).includes('Chính xác!'));
    h.page.doc.hidden = false;
    emit(h.page.doc, 'visibilitychange');
    assert.ok(!hasClass(box, 'is-paused'), 'thanh tiến trình chạy tiếp khi hiện tab');
    h.clock.advance(1000);
    assert.ok(allText(h.container).includes('Câu hai?'), allText(h.container));
  } finally {
    h.restore();
  }
});

test('phím tắt MCQ: a/b/c/d chọn đáp án, bỏ qua khi giữ Ctrl', async () => {
  const h = await startSessionWith([Q1, Q2], { file: 'an-keys-mcq.json' });
  try {
    emit(h.page.doc, 'keydown', { key: 'a', ctrlKey: true });
    assert.ok(allText(h.container).includes('Câu một?'), 'Ctrl+A không được chọn đáp án');
    assert.ok(!allText(h.container).includes('Chính xác!'));
    emit(h.page.doc, 'keydown', { key: 'A' });
    assert.ok(allText(h.container).includes('Chính xác!'), 'A chọn đáp án A');
    assert.ok(allText(h.container).includes('Đáp án A1'));
    emit(h.page.doc, 'keydown', { key: 'Enter' });
    assert.ok(allText(h.container).includes('Câu hai?'));
    emit(h.page.doc, 'keydown', { key: 'b' });
    const text = allText(h.container);
    assert.ok(text.includes('Chính xác!'), `phím b chọn đáp án B: ${text}`);
  } finally {
    h.restore();
  }
});

const TF_ITEM = {
  title: 'Đoạn dẫn đúng sai',
  items: [
    { t: 'Ý một đúng', a: true },
    { t: 'Ý hai sai', a: false },
  ],
};

test('phím tắt đúng/sai: mũi tên di chuyển qua lại, Enter xác nhận', async () => {
  const h = await startSessionWith([TF_ITEM], { file: 'an-keys-tf.json' });
  try {
    assert.ok(allText(h.container).includes('Ý một đúng'), allText(h.container));
    const findTf = (label) => findNodes(h.container, (n) =>
      n.tag === 'button' && hasClass(n, 'tf-btn') && n.textContent === label)[0];
    assert.ok(findByClass(h.container, 'reinforce-key-hint'), 'có gợi ý phím tắt');
    assert.ok(hasClass(findTf('Đúng'), 'is-cursor'), 'mặc định con trỏ ở Đúng');
    assert.ok(!hasClass(findTf('Sai'), 'is-cursor'));
    emit(h.page.doc, 'keydown', { key: 'ArrowRight' });
    assert.ok(allText(h.container).includes('Ý một đúng'), 'mũi tên chỉ di chuyển, chưa trả lời');
    assert.ok(hasClass(findTf('Sai'), 'is-cursor'));
    assert.ok(!hasClass(findTf('Đúng'), 'is-cursor'));
    emit(h.page.doc, 'keydown', { key: 'ArrowLeft' });
    assert.ok(hasClass(findTf('Đúng'), 'is-cursor'));
    emit(h.page.doc, 'keydown', { key: 'ArrowDown' });
    assert.ok(hasClass(findTf('Sai'), 'is-cursor'));
    emit(h.page.doc, 'keydown', { key: 'ArrowUp' });
    assert.ok(hasClass(findTf('Đúng'), 'is-cursor'));
    emit(h.page.doc, 'keydown', { key: 'ArrowRight' });
    emit(h.page.doc, 'keydown', { key: 'Enter' });
    assert.ok(allText(h.container).includes('Sai rồi.'), 'chọn Sai cho ý đúng thì sai');
    emit(h.page.doc, 'keydown', { key: 'Enter' });
    assert.ok(allText(h.container).includes('Ý hai sai'), allText(h.container));
    assert.ok(hasClass(findTf('Đúng'), 'is-cursor'), 'câu mới bắt đầu lại ở Đúng');
    emit(h.page.doc, 'keydown', { key: 'ArrowRight' });
    emit(h.page.doc, 'keydown', { key: 'Enter' });
    assert.ok(allText(h.container).includes('Chính xác!'), allText(h.container));
  } finally {
    h.restore();
  }
});

test('điện thoại: câu đúng/sai không tô sẵn, không có gợi ý phím, chạm để chọn', async () => {
  const prevMatchMedia = global.matchMedia;
  global.matchMedia = (q) => ({ matches: /max-width:\s*768px/.test(q) });
  try {
    const h = await startSessionWith([TF_ITEM], { file: 'an-mobile-tf.json' });
    try {
      const findTf = (label) => findNodes(h.container, (n) =>
        n.tag === 'button' && hasClass(n, 'tf-btn') && n.textContent === label)[0];
      assert.ok(findTf('Đúng') && findTf('Sai'), 'có 2 nút Đúng/Sai');
      assert.ok(!hasClass(findTf('Đúng'), 'is-cursor'), 'không tô sẵn nút Đúng');
      assert.ok(!hasClass(findTf('Sai'), 'is-cursor'), 'không tô sẵn nút Sai');
      assert.ok(!findByClass(h.container, 'reinforce-key-hint'), 'không hiện gợi ý phím');
      emit(h.page.doc, 'keydown', { key: 'ArrowRight' });
      assert.ok(!hasClass(findTf('Sai'), 'is-cursor'), 'mũi tên không chọn Đúng/Sai trên điện thoại');
      assert.ok(!findByClass(h.container, 'practice-feedback'), 'chưa trả lời thì chưa có phản hồi');
      click(findTf('Đúng'));
      assert.ok(findByClass(h.container, 'practice-feedback'), 'chạm nút thì trả lời được');
    } finally {
      h.restore();
    }
  } finally {
    if (prevMatchMedia === undefined) delete global.matchMedia;
    else global.matchMedia = prevMatchMedia;
  }
});

test('hasAudio nhận chuỗi hoặc mảng, bỏ rỗng', () => {
  assert.strictEqual(R.hasAudio({ audio: 'a.mp3' }), true);
  assert.strictEqual(R.hasAudio({ audio: [' ', 'a.mp3'] }), true);
  assert.strictEqual(R.hasAudio({ audio: ['', '  '] }), false);
  assert.strictEqual(R.hasAudio({}), false);
});

test('buildPool loại câu mcq và cả câu tf có audio', () => {
  const pool = R.buildPool([
    {
      section: { title: 'Phần 1: Trắc nghiệm' },
      list: [
        { q: 'Có audio', options: ['A', 'B'], a: 'A', audio: 'x.mp3' },
        { q: 'Không audio', options: ['A', 'B'], a: 'A' },
      ],
    },
    {
      section: { title: 'Phần 2: Đúng sai' },
      list: [
        { title: 'Đoạn có audio', audio: 'y.mp3', items: [{ t: 'Ý 1', a: true }, { t: 'Ý 2', a: false }] },
        { title: 'Đoạn thường', items: [{ t: 'Ý 3', a: true }] },
      ],
    },
  ]);
  assert.strictEqual(pool.length, 2);
  assert.ok(pool.some((e) => e.kind === 'mcq' && e.text === 'Không audio'));
  assert.ok(pool.some((e) => e.kind === 'tf' && e.text.includes('Ý 3')));
  assert.ok(!pool.some((e) => e.text === 'Có audio' || /Ý [12]/.test(e.text)));
});

const qaItem = { q: 'She is a very __________ person. (CARE)', a: 'caring' };

test('buildPool: mặc định bỏ qa, bật allowQa thì nhận qa và bỏ qua audio', () => {
  const secs = [
    { section: { title: 'Phần trả lời ngắn' }, list: [qaItem, { q: 'Có audio', a: 'x', audio: 'a.mp3' }] },
  ];
  assert.strictEqual(R.buildPool(secs).length, 0);
  const pool = R.buildPool(secs, { allowQa: true });
  assert.strictEqual(pool.length, 1);
  assert.strictEqual(pool[0].kind, 'qa');
  assert.strictEqual(pool[0].hash, R.buildPool([{ section: {}, list: [qaItem] }], { allowQa: true })[0].hash);
  assert.strictEqual(pool[0].length, qaItem.q.length + qaItem.a.length);
});

test('isCorrect chấm qa theo chuỗi đã trim, phân biệt hoa thường', () => {
  const [entry] = R.buildPool([{ section: {}, list: [qaItem] }], { allowQa: true });
  assert.strictEqual(R.isCorrect(entry, 'caring'), true);
  assert.strictEqual(R.isCorrect(entry, '  caring  '), true);
  assert.strictEqual(R.isCorrect(entry, 'Caring'), false);
  assert.strictEqual(R.isCorrect(entry, 'care'), false);
  assert.strictEqual(R.isCorrect(entry, null), false);
});

test('chọn phần học tăng cường: chọn/bỏ phần, chọn tất cả, chỉ học phần đã chọn', async () => {
  const page = setupFakePage();
  try {
    const mcqItem = { q: 'Câu trắc nghiệm?', options: ['A', 'B'], a: 'A' };
    global.fetch = async (url) => ({
      ok: true,
      json: async () => (url === 's1.json' ? [mcqItem] : [qaItem]),
    });
    const container = makeFakeElement('div');
    await R.render(container, {
      id: 'SEC', title: 'Đề nhiều phần', reinforce_qa: true,
      sections: [
        { title: 'Phần I: Trắc nghiệm', file_path: 's1.json' },
        { title: 'Phần II: Trả lời ngắn', file_path: 's2.json' },
      ],
    });
    assert.ok(allText(container).includes('Chọn phần cần học'), allText(container));
    assert.ok(allText(container).includes('Phần I: Trắc nghiệm (1 câu)'));
    assert.ok(allText(container).includes('Phần II: Trả lời ngắn (1 câu)'));
    assert.ok(allText(container).includes('1 câu trắc nghiệm · 0 ý đúng/sai · 1 câu trả lời ngắn'));

    const checks = findNodes(container, (n) => hasClass(n, 'reinforce-section-check'));
    assert.strictEqual(checks.length, 2);
    checks[1].checked = false;
    checks[1]._listeners.change[0]();
    const stats = () => findByClass(container, 'reinforce-pick-stats').textContent;
    assert.strictEqual(stats(), '1 câu trắc nghiệm · 0 ý đúng/sai');

    click(findButton(container, 'Bỏ chọn'));
    assert.strictEqual(stats(), 'Chưa chọn phần nào');
    assert.strictEqual(findButton(container, '10 phút').disabled, true);

    click(findButton(container, 'Chọn tất cả'));
    assert.strictEqual(stats(), '1 câu trắc nghiệm · 0 ý đúng/sai · 1 câu trả lời ngắn');
    assert.strictEqual(findButton(container, '10 phút').disabled, false);

    checks[0].checked = false;
    checks[0]._listeners.change[0]();
    const clock = makeFakeClock(1000000);
    try {
      click(findButton(container, '10 phút'));
      const input = findNodes(container, (n) => n.tag === 'input')[0];
      assert.ok(input, 'chỉ còn câu trả lời ngắn của phần II');
      assert.ok(allText(container).includes('Đã thuộc 0 / 1'));
      input.value = 'caring';
      click(findButton(container, 'Kiểm tra'));
      assert.ok(allText(container).includes('Chính xác!'), allText(container));
    } finally {
      clock.restore();
    }
  } finally {
    page.restore();
  }
});

test('reinforce_qa: đề có cờ ngoại lệ thì chơi được câu trả lời ngắn', async () => {
  const page = setupFakePage({ sections: [qaItem], file: 'qa.json' });
  try {
    const container = makeFakeElement('div');
    await R.render(container, {
      id: 'Q1', title: 'Đề QA', reinforce_qa: true,
      sections: [{ title: 'Trả lời ngắn', file_path: 'qa.json' }],
    });
    assert.ok(allText(container).includes('1 câu trả lời ngắn'), allText(container));
    const clock = makeFakeClock(1000000);
    try {
      click(findButton(container, '10 phút'));
      const input = findNodes(container, (n) => n.tag === 'input')[0];
      assert.ok(input, 'phải có ô nhập đáp án');
      input.value = 'caring';
      click(findButton(container, 'Kiểm tra'));
      assert.ok(allText(container).includes('Chính xác!'), allText(container));
    } finally {
      clock.restore();
    }
  } finally {
    page.restore();
  }
});
