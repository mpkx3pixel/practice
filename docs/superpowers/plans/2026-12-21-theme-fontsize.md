# Cỡ chữ + Chủ đề sáng/tối (lưu cookie) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Thêm nút đổi cỡ chữ (A−/A+) và chủ đề sáng/tối (☀/🌙) cho trang ôn tập, lưu lựa chọn vào cookie, đọc cookie trước khi paint để không chớp màu; không cookie → cỡ chữ 16px + theme tối.

**Architecture:** Lấy logic thuần (đọc/ghi cookie, clamp cỡ chữ, mặc định) ra file `prefs.js` để test bằng `node --test` (Node v24 có sẵn, không cần dep). `index.html` nạp `prefs.js` **trước** stylesheet và dùng một inline snippet trong `<head>` để áp `data-theme` + font-size trước paint. `styles.css` giữ `:root` (tối, mặc định) và thêm block `[data-theme="light"]` ghi đè biến. Không đụng `exercises/`, `practice.js`, `test.js`, `outline.js`, `sql-engine.js`.

**Tech Stack:** Vanilla HTML/CSS/JS, không build, không framework. Test bằng Node built-in test runner (`node --test`), không cần cài gì.

**Spec:** `docs/superpowers/specs/2026-12-21-theme-fontsize-design.md`

## Global Constraints

- Không build step, không npm dependency, không framework. JS thuần + CSS thuần.
- Chỉ sửa `index.html`, `styles.css`; tạo mới `prefs.js` và `tests/prefs.test.js` + `tests/structure.test.js`. Không sửa `exercises/` hay các file `*.js` khác.
- Cookie: `theme` (`dark`|`light`), `fontsize` (số px). `max-age=31536000` (365 ngày), `path=/`, `SameSite=Lax`.
- Mặc định không cookie: `theme='dark'`, `fontsize=16`.
- Cỡ chữ: khoảng 14–20px, bước 2px → các mức hợp lệ `[14,16,18,20]`.
- Chống chớp màu: áp `data-theme` + `style.fontSize` trên `<html>` **trước** khi stylesheet áp dụng (script sync trong `<head>`, trước `<link rel="stylesheet">`).
- Theme tối là mặc định trong CSS (`:root`), không cần attribute để tối.

## Review Focus

Các lớp đầu vào / lỗi tiềm ẩn mà spec không nêu trực tiếp nhưng sẽ gây khó chịu nếu hỏng — mỗi dòng đã gắn test vào task sở hữu:

1. **Cookie rỗng / sai định dạng** (ví dụ `fontsize=abc`, `theme=`, chuỗi cookie lẫn lộn) → phải trả về mặc định `dark`/`16`, không NaN. → Task 1 test.
2. **Giá trị cỡ chữ ngoài khoảng** trong cookie (như `fontsize=100`, `fontsize=5`) → phải clamp về 20 / 14, không tràn UI. → Task 1 test.
3. **Giá trị cỡ chữ lệch bước** (như `fontsize=17`) → phải chọn mức hợp lệ gần nhất trong `[14,16,18,20]`. → Task 1 test.
4. **Giá trị theme không phải dark/light** (như `theme=blue`) → phải về `dark`. → Task 1 test.
5. **Thứ tự chống flash**: `prefs.js` phải được nạp trước `<link rel="stylesheet">`, và inline snippet áp giá trị phải nằm trước stylesheet. → Task 2 test.

---

### Task 1: `prefs.js` — logic thuần đọc/ghi cookie + clamp cỡ chữ

**Files:**
- Create: `prefs.js`
- Test: `tests/prefs.test.js`

**Interfaces:**
- Consumes: không (module độc lập).
- Produces: global `window.Prefs` (và `module.exports` khi chạy trong Node):
  - `Prefs.DEFAULTS = { theme: 'dark', fontSize: 16 }`
  - `Prefs.FONT_MIN = 14`, `Prefs.FONT_MAX = 20`, `Prefs.FONT_STEP = 2`
  - `Prefs.FONT_SIZES = [14, 16, 18, 20]`
  - `Prefs.parseCookies(cookieString: string) -> Record<string,string>`
  - `Prefs.readPrefs(cookieString: string) -> { theme: 'dark'|'light', fontSize: number }` (luôn trả về mặc định cho trường thiếu/không hợp lệ)
  - `Prefs.clampFontSize(n: number) -> number` (trả về mức hợp lệ gần nhất trong `FONT_SIZES`)
  - `Prefs.cookieString(name: string, value: string, days: number) -> string` (chuỗi `name=value; path=/; max-age=...; SameSite=Lax`)
  - `Prefs.setCookie(name: string, value: string, days?: number) -> void` (ghi qua `document.cookie`, dùng `cookieString`)

- [ ] **Step 1: Viết test thất bại** — `tests/prefs.test.js`

```js
const test = require('node:test');
const assert = require('node:assert');
const Prefs = require('../prefs.js');

test('không có cookie -> mặc định dark/16', () => {
  assert.deepStrictEqual(Prefs.readPrefs(''), { theme: 'dark', fontSize: 16 });
  assert.deepStrictEqual(Prefs.readPrefs('somethingelse=1'), { theme: 'dark', fontSize: 16 });
});

test('cookie hợp lệ -> đọc đúng', () => {
  assert.deepStrictEqual(Prefs.readPrefs('theme=light; fontsize=18'), { theme: 'light', fontSize: 18 });
  assert.deepStrictEqual(Prefs.readPrefs('fontsize=14; theme=dark'), { theme: 'dark', fontSize: 14 });
});

test('thiếu 1 trong 2 -> trường còn lại về mặc định', () => {
  assert.deepStrictEqual(Prefs.readPrefs('theme=light'), { theme: 'light', fontSize: 16 });
  assert.deepStrictEqual(Prefs.readPrefs('fontsize=20'), { theme: 'dark', fontSize: 20 });
});

test('theme không phải dark/light -> dark', () => {
  assert.deepStrictEqual(Prefs.readPrefs('theme=blue'), { theme: 'dark', fontSize: 16 });
});

test('fontsize ngoài khoảng -> clamp về biên', () => {
  assert.strictEqual(Prefs.readPrefs('fontsize=100').fontSize, 20);
  assert.strictEqual(Prefs.readPrefs('fontsize=5').fontSize, 14);
});

test('fontsize lệch bước -> chọn mức gần nhất', () => {
  assert.strictEqual(Prefs.readPrefs('fontsize=17').fontSize, 16); // 16 gần 17 hơn 18
  assert.strictEqual(Prefs.readPrefs('fontsize=19').fontSize, 20);
});

test('fontsize không phải số -> mặc định', () => {
  assert.strictEqual(Prefs.readPrefs('fontsize=abc').fontSize, 16);
  assert.strictEqual(Prefs.readPrefs('fontsize=').fontSize, 16);
});

test('clampFontSize trả về mức hợp lệ gần nhất', () => {
  assert.strictEqual(Prefs.clampFontSize(13), 14);
  assert.strictEqual(Prefs.clampFontSize(14), 14);
  assert.strictEqual(Prefs.clampFontSize(16), 16);
  assert.strictEqual(Prefs.clampFontSize(17), 16);
  assert.strictEqual(Prefs.clampFontSize(19), 20);
  assert.strictEqual(Prefs.clampFontSize(21), 20);
});

test('cookieString đúng định dạng', () => {
  const s = Prefs.cookieString('theme', 'light', 365);
  assert.ok(s.startsWith('theme=light; '));
  assert.ok(s.includes('path=/'));
  assert.ok(s.includes('SameSite=Lax'));
  assert.ok(s.includes('max-age=31536000'));
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `node --test tests/prefs.test.js`
Expected: FAIL (không tìm thấy `../prefs.js`).

- [ ] **Step 3: Viết `prefs.js`** — UMD-lite: gắn `window.Prefs` khi ở browser, `module.exports` khi ở Node. `readPrefs` parse cookie, validate theme ∈ {dark,light} và `clampFontSize(parseInt(fontsize))`; trường thiếu/NaN → mặc định. `clampFontSize` trả về phần tử trong `FONT_SIZES` có |n−x| nhỏ nhất (ưu tiên mức thấp hơn khi bằng nhau).

```js
(function (root) {
  'use strict';
  const DEFAULTS = { theme: 'dark', fontSize: 16 };
  const FONT_MIN = 14, FONT_MAX = 20, FONT_STEP = 2;
  const FONT_SIZES = [];
  for (let s = FONT_MIN; s <= FONT_MAX; s += FONT_STEP) FONT_SIZES.push(s);

  function parseCookies(cookieString) {
    const out = {};
    String(cookieString || '').split(';').forEach((part) => {
      const idx = part.indexOf('=');
      if (idx < 0) return;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = v;
    });
    return out;
  }

  function clampFontSize(n) {
    const num = Number(n);
    if (!Number.isFinite(num)) return DEFAULTS.fontSize;
    return FONT_SIZES.reduce((best, cur) =>
      Math.abs(cur - num) < Math.abs(best - num) ? cur : best, FONT_SIZES[0]);
  }

  function readPrefs(cookieString) {
    const c = parseCookies(cookieString);
    const theme = c.theme === 'light' || c.theme === 'dark' ? c.theme : DEFAULTS.theme;
    const fontSize = c.fontsize === undefined ? DEFAULTS.fontSize : clampFontSize(parseInt(c.fontsize, 10));
    return { theme, fontSize };
  }

  function cookieString(name, value, days) {
    const maxAge = Math.round((days || 365) * 86400);
    return `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; SameSite=Lax`;
  }

  function setCookie(name, value, days) {
    if (typeof document === 'undefined') return;
    document.cookie = cookieString(name, value, days);
  }

  const Prefs = { DEFAULTS, FONT_MIN, FONT_MAX, FONT_STEP, FONT_SIZES,
                  parseCookies, readPrefs, clampFontSize, cookieString, setCookie };
  root.Prefs = Prefs;
  if (typeof module !== 'undefined' && module.exports) module.exports = Prefs;
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Chạy test, xác nhận PASS**

Run: `node --test tests/prefs.test.js`
Expected: PASS (9/9).

- [ ] **Step 5: Commit**

```bash
git add prefs.js tests/prefs.test.js
git commit -m "feat: add cookie-based theme and font-size preference logic"
```

---

### Task 2: Gắn UI vào `index.html` + theme sáng trong `styles.css`

**Files:**
- Modify: `index.html` (thêm `<script src="prefs.js">` + inline snippet trong `<head>` trước stylesheet; thêm cụm nút vào `#home-header`; thêm khởi tạo + event ở cuối `<body>`)
- Modify: `styles.css` (thêm `[data-theme="light"]` ghi đè biến; style `.pref-controls`, `.pref-btn`, nút disabled)
- Test: `tests/structure.test.js`

**Interfaces:**
- Consumes: `window.Prefs` từ Task 1 (`readPrefs`, `setCookie`, `DEFAULTS`, `FONT_SIZES`, `FONT_MIN`, `FONT_MAX`).
- Produces: trang có 2 nút A−/A+ và 1 nút ☀/🌙; thay đổi áp ngay và lưu cookie; tải lại giữ nguyên; không flash.

- [ ] **Step 1: Viết test thất bại** — `tests/structure.test.js` (kiểm tra tĩnh cấu trúc chống flash + sự hiện diện control)

```js
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');

test('prefs.js được nạp trước stylesheet', () => {
  const iPrefs = html.indexOf('<script src="prefs.js"></script>');
  const iCss = html.indexOf('<link rel="stylesheet" href="styles.css">');
  assert.ok(iPrefs !== -1, 'thiếu <script src="prefs.js">');
  assert.ok(iCss !== -1, 'thiếu stylesheet link');
  assert.ok(iPrefs < iCss, 'prefs.js phải đến trước stylesheet để chống flash');
});

test('inline snippet áp data-theme/fontSize nằm trước stylesheet', () => {
  const iApply = html.indexOf('data-theme');
  const iCss = html.indexOf('<link rel="stylesheet" href="styles.css">');
  assert.ok(iApply !== -1 && iApply < iCss, 'phải áp data-theme trước stylesheet');
});

test('có nút A- A+ và nút chủ đề trong header', () => {
  assert.ok(html.includes('id="font-dec-btn"'), 'thiếu nút A- (id=font-dec-btn)');
  assert.ok(html.includes('id="font-inc-btn"'), 'thiếu nút A+ (id=font-inc-btn)');
  assert.ok(html.includes('id="theme-toggle-btn"'), 'thiếu nút chủ đề (id=theme-toggle-btn)');
});

test('styles.css có block [data-theme="light"]', () => {
  assert.ok(css.includes('[data-theme="light"]'), 'thiếu block light theme');
});
```

- [ ] **Step 2: Chạy test, xác nhận FAIL**

Run: `node --test tests/structure.test.js`
Expected: FAIL (chưa có các id / block trong file).

- [ ] **Step 3: Sửa `styles.css`** — thêm sau `:root`:

```css
[data-theme="light"] {
  --bg: #f6f7f9;
  --surface: #ffffff;
  --surface-hover: #eef0f3;
  --border: #d7dbe0;
  --text: #1f2328;
  --text-muted: #5c6470;
  --accent: #4c7fe0;
  --correct: #4c7a2f;
  --incorrect: #b0304a;
  --answered: #9a6b00;
}

/* Cụm điều khiển font + theme, đặt trong #home-header */
.pref-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}
.pref-btn {
  min-width: 36px;
  height: 36px;
  padding: 0 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 8px;
  color: var(--text);
  font: inherit;
  font-size: 0.9rem;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.pref-btn:hover:not(:disabled) { background: var(--surface-hover); color: var(--text); }
.pref-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.pref-btn[data-size-label] { font-size: 0.8rem; }
#font-size-label {
  min-width: 42px;
  text-align: center;
  color: var(--text-muted);
  font-size: 0.85rem;
  font-variant-numeric: tabular-nums;
}
```

Và trong `#home-header`, cho `<h1>` và cụm nút lên cùng hàng (header đang block; thêm flex):

```css
#home-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
#home-header .header-text { display: flex; flex-direction: column; }
```

- [ ] **Step 4: Sửa `index.html`** — 4 thay đổi:

**(a) Trong `<head>`, TRƯỚC `<link rel="stylesheet">`:** nạp `prefs.js` + inline snippet chống flash:

```html
<script src="prefs.js"></script>
<script>
  // Chống chớp màu: áp ngay trước khi CSS render
  (function () {
    var p = (window.Prefs || {}).readPrefs ? window.Prefs.readPrefs(document.cookie)
            : { theme: 'dark', fontSize: 16 };
    document.documentElement.dataset.theme = p.theme;
    document.documentElement.style.fontSize = p.fontSize + 'px';
  })();
</script>
```

**(b) Trong `#home-header`, bọc tiêu đề + thêm cụm nút:**

```html
<header id="home-header">
  <div class="header-text">
    <h1>Ôn tập (bản 12TT)</h1>
    <p id="summary"></p>
  </div>
  <div class="pref-controls" role="group" aria-label="Tùy chọn hiển thị">
    <button type="button" id="font-dec-btn" class="pref-btn" aria-label="Giảm cỡ chữ">A−</button>
    <span id="font-size-label" aria-live="polite"></span>
    <button type="button" id="font-inc-btn" class="pref-btn" aria-label="Tăng cỡ chữ">A+</button>
    <button type="button" id="theme-toggle-btn" class="pref-btn" aria-label="Đổi chủ đề sáng/tối">🌙</button>
  </div>
</header>
```

**(c) Cuối `<body>`, sau `loadExercises();`** — khởi tạo + event:

```html
<script>
  (function () {
    var Prefs = window.Prefs;
    if (!Prefs) return;
    var root = document.documentElement;
    var decBtn = document.getElementById('font-dec-btn');
    var incBtn = document.getElementById('font-inc-btn');
    var themeBtn = document.getElementById('theme-toggle-btn');
    var sizeLabel = document.getElementById('font-size-label');
    if (!decBtn || !incBtn || !themeBtn || !sizeLabel) return;

    function current() { return Prefs.readPrefs(document.cookie); }

    function apply(p) {
      root.dataset.theme = p.theme;
      root.style.fontSize = p.fontSize + 'px';
      sizeLabel.textContent = p.fontSize + 'px';
      themeBtn.textContent = p.theme === 'light' ? '☀️' : '🌙';
      themeBtn.setAttribute('aria-label', p.theme === 'light' ? 'Chuyển sang chủ đề tối' : 'Chuyển sang chủ đề sáng');
      decBtn.disabled = p.fontSize <= Prefs.FONT_MIN;
      incBtn.disabled = p.fontSize >= Prefs.FONT_MAX;
    }

    apply(current());

    decBtn.addEventListener('click', function () {
      var p = current();
      var next = Prefs.clampFontSize(p.fontSize - Prefs.FONT_STEP);
      Prefs.setCookie('fontsize', String(next));
      apply(current());
    });
    incBtn.addEventListener('click', function () {
      var p = current();
      var next = Prefs.clampFontSize(p.fontSize + Prefs.FONT_STEP);
      Prefs.setCookie('fontsize', String(next));
      apply(current());
    });
    themeBtn.addEventListener('click', function () {
      var p = current();
      var next = p.theme === 'light' ? 'dark' : 'light';
      Prefs.setCookie('theme', next);
      apply(current());
    });
  })();
</script>
```

**(d) Bọc `<h1>` + `<p>`:** sửa trong `#home-header` (đã làm ở (b) bằng `.header-text`).

- [ ] **Step 5: Chạy test, xác nhận PASS**

Run: `node --test tests/structure.test.js`
Expected: PASS (4/4).

- [ ] **Step 6: Kiểm thử thủ công trên trình duyệt** — mở `index.html` (serve tĩnh hoặc file://) và xác nhận:
  - Tải lần đầu (xóa cookie): theme tối, cỡ 16px, nút A− disabled.
  - Bấm A+ → 18px, A+ → 20px (A+ disabled). Bấm A− về 16, 14 (A− disabled).
  - Bấm ☀ → nền sáng toàn trang (cả home + các view practice/test/outline), icon ☀️.
  - F5 → giữ nguyên theme + cỡ chữ (cookie đã lưu).
  - Không có chớp màu khi tải lại.

- [ ] **Step 7: Commit**

```bash
git add index.html styles.css tests/structure.test.js
git commit -m "feat: add font-size and theme controls with cookie persistence"
```

---

## Ghi chú

- `prefs.js` mới (tách logic thuần) là điểm khác nhỏ so với spec (spec ghi "chỉ sửa index.html + styles.css"); lý do: test được bằng `node --test` không cần dep, giữ logic dễ kiểm chứng. `exercises/` và các file `.js` chức năng khác **không** bị sửa.
- Kiểm thử bằng Node built-in test runner, không cần `npm install`.
