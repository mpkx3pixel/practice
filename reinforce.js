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

  function emptyProgress() {
    return { v: VERSION, wrong: {} };
  }

  function loadProgress(storage, now) {
    try {
      if (!storage || typeof storage.getItem !== 'function') return emptyProgress();
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) return emptyProgress();
      const parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== VERSION || !parsed.wrong || typeof parsed.wrong !== 'object' || Array.isArray(parsed.wrong)) {
        return emptyProgress();
      }
      const out = emptyProgress();
      const ref = Number.isFinite(now) ? now : Date.now();
      for (const key of Object.keys(parsed.wrong)) {
        const entry = parsed.wrong[key];
        if (!Array.isArray(entry) || entry.length < 2) continue;
        const score = Number(entry[0]);
        const lastSeen = Number(entry[1]);
        if (!Number.isFinite(score) || !Number.isFinite(lastSeen)) continue;
        const rounded = Math.round(score);
        if (rounded < 1) continue;
        const clamped = Math.min(SCORE_MAX, rounded);
        if (ref - lastSeen > PRUNE_MS) continue;
        out.wrong[key] = [clamped, lastSeen];
      }
      return out;
    } catch (err) {
      return emptyProgress();
    }
  }

  function saveProgress(storage, data) {
    try {
      if (!storage || typeof storage.setItem !== 'function') return false;
      storage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      return false;
    }
  }

  function scoreOf(data, hash) {
    const entry = data && data.wrong && data.wrong[hash];
    return entry ? entry[0] : 0;
  }

  function recordResult(data, hash, correct, now) {
    const wrong = {};
    const src = (data && data.wrong) || {};
    for (const key of Object.keys(src)) {
      wrong[key] = Array.isArray(src[key]) ? src[key].slice() : src[key];
    }
    const ts = Number.isFinite(now) ? now : Date.now();
    const existing = wrong[hash];
    if (correct) {
      if (existing) {
        const next = existing[0] - 1;
        if (next <= 0) delete wrong[hash];
        else wrong[hash] = [next, ts];
      }
    } else {
      const prev = existing ? existing[0] : 0;
      wrong[hash] = [Math.min(SCORE_MAX, prev + 1), ts];
    }
    return { v: VERSION, wrong };
  }

  function makeDeck(entries, progress, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    return (entries || [])
      .map((entry, i) => {
        const weight = 1 + 2 * scoreOf(progress, entry.hash);
        return { entry, i, key: Math.pow(rand(), 1 / weight) };
      })
      .sort((a, b) => (b.key - a.key) || (a.i - b.i))
      .map((it) => it.entry);
  }

  function insertBack(deck, entry, rng) {
    const rand = typeof rng === 'function' ? rng : Math.random;
    const list = Array.isArray(deck) ? deck : [];
    if (list.length === 0) return [entry];
    const span = Math.min(5, list.length);
    const idx = 1 + Math.floor(rand() * span);
    return list.slice(0, idx).concat([entry], list.slice(idx));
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
    emptyProgress,
    loadProgress,
    saveProgress,
    scoreOf,
    recordResult,
    makeDeck,
    insertBack,
  };

  root.Reinforce = Reinforce;
  if (typeof module !== 'undefined' && module.exports) module.exports = Reinforce;
})(typeof window !== 'undefined' ? window : globalThis);
