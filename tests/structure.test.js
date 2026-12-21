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
