const Outline = {
  cache: {},

  async render(container, exercise) {
    if (typeof QuestionAudio !== 'undefined' && QuestionAudio.stopAll) QuestionAudio.stopAll();
    container.innerHTML = '';

    const status = document.createElement('p');
    status.className = 'outline-status';
    status.textContent = 'Đang tải đề cương…';
    container.appendChild(status);

    try {
      const sections = await this.loadSections(exercise);
      status.remove();

      for (const { section, questions } of sections) {
        container.appendChild(this.renderSection(section, questions));
      }
    } catch (err) {
      status.textContent = 'Không thể tải nội dung đề cương.';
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
        .then((questions) => {
          this.cache[filePath] = questions;
          return questions;
        })
        .finally(() => {
          pending.delete(filePath);
        });
      pending.set(filePath, job);
      return job;
    };

    // Tải song song các section (Promise.all giữ nguyên thứ tự)
    return Promise.all(
      sections.map(async (section) => ({ section, questions: await loadOne(section.file_path) }))
    );
  },

  renderSection(section, questions) {
    const block = document.createElement('div');
    block.className = 'section-block';

    const title = document.createElement('h2');
    title.className = 'section-title';
    title.textContent = section.title;
    block.appendChild(title);

    const list = document.createElement('div');
    list.className = 'questions';

    const groups = QuestionAudio.groupConsecutive(questions);
    let index = 0;
    for (const group of groups) {
      const start = index;
      index += group.length;

      if (QuestionAudio.groupKey(group[0])) {
        const audioWrap = el('div', 'q-audio-group-wrap');
        if (group.length > 1) {
          const caption = el('div', 'q-audio-group-label');
          caption.textContent = `Audio dùng chung cho câu ${start + 1}–${index}`;
          audioWrap.appendChild(caption);
        }
        const player = QuestionAudio.create(group[0], { seek: true });
        if (player) audioWrap.appendChild(player);
        list.appendChild(audioWrap);
      }

      group.forEach((item, offset) => {
        list.appendChild(this.renderQuestion(item, start + offset));
      });
    }

    block.appendChild(list);
    return block;
  },
  renderQuestion(item, index) {
    if (item && item.type === 'sql') return this.renderSql(item, index);
    if (Array.isArray(item.items)) return this.renderTrueFalse(item, index);
    if (Array.isArray(item.options) && item.options.length > 0) return this.renderMCQ(item, index);
    return this.renderAnswerOnly(item, index);
  },

  renderMCQ(item, index) {
    const card = el('article', 'question');

    const q = el('p', 'q-text');
    q.textContent = `Câu ${index + 1}. ${item.q}`;
    card.appendChild(q);

    appendQuestionImage(card, item);

    const letters = 'ABCDEFGH';
    const answerIndex = Array.isArray(item.options) ? item.options.indexOf(item.a) : -1;

    item.options.forEach((text, i) => {
      const row = el('div', 'option-row');
      if (i === answerIndex) row.classList.add('correct');

      const letter = el('span', 'opt-letter');
      letter.textContent = `${letters[i]}.`;

      const optionContent = el('span', 'opt-text');
      if (text.startsWith('img:')) {
        const img = el('img', 'opt-image');
        img.src = text.slice(4);
        img.loading = 'lazy';
        optionContent.appendChild(img);
      } else {
        optionContent.textContent = text;
      }

      row.append(letter, optionContent);
      card.appendChild(row);
    });

    return card;
  },

  renderTrueFalse(item, index) {
    const card = el('article', 'question');

    const passage = el('p', 'q-passage');
    passage.textContent = item.title || `Câu ${index + 1}.`;
    card.appendChild(passage);

    appendQuestionImage(card, item);

    for (const item_ of item.items) {
      const row = el('div', 'tf-item');
      if (item_.a) row.classList.add('correct');

      const badge = el('span', `tf-badge ${item_.a ? 'true' : 'false'}`);
      badge.textContent = item_.a ? 'Đúng' : 'Sai';

      const text = el('span', 'tf-text-content');
      if (item_.t.startsWith('img:')) {
        const img = el('img', 'tf-image');
        img.src = item_.t.slice(4);
        img.loading = 'lazy';
        text.appendChild(img);
      } else {
        text.textContent = item_.t;
      }

      row.append(badge, text);
      card.appendChild(row);
    }

    return card;
  },

  renderSql(item, index) {
    const card = el('article', 'question');

    const q = el('p', 'q-text');
    q.textContent = `Câu ${index + 1}. ${item.q}`;
    card.appendChild(q);

    const dataBox = document.createElement('div');
    dataBox.className = 'sql-result';
    card.appendChild(dataBox);
    SqlEngine.renderInitialData(dataBox, item.setupSql || item.initSql || item.schema || '');

    const answer = el('div', 'answer-row');
    const label = el('span', 'answer-label');
    label.textContent = 'Đáp án (SQL)';
    const answerText = el('span', 'answer-text');
    answerText.textContent = item.answer || item.answerSql || '';
    answer.append(label, answerText);
    card.appendChild(answer);

    const tryBox = document.createElement('div');
    tryBox.className = 'sql-result';
    const tryLabel = document.createElement('div');
    tryLabel.className = 'sql-result-label';
    tryLabel.textContent = 'Chạy thử:';
    tryBox.appendChild(tryLabel);

    const ta = document.createElement('textarea');
    ta.className = 'practice-input sql-editor';
    ta.rows = 4;
    ta.spellcheck = false;
    ta.value = item.answer || item.answerSql || '';
    tryBox.appendChild(ta);

    const btn = el('button', 'practice-check');
    btn.type = 'button';
    btn.textContent = 'Chạy';
    const resBox = document.createElement('div');
    resBox.className = 'sql-result';
    btn.addEventListener('click', async () => {
      resBox.innerHTML = '';
      let db = null;
      try {
        db = await SqlEngine.createDb(SqlEngine.getSetupSql(item));
        const r = SqlEngine.run(db, ta.value);
        SqlEngine.renderTable(resBox, r, 'Kết quả:');
      } catch (e) {
        SqlEngine.renderTable(resBox, { error: (e && e.message) ? e.message : String(e) }, 'Lỗi:');
      } finally {
        try { if (db) db.close(); } catch (err) {}
      }
    });
    tryBox.appendChild(btn);
    tryBox.appendChild(resBox);
    card.appendChild(tryBox);

    return card;
  },

  renderAnswerOnly(item, index) {
    const card = el('article', 'question');

    const q = el('p', 'q-text');
    q.textContent = `Câu ${index + 1}. ${item.q}`;
    card.appendChild(q);

    appendQuestionImage(card, item);

    const answer = el('div', 'answer-row');

    const label = el('span', 'answer-label');
    label.textContent = 'Đáp án';

    const answerText = el('span', 'answer-text');
    answerText.textContent = item.a;

    answer.append(label, answerText);
    card.appendChild(answer);

    return card;
  },
};

function el(tag, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

/**
 * Chèn ảnh câu hỏi nếu dữ liệu có trường `img` (URL tuyệt đối hoặc
 * đường dẫn tương đối, ví dụ "exercises/001/images/q5.png").
 * Sau đó chèn đoạn mã nguồn (nếu có) kèm trường `codeLang`.
 * Cả outline.js và practice.js đều dùng hàm này.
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
