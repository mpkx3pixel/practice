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
