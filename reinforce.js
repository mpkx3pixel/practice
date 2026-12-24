(function (root) {
  'use strict';

  const STORAGE_KEY = 'practice.reinforce.v1';
  const VERSION = 1;
  const DURATIONS = [10, 15, 25, 30];
  const SCORE_MAX = 5;
  const PRUNE_MS = 30 * 24 * 60 * 60 * 1000;
  const TIMER_MIN = 15;
  const TIMER_MAX = 30;
  const AUTO_NEXT_MS = 2000;
  const AUTO_NEXT_COOKIE = 'reinforce_auto_next';
  const COOKIE_MAX_AGE_DAYS = 365;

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

  function hasAudio(item) {
    const value = item && item.audio;
    const raw = Array.isArray(value) ? value : [value];
    for (const part of raw) {
      if (typeof part === 'string' && part.trim()) return true;
    }
    return false;
  }

  function timerSeconds(entry) {
    const base = Math.round(12 + (Number(entry && entry.length) || 0) / 30);
    const withImage = base + (entry && entry.hasImage ? 5 : 0);
    return Math.min(TIMER_MAX, Math.max(TIMER_MIN, withImage));
  }

  /** Bố cục điện thoại (≤ 768px): không dùng phím mũi tên / phím tắt để chọn. */
  function isMobileViewport() {
    return typeof root.matchMedia === 'function' && root.matchMedia('(max-width: 768px)').matches;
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

  function qaHash(item) {
    return hashText(JSON.stringify([
      normalizeText(item.q),
      normalizeText(item.a),
      normalizeText(item.img),
    ]));
  }

  function isImgText(value) {
    return typeof value === 'string' && value.startsWith('img:');
  }

  function buildPool(sections, options) {
    const allowQa = !!(options && options.allowQa);
    const pool = [];
    for (const { section, list } of sections || []) {
      const title = (section && section.title) || '';
      for (const item of list || []) {
        if (!item) continue;
        if (hasAudio(item)) continue;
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
        } else if (type === 'qa' && allowQa) {
          pool.push({
            kind: 'qa',
            item,
            text: normalizeText(item.q),
            length: String(item.q || '').length + String(item.a || '').length,
            hasImage: !!item.img,
            hash: qaHash(item),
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

  function isCorrect(entry, response) {
    if (!entry || !entry.item) return false;
    if (entry.kind === 'mcq') {
      if (typeof response !== 'number' || response < 0) return false;
      const options = entry.item.options || [];
      return response < options.length && options[response] === entry.item.a;
    }
    if (entry.kind === 'tf') {
      const sub = entry.item.items && entry.item.items[entry.tfIndex];
      return !!sub && sub.a === response;
    }
    if (entry.kind === 'qa') {
      if (typeof response !== 'string') return false;
      return response.trim() === String(entry.item.a == null ? '' : entry.item.a).trim();
    }
    return false;
  }

  function formatClock(ms) {
    const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
  }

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

  function readAutoNextCookie(cookieString) {
    return parseCookies(cookieString)[AUTO_NEXT_COOKIE] === '1';
  }

  function autoNextCookieString(on) {
    const maxAge = Math.round(COOKIE_MAX_AGE_DAYS * 86400);
    return `${AUTO_NEXT_COOKIE}=${on ? '1' : '0'}; path=/; max-age=${maxAge}; SameSite=Lax`;
  }

  function writeAutoNextCookie(on) {
    try {
      if (typeof document === 'undefined') return false;
      document.cookie = autoNextCookieString(on);
      return true;
    } catch (err) {
      return false;
    }
  }

  function readAutoNextFromDocument() {
    try {
      return readAutoNextCookie(typeof document !== 'undefined' ? document.cookie : '');
    } catch (err) {
      return false;
    }
  }

  /* ===== Giao diện chế độ Học tăng cường ===== */

  const LETTERS = 'ABCDEFGH';
  const ui = {
    cache: {},
    active: false,
    container: null,
    exercise: null,
    entries: null,
    sectionGroups: null,
    selectedSections: null,
    progress: null,
    storageOk: null,
    state: null,
    refs: null,
    renderToken: 0,
    autoNext: false,
    _autoTimer: null,
    _autoRemaining: 0,
    _autoDueAt: 0,
    _interval: null,
    _onKey: null,
    _onVisibility: null,
  };

  function safeStorage() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch (err) {
      return null;
    }
  }

  function clearAutoNext() {
    if (ui._autoTimer !== null) {
      clearTimeout(ui._autoTimer);
      ui._autoTimer = null;
    }
    ui._autoRemaining = 0;
    ui._autoDueAt = 0;
  }

  function clearTimersAndListeners() {
    clearAutoNext();
    if (ui._interval) {
      clearInterval(ui._interval);
      ui._interval = null;
    }
    if (typeof document !== 'undefined') {
      if (ui._onKey) document.removeEventListener('keydown', ui._onKey);
      if (ui._onVisibility) document.removeEventListener('visibilitychange', ui._onVisibility);
    }
    ui._onKey = null;
    ui._onVisibility = null;
  }

  function destroy() {
    clearTimersAndListeners();
    ui.renderToken++;
    ui.active = false;
    ui.state = null;
    ui.refs = null;
    ui.container = null;
    ui.exercise = null;
    ui.entries = null;
    ui.sectionGroups = null;
    ui.selectedSections = null;
  }

  // Các request section đang tải, dùng chung để không tải trùng một file.
  const pendingSectionRequests = new Map();

  async function loadSections(exercise, token) {
    const sections = exercise.sections || [];
    const isStale = () => token !== ui.renderToken || !ui.active;

    const loadOne = (filePath) => {
      if (ui.cache[filePath]) return Promise.resolve(ui.cache[filePath]);
      if (pendingSectionRequests.has(filePath)) return pendingSectionRequests.get(filePath);
      const job = fetch(filePath)
        .then((res) => {
          if (!res.ok) throw new Error(`${filePath}: ${res.statusText}`);
          return res.json();
        })
        .then((list) => {
          ui.cache[filePath] = list;
          return list;
        })
        .finally(() => {
          pendingSectionRequests.delete(filePath);
        });
      pendingSectionRequests.set(filePath, job);
      return job;
    };

    // Tải song song tất cả section (Promise.all giữ nguyên thứ tự); trước đây
    // await lần lượt từng file khiến đề 20 phần phải chờ 20 round-trip nối tiếp.
    const loaded = await Promise.all(
      sections.map(async (section) => ({ section, list: await loadOne(section.file_path) }))
    );
    if (isStale()) return null;
    return loaded;
  }

  async function render(container, exercise) {
    destroy();
    const token = ++ui.renderToken;
    ui.active = true;
    ui.container = container;
    ui.exercise = exercise;

    container.innerHTML = '';
    const status = el('p', 'outline-status');
    status.textContent = 'Đang tải bài học tăng cường…';
    container.appendChild(status);

    let sections;
    try {
      sections = await loadSections(exercise, token);
    } catch (err) {
      console.error(err);
      if (ui.active && ui.container === container && token === ui.renderToken) {
        status.textContent = 'Không thể tải bài học tăng cường.';
      }
      return;
    }
    if (!sections || !ui.active || ui.container !== container || token !== ui.renderToken) return;

    const allowQa = exercise && exercise.reinforce_qa === true;
    const groups = [];
    sections.forEach(({ section, list }, index) => {
      const entries = buildPool([{ section, list }], { allowQa });
      if (entries.length > 0) {
        groups.push({
          index,
          title: (section && section.title) || `Phần ${index + 1}`,
          entries,
        });
      }
    });
    status.remove();
    if (groups.length === 0) {
      const empty = el('p', 'outline-status');
      empty.textContent = 'Đề này không có câu trắc nghiệm / đúng sai / trả lời ngắn nào không dùng audio để học tăng cường.';
      container.appendChild(empty);
      return;
    }

    ui.sectionGroups = groups;
    ui.selectedSections = new Set(groups.map((g) => g.index));
    ui.entries = groups.flatMap((g) => g.entries);
    ui.progress = loadProgress(safeStorage(), Date.now());
    renderPicker();
  }

  function selectedEntries() {
    if (!ui.sectionGroups || !ui.selectedSections) return [];
    return ui.sectionGroups
      .filter((g) => ui.selectedSections.has(g.index))
      .flatMap((g) => g.entries);
  }

  function renderPicker() {
    if (!ui.active || !ui.container) return;
    const container = ui.container;
    ui.autoNext = readAutoNextFromDocument();
    container.innerHTML = '';

    const wrap = el('div', 'reinforce-picker');
    const title = el('h2', 'reinforce-pick-title');
    title.textContent = 'Chọn thời lượng phiên học';

    const desc = el('p', 'reinforce-pick-desc');
    desc.textContent = 'Mỗi câu có 15–30 giây tùy độ dài. Trả lời sai hoặc hết giờ, câu sẽ quay lại sau ít câu; trả lời đúng thì thôi. Câu hay sai được ưu tiên ở lần học sau.';

    const stats = el('p', 'reinforce-pick-stats');
    const durations = el('div', 'reinforce-durations');
    const durationBtns = [];
    for (const min of DURATIONS) {
      const btn = el('button', 'reinforce-duration-btn');
      btn.type = 'button';
      btn.textContent = `${min} phút`;
      btn.addEventListener('click', () => startSession(min));
      durationBtns.push(btn);
      durations.appendChild(btn);
    }

    const sectionChecks = [];
    let sectionBox = null;
    if (ui.sectionGroups && ui.sectionGroups.length > 1) {
      sectionBox = el('div', 'reinforce-sections');
      const sectionTitle = el('p', 'reinforce-sections-title');
      sectionTitle.textContent = 'Chọn phần cần học';
      const actions = el('div', 'reinforce-section-actions');
      const allBtn = el('button', 'reinforce-section-action');
      allBtn.type = 'button';
      allBtn.textContent = 'Chọn tất cả';
      const noneBtn = el('button', 'reinforce-section-action');
      noneBtn.type = 'button';
      noneBtn.textContent = 'Bỏ chọn';
      actions.append(allBtn, noneBtn);
      const list = el('div', 'reinforce-section-list');
      for (const g of ui.sectionGroups) {
        const label = el('label', 'reinforce-section-item');
        const cb = el('input', 'reinforce-section-check');
        cb.type = 'checkbox';
        cb.checked = ui.selectedSections.has(g.index);
        cb.addEventListener('change', () => {
          if (cb.checked) ui.selectedSections.add(g.index);
          else ui.selectedSections.delete(g.index);
          sync();
        });
        const text = el('span', 'reinforce-section-name');
        text.textContent = `${g.title} (${g.entries.length} câu)`;
        label.append(cb, text);
        list.appendChild(label);
        sectionChecks.push({ cb, index: g.index });
      }
      allBtn.addEventListener('click', () => {
        for (const g of ui.sectionGroups) ui.selectedSections.add(g.index);
        for (const it of sectionChecks) it.cb.checked = true;
        sync();
      });
      noneBtn.addEventListener('click', () => {
        ui.selectedSections.clear();
        for (const it of sectionChecks) it.cb.checked = false;
        sync();
      });
      sectionBox.append(sectionTitle, list, actions);
    }

    const sync = () => {
      const entries = selectedEntries();
      const mcqCount = entries.filter((e) => e.kind === 'mcq').length;
      const tfCount = entries.filter((e) => e.kind === 'tf').length;
      const qaCount = entries.filter((e) => e.kind === 'qa').length;
      stats.textContent = entries.length === 0
        ? 'Chưa chọn phần nào'
        : `${mcqCount} câu trắc nghiệm · ${tfCount} ý đúng/sai` +
          (qaCount > 0 ? ` · ${qaCount} câu trả lời ngắn` : '');
      for (const btn of durationBtns) btn.disabled = entries.length === 0;
    };
    sync();

    const autoRow = el('div', 'reinforce-auto-row');
    const autoLabel = el('span', 'reinforce-auto-label');
    autoLabel.textContent = 'Tự động chuyển câu sau 2 giây';
    const autoBtn = el('button', 'reinforce-switch');
    autoBtn.type = 'button';
    autoBtn.setAttribute('role', 'switch');
    autoBtn.setAttribute('aria-label', 'Tự động chuyển câu sau 2 giây');
    const autoState = el('span', 'reinforce-auto-state');
    const syncAuto = () => {
      autoBtn.setAttribute('aria-checked', ui.autoNext ? 'true' : 'false');
      autoBtn.classList.toggle('is-on', ui.autoNext);
      autoState.textContent = ui.autoNext ? 'Bật' : 'Tắt';
    };
    const toggleAuto = () => {
      ui.autoNext = !ui.autoNext;
      writeAutoNextCookie(ui.autoNext);
      syncAuto();
    };
    autoBtn.addEventListener('click', toggleAuto);
    autoLabel.addEventListener('click', toggleAuto);
    syncAuto();
    autoRow.append(autoLabel, autoBtn, autoState);

    wrap.append(title, desc);
    if (sectionBox) wrap.appendChild(sectionBox);
    wrap.append(stats, durations, autoRow);
    container.appendChild(wrap);
  }

  function startSession(minutes) {
    if (!ui.active || !ui.container) return;
    const entries = selectedEntries();
    if (entries.length === 0) return;
    clearTimersAndListeners();
    const now = Date.now();
    ui.progress = loadProgress(safeStorage(), now);
    ui.state = {
      entries,
      deck: makeDeck(entries, ui.progress, Math.random),
      mastered: 0,
      mistakes: 0,
      total: entries.length,
      durationMin: minutes,
      startedAt: now,
      deadline: now + minutes * 60000,
      sessionLeft: minutes * 60000,
      questionLeft: 0,
      phase: 'question',
      current: null,
      questionMs: 0,
      questionDeadline: 0,
      response: null,
      correct: false,
      tfCursor: true,
      autoNext: ui.autoNext === true,
      ended: false,
    };

    ui.container.innerHTML = '';
    const wrap = el('div', 'reinforce-wrap');
    const main = el('div', 'practice-main');
    wrap.appendChild(main);
    ui.container.appendChild(wrap);
    ui.refs = { main };

    ui._onKey = onKeyDown;
    document.addEventListener('keydown', ui._onKey);
    ui._onVisibility = onVisibility;
    document.addEventListener('visibilitychange', ui._onVisibility);
    ui._interval = setInterval(tick, 100);

    nextQuestion();
  }

  function nextQuestion() {
    const s = ui.state;
    if (!s || s.ended) return;
    clearAutoNext();
    if (s.deck.length === 0) {
      finishSession('done');
      return;
    }
    s.current = s.deck.shift();
    s.phase = 'question';
    s.response = null;
    s.correct = false;
    s.tfCursor = true;
    s.questionMs = timerSeconds(s.current) * 1000;
    s.questionDeadline = Date.now() + s.questionMs;
    s.questionLeft = s.questionMs;
    renderQuestion();
  }

  function handleAnswer(response) {
    const s = ui.state;
    if (!s || s.ended || s.phase !== 'question' || !s.current) return;
    const value = response === undefined ? null : response;
    const correct = value !== null && isCorrect(s.current, value);
    s.response = value;
    s.correct = correct;
    s.phase = 'feedback';
    s.questionLeft = 0;

    ui.progress = recordResult(ui.progress, s.current.hash, correct, Date.now());
    ui.storageOk = saveProgress(safeStorage(), ui.progress);

    if (correct) {
      s.mastered++;
    } else {
      s.mistakes++;
      s.deck = insertBack(s.deck, s.current, Math.random);
    }
    renderQuestion();
    if (s.autoNext) scheduleAutoNext(AUTO_NEXT_MS);
  }

  function scheduleAutoNext(delay) {
    const s = ui.state;
    if (!s || s.ended || !s.autoNext || s.phase !== 'feedback') return;
    if (typeof document !== 'undefined' && document.hidden) {
      ui._autoRemaining = delay;
      return;
    }
    if (ui._autoTimer !== null) clearTimeout(ui._autoTimer);
    ui._autoDueAt = Date.now() + delay;
    ui._autoTimer = setTimeout(runAutoNext, delay);
  }

  function runAutoNext() {
    const dueAt = ui._autoDueAt;
    ui._autoTimer = null;
    ui._autoDueAt = 0;
    ui._autoRemaining = 0;
    const s = ui.state;
    if (!s || s.ended || s.phase !== 'feedback' || !s.autoNext) return;
    if (typeof document !== 'undefined' && document.hidden) {
      ui._autoRemaining = Math.max(0, dueAt - Date.now());
      return;
    }
    if (Date.now() >= s.deadline) {
      finishSession('time');
      return;
    }
    nextQuestion();
  }

  function pauseAutoNext() {
    if (ui._autoTimer === null) return;
    clearTimeout(ui._autoTimer);
    ui._autoTimer = null;
    if (ui.refs && ui.refs.autoBox) ui.refs.autoBox.classList.add('is-paused');
    ui._autoRemaining = Math.max(0, ui._autoDueAt - Date.now());
    ui._autoDueAt = 0;
  }

  function resumeAutoNext() {
    const s = ui.state;
    if (!s || s.ended || !s.autoNext || s.phase !== 'feedback') return;
    if (ui.refs && ui.refs.autoBox) ui.refs.autoBox.classList.remove('is-paused');
    if (ui._autoTimer !== null) return;
    scheduleAutoNext(ui._autoRemaining || 0);
  }

  function tick() {
    const s = ui.state;
    if (!s || s.ended) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    const now = Date.now();
    if (now >= s.deadline) {
      finishSession('time');
      return;
    }
    updateClock(now);
    if (s.phase === 'question') {
      const left = s.questionDeadline - now;
      s.questionLeft = Math.max(0, left);
      updateQuestionTimer(left);
      if (left <= 0) handleAnswer(null);
    }
  }

  function onVisibility() {
    const s = ui.state;
    if (!s || s.ended) return;
    const now = Date.now();
    if (document.hidden) {
      s.sessionLeft = Math.max(0, s.deadline - now);
      if (s.phase === 'question') s.questionLeft = Math.max(0, s.questionDeadline - now);
      if (ui._interval) {
        clearInterval(ui._interval);
        ui._interval = null;
      }
      pauseAutoNext();
    } else {
      s.deadline = now + s.sessionLeft;
      if (s.phase === 'question') s.questionDeadline = now + s.questionLeft;
      if (!ui._interval) ui._interval = setInterval(tick, 100);
      resumeAutoNext();
    }
  }

  function updateClock(now) {
    const s = ui.state;
    if (!s || !ui.refs || !ui.refs.clock) return;
    ui.refs.clock.textContent = `⏱ ${formatClock(s.deadline - now)}`;
  }

  function updateQuestionTimer(left) {
    const s = ui.state;
    if (!s || !ui.refs) return;
    const low = left <= 5000;
    if (ui.refs.timerNum) {
      ui.refs.timerNum.textContent = `${Math.max(0, Math.ceil(left / 1000))}s`;
      ui.refs.timerNum.classList.toggle('low', low);
    }
    if (ui.refs.timerFill) {
      const pct = s.questionMs > 0 ? Math.max(0, Math.min(100, (left / s.questionMs) * 100)) : 0;
      ui.refs.timerFill.style.width = `${pct}%`;
      ui.refs.timerFill.classList.toggle('low', low);
    }
  }

  function answerLabel(entry) {
    if (entry.kind === 'mcq') {
      const idx = (entry.item.options || []).indexOf(entry.item.a);
      const letter = idx >= 0 ? `${LETTERS[idx]}. ` : '';
      return letter + (String(entry.item.a).startsWith('img:') ? '(hình ảnh)' : entry.item.a);
    }
    if (entry.kind === 'qa') return String(entry.item.a);
    const sub = entry.item.items[entry.tfIndex];
    return sub && sub.a ? 'Đúng' : 'Sai';
  }

  function renderQuestion() {
    const s = ui.state;
    if (!s || !ui.refs) return;
    const { main } = ui.refs;
    const now = Date.now();
    main.innerHTML = '';
    ui.refs.timerNum = null;
    ui.refs.timerFill = null;
    ui.refs.clock = null;
    ui.refs.nextBtn = null;
    ui.refs.tfBtns = null;
    ui.refs.autoBox = null;

    const top = el('div', 'reinforce-top');
    const count = el('span', 'practice-count');
    count.textContent = `Đã thuộc ${s.mastered} / ${s.total}`;
    const clock = el('span', 'reinforce-clock');
    clock.textContent = `⏱ ${formatClock(s.deadline - now)}`;
    top.append(count, clock);
    main.appendChild(top);
    ui.refs.clock = clock;

    if (s.phase === 'question') {
      const tbar = el('div', 'reinforce-timer');
      const head = el('div', 'reinforce-timer-head');
      const tlabel = el('span', 'reinforce-timer-label');
      tlabel.textContent = 'Thời gian trả lời';
      const tnum = el('span', 'reinforce-timer-num');
      tnum.textContent = `${Math.ceil(s.questionMs / 1000)}s`;
      head.append(tlabel, tnum);
      const bar = el('div', 'reinforce-timer-bar');
      const fill = el('div', 'reinforce-timer-fill');
      fill.style.width = '100%';
      bar.appendChild(fill);
      tbar.append(head, bar);
      main.appendChild(tbar);
      ui.refs.timerNum = tnum;
      ui.refs.timerFill = fill;
    }

    const body = el('div', 'reinforce-body');
    if (s.current.kind === 'mcq') renderMcq(body);
    else if (s.current.kind === 'qa') renderQa(body);
    else renderTf(body);
    main.appendChild(body);
  }

  function renderQa(body) {
    const s = ui.state;
    const entry = s.current;
    const item = entry.item;
    const graded = s.phase === 'feedback';

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = entry.text;
    body.appendChild(qtext);
    appendQuestionImage(body, item);

    if (!graded) {
      const form = el('div', 'practice-form');
      const input = el('input', 'practice-input');
      input.type = 'text';
      input.placeholder = 'Nhập câu trả lời…';
      const submit = () => {
        if (ui.state !== s || s.phase !== 'question') return;
        handleAnswer(input.value);
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          if (e.preventDefault) e.preventDefault();
          if (e.stopPropagation) e.stopPropagation();
          submit();
        }
      });
      const btn = el('button', 'practice-check');
      btn.type = 'button';
      btn.textContent = 'Kiểm tra';
      btn.addEventListener('click', submit);
      form.append(input, btn);
      body.appendChild(form);
      if (typeof input.focus === 'function') input.focus();
      const hint = el('p', 'reinforce-key-hint');
      hint.textContent = 'Nhập đáp án rồi nhấn Enter hoặc bấm Kiểm tra';
      body.appendChild(hint);
    } else {
      const input = el('input', 'practice-input');
      input.type = 'text';
      input.value = typeof s.response === 'string' ? s.response : '';
      input.disabled = true;
      body.appendChild(input);
      appendFeedback(body);
    }
  }

  function renderMcq(body) {
    const s = ui.state;
    const entry = s.current;
    const item = entry.item;
    const graded = s.phase === 'feedback';

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = entry.text;
    body.appendChild(qtext);
    appendQuestionImage(body, item);

    const opts = el('div', 'practice-opts');
    const answerIndex = (item.options || []).indexOf(item.a);
    const selected = typeof s.response === 'number' ? s.response : -1;
    (item.options || []).forEach((text, li) => {
      const opt = el('button', 'practice-opt');
      opt.type = 'button';
      const letter = el('span', 'opt-letter');
      letter.textContent = `${LETTERS[li] || ''}.`;
      const textEl = el('span', 'opt-text');
      if (String(text).startsWith('img:')) {
        const img = el('img', 'opt-image');
        img.src = String(text).slice(4);
        img.loading = 'lazy';
        textEl.appendChild(img);
      } else {
        textEl.textContent = text;
      }
      opt.append(letter, textEl);
      if (graded) {
        opt.disabled = true;
        if (li === answerIndex) opt.classList.add('is-correct');
        else if (li === selected) opt.classList.add('is-wrong');
      } else {
        opt.addEventListener('click', () => handleAnswer(li));
      }
      opts.appendChild(opt);
    });
    body.appendChild(opts);
    if (graded) {
      appendFeedback(body);
    } else if (!isMobileViewport()) {
      const hint = el('p', 'reinforce-key-hint');
      hint.textContent = 'Phím A B C D để chọn đáp án';
      body.appendChild(hint);
    }
  }

  function renderTf(body) {
    const s = ui.state;
    const entry = s.current;
    const item = entry.item;
    const sub = item.items[entry.tfIndex] || {};
    const graded = s.phase === 'feedback';

    const passage = el('p', 'practice-passage');
    passage.textContent = stripNumbering(item.title);
    body.appendChild(passage);
    appendQuestionImage(body, item);

    const row = el('div', 'tf-row');
    const text = el('span', 'tf-text');
    if (String(sub.t).startsWith('img:')) {
      const img = el('img', 'tf-image');
      img.src = String(sub.t).slice(4);
      img.loading = 'lazy';
      text.appendChild(img);
    } else {
      text.textContent = sub.t;
    }
    row.appendChild(text);

    const choices = el('div', 'tf-choices');
    const tfBtns = {};
    const mobile = isMobileViewport();
    for (const val of [true, false]) {
      const cursor = !mobile && !graded && s.tfCursor === val;
      const btn = el('button', 'tf-btn' + (cursor ? ' is-cursor' : ''));
      btn.type = 'button';
      btn.textContent = val ? 'Đúng' : 'Sai';
      if (graded) {
        btn.disabled = true;
      } else {
        btn.addEventListener('click', () => handleAnswer(val));
        tfBtns[val ? 'true' : 'false'] = btn;
      }
      choices.appendChild(btn);
    }
    row.appendChild(choices);
    if (graded) {
      row.classList.add(s.correct ? 'is-correct' : 'is-wrong');
      if (!s.correct) {
        const actual = el('span', 'tf-actual');
        actual.textContent = `Đáp án: ${sub.a ? 'Đúng' : 'Sai'}`;
        row.appendChild(actual);
      }
    }
    body.appendChild(row);
    if (graded) {
      appendFeedback(body);
    } else if (!mobile) {
      ui.refs.tfBtns = tfBtns;
      const hint = el('p', 'reinforce-key-hint');
      hint.textContent = '← → chọn Đúng/Sai · Enter xác nhận';
      body.appendChild(hint);
    }
  }

  function appendFeedback(body) {
    const s = ui.state;
    const entry = s.current;
    const fb = el('div', 'practice-feedback ' + (s.correct ? 'correct' : 'wrong'));
    const line = el('div');
    if (s.correct) {
      line.textContent = 'Chính xác!';
    } else {
      const timedOut = s.response === null;
      line.textContent = `${timedOut ? 'Hết giờ.' : 'Sai rồi.'} Đáp án đúng: ${answerLabel(entry)} · Câu này sẽ quay lại sau ít câu.`;
    }
    fb.appendChild(line);
    const next = el('button', 'practice-check');
    next.type = 'button';
    const finalCard = s.deck.length === 0 && s.correct;
    next.textContent = finalCard ? 'Xem tổng kết' : 'Câu tiếp theo';
    next.addEventListener('click', nextQuestion);
    fb.appendChild(next);
    if (s.autoNext) {
      const autoBox = el('div', 'reinforce-auto-next');
      const hint = el('span', 'reinforce-auto-hint');
      hint.textContent = finalCard
        ? `Tự động xem tổng kết sau ${AUTO_NEXT_MS / 1000} giây…`
        : `Tự động chuyển câu sau ${AUTO_NEXT_MS / 1000} giây…`;
      const track = el('div', 'reinforce-auto-track');
      const fill = el('div', 'reinforce-auto-fill');
      fill.style.animationDuration = `${AUTO_NEXT_MS}ms`;
      track.appendChild(fill);
      track.setAttribute('aria-hidden', 'true');
      autoBox.append(hint, track);
      if (typeof document !== 'undefined' && document.hidden) autoBox.classList.add('is-paused');
      fb.appendChild(autoBox);
      ui.refs.autoBox = autoBox;
    }
    body.appendChild(fb);
    ui.refs.nextBtn = next;
  }

  function moveTfCursor(val) {
    const s = ui.state;
    if (!s || s.phase !== 'question' || !s.current || s.current.kind !== 'tf') return;
    if (s.tfCursor === val) return;
    s.tfCursor = val;
    if (!ui.refs || !ui.refs.tfBtns) return;
    for (const key of Object.keys(ui.refs.tfBtns)) {
      ui.refs.tfBtns[key].classList.toggle('is-cursor', (key === 'true') === val);
    }
  }

  function onKeyDown(e) {
    const s = ui.state;
    if (!s || s.ended || !ui.active) return;
    const key = String(e.key || '').toLowerCase();
    if (!key || e.ctrlKey || e.metaKey || e.altKey) return;
    if (s.phase === 'feedback') {
      if (key === 'enter' || key === ' ') {
        e.preventDefault();
        nextQuestion();
      }
      return;
    }
    const entry = s.current;
    if (!entry) return;
    if (entry.kind === 'mcq') {
      let idx = '1234'.indexOf(key);
      if (idx === -1) idx = 'abcd'.indexOf(key);
      if (idx >= 0 && idx < (entry.item.options || []).length) {
        e.preventDefault();
        handleAnswer(idx);
      }
    } else if (entry.kind === 'tf') {
      // Trên điện thoại bỏ chọn bằng mũi tên / Enter (chỉ chạm nút hoặc 1/2).
      if (!isMobileViewport()) {
        if (key === 'arrowleft' || key === 'arrowup') {
          e.preventDefault();
          moveTfCursor(true);
        } else if (key === 'arrowright' || key === 'arrowdown') {
          e.preventDefault();
          moveTfCursor(false);
        } else if (key === 'enter' || key === ' ') {
          e.preventDefault();
          handleAnswer(s.tfCursor !== false);
        }
      }
      if (key === '1') {
        e.preventDefault();
        handleAnswer(true);
      } else if (key === '2') {
        e.preventDefault();
        handleAnswer(false);
      }
    }
  }

  function finishSession(reason) {
    const s = ui.state;
    if (!s || s.ended) return;
    s.ended = true;
    clearTimersAndListeners();
    renderSummary(reason);
  }

  function renderSummary(reason) {
    const s = ui.state;
    if (!ui.container) return;
    ui.container.innerHTML = '';

    const box = el('div', 'reinforce-summary');
    const title = el('h2', 'reinforce-summary-title');
    title.textContent = reason === 'done' ? 'Đã thuộc hết các câu trong đề!' : 'Hết giờ phiên học';

    const stats = el('div', 'reinforce-summary-stats');
    const elapsed = formatClock(Math.min(Date.now() - s.startedAt, s.durationMin * 60000));
    for (const text of [
      `Đã thuộc: ${s.mastered} / ${s.total} câu`,
      `Sai / hết giờ: ${s.mistakes} lần`,
      `Thời gian học: ${elapsed}`,
    ]) {
      const p = el('p');
      p.textContent = text;
      stats.appendChild(p);
    }
    if (ui.storageOk === false) {
      const note = el('p', 'reinforce-note');
      note.textContent = 'Chưa lưu được tiến độ vào trình duyệt.';
      stats.appendChild(note);
    }

    const actions = el('div', 'reinforce-summary-actions');
    const again = el('button', 'reinforce-duration-btn is-default');
    again.type = 'button';
    again.textContent = 'Học lại';
    again.addEventListener('click', () => {
      if (!ui.active) return;
      ui.progress = loadProgress(safeStorage(), Date.now());
      renderPicker();
    });
    const back = el('button', 'reinforce-duration-btn');
    back.type = 'button';
    back.textContent = '← Quay lại chế độ';
    back.addEventListener('click', () => {
      if (!ui.exercise) return;
      location.hash = '#' + ui.exercise.id;
    });
    actions.append(again, back);

    box.append(title, stats, actions);
    ui.container.appendChild(box);
  }

  const Reinforce = {
    STORAGE_KEY,
    VERSION,
    DURATIONS,
    SCORE_MAX,
    PRUNE_MS,
    TIMER_MIN,
    TIMER_MAX,
    AUTO_NEXT_MS,
    AUTO_NEXT_COOKIE,
    normalizeText,
    hashText,
    detectType,
    hasAudio,
    timerSeconds,
    buildPool,
    emptyProgress,
    readAutoNextCookie,
    autoNextCookieString,
    loadProgress,
    saveProgress,
    scoreOf,
    recordResult,
    makeDeck,
    insertBack,
    isCorrect,
    formatClock,
    render,
    destroy,
  };

  root.Reinforce = Reinforce;
  if (typeof module !== 'undefined' && module.exports) module.exports = Reinforce;
})(typeof window !== 'undefined' ? window : globalThis);
