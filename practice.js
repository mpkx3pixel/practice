
const Practice = {
  cache: {},
  letters: 'ABCDEFGH',
  state: null,
  refs: null,

  async render(container, exercise) {
    if (typeof QuestionAudio !== 'undefined' && QuestionAudio.stopAll) QuestionAudio.stopAll();
    container.innerHTML = '';

    const status = el('p', 'outline-status');
    status.textContent = 'Đang tải bài ôn tập…';
    container.appendChild(status);

    try {
      const sections = await this.loadSections(exercise);

      const questions = [];
      for (const [sectionIndex, { section, list }] of sections.entries()) {
        for (const item of list) {
          questions.push({
            type: this.detectType(item, section.title),
            sectionTitle: section.title || '',
            sectionIndex,
            item,
          });
        }
      }

      status.remove();

      if (questions.length === 0) {
        status.textContent = 'Đề này chưa có câu hỏi.';
        container.appendChild(status);
        return;
      }

      this.state = {
        questions,
        answers: questions.map(() => null), 
        results: questions.map(() => null), 
        current: 0,
        pages: this.computePages(questions.length),
        palPage: 0,
      };

      container.innerHTML = '';
      const wrap = el('div', 'practice-wrap');
      const main = el('div', 'practice-main');
      const side = el('div', 'practice-side');
      const audioHost = el('div', 'question-audio-host');
      wrap.append(main, side);
      container.appendChild(audioHost);
      container.appendChild(wrap);

      this.refs = { main, side, audioHost };
      this.renderMain();
      this.renderSide();
    } catch (err) {
      status.textContent = 'Không thể tải bài ôn tập.';
      console.error(err);
    }
  },

  async loadSections(exercise) {
    const sections = exercise.sections || [];
    const pending = new Map();

    const loadOne = (filePath) => {
      if (this.cache[filePath]) return Promise.resolve(this.cache[filePath]);
      if (pending.has(filePath)) return pending.get(filePath);
      const job = fetch(filePath)
        .then((res) => {
          if (!res.ok) throw new Error(`${filePath}: ${res.statusText}`);
          return res.json();
        })
        .then((list) => {
          this.cache[filePath] = list;
          return list;
        })
        .finally(() => {
          pending.delete(filePath);
        });
      pending.set(filePath, job);
      return job;
    };

    // Tải song song các section (Promise.all giữ nguyên thứ tự)
    return Promise.all(
      sections.map(async (section) => ({ section, list: await loadOne(section.file_path) }))
    );
  },

  detectType(item, sectionTitle) {
    if (item && item.type === 'sql') return 'sql';
    if (Array.isArray(item.items)) return 'tf';
    if (Array.isArray(item.options) && item.options.length > 0) return 'mcq';
    if (/tự luận|tu luan/i.test(sectionTitle || '')) return 'essay';
    return 'qa';
  },

  PAGE_SIZE: 30,

  /**
   * Chia tổng số câu thành các nhóm: các nhóm đầu đầy PAGE_SIZE câu,
   * nhóm cuối chứa phần lẻ còn lại. Ví dụ 65 / 30 → 30 · 30 · 5.
   * Trả về mảng [{start, end}] theo chỉ số câu (end là exclusive).
   */
  computePages(total) {
    if (total <= this.PAGE_SIZE) return [{ start: 0, end: total }];

    const ranges = [];
    for (let start = 0; start < total; start += this.PAGE_SIZE) {
      ranges.push({ start, end: Math.min(start + this.PAGE_SIZE, total) });
    }
    return ranges;
  },

  /**
   * Liệt kê các section theo thứ tự xuất hiện trong mảng câu hỏi.
   * Trả về [{index, title, start}] với `start` là chỉ số câu hỏi đầu tiên
   * của section đó (sau khi câu hỏi đã được trộn/ làm phẳng).
   */
  sectionEntries(questions) {
    const entries = [];
    const seen = new Set();
    questions.forEach((q, i) => {
      if (seen.has(q.sectionIndex)) return;
      seen.add(q.sectionIndex);
      entries.push({
        index: q.sectionIndex,
        title: q.sectionTitle || `Phần ${entries.length + 1}`,
        start: i,
      });
    });
    return entries;
  },

  /** Cuộn ngang một hàng ô (section / lưới câu hỏi) để ô đang chọn luôn hiển thị. */
  scrollActiveChipIntoView(row) {
    const activeChip = row.querySelector('.pal-page.active');
    if (activeChip && row.clientWidth > 0) {
      row.scrollLeft = Math.max(
        0,
        activeChip.offsetLeft - (row.clientWidth - activeChip.offsetWidth) / 2
      );
    }
  },

  /**
   * Trên điện thoại (bố cục 1 cột), khi chọn lưới câu hỏi / section / đổi
   * trạng thái thì phải giữ nguyên vị trí cuộn, tránh việc xoá DOM của cột
   * bên làm trang bị kéo về đầu.
   */
  captureScrollY() {
    return typeof window !== 'undefined' ? window.scrollY : 0;
  },

  restoreScrollY(y) {
    if (typeof window !== 'undefined') window.scrollTo(0, y);
  },

  /** Chỉ trên màn hình điện thoại: chọn câu hỏi xong thì đưa trang lên đầu. */
  scrollToTopOnMobile() {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    if (!window.matchMedia('(max-width: 768px)').matches) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  goTo(i, opts = {}) {
    const s = this.state;
    const keepY = this.captureScrollY();
    s.current = i;
    const p = s.pages.findIndex((r) => i >= r.start && i < r.end);
    if (p >= 0) s.palPage = p;
    this.renderMain();
    this.renderSide();
    this.restoreScrollY(keepY);
    if (opts.scrollTop) this.scrollToTopOnMobile();
  },

  renderMain() {
    const { main } = this.refs;
    const s = this.state;
    main.innerHTML = '';

    const q = s.questions[s.current];
    const answered = s.results.filter(Boolean).length;
    QuestionAudio.show(this.refs.audioHost, q.item, { seek: true, scope: q.sectionIndex });

    const top = el('div', 'practice-top');
    const label = el('span', 'practice-section-label');
    label.textContent = q.sectionTitle;
    const count = el('span', 'practice-count');
    count.textContent = `${answered} / ${s.questions.length}`;
    top.append(label, count);
    main.appendChild(top);

    const badges = el('div', 'practice-badges');
    const correctCount = s.results.filter((r) => r === 'correct').length;
    const wrongCount = s.results.filter((r) => r === 'wrong').length;
    const b1 = el('span', 'p-badge correct');
    b1.textContent = `Đúng: ${correctCount}`;
    badges.appendChild(b1);
    if (wrongCount > 0) {
      const b2 = el('span', 'p-badge wrong');
      b2.textContent = `Sai: ${wrongCount}`;
      badges.appendChild(b2);
    }
    main.appendChild(badges);

    const bar = el('div', 'practice-bar');
    const fill = el('div', 'practice-bar-fill');
    fill.style.width = `${(answered / s.questions.length) * 100}%`;
    bar.appendChild(fill);
    main.appendChild(bar);

    const body = el('div');
    if (q.type === 'mcq') this.renderMCQ(body, q, s.current);
    else if (q.type === 'tf') this.renderTF(body, q, s.current);
    else if (q.type === 'sql') this.renderSQL(body, q, s.current);
    else if (q.type === 'qa') this.renderQA(body, q, s.current);
    else this.renderEssay(body, q, s.current);
    main.appendChild(body);
  },

  renderMCQ(buffer, q, i) {
    const s = this.state;
    const graded = s.results[i] !== null;

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = q.item.q;
    buffer.appendChild(qtext);

    appendQuestionImage(buffer, q.item);

    const opts = el('div', 'practice-opts');
    const answerIndex = q.item.options.indexOf(q.item.a);

    q.item.options.forEach((text, li) => {
      const opt = el('button', 'practice-opt');
      opt.type = 'button';

      const letter = el('span', 'opt-letter');
      letter.textContent = `${this.letters[li]}.`;
      const textEl = el('span', 'opt-text');
      if (text.startsWith('img:')) {
        const img = el('img', 'opt-image');
        img.src = text.slice(4);
        img.loading = 'lazy';
        textEl.appendChild(img);
      } else {
        textEl.textContent = text;
      }
      opt.append(letter, textEl);

      if (graded) {
        opt.disabled = true;
        if (li === answerIndex) opt.classList.add('is-correct');
        else if (li === s.answers[i].choice) opt.classList.add('is-wrong');
      } else {
        opt.addEventListener('click', () => this.answerMCQ(i, li));
      }

      opts.appendChild(opt);
    });
    buffer.appendChild(opts);

    if (graded) this.appendFeedback(buffer, i);
  },

  answerMCQ(i, li) {
    const s = this.state;
    if (s.results[i] !== null) return;
    s.answers[i] = { choice: li };
    s.results[i] = s.questions[i].item.options[li] === s.questions[i].item.a ? 'correct' : 'wrong';
    this.renderMain();
    this.renderSide();
  },

  renderTF(buffer, q, i) {
    const s = this.state;
    const graded = s.results[i] !== null;

    const passage = el('p', 'practice-passage');
    passage.textContent = stripNumbering(q.item.title);
    buffer.appendChild(passage);

    appendQuestionImage(buffer, q.item);

    q.item.items.forEach((it, yi) => {
      const row = el('div', 'tf-row');
      const text = el('span', 'tf-text');
      if (it.t.startsWith('img:')) {
        const img = el('img', 'tf-image');
        img.src = it.t.slice(4);
        img.loading = 'lazy';
        text.appendChild(img);
      } else {
        text.textContent = it.t;
      }
      row.appendChild(text);

      if (graded) {
        row.classList.add(s.answers[i].choices[yi] === it.a ? 'is-correct' : 'is-wrong');
        if (s.answers[i].choices[yi] !== it.a) {
          const actual = el('span', 'tf-actual');
          actual.textContent = `Đáp án: ${it.a ? 'Đúng' : 'Sai'}`;
          row.appendChild(actual);
        }
      } else {
        const choices = el('div', 'tf-choices');
        for (const val of [true, false]) {
          const btn = el('button', 'tf-btn');
          btn.type = 'button';
          btn.textContent = val ? 'Đúng' : 'Sai';
          if (s.answers[i]?.choices[yi] === val) btn.classList.add('active');
          btn.addEventListener('click', () => this.selectTF(i, yi, val));
          choices.appendChild(btn);
        }
        row.appendChild(choices);
      }

      buffer.appendChild(row);
    });

    if (graded) this.appendFeedback(buffer, i);
  },

  selectTF(i, yi, val) {
    const s = this.state;
    if (s.results[i] !== null) return;

    if (!s.answers[i]) {
      s.answers[i] = { choices: s.questions[i].item.items.map(() => null) };
    }
    s.answers[i].choices[yi] = val;

    if (s.answers[i].choices.every((v) => v !== null)) {
      
      const allCorrect = s.questions[i].item.items.every(
        (it, k) => s.answers[i].choices[k] === it.a
      );
      s.results[i] = allCorrect ? 'correct' : 'wrong';
      this.renderMain();
      this.renderSide();
    } else {
      this.renderMain();
    }
  },

  renderQA(buffer, q, i) {
    const s = this.state;
    const graded = s.results[i] !== null;

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = q.item.q;
    buffer.appendChild(qtext);

    appendQuestionImage(buffer, q.item);

    if (!graded) {
      const form = el('div', 'practice-form');
      const input = el('input', 'practice-input');
      input.type = 'text';
      input.placeholder = 'Nhập câu trả lời…';

      const submit = () => this.submitQA(i, input);
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') submit();
      });

      const btn = el('button', 'practice-check');
      btn.type = 'button';
      btn.textContent = 'Kiểm tra';
      btn.addEventListener('click', submit);

      form.append(input, btn);
      buffer.appendChild(form);
    } else {
      const input = el('input', 'practice-input');
      input.type = 'text';
      input.value = s.answers[i].value;
      input.disabled = true;
      buffer.appendChild(input);

      this.appendAnswerRow(buffer, q.item.a);
      this.appendFeedback(buffer, i);
    }
  },

  submitQA(i, input) {
    const s = this.state;
    if (s.results[i] !== null) return;
    s.answers[i] = { value: input.value };
    
    s.results[i] = input.value.trim() === s.questions[i].item.a.trim() ? 'correct' : 'wrong';
    this.renderMain();
    this.renderSide();
  },

  renderEssay(buffer, q, i) {
    const s = this.state;
    const viewed = s.results[i] !== null;

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = q.item.q;
    buffer.appendChild(qtext);

    appendQuestionImage(buffer, q.item);

    if (!viewed) {
      const form = el('div', 'practice-form');
      const ta = el('textarea', 'practice-input');
      ta.rows = 5;
      ta.placeholder = 'Viết câu trả lời của bạn…';

      const btn = el('button', 'practice-check');
      btn.type = 'button';
      btn.textContent = 'Hiện đáp án';
      btn.addEventListener('click', () => this.viewEssay(i, ta));

      form.append(ta, btn);
      buffer.appendChild(form);
    } else {
      const ta = el('textarea', 'practice-input');
      ta.rows = 5;
      ta.value = s.answers[i].value;
      ta.disabled = true;
      buffer.appendChild(ta);

      this.appendAnswerRow(buffer, q.item.a);
      this.appendFeedback(buffer, i);
    }
  },

  viewEssay(i, ta) {
    const s = this.state;
    if (s.results[i] !== null) return;
    s.answers[i] = { value: ta.value };
    s.results[i] = 'viewed';
    this.renderMain();
    this.renderSide();
  },

  renderSQL(buffer, q, i) {
    const s = this.state;
    const graded = s.results[i] !== null;
    const item = q.item;
    const ans = s.answers[i] || {};

    const qtext = el('p', 'practice-qtext');
    qtext.textContent = item.q || '';
    buffer.appendChild(qtext);

    appendQuestionImage(buffer, item);

    const dataBox = document.createElement('div');
    dataBox.className = 'sql-result';
    buffer.appendChild(dataBox);
    SqlEngine.renderInitialData(dataBox, item.setupSql || item.initSql || item.schema || '');

    if (!graded) {
      const form = el('div', 'practice-form');
      const ta = document.createElement('textarea');
      ta.className = 'practice-input sql-editor';
      ta.rows = 6;
      ta.spellcheck = false;
      ta.placeholder = 'Nhập lệnh SQL…';
      ta.value = ans.value || '';
      ta.addEventListener('input', (e) => {
        const a = (s.answers[i] ||= { value: '' });
        a.value = e.target.value;
      });
      form.appendChild(ta);

      const btnRow = el('div', 'practice-form');
      const runBtn = el('button', 'practice-check');
      runBtn.type = 'button';
      runBtn.textContent = 'Chạy';
      const resultBox = document.createElement('div');
      resultBox.className = 'sql-result';
      if (ans.runResult) SqlEngine.renderTable(resultBox, ans.runResult, 'Kết quả:');

      runBtn.addEventListener('click', () => this.runSql(i, ta, resultBox));
      const checkBtn = el('button', 'practice-check');
      checkBtn.type = 'button';
      checkBtn.textContent = 'Kiểm tra';
      checkBtn.addEventListener('click', () => this.checkSql(i, ta));
      btnRow.append(runBtn, checkBtn);
      form.append(btnRow, resultBox);
      buffer.appendChild(form);
    } else {
      const ta = document.createElement('textarea');
      ta.className = 'practice-input sql-editor';
      ta.rows = 6;
      ta.value = ans.value || '';
      ta.disabled = true;
      buffer.appendChild(ta);

      const resultBox = document.createElement('div');
      resultBox.className = 'sql-result';
      const g = ans.gradeResult;
      if (g) {
        if (g.userResult) SqlEngine.renderTable(resultBox, g.userResult, 'Bạn chạy:');
        if (!g.correct && g.answerResult) SqlEngine.renderTable(resultBox, g.answerResult, 'Đáp án mẫu:');
        if (g.error) SqlEngine.renderTable(resultBox, { error: g.error }, 'Lỗi:');
      }
      buffer.appendChild(resultBox);

      this.appendAnswerRow(buffer, item.answer || item.answerSql || '');
      this.appendFeedback(buffer, i);
    }
  },

  async runSql(i, ta, resultBox) {
    const s = this.state;
    const item = s.questions[i].item;
    const sql = ta.value;
    (s.answers[i] ||= { value: '' }).value = sql;
    resultBox.innerHTML = '';
    const setupSql = SqlEngine.getSetupSql(item);
    let db = null;
    try {
      db = await SqlEngine.createDb(setupSql);
      const res = SqlEngine.run(db, sql);
      SqlEngine.renderTable(resultBox, res, 'Kết quả:');
      s.answers[i].runResult = res;
    } catch (e) {
      const err = { error: (e && e.message) ? e.message : String(e) };
      SqlEngine.renderTable(resultBox, err, 'Lỗi:');
      s.answers[i].runResult = err;
    } finally {
      try { if (db) db.close(); } catch (e) {}
    }
  },

  async checkSql(i, ta) {
    const s = this.state;
    if (s.results[i] !== null) return;
    const sql = ta.value;
    (s.answers[i] ||= { value: '' }).value = sql;
    const res = await SqlEngine.grade(s.questions[i].item, sql);
    (s.answers[i] ||= {}).gradeResult = res;
    s.results[i] = res.correct ? 'correct' : 'wrong';
    this.renderMain();
    this.renderSide();
  },

  appendAnswerRow(buffer, answer) {
    const row = el('div', 'answer-row');
    const label = el('span', 'answer-label');
    label.textContent = 'Đáp án';
    const text = el('span', 'answer-text');
    text.textContent = answer;
    row.append(label, text);
    buffer.appendChild(row);
  },

  appendFeedback(buffer, i) {
    const r = this.state.results[i];
    if (!r) return;
    const fb = el('p', `practice-feedback ${r}`);
    fb.textContent =
      r === 'correct' ? '✔ Chính xác!' : r === 'viewed' ? 'Đã hiển thị đáp án.' : '✘ Chưa đúng.';
    buffer.appendChild(fb);
  },

 

  renderSide() {
    const { side } = this.refs;
    const s = this.state;
    const keepY = this.captureScrollY();
    side.innerHTML = '';

    const pageCount = s.pages.length;

    // Hàng chọn section: các ô số như hàng chọn lưới, chọn xong nhảy tới
    // câu đầu tiên của section đó
    const sections = this.sectionEntries(s.questions);
    const currentSection = s.questions[s.current].sectionIndex;
    const sectionRow = el('div', 'pal-sections');
    for (const sec of sections) {
      const chip = el('button', sec.index === currentSection ? 'pal-page active' : 'pal-page');
      chip.type = 'button';
      chip.textContent = sec.index + 1;
      chip.title = sec.title;
      chip.setAttribute('aria-label', sec.title);
      chip.addEventListener('click', () => this.goTo(sec.start));
      sectionRow.appendChild(chip);
    }
    side.appendChild(sectionRow);
    this.scrollActiveChipIntoView(sectionRow);

    if (pageCount > 1) {
      const groups = el('div', 'pal-groups');
      for (let p = 0; p < pageCount; p++) {
        const chip = el('button', p === s.palPage ? 'pal-page active' : 'pal-page');
        chip.type = 'button';
        chip.textContent = p + 1;
        chip.title = `Câu ${s.pages[p].start + 1}–${s.pages[p].end}`;
        chip.addEventListener('click', () => {
          s.palPage = p;
          this.renderSide();
        });
        groups.appendChild(chip);
      }
      side.appendChild(groups);
      // Cuộn ngang để chip của lưới đang chọn luôn hiển thị
      this.scrollActiveChipIntoView(groups);
    }

    const range = s.pages[s.palPage];
    const grid = el('div', 'pal-grid');
    for (let i = range.start; i < range.end; i++) {
      const b = el('button', 'pal');
      b.type = 'button';
      b.textContent = i + 1;

      const r = s.results[i];
      if (r) b.classList.add(r);
      if (i === s.current) b.classList.add('current');

      b.addEventListener('click', () => this.goTo(i, { scrollTop: true }));
      grid.appendChild(b);
    }
    side.appendChild(grid);

    const nav = el('div', 'pal-nav');
    const mk = (label, target, disabled, title, opts) => {
      const btn = el('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.disabled = !!disabled;
      if (title) btn.title = title;
      btn.addEventListener('click', () => this.goTo(target, opts));
      return btn;
    };
    const prevPage = s.palPage > 0 ? s.pages[s.palPage - 1] : null;
    const nextPage = s.palPage < pageCount - 1 ? s.pages[s.palPage + 1] : null;
    const pager = el('span', 'pal-pager');
    pager.textContent = `${s.current + 1} / ${s.questions.length}`;
    nav.append(
      mk('«', prevPage ? prevPage.start : 0, !prevPage, 'Lưới câu hỏi trước'),
      mk('←', Math.max(0, s.current - 1), s.current === 0, 'Câu trước', { scrollTop: true }),
      pager,
      mk('→', Math.min(s.questions.length - 1, s.current + 1), s.current === s.questions.length - 1, 'Câu tiếp theo', { scrollTop: true }),
      mk('»', nextPage ? nextPage.start : s.questions.length - 1, !nextPage, 'Lưới câu hỏi tiếp theo')
    );
    side.appendChild(nav);
    this.restoreScrollY(keepY);
  },
};

function stripNumbering(text) {
  return (text || '').replace(/^Câu\s*\d+\.\s*/, '');
}

/**
 * Chèn ảnh câu hỏi nếu dữ liệu có trường `img` (URL tuyệt đối hoặc
 * đường dẫn tương đối, ví dụ "exercises/001/images/q5.png").
 * Sau đó chèn đoạn mã nguồn (nếu có) kèm trường `codeLang`.
 * Cả outline.js và test.js đều dùng hàm này.
 */
function appendQuestionImage(buffer, item) {
  // 1) Render hình ảnh nếu có
  if (item && item.img) {
    const fig = el('figure', 'q-image');
    const img = el('img');
    img.src = item.img;
    img.alt = item.q ? item.q.slice(0, 100) : 'Hình minh họa câu hỏi';
    img.loading = 'lazy';
    fig.appendChild(img);
    buffer.appendChild(fig);
  }

  // 2) Render đoạn mã nguồn nếu có
  if (item && item.code) {
    const details = el('details', 'code-block-wrapper');
    details.open = true;

    const summary = el('summary', 'code-summary');
    const lang = item.codeLang || 'html';
    summary.textContent = `Mã nguồn (${lang.toUpperCase()})`;
    details.appendChild(summary);

    const codeEl = el('code', 'code-block');
    codeEl.textContent = item.code;
    details.appendChild(codeEl);
    buffer.appendChild(details);
  }
}
