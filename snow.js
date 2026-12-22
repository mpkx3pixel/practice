(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var DRIPS = [9, 13, 8, 11];
  // Các khối có nền/border dạng card trên mọi màn hình
  var TARGETS = '.card, .option, .question, .practice-side, .test-scoreboard';

  /**
   * Vẽ mũ tuyết đọng cho card rộng w, bo góc r:
   * - mép trên trùng viền trên card, cong theo border-radius
   * - tuyết chảy xuống hai góc (~0.9 * r), đầu thon
   * - mép dưới lượn nhẹ, thỉnh thoảng có giọt trũng 8-13px không đều
   */
  function snowPath(w, r) {
    var side = r * 0.9;
    var d = 'M0 ' + side + ' A' + r + ' ' + r + ' 0 0 1 ' + r + ' 0' +
            ' H' + (w - r) + ' A' + r + ' ' + r + ' 0 0 1 ' + w + ' ' + side;
    d += ' C' + (w - 2) + ' ' + (side * 0.5) + ' ' + (w - r * 0.6) + ' 6 ' + (w - r) + ' 6';

    var span = w - 2 * r;
    var n = Math.max(2, Math.round(span / 90));
    var step = span / n;
    var x = w - r;

    for (var i = 0; i < n; i++) {
      var deep = DRIPS[i % DRIPS.length];
      var nx = x - step;
      d += ' C' + (x - step * 0.25) + ' 4 ' + (x - step * 0.4) + ' 9 ' + (x - step * 0.55) + ' 7';
      d += ' S' + (x - step * 0.7) + ' ' + deep + ' ' + (x - step * 0.75) + ' ' + deep;
      d += ' S' + (x - step * 0.85) + ' 6 ' + nx + ' 6';
      x = nx;
    }

    return d + ' C' + (r * 0.6) + ' 6 2 ' + (side * 0.5) + ' 0 ' + side + ' Z';
  }

  function update(card, svg) {
    var w = card.getBoundingClientRect().width || card.offsetWidth;
    var r = parseFloat(getComputedStyle(card).borderTopLeftRadius) || 12;
    var path = svg.firstChild;
    svg.setAttribute('width', w);
    svg.setAttribute('height', 24);
    svg.setAttribute('viewBox', '0 0 ' + w + ' 24');
    path.setAttribute('d', snowPath(w, r));
  }

  var resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          var card = entries[i].target;
          var svg = card.querySelector(':scope > svg.snow');
          if (svg) update(card, svg);
        }
      })
    : null;

  function addSnow(card) {
    if (card.querySelector(':scope > svg.snow')) return;

    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'snow');
    svg.setAttribute('aria-hidden', 'true');
    svg.appendChild(document.createElementNS(NS, 'path'));

    card.appendChild(svg);
    update(card, svg);

    if (resizeObserver) resizeObserver.observe(card);
  }

  function scan(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(TARGETS)) addSnow(node);
    if (node.querySelectorAll) {
      var list = node.querySelectorAll(TARGETS);
      for (var i = 0; i < list.length; i++) addSnow(list[i]);
    }
  }

  var root = document.querySelector('.container') || document.body;

  scan(root);

  // Các màn hình render động (đổi bộ lọc, chuyển chế độ, làm bài, xem kết quả)
  // -> gắn tuyết cho mọi khối card mới được thêm vào
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var m = mutations[i];
        // Khối card bị xóa/thay nội dung bên trong (vd sidebar renderSide dùng
        // side.innerHTML = '' mỗi lần chuyển câu) -> gắn lại tuyết cho chính nó
        if (m.target.nodeType === 1 && m.target.matches && m.target.matches(TARGETS)) {
          addSnow(m.target);
        }
        var added = m.addedNodes;
        for (var j = 0; j < added.length; j++) scan(added[j]);
      }
    }).observe(root, { childList: true, subtree: true });
  }
})();
