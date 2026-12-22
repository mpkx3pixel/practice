(function (root) {
  'use strict';

  const STORAGE_KEY = 'practice.reinforce.v1';
  const VERSION = 1;
  const DURATIONS = [10, 15, 25, 30];
  const DEFAULT_DURATION = 15;
  const SCORE_MAX = 5;
  const PRUNE_MS = 30 * 24 * 60 * 60 * 1000;
  const TIMER_MIN = 15;
  const TIMER_MAX = 30;

  function normalizeText(value) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
  }

  function hashText(str) {
    let h = 5381;
    const s = String(str == null ? '' : str);
    for (let i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    }
    return h.toString(36);
  }

  function detectType(item, sectionTitle) {
    if (item && item.type === 'sql') return 'sql';
    if (item && Array.isArray(item.items)) return 'tf';
    if (item && Array.isArray(item.options) && item.options.length > 0) return 'mcq';
    if (/tự luận|tu luan/i.test(sectionTitle || '')) return 'essay';
    return 'qa';
  }

  function timerSeconds(entry) {
    const base = Math.round(12 + (Number(entry && entry.length) || 0) / 30);
    const withImage = base + (entry && entry.hasImage ? 5 : 0);
    return Math.min(TIMER_MAX, Math.max(TIMER_MIN, withImage));
  }

  function mcqHash(item) {
    return hashText(JSON.stringify([
      normalizeText(item.q),
      (item.options || []).map(normalizeText),
      normalizeText(item.a),
      normalizeText(item.img),
    ]));
  }

  function tfItemHash(item, yi) {
    const sub = item.items[yi] || {};
    return hashText(JSON.stringify([
      normalizeText(item.title),
      normalizeText(item.img),
      normalizeText(item.code),
      normalizeText(item.codeLang),
      normalizeText(sub.t),
      sub.a === true,
    ]));
  }

  function isImgText(value) {
    return typeof value === 'string' && value.startsWith('img:');
  }

  function buildPool(sections) {
    const pool = [];
    for (const { section, list } of sections || []) {
      const title = (section && section.title) || '';
      for (const item of list || []) {
        if (!item) continue;
        const type = detectType(item, title);
        if (type === 'mcq') {
          const options = item.options || [];
          pool.push({
            kind: 'mcq',
            item,
            text: normalizeText(item.q),
            length: String(item.q || '').length + options.reduce((n, o) => n + String(o).length, 0),
            hasImage: !!item.img || options.some(isImgText),
            hash: mcqHash(item),
          });
        } else if (type === 'tf') {
          (item.items || []).forEach((sub, yi) => {
            if (!sub) return;
            pool.push({
              kind: 'tf',
              item,
              tfIndex: yi,
              text: normalizeText(sub.t),
              length: String(item.title || '').length + String(sub.t || '').length,
              hasImage: !!item.img || isImgText(item.title) || isImgText(sub.t),
              hash: tfItemHash(item, yi),
            });
          });
        }
      }
    }
    return pool;
  }

  const Reinforce = {
    STORAGE_KEY,
    VERSION,
    DURATIONS,
    DEFAULT_DURATION,
    SCORE_MAX,
    PRUNE_MS,
    TIMER_MIN,
    TIMER_MAX,
    normalizeText,
    hashText,
    detectType,
    timerSeconds,
    buildPool,
  };

  root.Reinforce = Reinforce;
  if (typeof module !== 'undefined' && module.exports) module.exports = Reinforce;
})(typeof window !== 'undefined' ? window : globalThis);
