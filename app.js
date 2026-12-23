/* MARO — Exam Crunch. Vanilla JS, no dependencies. */
(function () {
  'use strict';

  var DATA = window.CRUNCH || { books: [], practical: { categories: [], cards: [] } };
  var KEY = 'maro.crunch.v1';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------------- state ---------------- */
  var S = {
    theme: 'dark', tab: 'written',
    book: null, chap: null, sec: 0,
    done: {}, quiz: {}, open: {}, known: {}, mn: {}, cat: 'all'
  };
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) Object.assign(S, JSON.parse(raw));
  } catch (e) {}
  var saveT = 0;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(function () {
      try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
      if (window.CRUNCH_ONSAVE) { try { window.CRUNCH_ONSAVE(); } catch (e) {} }
    }, 120);
  }
  window.CRUNCH_SNAPSHOT = function () {
    var done = [];
    allSections().forEach(function (x) { if (S.done[x.key]) done.push(x.key); });
    return { done: done, total: allSections().length, known: Object.keys(S.known || {}).length };
  };

  /* ---------------- data helpers ---------------- */
  function books() { return (DATA.books || []).filter(Boolean); }
  function book(id) { return books().filter(function (b) { return b.id === id; })[0]; }
  function chapters(b) { return (b && b.chapters) || []; }
  function chap(b, id) { return chapters(b).filter(function (c) { return c.id === id; })[0]; }
  function sections(c) { return (c && c.sections) || []; }
  function secKey(bi, ci, si) { return bi + '/' + ci + '/' + si; }
  function currentBook() { return book(S.book) || books()[0]; }
  function currentChap() { var b = currentBook(); return chap(b, S.chap); }

  function allSections() {
    var out = [];
    books().forEach(function (b) {
      chapters(b).forEach(function (c) {
        sections(c).forEach(function (s, i) {
          out.push({ book: b, chap: c, sec: s, idx: i, key: secKey(b.id, c.id, i) });
        });
      });
    });
    return out;
  }
  function progress() {
    var all = allSections(), done = 0;
    all.forEach(function (x) { if (S.done[x.key]) done++; });
    return { done: done, total: all.length };
  }
  function chapProgress(b, c) {
    var ss = sections(c), d = 0;
    ss.forEach(function (s, i) { if (S.done[secKey(b.id, c.id, i)]) d++; });
    return { done: d, total: ss.length };
  }

  /* ---------------- chrome ---------------- */
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', S.theme);
    $('#btnTheme').textContent = S.theme === 'dark' ? '☀' : '☾';
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', S.theme === 'dark' ? '#08080a' : '#f6f2e9');
  }
  function renderProgress() {
    var p = progress(), pct = p.total ? Math.round(p.done / p.total * 100) : 0;
    $('#progFill').style.width = pct + '%';
    $('#progTxt').textContent = p.total ? pct + '%' : '—';
    $('#prog').title = p.total ? p.done + ' من ' + p.total + ' جزئية' : 'مفيش محتوى بعد';
  }
  function setHash() {
    var h = '#';
    if (S.tab === 'practical') h = '#/practical';
    else if (S.chap) h = '#/' + S.book + '/' + S.chap + '/' + S.sec;
    try { history.replaceState(null, '', h); } catch (e) {}
  }
  function readHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    if (!h) return;
    var p = h.split('/');
    if (p[0] === 'practical') { S.tab = 'practical'; return; }
    if (p.length >= 3 && book(p[0]) && chap(book(p[0]), p[1])) {
      S.tab = 'written'; S.book = p[0]; S.chap = p[1]; S.sec = Math.max(0, parseInt(p[2], 10) || 0);
    }
  }

  function switchTab(t) {
    S.tab = t; save(); setHash();
    $$('.tab').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
    $('#view-written').hidden = t !== 'written';
    $('#view-practical').hidden = t !== 'practical';
    document.body.classList.toggle('practical', t === 'practical');
    if (t === 'practical') renderPractical();
  }

  /* ---------------- written: books + chapters ---------------- */
  function renderBooks() {
    var bs = books();
    var bar = $('#bookBar');
    if (!bs.length) { bar.innerHTML = ''; return; }
    if (!S.book || !book(S.book)) S.book = bs[0].id;
    bar.innerHTML = bs.map(function (b) {
      var n = 0;
      chapters(b).forEach(function (c) { n += sections(c).length; });
      return '<button class="bookchip' + (b.id === S.book ? ' on' : '') + '" data-book="' + esc(b.id) + '">' +
        esc(b.title || b.id) + '<span class="n">' + n + '</span></button>';
    }).join('');
    $$('.bookchip', bar).forEach(function (el) {
      el.addEventListener('click', function () {
        S.book = el.dataset.book; S.chap = null; save(); renderBooks(); renderChapters();
        $('#chapterView').hidden = true; $('#chapterList').hidden = false;
      });
    });
  }

  function renderChapters() {
    var b = currentBook();
    var q = ($('#chapSearch').value || '').trim().toLowerCase();
    var grid = $('#chapGrid');
    var cs = chapters(b).filter(function (c) {
      return !q || (c.title || '').toLowerCase().indexOf(q) >= 0;
    });
    if (!b || !chapters(b).length) {
      grid.innerHTML = '<div class="empty"><b>المحتوى لسه ما وصلش</b>' +
        'الملفات (ميكرو · مناعة · عملي) لسه ما اتبعتتش. أول ما توصل، كل فصل هنا هيبقى صفحات + صناديق أسئلة.</div>';
      return;
    }
    if (!cs.length) { grid.innerHTML = '<div class="empty">مفيش فصل بالاسم ده.</div>'; return; }
    grid.innerHTML = cs.map(function (c) {
      var p = chapProgress(b, c), pct = p.total ? Math.round(p.done / p.total * 100) : 0;
      return '<button class="chapcard" data-chap="' + esc(c.id) + '">' +
        '<span class="ring" style="--p:' + pct + '"><span>' + (p.total ? pct + '%' : '—') + '</span></span>' +
        '<span class="ct"><h3 dir="auto">' + esc(c.title || 'فصل') + '</h3>' +
        '<span class="cs">' + (p.total ? p.done + '/' + p.total + ' جزئية' : 'فاضي') + '</span></span>' +
        '<span class="go">›</span></button>';
    }).join('');
    $$('.chapcard', grid).forEach(function (el) {
      el.addEventListener('click', function () { openChapter(el.dataset.chap); });
    });
  }

  function openChapter(cid) {
    S.chap = cid; S.sec = 0; save(); setHash();
    $('#chapterList').hidden = true;
    $('#chapterView').hidden = false;
    renderSection();
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  function closeChapter() {
    S.chap = null; save();
    $('#chapterView').hidden = true;
    $('#chapterList').hidden = false;
    renderChapters();
  }

  /* ---------------- written: a section ---------------- */
  function renderSection() {
    var b = currentBook(), c = currentChap();
    if (!b || !c) { closeChapter(); return; }
    var ss = sections(c);
    if (!ss.length) {
      $('#chTitle').textContent = c.title || '—';
    $('#chTitle').setAttribute('dir','auto');
      $('#chMeta').textContent = 'مفيش جزئيات في الفصل ده';
      $('#paneContent').innerHTML = '<div class="empty"><b>الفصل فاضي</b>لسه ما اتحولش لصفحات وأسئلة.</div>';
      $('#paneBox').innerHTML = '';
      return;
    }
    if (S.sec >= ss.length) S.sec = 0;
    if (S.sec < 0) S.sec = ss.length - 1;
    var s = ss[S.sec], key = secKey(b.id, c.id, S.sec);

    $('#chTitle').textContent = c.title || '—';
    $('#chTitle').setAttribute('dir','auto');
    $('#chMeta').textContent = (S.sec + 1) + '/' + ss.length +
      (s.page ? ' · ص ' + s.page : '') + (S.done[key] ? ' · ✓' : '');
    setHash();

    /* content pane — a page reader, like a PDF */
    var sid0 = s.id || key;
    var hidden = !!(S.hide && S.hide[sid0]);
    var pageSecs = ss;
    var html = '';
    html += '<div class="reader">';
    html += '<div class="pagewrap' + (hidden ? ' covered' : '') + '" id="pagewrap">';
    var allHot = [];
    pageSecs.forEach(function (x) { (x.hotspots || []).forEach(function (b) { allHot.push({ b: b, s: x }); }); });
    var pmeta = (window.PANELS || {})[(s.pageImg || '').replace(/^pages\/(\w+)\/p(\d+)\.webp$/, '$1/p$2') + '/' + (S.panel || 1)] || null;
    var panel = (S.panel || 1);
    if (pmeta) {
      allHot = allHot.filter(function (o2) {
        return o2.b.x >= pmeta.x0 - 1 && o2.b.x < pmeta.x1 + 1;
      });
    }
    var pk = (s.pageImg || '').replace(/^pages\/(\w+)\/p(\d+)\.webp$/, '$1/p$2');
    // yellow boxes = union of the OCR WORD boxes of each marked question line.
    // The book's own question markers are the hotspot fragments; a line's box is
    // the union of every marked word on that printed row, so the yellow covers
    // exactly those words: never a heading band, never a table cell, never a row.
    var hotLines = (function () {
      var words = (s.hotspots || []).map(function (b6) {
        return { x: b6.x, y: b6.y, w: b6.w, h: b6.h };
      }).filter(function (b6) { return b6.w > 0 && b6.h > 0; });
      if (pmeta) {
        words = words.filter(function (b6) { return b6.x >= pmeta.x0 - 1 && b6.x < pmeta.x1 + 1; });
      }
      // group words that sit on the same printed row
      var rows = [];
      words.slice().sort(function (p, q) { return (p.y - q.y) || (p.x - q.x); }).forEach(function (b6) {
        var cy = b6.y + b6.h / 2;
        var row = null;
        for (var i = 0; i < rows.length; i++) {
          if (Math.abs(rows[i].cy - cy) < b6.h * 0.6) { row = rows[i]; break; }
        }
        if (!row) { row = { cy: cy, x0: b6.x, x1: b6.x + b6.w, y0: b6.y, y1: b6.y + b6.h, segs: [[b6.x, b6.x + b6.w]] }; rows.push(row); }
        else {
          row.x0 = Math.min(row.x0, b6.x);
          row.x1 = Math.max(row.x1, b6.x + b6.w);
          row.y0 = Math.min(row.y0, b6.y);
          row.y1 = Math.max(row.y1, b6.y + b6.h);
          row.segs.push([b6.x, b6.x + b6.w]);
        }
      });
      // role check from the data: a heading row or a table-cell row is not a question line
      var ttl2 = String(s.title || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
      var pageLines = ((window.HOT || {})[pk] || []);
      function textOf(r) {
        var out = [];
        pageLines.forEach(function (l) {
          var cy = l.y + (l.h || 2) / 2;
          if (cy >= r.y0 - 0.3 && cy <= r.y1 + 0.3 && l.x + l.w > r.x0 - 1 && l.x < r.x1 + 1) out.push(l.t || '');
        });
        return out.join(' ').replace(/\s+/g, ' ').trim();
      }
      // a printed row can hold two separate columns: never bridge a wide gap
      var boxes = [];
      rows.forEach(function (r) {
        var segs = r.segs.slice().sort(function (p, q) { return p[0] - q[0]; });
        var cur = null;
        segs.forEach(function (sg) {
          if (cur && (sg[0] - cur[1]) < 6) { cur[1] = Math.max(cur[1], sg[1]); }
          else { cur = [sg[0], sg[1]]; boxes.push({ x0: sg[0], x1: sg[1], y0: r.y0, y1: r.y1, cy: r.cy }); }
        });
      });
      return boxes.map(function (r) {
        return { x: r.x0, y: r.y0, w: r.x1 - r.x0, h: r.y1 - r.y0, t: textOf(r) };
      }).filter(function (r) {
        var tl = String(r.t || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
        if (!tl) return true;                       // no OCR text for this row: keep the book's own box
        if (ttl2 && (tl === ttl2 || tl.indexOf(ttl2) === 0 || tl.indexOf(ttl2) > -1)) return false;  // topic heading
        if (/^(chapter|sheet|dr\.|module|zatoona|overview)\b/.test(tl)) return false;
        return true;
      });
    })();
    var qhot = (window.QHOT || {})[s.id] || null;
    var markSrc = qhot ? qhot.map(function (b6) { return { b: b6, s: s }; })
      : (hotLines.length ? hotLines.map(function (l) { return { b: l, s: s }; }) : allHot);
    var hs = markSrc.map(function (o2, i) {
      var b = o2.b, m = pmeta;
      var left = m ? ((b.x - m.x0) / (m.x1 - m.x0) * 100) : b.x;
      var top = m ? ((b.y - m.y0) / (m.y1 - m.y0) * 100) : b.y;
      var wid = m ? (b.w / (m.x1 - m.x0) * 100) : b.w;
      var hei = m ? (b.h / (m.y1 - m.y0) * 100) : b.h;
      return '<button class="hot" style="left:' + left + '%;top:' + top + '%;width:' + wid + '%;height:' + hei + '%" data-hot="' + i + '" aria-label="سؤال"></button>';
    }).join('');
    // hide mode: one block covering the whole topic, heading band left readable
    var showMasks = !!S.maskAll;
    var masks = '';
    if (showMasks && (s.hotspots || []).length) {
      var hs2 = s.hotspots.slice().sort(function (p, q) { return p.y - q.y; });
      var headH = hs2[0].h || 3;
      var x0b = Math.min.apply(null, hs2.map(function (b5) { return b5.x; }));
      var x1b = Math.max.apply(null, hs2.map(function (b5) { return b5.x + b5.w; }));
      var y0b = Math.min.apply(null, hs2.map(function (b5) { return b5.y; })) + headH + 0.4;
      var y1b = Math.max.apply(null, hs2.map(function (b5) { return b5.y + b5.h; }));
      var m = pmeta;
      var left = m ? ((x0b - m.x0) / (m.x1 - m.x0) * 100) : x0b;
      var top = m ? ((y0b - m.y0) / (m.y1 - m.y0) * 100) : y0b;
      var wid = m ? ((x1b - x0b) / (m.x1 - m.x0) * 100) : (x1b - x0b);
      var hei = m ? ((y1b - y0b) / (m.y1 - m.y0) * 100) : (y1b - y0b);
      masks = '<button class="mask blk" style="left:' + left + '%;top:' + top + '%;width:' + wid + '%;height:' + hei + '%" data-mask="0" aria-label="اخفاء الموضوع"></button>';
    }
    html += '<div class="pdfbox" id="pdfbox"><canvas id="pdfcanvas"></canvas><div class="pdftext" id="pdftext"></div>' +
      '<div class="pdfov" id="pdfov">' + masks + hs + '</div><div class="pdfload" id="pdfload">بيحمّل الصفحة…</div></div>';
    var wl = wrongList(b.id + '|' + c.id);
    var wcount = Object.keys(wl).length;
    if (wcount) {
      html += '<button class="revbtn" id="btnReview">🔁 مراجعة الأخطاء (' + wcount + ' سؤال محتاج مراجعة)</button>';
    }
    html += '<button class="maskbtn' + (S.maskAll ? ' on' : '') + '" id="btnMask">' + (S.maskAll ? '👁 أظهر الكلام' : '🙈 اخفِ الكلام') + '</button>';
    html += '<div class="zoombar">' +
      '<button class="zbtn" data-zoom="out" aria-label="تصغير">−</button>' +
      '<button class="zbtn" data-zoom="in" aria-label="تكبير">+</button>' +
      '<button class="zbtn" data-zoom="fit" aria-label="ملء العرض">⤢</button>' +
      '</div>';
    html += '<div class="parts">' + [1, 2, 3].map(function (n) {
      return '<button class="part' + (panel === n ? ' on' : '') + '" data-panel="' + n + '">الجزء ' + n + '</button>';
    }).join('') + '</div>';
    html += '</div>';
    var nhot = (allHot || []).length;
    if (nhot) html += '<div class="hothint">🟡 السطور الملوّلة فيها أسئلة — دوس على أي سطر ملوّن (' + nhot + ' على الصفحة دي)</div>';
    html += '<div class="pagebar"><span>صفحة ' + (s.page || '—') + '</span>' +
      '<span class="meta">' + (S.sec + 1) + ' / ' + pageSecs.length + ' جزئية في الصفحة</span></div>';
    html += '<div class="secchips">' + pageSecs.map(function (x, i) {
      var sidc = x.id || secKey(b.id, c.id, i);
      return '<button class="secchip' + (i === S.sec ? ' on' : '') + (S.done[sidc] ? ' done' : '') + '" data-sec="' + i + '">' +
        esc((x.title || ('جزئية ' + (i + 1))).slice(0, 42)) + '</button>';
    }).join('') + '</div>';
    html += '<button class="btn primary openbox" id="openBox">🛠 أدوات الجزئية — «' +
      esc((s.title || '').slice(0, 38)) + '»</button>';
    html += '<div class="credits">' +
      '<img src="icons/hesham.jpg" alt="Dr. Hesham Esmat">' +
      '<div><b>Dr. Hesham Esmat · Zatoona — Module 311</b>' +
      '<span>المحتوى منقول من كتاب د. هشام عصمت، والحقوق محفوظة له. الموقع أداة مذاكرة شخصية وليس بديلًا عن الكتاب.</span></div>' +
      '</div>';
    html += '</div>';
    $('#paneContent').innerHTML = html;
    $$('#paneContent [data-hot]').forEach(function (el) {
      var sx = 0, sy = 0, moved = false;
      el.addEventListener('pointerdown', function (e) {
        sx = e.clientX; sy = e.clientY; moved = false;
        el.classList.add('tap'); setTimeout(function () { el.classList.remove('tap'); }, 220);
      }, { passive: true });
      el.addEventListener('pointermove', function (e) {
        if (Math.abs(e.clientX - sx) > 9 || Math.abs(e.clientY - sy) > 9) moved = true;
      }, { passive: true });
      el.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (moved) { moved = false; return; }
        var o3 = (allHot || [])[+el.dataset.hot];
        if (o3 && o3.s) showHot(o3.s, b.id + '|' + c.id);
      });
    });
    $$('#paneContent [data-mask]').forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        el.classList.add('rev');
      });
    });
    $$('#paneContent [data-panel]').forEach(function (el) {
      el.addEventListener('click', function () {
        S.panel = +el.dataset.panel; save(); renderSection();
      });
    });
    var br = $('#btnReview');
    if (br) br.addEventListener('click', function () {
      var wl2 = wrongList(b.id + '|' + c.id);
      var ids = Object.keys(wl2);
      if (!ids.length) return;
      var target = null;
      pageSecs.forEach(function (x) { if (x.id === ids[0]) target = x; });
      if (target) showHot(target, b.id + '|' + c.id);
    });
    var bm = $('#btnMask');
    if (bm) bm.addEventListener('click', function () {
      S.maskAll = !S.maskAll; save(); renderSection();
    });
    mountPdf(s);
    $$('#paneContent [data-sec]').forEach(function (el) {
      el.addEventListener('click', function () {
        S.sec = +el.dataset.sec; save(); renderSection(); openSheet();
      });
    });
    var ob = $('#openBox');
    if (ob) ob.addEventListener('click', openSheet);
    var zl = (S.zoom && S.zoom > 0) ? S.zoom : 1;
    function applyZoom() {
      var img = $('#pimgbox'), pb = $('#pdfbox'), wrap = $('#pagewrap');
      var target = img || pb;
      if (!target) return;
      target.style.width = (zl * 100) + '%';
      if (wrap) wrap.style.overflow = zl > 1.02 ? 'auto' : 'auto';
      var lbl = $('#zoomlbl'); if (lbl) lbl.textContent = Math.round(zl * 100) + '%';
    }
    $$('#paneContent [data-zoom]').forEach(function (el) {
      el.addEventListener('click', function () {
        var mode = el.dataset.zoom;
        if (mode === 'in') zl = Math.min(4, zl + 0.35);
        else if (mode === 'out') zl = Math.max(1, zl - 0.35);
        else zl = 1;
        S.zoom = zl; save(); applyZoom();
      });
    });
    applyZoom();

    /* pinch to zoom + one-finger pan inside the fixed PDF frame */
    (function () {
      var wrap = $('#pagewrap');
      if (!wrap || wrap.dataset.pz) return;
      wrap.dataset.pz = '1';
      var st = null;
      function dist(t) {
        var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
        return Math.sqrt(dx * dx + dy * dy) || 1;
      }
      wrap.addEventListener('touchstart', function (e) {
        if (e.touches.length === 2) {
          st = { d: dist(e.touches), z: zl, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 };
        }
      }, { passive: true });
      wrap.addEventListener('touchmove', function (e) {
        if (!st || e.touches.length !== 2) return;
        e.preventDefault();
        var k = dist(e.touches) / st.d;
        zl = Math.max(1, Math.min(4, st.z * k));
        var img = $('#pimgbox'), pb = $('#pdfbox'), target = img || pb;
        if (target) target.style.width = (zl * 100) + '%';
        var lbl = $('#zoomlbl'); if (lbl) lbl.textContent = Math.round(zl * 100) + '%';
      }, { passive: false });
      wrap.addEventListener('touchend', function () {
        if (!st) return;
        st = null; S.zoom = zl; save();
      }, { passive: true });
    })();

    /* box pane */
    var box = renderBox(b, c, s, key);
    $('#sheetBody').innerHTML = box;
    $('#sheetTitle').textContent = s.title || 'الصندوق';
    $('#sheetTitle').setAttribute('dir','auto');
    wireBox($('#sheetBody'), b, c, s, key);
    renderProgress();
  }

  /* ---------------- PDF.js reader ---------------- */
  var pdfReady = null;
  function ensurePdf() {
    if (pdfReady) return pdfReady;
    pdfReady = new Promise(function (res, rej) {
      if (window.pdfjsLib) { res(window.pdfjsLib); return; }
      var sc = document.createElement('script');
      sc.src = 'vendor/pdf.min.js';
      sc.onload = function () {
        try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; } catch (e) {}
        res(window.pdfjsLib);
      };
      sc.onerror = function () { rej(new Error('pdfjs')); };
      document.head.appendChild(sc);
    });
    return pdfReady;
  }

  function mountPdf(s) {
    var m = (s.pageImg || '').match(/pages\/(\w+)\/p(\d+)\.webp/);
    if (!m) return;
    var tag = m[1], pno = +m[2], panel = S.panel || 1;
    var url = 'pdf/' + tag + '-p' + pno + '-' + panel + '.pdf';
    var box = $('#pdfbox'), cv = $('#pdfcanvas'), ld = $('#pdfload');
    if (!box || !cv) return;
    if (ld) ld.classList.add('on');
    var cw = box.clientWidth || 340;
    var libRef = null;
    ensurePdf().then(function (lib) {
      libRef = lib;
      return lib.getDocument({ url: url, disableRange: true, disableStream: true }).promise;
    }).then(function (doc) {
      return doc.getPage(1);
    }).then(function (page) {
      var vp1 = page.getViewport({ scale: 1 });
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var scale = (cw / vp1.width) * dpr;
      var vp = page.getViewport({ scale: scale });
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      cv.style.width = '100%'; cv.style.height = 'auto';
      var ctx = cv.getContext('2d');
      ctx.save(); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.restore();
      return page.render({ canvasContext: ctx, viewport: vp, background: '#ffffff' }).promise.then(function () {
        var tl = $('#pdftext');
        if (!tl || !libRef || !libRef.renderTextLayer) return;
        tl.innerHTML = '';
        var vpc = page.getViewport({ scale: cw / vp1.width });
        return page.getTextContent().then(function (tc) {
          try {
            libRef.renderTextLayer({ textContent: tc, container: tl, viewport: vpc, textDivs: [] });
          } catch (e) {}
        });
      });
    }).then(function () {
      if (ld) ld.classList.remove('on');
      var ov = $('#pdfov'); if (ov) ov.style.display = '';
    }).catch(function (err) {
      // never leave highlights floating over a page that did not render
      var ov = $('#pdfov'); if (ov) ov.style.display = 'none';
      if (ld) {
        ld.classList.add('on');
        ld.innerHTML = '<div style="text-align:center;padding:14px">' +
          '<div style="margin-bottom:10px">تعذّر تحميل الصفحة</div>' +
          '<button class="btn primary" id="pdfRetry">إعادة المحاولة</button></div>';
        ld.dataset.err = String(err && err.message || err);
        var rb = $('#pdfRetry');
        if (rb) rb.addEventListener('click', function () {
          ld.classList.remove('on');
          ld.textContent = 'بيحمّل الصفحة…';
          var ov2 = $('#pdfov'); if (ov2) ov2.style.display = '';
          mountPdf(s);
        });
      }
    });
  }

  function renderBlocks(s) {
    var out = '';
    (s.blocks || []).forEach(function (bl) {
      var txt = esc(bl.x || '');
      if (bl.hl && bl.hl.length) {
        bl.hl.forEach(function (w) {
          if (!w) return;
          var re = new RegExp('(' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
          txt = txt.replace(re, '<mark>$1</mark>');
        });
      }
      if (bl.t === 'h') out += '<h4>' + esc(bl.x || '') + '</h4>';
      else if (bl.t === 'li') out += '<li>' + txt + '</li>';
      else out += '<p>' + txt + '</p>';
    });
    if (s.text && !(s.blocks || []).length) out = '<p>' + esc(s.text) + '</p>';
    return out;
  }

  function renderBox(b, c, s, key) {
    var done = !!S.done[key];
    var picked = S.quiz[key];
    var sid = s.id || key;
    var hidden = !!(S.hide && S.hide[sid]);
    var h = '<h3>صندوق المذاكرة</h3>';
    var mnVal = (S.mn && S.mn[sid] != null) ? S.mn[sid] : (s.mn || '');
    h += '<div class="mnbox"><label>البصمجة / الكلمة المفتاحية</label>' +
      '<input class="search mninput" data-mn="' + esc(sid) + '" value="' + esc(mnVal) + '" placeholder="اكتب بصمجتك هنا…">' +
      (s.mn ? '<span class="mnhint">مقترحة من عندنا — عدّلها زي ما تحب</span>' : '') + '</div>';

    if (s.points && s.points.length) {
      h += '<ul class="points">' + s.points.map(function (p) { return '<li dir="auto">' + esc(p) + '</li>'; }).join('') + '</ul>';
    }
    h += '<div class="hidebar">' +
      '<button class="btn ghost" data-act="hide">' + (hidden ? '👁 أظهر الكلام' : '🙈 اخفِ الكلام') + '</button>' +
      (hidden ? '<button class="btn ghost" data-act="say">🎤 سمّعني وقارن</button>' : '') + '</div>';
    h += '<button class="btn ' + (done ? 'ghost' : 'primary') + ' donebtn" data-act="done">' +
      (done ? '✓ خلصتها — عيد السؤال' : 'أنهيت هذه الجزئية') + '</button>';

    if (done) {
      if (s.q) {
        h += '<div class="quiz"><div class="qtext" dir="auto">' + esc(s.q) + '</div>';
        h += '<div class="model"><h4>الإجابة النموذجية (نص الكتاب)</h4><div class="ans">' + esc(s.ans || '') + '</div></div>';
        h += '</div>';
      }
      if (s.mcq) {
        h += '<div class="quiz"><div class="qtext">' + esc(s.mcq.q) + '</div><div class="opts">' +
          (s.mcq.opts || []).map(function (o, i) {
            var cls = 'opt';
            if (picked != null) {
              if (i === s.mcq.ans) cls += ' right';
              else if (i === picked) cls += ' wrong';
            }
            return '<button class="' + cls + '" data-act="opt" data-i="' + i + '">' +
              '<span class="k">' + 'ABCD'[i] + '</span><span>' + esc(o) + '</span></button>';
          }).join('') + '</div>';
        if (picked != null) {
          var ok = picked === s.mcq.ans;
          h += '<div class="why"><b>' + (ok ? 'صح ✓' : 'غلط ✕ — الصح: ' + 'ABCD'[s.mcq.ans]) + '</b>' +
            (s.mcq.why ? '<br>' + esc(s.mcq.why) : '') + '</div>';
        }
        h += '</div>';
      }
      if (s.written && !s.q) {
        h += '<div class="model"><h4>الإجابة النموذجية (ريتن)</h4><div class="ans">' + esc(s.written) + '</div></div>';
      }
      h += '<div class="audiobar">' +
        '<button class="btn ghost" data-act="audio">🔊 اختبار صوتي</button>' +
        '<button class="btn ghost" data-act="next">الجزئية اللي بعدها ›</button>' +
        '</div><div class="transcript" data-tr hidden></div>';
    }
    return h;
  }

  function wireBox(root, b, c, s, key) {
    if (!root) return;
    var doneBtn = $('[data-act=done]', root);
    if (doneBtn) doneBtn.addEventListener('click', function () {
      if (S.done[key]) { delete S.done[key]; delete S.quiz[key]; }
      else { S.done[key] = 1; if (window.innerWidth < 860) openSheet(); }
      save(); renderSection();
    });
    $$('[data-act=opt]', root).forEach(function (el) {
      el.addEventListener('click', function () {
        if (S.quiz[key] != null) return;
        S.quiz[key] = +el.dataset.i; save(); renderSection();
      });
    });
    var hb = $('[data-act=hide]', root);
    if (hb) hb.addEventListener('click', function () {
      if (!S.hide) S.hide = {};
      if (S.hide[sid]) delete S.hide[sid]; else S.hide[sid] = 1;
      save(); renderSection();
    });
    var sayb = $('[data-act=say]', root);
    if (sayb) sayb.addEventListener('click', function () { speakCompare(root, s); });
    $$('[data-mn]', root).forEach(function (inp) {
      inp.addEventListener('input', function () {
        if (!S.mn) S.mn = {};
        S.mn[inp.dataset.mn] = inp.value; save();
      });
    });
    var nxt = $('[data-act=next]', root);
    if (nxt) nxt.addEventListener('click', function () { step(1); });
    var aud = $('[data-act=audio]', root);
    if (aud) aud.addEventListener('click', function () { audioQuiz(root, s, key); });
  }

  function step(d) {
    var c = currentChap();
    if (!c) return;
    var n = sections(c).length;
    S.sec = Math.min(n - 1, Math.max(0, S.sec + d));
    save(); renderSection(); setHash();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }


  /* ---------------- karaoke alignment ---------------- */
  var WID = 0;
  function words(text) {
    return String(text).split(/(\s+)/).map(function (piece) {
      if (!piece.trim()) return esc(piece);
      return '<span class="w" data-w="' + (WID++) + '">' + esc(piece) + '</span>';
    }).join('');
  }
  function norm(w) {
    return String(w || '').toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, '')
      .replace(/^(the|a|an)$/, '');
  }
  function stem(w) {
    return w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '').replace(/(ing|ed)$/, '');
  }
  function near(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    if (stem(a) === stem(b)) return true;
    if (a.length > 3 && b.length > 3 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return true;
    // cheap edit distance for short words
    if (Math.abs(a.length - b.length) > 2) return false;
    var d = [];
    for (var i = 0; i <= a.length; i++) { d[i] = [i]; }
    for (var j = 0; j <= b.length; j++) { d[0][j] = j; }
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return d[a.length][b.length] <= Math.max(1, Math.floor(b.length / 5));
  }
  function align(said, tokens, ptr) {
    var spoken = said.split(/\s+/).map(norm).filter(Boolean);
    var i = ptr;
    for (var k = 0; k < spoken.length; k++) {
      var hit = -1;
      for (var j = i; j < Math.min(tokens.length, i + 4); j++) {
        if (near(spoken[k], tokens[j])) { hit = j; break; }
      }
      if (hit >= 0) { i = hit + 1; }
    }
    return i;
  }

  /* ---------------- hotspot popup ---------------- */
  function hotPop() {
    var o = $('#hotPop');
    if (!o) {
      o = document.createElement('div');
      o.className = 'hotpop';
      o.id = 'hotPop';
      document.body.appendChild(o);
      o.addEventListener('click', function (e) { if (e.target === o) o.hidden = true; });
    }
    return o;
  }

  function wrongKey(b, c) { return (b && b.id) + '|' + (c && c.id); }
  function wrongList(bk) {
    S.wrong = S.wrong || {};
    return S.wrong[bk] || {};
  }
  function markWrong(bk, sid) {
    S.wrong = S.wrong || {};
    S.wrong[bk] = S.wrong[bk] || {};
    S.wrong[bk][sid] = (S.wrong[bk][sid] || 0) + 1;
    save();
  }
  function markRight(bk, sid) {
    if (S.wrong && S.wrong[bk] && S.wrong[bk][sid] != null) { delete S.wrong[bk][sid]; save(); }
  }

  function showHot(s, bk) {
    var o = hotPop();
    var opts = (s.opts && s.opts.length === 4) ? s.opts : null;
    var oi = (typeof s.oi === 'number') ? s.oi : -1;
    var qtext = s.qEn || s.q || s.title || '';
    var cov = (s.hotspots && s.hotspots.length) || 1;
    var h = '<div class="hotcard">' +
      (cov > 1 ? '<div class="hotcov">السؤال ده بيغطي ' + cov + ' سطور معلّمة في الجزئية دي</div>' : '') +
      '<div class="hotq" dir="ltr">' + esc(qtext) + '</div>';
    if (opts && oi >= 0) {
      h += '<div class="opts">' + opts.map(function (t, i) {
        return '<button class="opt" data-opt="' + i + '"><b>' + 'ABCD'[i] + '</b><span>' + esc(t) + '</span></button>';
      }).join('') + '</div>';
    } else {
      h += '<button class="btn primary reveal" id="revealAns">أظهر الإجابة</button>';
    }
    h += '<div class="ansblock" id="ansBlock" hidden>' +
      '<div class="model"><h4>الإجابة (نص الكتاب)</h4><div class="ans" dir="ltr">' + esc(s.ans || '') + '</div></div>' +
      '<div class="selfcheck"><span>عرفت؟</span>' +
      '<button class="btn ghost" id="ckRight">✓ عرفتها</button>' +
      '<button class="btn ghost" id="ckWrong">✗ غلطت</button></div>' +
      '</div>';
    h += '<button class="btn ghost hotclose">اقفل</button></div>';
    o.innerHTML = h;
    o.hidden = false;
    var sid = s.id || '';
    var key = bk || '';
    var revealed = function () {
      var ab = $('#ansBlock', o); if (ab) ab.hidden = false;
      var ob = $('#revealAns', o); if (ob) ob.style.display = 'none';
    };
    var optsEls = $$('.opt', o);
    optsEls.forEach(function (el) {
      el.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        if (o.dataset.done === '1') return;
        o.dataset.done = '1';
        var pick = +el.dataset.opt;
        optsEls.forEach(function (x, i) {
          x.classList.add('locked');
          if (i === oi) x.classList.add('right');
          else if (i === pick) x.classList.add('wrong');
        });
        if (pick === oi) markRight(key, sid); else markWrong(key, sid);
        revealed();
        if (key) renderProgress();
      });
    });
    var rv = $('#revealAns', o);
    if (rv) rv.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); revealed(); });
    var cr = $('#ckRight', o), cw = $('#ckWrong', o);
    if (cr) cr.addEventListener('click', function (e) { e.stopPropagation(); markRight(key, sid); cr.textContent = '✓ مسجّل'; });
    if (cw) cw.addEventListener('click', function (e) { e.stopPropagation(); markWrong(key, sid); cw.textContent = '✗ هترجعلك'; });
    $('.hotclose', o).addEventListener('click', function () { o.hidden = true; o.dataset.done = ''; });
  }

  /* ---------------- say it and compare ---------------- */
  function speakCompare(root, s) {
    var kara = $('#kara') || root;
    var spans = Array.prototype.slice.call(kara.querySelectorAll('.w'));
    var tokens = spans.map(function (el) { return norm(el.textContent); });
    var total = tokens.filter(Boolean).length;
    var isArabic = /[\u0600-\u06FF]/.test((s.src || []).join(' ') || s.ar || '');

    var meter = $('#karaMeter');
    if (!meter) {
      meter = document.createElement('div');
      meter.id = 'karaMeter';
      meter.className = 'karameter';
      kara.parentNode.insertBefore(meter, kara);
    }
    meter.hidden = false;
    meter.innerHTML = '<span>التغطية: 0%</span><span class="karabar"><i></i></span>';

    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { meter.innerHTML = '<span>المتصفح مش بيدعم الميكروفون — قارن بعينك.</span>'; return; }

    var said = '';
    var ptr = 0;
    function paint() {
      spans.forEach(function (el, i) { el.className = 'w' + (i < ptr ? ' on' : (i === ptr ? ' next' : '')); });
      var pct = total ? Math.round(ptr / total * 100) : 0;
      var bar = meter.querySelector('.karabar i');
      if (bar) bar.style.width = pct + '%';
      meter.firstChild.textContent = 'التغطية: ' + pct + '%';
    }
    paint();

    try {
      rec = new SR();
      rec.lang = isArabic ? 'ar-EG' : 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = function (ev) {
        var interim = '';
        for (var i = ev.resultIndex; i < ev.results.length; i++) {
          var r = ev.results[i];
          if (r.isFinal) said += r[0].transcript + ' ';
          else interim += r[0].transcript;
        }
        ptr = align(said + ' ' + interim, tokens, 0);
        paint();
      };
      rec.onerror = function (ev) {
        meter.firstChild.textContent = 'الميكروفون: ' + ev.error;
      };
      rec.onend = function () { recOn = false; };
      rec.start(); recOn = true;
    } catch (e) {
      meter.firstChild.textContent = 'مش قادر أفتح الميكروفون: ' + e.message;
      return;
    }

    var box = $('[data-tr]', $('#paneBox') || root);
    if (!box) {
      box = document.createElement('div');
      box.className = 'transcript';
      box.setAttribute('data-tr', '');
      ($('#paneBox') || root).appendChild(box);
    }
    box.hidden = false;
    box.innerHTML = '<b>بيسمعك… اتكلم</b><div data-live></div>' +
      '<div class="audiobar"><button class="btn primary" data-stop>خلصت ⏹</button></div><div data-cmp></div>';
    var live = $('[data-live]', box);
    var iv = setInterval(function () { if (live) live.textContent = said.trim() || '…'; }, 400);
    $('[data-stop]', box).addEventListener('click', function () {
      clearInterval(iv);
      if (rec && recOn) { try { rec.stop(); } catch (e) {} }
      var missing = [];
      spans.forEach(function (el, i) { if (i >= ptr && tokens[i]) missing.push(el.textContent); });
      $('[data-cmp]', box).innerHTML =
        '<div class="score">غطّيت ' + Math.round(ptr / (total || 1) * 100) + '% من نص الجزئية</div>' +
        (missing.length ? '<div class="transcript"><b>ناقص:</b><br>' + esc(missing.slice(0, 20).join(' · ')) + '</div>' : '<div class="score">كمّل كله ✓</div>');
    });
  }

  /* ---------------- audio quiz ---------------- */
  var rec = null, recOn = false;

  function pickVoice() {
    if (!('speechSynthesis' in window)) return null;
    var vs = speechSynthesis.getVoices() || [];
    return vs.filter(function (v) { return /^en[-_](US|GB|AU)/i.test(v.lang); })[0] ||
           vs.filter(function (v) { return /^en/i.test(v.lang); })[0] || null;
  }
  function speak(text, onend) {
    if (!('speechSynthesis' in window)) return false;
    speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    var v = pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = 0.94; u.pitch = 1;
    if (onend) u.onend = onend;
    speechSynthesis.speak(u);
    return true;
  }
  function stopSpeak() { try { speechSynthesis.cancel(); } catch (e) {} }

  function normWords(t) {
    return String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(function (w) {
      return w.length > 3;
    });
  }
  function overlap(a, b) {
    var A = normWords(a), B = normWords(b);
    if (!A.length || !B.length) return 0;
    var set = {}; B.forEach(function (w) { set[w] = 1; });
    var hit = 0, used = {};
    A.forEach(function (w) { if (set[w] && !used[w]) { hit++; used[w] = 1; } });
    return Math.round(hit / B.length * 100);
  }

  function audioQuiz(root, s, key) {
    var tr = $('[data-tr]', root);
    if (!tr) return;
    tr.hidden = false;
    var model = (s.ans || s.written || (s.mcq && s.mcq.opts && s.mcq.opts[s.mcq.ans]) || '');
    var qtext = s.q ? s.q : (s.mcq ? (s.mcq.q + '. ' + (s.mcq.opts || []).map(function (o, i) {
      return 'ABCD'[i] + ': ' + o;
    }).join('. ')) : (s.title || ''));

    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      tr.innerHTML = '<b>المتصفح ده مش بيدعم الميكروفون.</b> هقرا السؤال بصوت، واكتب إجابتك هنا للمقارنة:' +
        '<textarea class="search" style="margin-top:8px;min-height:80px" data-typed placeholder="اكتب إجابتك…"></textarea>' +
        '<div class="audiobar"><button class="btn ghost" data-act="cmp">قارن</button></div>' +
        '<div data-cmp></div>';
      speak(qtext);
      $('[data-act=cmp]', tr).addEventListener('click', function () {
        var mine = $('[data-typed]', tr).value;
        showCompare($('[data-cmp]', tr), mine, model);
      });
      return;
    }

    tr.innerHTML = '<b>بيقرا السؤال…</b><div data-live style="margin-top:6px;color:var(--ink)"></div>' +
      '<div class="audiobar"><button class="btn primary" data-act="stop">خلصت كلامي ⏹</button>' +
      '<button class="btn ghost" data-act="again">🔊 عيد السؤال</button></div><div data-cmp></div>';

    var live = $('[data-live]', tr);
    var finalTxt = '';

    function begin() {
      try {
        rec = new SR();
        rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true;
        rec.onresult = function (ev) {
          var interim = '';
          for (var i = ev.resultIndex; i < ev.results.length; i++) {
            var r = ev.results[i];
            if (r.isFinal) finalTxt += r[0].transcript + ' ';
            else interim += r[0].transcript;
          }
          live.textContent = (finalTxt + interim).trim() || '…';
        };
        rec.onerror = function (ev) {
          live.textContent = (finalTxt || '') + ' [' + ev.error + ']';
        };
        rec.onend = function () { recOn = false; };
        rec.start(); recOn = true;
      } catch (e) {
        live.textContent = 'مش قادر أفتح الميكروفون: ' + e.message;
      }
    }

    speak(qtext, begin);

    $('[data-act=stop]', tr).addEventListener('click', function () {
      stopSpeak();
      if (rec && recOn) { try { rec.stop(); } catch (e) {} }
      var mine = (finalTxt || live.textContent || '').trim();
      showCompare($('[data-cmp]', tr), mine, model);
    });
    $('[data-act=again]', tr).addEventListener('click', function () {
      finalTxt = ''; live.textContent = ''; $('[data-cmp]', tr).innerHTML = '';
      speak(qtext);
    });
  }

  function showCompare(box, mine, model) {
    if (!box) return;
    var pct = overlap(mine, model);
    box.innerHTML =
      '<div class="transcript"><b>اللي قلته:</b><br>' + (esc(mine) || '—') + '</div>' +
      '<div class="model"><h4>الإجابة النموذجية</h4><div class="ans">' + esc(model) + '</div></div>' +
      '<div class="score">التطابق التقريبي: ' + pct + '%</div>';
  }

  /* ---------------- practical ---------------- */
  function pracCards() {
    var p = DATA.practical || {};
    return (p.cards || []).filter(function (c) { return c && c.front; });
  }
  function pracCats() {
    var p = DATA.practical || {};
    if (p.categories && p.categories.length) return p.categories;
    var seen = {}, out = [];
    pracCards().forEach(function (c) { if (c.cat && !seen[c.cat]) { seen[c.cat] = 1; out.push(c.cat); } });
    return out;
  }

  function renderPractical() {
    var cats = pracCats();
    var chips = $('#pracCats');
    chips.innerHTML = ['all'].concat(cats).map(function (c) {
      return '<button class="chip' + (S.cat === c ? ' on' : '') + '" data-cat="' + esc(c) + '">' +
        (c === 'all' ? 'الكل' : esc(c)) + '</button>';
    }).join('');
    $$('.chip', chips).forEach(function (el) {
      el.addEventListener('click', function () { S.cat = el.dataset.cat; save(); renderPractical(); });
    });

    var cards = pracCards().filter(function (c) { return S.cat === 'all' || c.cat === S.cat; });
    var grid = $('#pracGrid');
    if (!cards.length) {
      grid.innerHTML = '<div class="empty"><b>العملي لسه ما وصلش</b>' +
        'ابعت كتاب العملي (العينات · الصبغات · الـ Media · الأدوات) وهو هنا: بطاقة لكل عنصر، والإجابة مغطّاة لحد ما تدوس.</div>';
      return;
    }
    grid.innerHTML = cards.map(function (c) {
      var open = !!S.open[c.id], known = !!S.known[c.id];
      return '<div class="pcard' + (open ? ' open' : '') + '" data-card="' + esc(c.id) + '">' +
        '<button class="know' + (known ? ' on' : '') + '" data-know="' + esc(c.id) + '" aria-label="أعرفها">✓</button>' +
        '<div class="cat">' + esc(c.cat || '') + '</div>' +
        '<div class="front">' + esc(c.front) + '</div>' +
        '<div class="back">' + esc(c.back || '') + '</div>' +
        '<div class="hint">' + (open ? 'دوس تغطي' : 'دوس تكشف') + '</div></div>';
    }).join('');

    $$('.pcard', grid).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        if (ev.target.closest('[data-know]')) return;
        var id = el.dataset.card;
        if (S.open[id]) delete S.open[id]; else S.open[id] = 1;
        save(); el.classList.toggle('open');
        $('.hint', el).textContent = el.classList.contains('open') ? 'دوس تغطي' : 'دوس تكشف';
      });
    });
    $$('[data-know]', grid).forEach(function (el) {
      el.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var id = el.dataset.know;
        if (S.known[id]) delete S.known[id]; else S.known[id] = 1;
        save(); el.classList.toggle('on');
      });
    });
  }

  /* ---------------- high yield ---------------- */
  function renderHY() {
    var groups = [];
    books().forEach(function (b) {
      var items = [];
      chapters(b).forEach(function (c) {
        sections(c).forEach(function (s, i) {
          if (!s.hy) return;
          var body = (s.points && s.points.length) ? s.points.join(' · ') : (s.written || '');
          items.push({ text: s.title || ('جزئية ' + (i + 1)), body: body, book: b.id, chap: c.id, sec: i });
        });
      });
      if (items.length) groups.push({ title: b.title || b.id, items: items });
    });
    var pc = pracCards().filter(function (c) { return c.hy; });
    if (pc.length) groups.push({
      title: 'العملي',
      items: pc.map(function (c) { return { text: c.front, body: c.back || '', prac: c.id }; })
    });

    var body = $('#hyBody');
    if (!groups.length) {
      body.innerHTML = '<div class="empty"><b>مفيش نقاط عالية العائد بعد</b>' +
        'هتتجمع تلقائيًا من الجزئيات المعلّمة ⚡ في الملفات.</div>';
      return;
    }
    body.innerHTML = groups.map(function (g) {
      return '<div class="hygroup"><h3>' + esc(g.title) + '</h3>' + g.items.map(function (it) {
        return '<button class="hyitem" data-jump="' + esc(JSON.stringify([it.book, it.chap, it.sec])) + '">' +
          '<b>' + esc(it.text) + '</b>' + (it.body ? '<span class="from">' + esc(it.body) + '</span>' : '') +
          '</button>';
      }).join('') + '</div>';
    }).join('');
    $$('[data-jump]', body).forEach(function (el) {
      el.addEventListener('click', function () {
        var j = JSON.parse(el.dataset.jump);
        if (j[0]) {
          S.book = j[0]; S.chap = j[1]; S.sec = j[2]; save();
          switchTab('written'); renderBooks(); $('#chapterList').hidden = true;
          $('#chapterView').hidden = false; renderSection();
        }
        $('#hyOverlay').hidden = true;
      });
    });
  }

  /* ---------------- sheet ---------------- */
  function openSheet() { $('#sheetWrap').hidden = false; }
  function closeSheet() { $('#sheetWrap').hidden = true; }

  /* ---------------- wiring ---------------- */
  function boot() {
    applyTheme();
    $$('.tab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.dataset.tab); });
    });
    $('#btnTheme').addEventListener('click', function () {
      S.theme = S.theme === 'dark' ? 'light' : 'dark'; save(); applyTheme();
    });
    $('#btnHY').addEventListener('click', function () { renderHY(); $('#hyOverlay').hidden = false; });
    $('#hyClose').addEventListener('click', function () { $('#hyOverlay').hidden = true; });
    $('#hyPrint').addEventListener('click', function () { window.print(); });
    $('#btnReset').addEventListener('click', function () {
      if (!confirm('تصفير كل التقدم (الجزئيات اللي خلصتها + العملي)؟')) return;
      S.done = {}; S.quiz = {}; S.known = {}; S.open = {}; save();
      renderProgress(); renderChapters(); renderSection(); $('#hyOverlay').hidden = true;
    });
    $('#backChaps').addEventListener('click', closeChapter);
    $('#prevSec').addEventListener('click', function () { step(-1); });
    $('#nextSec').addEventListener('click', function () { step(1); });
    var mcEl = $('#mContent'); if (mcEl) mcEl.addEventListener('click', function () { closeSheet(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    $('#mBox').addEventListener('click', openSheet);
    $('#sheetClose').addEventListener('click', closeSheet);
    $('#sheetWrap').addEventListener('click', function (e) { if (e.target.id === 'sheetWrap') closeSheet(); });
    $('#chapSearch').addEventListener('input', renderChapters);
    $('#pracHide').addEventListener('click', function () { S.open = {}; save(); renderPractical(); });
    $('#pracShuffle').addEventListener('click', function () {
      var cs = pracCards().filter(function (c) { return S.cat === 'all' || c.cat === S.cat; });
      if (!cs.length) return;
      S.open = {}; save();
      renderPractical();
      var grid = $('#pracGrid');
      var kids = Array.prototype.slice.call(grid.children);
      kids.sort(function () { return Math.random() - .5; });
      kids.forEach(function (k) { grid.appendChild(k); });
    });
    document.addEventListener('keydown', function (e) {
      if (/^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
      if (S.tab !== 'written' || $('#chapterView').hidden) return;
      if (e.key === 'ArrowLeft') step(1);
      if (e.key === 'ArrowRight') step(-1);
    });
    window.addEventListener('hashchange', function () {
      readHash();
      renderBooks(); renderChapters();
      if (S.tab === 'practical') { switchTab('practical'); return; }
      if (S.chap && currentChap()) {
        document.getElementById('chapterList').hidden = true;
        document.getElementById('chapterView').hidden = false;
        renderSection();
      } else {
        document.getElementById('chapterView').hidden = true;
        document.getElementById('chapterList').hidden = false;
      }
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden) stopSpeak(); });

    readHash();
    renderBooks();
    renderChapters();
    renderProgress();
    switchTab(S.tab || 'written');
    if (S.chap && currentChap()) {
      $('#chapterList').hidden = true; $('#chapterView').hidden = false; renderSection();
    }
    if ('speechSynthesis' in window) speechSynthesis.getVoices();

    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

/* printed-question line boxes, built from the book OCR */
window.QHOT = {"c17s1-innate-vs-acquired": [{"x": 18.513, "y": 15.76, "w": 4.294, "h": 1.128}, {"x": 38.395, "y": 16.152, "w": 46.555, "h": 1.128}, {"x": 3.462, "y": 17.114, "w": 10.412, "h": 1.128}], "c17s1-t-vs-b": [{"x": 38.395, "y": 31.128, "w": 17.983, "h": 1.128}, {"x": 14.454, "y": 32.031, "w": 75.714, "h": 1.128}], "c17s1-lymphoid-organs": [{"x": 38.395, "y": 38.254, "w": 38.168, "h": 1.128}, {"x": 38.395, "y": 39.798, "w": 54.546, "h": 1.128}, {"x": 13.706, "y": 40.202, "w": 14.798, "h": 1.128}], "c17s1-clonal-selection": [{"x": 38.395, "y": 51.164, "w": 25.529, "h": 1.128}, {"x": 4.891, "y": 51.698, "w": 82.958, "h": 1.128}], "c17s1-nk": [{"x": 37.21, "y": 13.42, "w": 5.798, "h": 1.128}, {"x": 21.0, "y": 14.157, "w": 8.496, "h": 1.128}], "c17s1-eos-baso": [{"x": 37.21, "y": 13.42, "w": 5.798, "h": 1.128}, {"x": 21.0, "y": 14.157, "w": 8.496, "h": 1.128}], "c17s1-phagocytes": [{"x": 37.21, "y": 13.42, "w": 5.798, "h": 1.128}, {"x": 21.0, "y": 14.157, "w": 8.496, "h": 1.128}], "c17s1-inflammation": [{"x": 14.454, "y": 32.031, "w": 75.714, "h": 1.128}, {"x": 38.395, "y": 32.672, "w": 10.882, "h": 1.128}], "c17s1-antigen": [{"x": 5.0, "y": 90.677, "w": 79.756, "h": 1.128}, {"x": 36.193, "y": 91.295, "w": 29.471, "h": 1.128}], "c17s1-epitopes": [{"x": 37.21, "y": 13.42, "w": 5.798, "h": 1.128}, {"x": 21.0, "y": 14.157, "w": 8.496, "h": 1.128}], "c17s1-immunogenicity": [{"x": 3.462, "y": 28.029, "w": 50.378, "h": 1.128}, {"x": 69.521, "y": 29.062, "w": 4.983, "h": 1.128}, {"x": 38.395, "y": 29.549, "w": 16.16, "h": 1.128}], "c17s1-barriers": [{"x": 69.521, "y": 76.496, "w": 5.933, "h": 1.128}, {"x": 4.891, "y": 77.613, "w": 73.832, "h": 1.128}], "c17s1-soluble": [{"x": 70.714, "y": 82.15, "w": 12.933, "h": 1.128}, {"x": 37.21, "y": 82.542, "w": 13.958, "h": 1.128}, {"x": 5.0, "y": 82.933, "w": 16.782, "h": 1.128}], "c17s1-tcell": [{"x": 4.891, "y": 66.128, "w": 18.933, "h": 1.128}, {"x": 69.521, "y": 66.603, "w": 8.403, "h": 1.128}], "c17s2-apc": [{"x": 4.891, "y": 13.076, "w": 59.765, "h": 1.128}, {"x": 69.109, "y": 13.599, "w": 10.765, "h": 1.128}], "c17s2-mhc": [{"x": 70.059, "y": 22.815, "w": 27.092, "h": 1.128}, {"x": 37.21, "y": 24.371, "w": 46.529, "h": 1.128}], "c17s2-presentation": [{"x": 38.882, "y": 35.107, "w": 58.471, "h": 1.128}, {"x": 38.882, "y": 36.544, "w": 44.513, "h": 1.128}, {"x": 70.059, "y": 38.076, "w": 23.79, "h": 1.128}], "c17s2-tactivation": [{"x": 36.807, "y": 51.152, "w": 43.563, "h": 1.128}], "c17s2-th1th2": [{"x": 37.21, "y": 84.347, "w": 8.916, "h": 1.128}, {"x": 5.0, "y": 85.202, "w": 73.378, "h": 1.128}, {"x": 37.21, "y": 85.891, "w": 17.958, "h": 1.128}], "c17s2-macrophage": [{"x": 4.891, "y": 13.076, "w": 59.765, "h": 1.128}], "c17s2-tc": [{"x": 37.21, "y": 24.371, "w": 46.529, "h": 1.128}, {"x": 4.891, "y": 25.439, "w": 22.824, "h": 1.128}, {"x": 70.059, "y": 25.903, "w": 16.538, "h": 1.128}], "c17s2-nk": [{"x": 10.311, "y": 39.762, "w": 20.849, "h": 1.128}, {"x": 19.983, "y": 40.843, "w": 77.983, "h": 1.128}, {"x": 37.21, "y": 42.209, "w": 47.328, "h": 1.128}], "c17s3-domains": [{"x": 3.824, "y": 12.993, "w": 8.58, "h": 1.128}, {"x": 3.824, "y": 14.287, "w": 69.059, "h": 1.128}, {"x": 3.824, "y": 16.081, "w": 85.546, "h": 1.128}], "c17s3-abfunctions": [{"x": 51.798, "y": 24.014, "w": 39.84, "h": 1.128}, {"x": 64.429, "y": 24.644, "w": 7.891, "h": 1.128}, {"x": 4.891, "y": 25.119, "w": 91.983, "h": 1.128}, {"x": 6.084, "y": 26.52, "w": 88.79, "h": 1.128}], "c17s3-switching": [{"x": 4.891, "y": 42.553, "w": 25.815, "h": 1.128}, {"x": 71.924, "y": 43.029, "w": 25.765, "h": 1.128}], "c17s3-primary-secondary": [{"x": 37.21, "y": 55.606, "w": 42.748, "h": 1.128}, {"x": 81.958, "y": 56.354, "w": 13.95, "h": 1.128}, {"x": 37.21, "y": 56.971, "w": 42.151, "h": 1.128}], "c17s3-mab": [{"x": 50.975, "y": 77.102, "w": 12.824, "h": 1.128}, {"x": 3.824, "y": 77.577, "w": 18.916, "h": 1.128}], "c17s3-complement": [{"x": 70.824, "y": 82.375, "w": 24.731, "h": 1.128}, {"x": 37.235, "y": 82.933, "w": 6.58, "h": 1.128}, {"x": 70.824, "y": 83.8, "w": 20.487, "h": 1.128}], "c17s3-passive": [{"x": 4.891, "y": 47.447, "w": 16.0, "h": 1.128}, {"x": 37.21, "y": 48.23, "w": 59.227, "h": 1.128}, {"x": 4.891, "y": 48.967, "w": 27.084, "h": 1.128}], "c17s3-vaccines": [{"x": 11.605, "y": 68.61, "w": 17.471, "h": 1.128}, {"x": 37.21, "y": 69.501, "w": 40.605, "h": 1.128}], "c813s1-th": [{"x": 39.588, "y": 14.513, "w": 52.496, "h": 1.128}, {"x": 5.756, "y": 15.344, "w": 6.311, "h": 1.128}, {"x": 39.235, "y": 16.39, "w": 16.622, "h": 1.128}], "c813s1-igg": [{"x": 3.462, "y": 25.119, "w": 8.597, "h": 1.128}], "c813s1-igm": [{"x": 3.462, "y": 25.119, "w": 8.597, "h": 1.128}], "c813s1-iga": [{"x": 3.462, "y": 25.119, "w": 8.597, "h": 1.128}], "c813s2-t4-about": [{"x": 70.353, "y": 69.786, "w": 26.571, "h": 1.128}, {"x": 38.042, "y": 70.819, "w": 7.958, "h": 1.128}, {"x": 38.042, "y": 72.304, "w": 37.748, "h": 1.128}, {"x": 5.723, "y": 72.732, "w": 25.664, "h": 1.128}], "c813s2-t4-examples": [{"x": 69.168, "y": 13.61, "w": 14.504, "h": 1.128}, {"x": 35.042, "y": 14.228, "w": 8.874, "h": 1.128}, {"x": 5.832, "y": 15.154, "w": 91.168, "h": 1.128}, {"x": 36.151, "y": 15.689, "w": 25.639, "h": 1.128}], "c813s2-tsa-taa": [{"x": 5.832, "y": 30.119, "w": 8.109, "h": 1.128}, {"x": 5.832, "y": 31.52, "w": 43.227, "h": 1.128}, {"x": 69.218, "y": 31.936, "w": 16.655, "h": 1.128}], "c813s2-tumour-effector": [{"x": 5.832, "y": 56.663, "w": 74.403, "h": 1.128}, {"x": 36.849, "y": 57.482, "w": 6.63, "h": 1.128}, {"x": 5.832, "y": 58.112, "w": 91.798, "h": 1.128}, {"x": 38.042, "y": 58.943, "w": 10.714, "h": 1.128}], "c813s2-evasion": [{"x": 69.168, "y": 13.61, "w": 14.504, "h": 1.128}, {"x": 35.042, "y": 14.228, "w": 8.874, "h": 1.128}, {"x": 5.832, "y": 15.154, "w": 91.168, "h": 1.128}], "c813s2-immunotherapy": [{"x": 5.832, "y": 32.969, "w": 53.613, "h": 1.128}, {"x": 69.218, "y": 33.504, "w": 8.966, "h": 1.128}, {"x": 69.218, "y": 35.048, "w": 16.395, "h": 1.128}, {"x": 38.042, "y": 35.938, "w": 20.445, "h": 1.128}], "c813s2-mhc-significance": [{"x": 38.042, "y": 66.366, "w": 16.319, "h": 1.128}, {"x": 70.353, "y": 66.817, "w": 21.353, "h": 1.128}, {"x": 70.353, "y": 68.302, "w": 27.218, "h": 1.128}], "c813s2-grafts": [{"x": 5.723, "y": 75.736, "w": 18.412, "h": 1.128}, {"x": 38.042, "y": 76.758, "w": 50.345, "h": 1.128}, {"x": 5.723, "y": 77.257, "w": 26.437, "h": 1.128}, {"x": 38.042, "y": 78.242, "w": 22.563, "h": 1.128}], "c813s2-rejection-ags": [{"x": 5.723, "y": 89.216, "w": 79.16, "h": 1.128}, {"x": 70.353, "y": 91.045, "w": 17.571, "h": 1.128}, {"x": 70.353, "y": 92.53, "w": 25.244, "h": 1.128}], "c813s3-rej-types": [{"x": 37.983, "y": 13.029, "w": 7.109, "h": 1.128}, {"x": 8.866, "y": 14.394, "w": 56.084, "h": 1.128}, {"x": 68.025, "y": 15.154, "w": 26.613, "h": 1.128}], "c813s3-hyperacute": [{"x": 68.025, "y": 15.154, "w": 26.613, "h": 1.128}, {"x": 7.815, "y": 16.235, "w": 24.697, "h": 1.128}, {"x": 68.261, "y": 16.841, "w": 26.891, "h": 1.128}], "c813s3-acute": [{"x": 68.025, "y": 15.154, "w": 26.613, "h": 1.128}, {"x": 7.815, "y": 16.235, "w": 24.697, "h": 1.128}, {"x": 68.261, "y": 16.841, "w": 26.891, "h": 1.128}], "c813s3-chronic": [{"x": 68.025, "y": 15.154, "w": 26.613, "h": 1.128}, {"x": 7.815, "y": 16.235, "w": 24.697, "h": 1.128}], "c813s3-gvhd": [{"x": 36.79, "y": 29.941, "w": 57.697, "h": 1.128}, {"x": 4.529, "y": 31.247, "w": 90.487, "h": 1.128}, {"x": 37.983, "y": 31.675, "w": 15.294, "h": 1.128}], "c813s3-prevention": [{"x": 37.983, "y": 37.613, "w": 13.622, "h": 1.128}, {"x": 68.109, "y": 38.207, "w": 18.353, "h": 1.128}], "c813s3-tolerance": [{"x": 5.664, "y": 53.563, "w": 47.538, "h": 1.128}, {"x": 68.109, "y": 54.394, "w": 25.353, "h": 1.128}, {"x": 5.664, "y": 55.048, "w": 53.882, "h": 1.128}], "c813s3-periph-acquired": [{"x": 5.664, "y": 71.912, "w": 21.899, "h": 1.128}, {"x": 68.025, "y": 72.969, "w": 24.244, "h": 1.128}, {"x": 5.664, "y": 73.361, "w": 44.277, "h": 1.128}], "c813s3-auto-mech": [{"x": 4.529, "y": 31.247, "w": 90.487, "h": 1.128}, {"x": 37.983, "y": 31.675, "w": 15.294, "h": 1.128}, {"x": 4.529, "y": 32.684, "w": 71.891, "h": 1.128}, {"x": 37.983, "y": 33.112, "w": 52.21, "h": 1.128}], "c813s3-primary-imm": [{"x": 37.151, "y": 46.746, "w": 15.017, "h": 1.128}, {"x": 68.261, "y": 47.173, "w": 15.462, "h": 1.128}, {"x": 37.151, "y": 48.088, "w": 10.899, "h": 1.128}, {"x": 4.471, "y": 48.907, "w": 78.126, "h": 1.128}], "c813s3-secondary-imm": [{"x": 6.613, "y": 61.295, "w": 25.193, "h": 1.128}, {"x": 75.084, "y": 61.698, "w": 12.798, "h": 1.128}, {"x": 6.613, "y": 62.648, "w": 54.429, "h": 1.128}, {"x": 68.025, "y": 64.05, "w": 26.504, "h": 1.128}], "c813s3-suspect": [{"x": 5.664, "y": 74.822, "w": 43.546, "h": 1.128}, {"x": 36.101, "y": 76.366, "w": 22.546, "h": 1.128}, {"x": 68.025, "y": 77.138, "w": 25.815, "h": 1.128}, {"x": 36.101, "y": 77.91, "w": 18.479, "h": 1.128}]};
