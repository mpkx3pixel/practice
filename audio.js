(function (root) {
  'use strict';

  /**
   * Chuẩn hoá trường `audio`: chuỗi hoặc mảng chuỗi -> mảng URL không rỗng.
   * Giá trị lạ/rỗng trả về mảng rỗng.
   */
  function sourceList(value) {
    const raw = Array.isArray(value) ? value : [value];
    const out = [];
    for (const part of raw) {
      if (typeof part !== 'string') continue;
      const src = part.trim();
      if (src) out.push(src);
    }
    return out;
  }

  /**
   * Khoá nhận diện nhóm audio dùng chung cho nhiều câu liên tiếp.
   * Không có audio -> '' (mỗi câu đứng riêng, không gom nhóm).
   */
  function groupKey(item) {
    const list = sourceList(item && item.audio);
    return list.length > 0 ? JSON.stringify(list) : '';
  }

  /**
   * Gom các câu liền nhau có cùng groupKey khác rỗng thành một khối,
   * giữ nguyên thứ tự. Câu không audio (hoặc audio khác) là khối riêng.
   */
  function groupConsecutive(items) {
    const groups = [];
    let current = null;
    let currentKey = '';
    for (const item of items || []) {
      const key = groupKey(item);
      if (key && key === currentKey) {
        current.push(item);
      } else {
        current = [item];
        currentKey = key;
        groups.push(current);
      }
    }
    return groups;
  }

  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  /**
   * Khoá nhóm audio kèm phạm vi section: nhóm không vượt qua section,
   * dù câu cuối section trước và câu đầu section sau trùng đường dẫn audio.
   */
  function streamKey(scope, item) {
    const key = groupKey(item);
    if (!key) return '';
    return `${scope == null ? '' : String(scope)}\u0000${key}`;
  }

  /**
   * Bước tính audio cho màn hình kết quả Kiểm tra: câu không audio trả key ''
   * để câu audio sau đó (dù trùng đường dẫn) bắt đầu nhóm mới và có trình phát.
   */
  function resultAudioStep(prevKey, item) {
    const key = groupKey(item);
    return { key, show: key !== '' && key !== prevKey };
  }

  /* ===== Trình phát audio trong trình duyệt ===== */

  const activeControllers = new Set();
  let currentGroup = null;

  function tag(tagName, className) {
    const node = document.createElement(tagName);
    if (className) node.className = className;
    return node;
  }

  function stopController(controller) {
    if (!controller || controller.stopped) return;
    controller.stopped = true;
    activeControllers.delete(controller);
    for (const off of controller.cleanups) {
      try { off(); } catch (err) {}
    }
    controller.cleanups = [];
    try { controller.audio.pause(); } catch (err) {}
    try {
      controller.audio.removeAttribute('src');
      controller.audio.load();
    } catch (err) {}
    if (controller.wrapper.parentNode) controller.wrapper.parentNode.removeChild(controller.wrapper);
  }

  function makePlayerController(src, seek) {
    const wrapper = tag('div', 'q-audio-player q-audio-custom');
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    audio.src = src;
    audio.hidden = true;

    const cleanups = [];
    const listen = (target, type, fn) => {
      target.addEventListener(type, fn);
      cleanups.push(() => target.removeEventListener(type, fn));
    };
    const controller = { wrapper, audio, cleanups, stopped: false };
    activeControllers.add(controller);

    const playBtn = tag('button', 'q-audio-btn q-audio-play');
    playBtn.type = 'button';
    playBtn.textContent = '▶';
    playBtn.setAttribute('aria-label', 'Phát');

    const time = tag('span', 'q-audio-time');
    time.textContent = '0:00 / 0:00';

    // Ôn tập/Đề cương: thanh tua dùng input range để tua bằng chuột/bàn phím.
    // Kiểm tra thử: thanh tiến trình chỉ hiển thị, không có sự kiện đổi currentTime.
    let seekInput = null;
    let progress = null;
    let fill = null;
    if (seek) {
      seekInput = document.createElement('input');
      seekInput.type = 'range';
      seekInput.className = 'q-audio-seek';
      seekInput.min = '0';
      seekInput.max = '0';
      seekInput.step = '0.01';
      seekInput.value = '0';
      seekInput.setAttribute('aria-label', 'Tua audio');
    } else {
      progress = tag('div', 'q-audio-progress');
      progress.setAttribute('aria-hidden', 'true');
      fill = tag('div', 'q-audio-progress-fill');
      progress.appendChild(fill);
    }

    const muteBtn = tag('button', 'q-audio-btn q-audio-mute');
    muteBtn.type = 'button';
    muteBtn.textContent = '🔊';
    muteBtn.setAttribute('aria-label', 'Tắt tiếng');

    let dragging = false;
    const renderTime = () => {
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
      time.textContent = `${formatTime(current)} / ${formatTime(duration)}`;
      const pct = duration > 0 ? Math.max(0, Math.min(100, (current / duration) * 100)) : 0;
      if (seekInput) {
        if (duration > 0) seekInput.max = String(duration);
        if (!dragging) seekInput.value = String(Math.min(current, duration || current));
        seekInput.style.setProperty('--q-audio-pct', `${pct}%`);
      } else if (fill) {
        fill.style.width = `${pct}%`;
      }
    };
    const renderPlay = () => {
      const playing = !audio.paused && !audio.ended;
      playBtn.textContent = playing ? '⏸' : '▶';
      playBtn.setAttribute('aria-label', playing ? 'Tạm dừng' : 'Phát');
    };

    listen(playBtn, 'click', () => {
      if (audio.paused) {
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else {
        audio.pause();
      }
    });
    listen(muteBtn, 'click', () => {
      audio.muted = !audio.muted;
      muteBtn.textContent = audio.muted ? '🔇' : '🔊';
      muteBtn.setAttribute('aria-label', audio.muted ? 'Bật tiếng' : 'Tắt tiếng');
    });
    if (seekInput) {
      const seekTo = () => {
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        const value = Number(seekInput.value);
        if (!Number.isFinite(value)) return;
        if (duration > 0) audio.currentTime = Math.max(0, Math.min(duration, value));
        renderTime();
      };
      listen(seekInput, 'pointerdown', () => { dragging = true; });
      listen(seekInput, 'pointerup', () => { dragging = false; });
      listen(seekInput, 'pointercancel', () => { dragging = false; });
      listen(seekInput, 'input', seekTo);
      listen(seekInput, 'change', () => { dragging = false; seekTo(); });
    }
    listen(audio, 'loadedmetadata', renderTime);
    listen(audio, 'durationchange', renderTime);
    listen(audio, 'timeupdate', renderTime);
    listen(audio, 'play', renderPlay);
    listen(audio, 'pause', renderPlay);
    listen(audio, 'ended', () => {
      renderPlay();
      renderTime();
    });

    wrapper.append(playBtn, time, seekInput || progress, muteBtn, audio);
    return controller;
  }

  function createGroup(item, seek) {
    const sources = sourceList(item && item.audio);
    if (sources.length === 0 || typeof document === 'undefined') return null;
    const wrap = tag('div', 'q-audio-group');
    const controllers = [];
    for (const src of sources) {
      const controller = makePlayerController(src, seek);
      controllers.push(controller);
      wrap.appendChild(controller.wrapper);
    }
    return { element: wrap, controllers };
  }

  function create(item, options) {
    const seek = !options || options.seek !== false;
    const group = createGroup(item, seek);
    return group ? group.element : null;
  }

  function append(buffer, item, options) {
    const node = create(item, options);
    if (node) buffer.appendChild(node);
    return node;
  }

  function clearCurrentGroup() {
    if (!currentGroup) return;
    for (const controller of currentGroup.controllers) stopController(controller);
    if (currentGroup.element.parentNode) currentGroup.element.parentNode.removeChild(currentGroup.element);
    currentGroup = null;
  }

  /**
   * Dùng cho chế độ một câu/lần (Ôn tập, Kiểm tra): nếu câu mới cùng nhóm
   * audio với nhóm đang phát thì giữ nguyên trình phát (không dừng/phát lại);
   * khác nhóm thì dừng và thay mới.
   */
  function show(host, item, options) {
    if (!host) return;
    const seek = !options || options.seek !== false;
    const scope = options && options.scope;
    const key = streamKey(scope, item);

    if (!key) {
      clearCurrentGroup();
      host.replaceChildren();
      return;
    }

    if (currentGroup && currentGroup.key === key && currentGroup.seek === seek) {
      if (currentGroup.element.parentNode !== host) {
        host.replaceChildren(currentGroup.element);
        currentGroup.host = host;
      }
      return;
    }

    clearCurrentGroup();
    host.replaceChildren();
    const created = createGroup(item, seek);
    if (!created) return;
    host.replaceChildren(created.element);
    currentGroup = { host, key, seek, element: created.element, controllers: created.controllers };
  }

  function stopAll() {
    clearCurrentGroup();
    for (const controller of Array.from(activeControllers)) stopController(controller);
  }

  const QuestionAudio = {
    sourceList,
    groupKey,
    groupConsecutive,
    streamKey,
    resultAudioStep,
    formatTime,
    create,
    append,
    show,
    stopAll,
  };

  root.QuestionAudio = QuestionAudio;
  if (typeof module !== 'undefined' && module.exports) module.exports = QuestionAudio;
})(typeof window !== 'undefined' ? window : globalThis);
