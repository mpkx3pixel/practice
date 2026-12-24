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

test('audio.js được nạp trước các script chế độ và có CSS audio', () => {
  const iAudio = html.indexOf('<script src="audio.js"></script>');
  assert.ok(iAudio !== -1, 'thiếu <script src="audio.js">');
  for (const name of ['outline.js', 'practice.js', 'test.js', 'reinforce.js']) {
    assert.ok(iAudio < html.indexOf(`<script src="${name}"></script>`), `audio.js phải trước ${name}`);
  }
  assert.ok(html.includes('QuestionAudio.stopAll'), 'route phải dừng audio khi đổi màn hình');
  assert.ok(css.includes('.q-audio-player') && css.includes('.q-audio-progress'), 'thiếu CSS audio');
});

test('trình phát audio tự vẽ theo biến chủ đề, không dùng thanh native', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'audio.js'), 'utf8');
  assert.ok(!js.includes('q-audio-native'), 'không còn dùng trình phát native');
  assert.ok(!/\.controls\s*=\s*true/.test(js), 'không bật controls native');
  assert.ok(js.includes('q-audio-seek'), 'thiếu thanh tua tự vẽ');
  assert.ok(css.includes('.q-audio-custom') && css.includes('var(--surface)') && css.includes('var(--accent)'),
    'trình phát phải dùng biến màu chủ đề');
  assert.ok(css.includes('.q-audio-seek') && css.includes('--q-audio-pct'), 'thiếu CSS thanh tua theo chủ đề');
});

test('trang chủ có nút thông tin và overlay giới thiệu Học tăng cường', () => {
  assert.ok(html.includes('id="reinforce-info-btn"'), 'thiếu nút thông tin (id=reinforce-info-btn)');
  assert.ok(html.includes('aria-controls="reinforce-info-overlay"'), 'nút thông tin cần aria-controls tới overlay');
  assert.ok(html.includes('id="reinforce-info-overlay"'), 'thiếu overlay giới thiệu');
  assert.ok(/<div[^>]*id="reinforce-info-overlay"[^>]*\bhidden\b/.test(html), 'overlay phải ẩn mặc định');
  assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'), 'dialog cần role/aria-modal');
  assert.ok(html.includes('id="reinforce-info-close"') && html.includes('id="reinforce-info-ok"'), 'thiếu nút đóng overlay');
  assert.ok(html.includes("e.key === 'Escape'"), 'Esc phải đóng overlay');
  assert.ok(html.includes("addEventListener('hashchange', close)"), 'chuyển trang phải đóng overlay');
  assert.ok(css.includes('.info-btn') && css.includes('.info-overlay') && css.includes('.info-dialog'),
    'thiếu CSS cho nút thông tin/overlay');
});
