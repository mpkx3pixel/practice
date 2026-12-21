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

test('fontsize lệch bước -> chọn mức gần nhất (ưu tiên thấp hơn khi bằng nhau)', () => {
  assert.strictEqual(Prefs.readPrefs('fontsize=17').fontSize, 16); // 17 → 16 (hẹp hơn 18)
  assert.strictEqual(Prefs.readPrefs('fontsize=19').fontSize, 18); // 19 → 18 (hẹp hơn 20)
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
  assert.strictEqual(Prefs.clampFontSize(19), 18);
  assert.strictEqual(Prefs.clampFontSize(21), 20);
});

test('cookieString đúng định dạng', () => {
  const s = Prefs.cookieString('theme', 'light', 365);
  assert.ok(s.startsWith('theme=light; '));
  assert.ok(s.includes('path=/'));
  assert.ok(s.includes('SameSite=Lax'));
  assert.ok(s.includes('max-age=31536000'));
});
