/* AI Study Room — reader v3
   Real PDF rendering + OCR-aligned selectable text layer + paragraph annotations.
   Original file is never modified: annotations live in localStorage keyed by page + paragraph. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var isDesktop = function () { return window.innerWidth >= 900; };

  /* ---------------- state ---------------- */
  var KEY = 'studyroom.v2';
  function blank() { return { v: 2, docs: [], last: null, mode: 'study', ann: {}, progress: {}, chats: {}, ocr: {} }; }
  var S = (function () {
    try { var raw = localStorage.getItem(KEY); if (raw) { var o = JSON.parse(raw); if (o && o.v === 2) { o.ocr = o.ocr || {}; return o; } } } catch (e) {}
    return blank();
  })();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function ann(docId, page, idx) {
    if (!S.ann[docId]) S.ann[docId] = {};
    if (!S.ann[docId][page]) S.ann[docId][page] = {};
    if (!S.ann[docId][page][idx]) S.ann[docId][page][idx] = {};
    return S.ann[docId][page][idx];
  }
  function annOf(docId, page, idx) { return (S.ann[docId] && S.ann[docId][page] && S.ann[docId][page][idx]) || null; }

  /* ---------------- hosted shelf (bundled books, served from the site) ---------------- */
  var SHELF = [
    { id: 'shelf-ch17', name: 'Immunity — Ch 1 to 7', file: 'books/immunity-ch1-7.pdf', pages: 9,
      sha: 'b077d71542000245d54c952ede7bb25c70a1c0b2557de436a2e98a734c7b01fb' },
    { id: 'shelf-ch813', name: 'Immunity — Ch 8 to 13', file: 'books/immunity-ch8-13.pdf', pages: 7,
      sha: 'd66c878e45d698d66aec0418ebd7fcbad4b3e0e33f8e69c3c3960c0b23e565a6' },
    { id: 'shelf-prac', name: 'Practical — Immunity', file: 'books/practical.pdf', pages: 3,
      sha: '2a40f294af44d351e11181cbf21ff9c2cea84f942733c07931e28a928e608345' }
  ];
  var shelfBuf = {};

  /* ---------------- IndexedDB ---------------- */
  var DB = null;
  function db() {
    if (DB) return Promise.resolve(DB);
    return new Promise(function (res, rej) {
      var rq = indexedDB.open('studyroom', 1);
      rq.onupgradeneeded = function () {
        var d = rq.result;
        if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'id' });
      };
      rq.onsuccess = function () { DB = rq.result; res(DB); };
      rq.onerror = function () { rej(rq.error); };
    });
  }
  function putDoc(rec) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('docs', 'readwrite');
        tx.objectStore('docs').put(rec);
        tx.oncomplete = function () { res(rec); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function getDocRec(id) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('docs', 'readonly');
        var rq = tx.objectStore('docs').get(id);
        rq.onsuccess = function () { res(rq.result); };
        rq.onerror = function () { rej(rq.error); };
      });
    });
  }
  function delDocRec(id) {
    return db().then(function (d) {
      return new Promise(function (res, rej) {
        var tx = d.transaction('docs', 'readwrite');
        tx.objectStore('docs').delete(id);
        tx.oncomplete = res;
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }

  /* ---------------- misc ---------------- */
  var toastT = null;
  function toast(msg) {
    var t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function niceName(n) {
    var s = String(n).replace(/\.pdf$/i, '')
      .replace(/^\d+_/, '')
      .replace(/[-_][0-9a-f]{8}$/i, '')
      .replace(/^Dr[_.\s]+Hesham[_.\s]+Esmat[_.\s]+Zatoona[_.\s]+/i, '')
      .replace(/[_.]+/g, ' ')
      .replace(/\s*Module\s*311\s*/i, ' ')
      .replace(/\s+/g, ' ').trim();
    s = s.replace(/^\d+\s+/, '');
    if (/^\d+$/.test(s)) s = 'كتاب ' + s;
    return s || String(n);
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function sha256(buf) {
    if (!window.crypto || !crypto.subtle) return Promise.resolve('');
    return crypto.subtle.digest('SHA-256', buf).then(function (h) {
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    }).catch(function () { return ''; });
  }

  /* ---------------- views ---------------- */
  function show(view) {
    $('#view-home').hidden = view !== 'home';
    $('#view-reader').hidden = view !== 'reader';
    $('#tbTitle').textContent = view === 'home' ? 'لوحتي' : 'المذاكرة';
    if (view === 'home') { renderHome(); $('#dock').hidden = true; }
    else $('#dock').hidden = false;
    closeRail();
  }
  function openRail() { $('#rail').classList.add('open'); $('#scrim').hidden = false; }
  function closeRail() { $('#rail').classList.remove('open'); $('#scrim').hidden = true; }

  /* ---------------- pdf + pages ---------------- */
  var lib = null, pdf = null;
  var cur = { docId: null, total: 0, zoom: 1, pages: [], at: 1, sel: null, selText: '', ocr: null, pageH: 0, pageW: 0 };

  function ensureLib() {
    if (lib) return Promise.resolve(lib);
    if (!window.pdfjsLib) return Promise.reject(new Error('pdf.js مش محمّل'));
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = '../vendor/pdf.worker.min.js';
    lib = window.pdfjsLib;
    return Promise.resolve(lib);
  }

  function openDoc(id, page) {
    var shelf = SHELF.filter(function (x) { return x.id === id; })[0];
    if (shelf) { openShelf(shelf, page); return; }
    var meta = S.docs.filter(function (d) { return d.id === id; })[0];
    if (!meta) { toast('الملف مش موجود'); return; }
    show('reader');
    cur.docId = id; cur.pages = []; cur.sel = null; cur.selText = ''; cur.ocr = null;
    $('#docName').textContent = niceName(meta.name);
    $('#pages').innerHTML = '';
    $('#loadmsg').style.display = 'grid';
    $('#loadmsg').textContent = 'بيحمّل…';
    setMode(S.mode || 'study', true);

    getDocRec(id).then(function (rec) {
      if (!rec) { toast('الملف مش موجود على الجهاز'); return; }
      return rec.blob.arrayBuffer().then(function (buf) {
        var hashP = sha256(buf);
        return ensureLib()
          .then(function (L) { return L.getDocument({ data: new Uint8Array(buf) }).promise; })
          .then(function (doc) {
            pdf = doc; cur.total = doc.numPages;
            $('#pageTotal').textContent = doc.numPages;
            return hashP.then(function (h) { cur.hash = h || ''; return null; });
          })
          .then(function () {
            return pdf.getPage(1).then(function (p) {
              var vp = p.getViewport({ scale: 1 });
              cur.pageW = vp.width; cur.pageH = vp.height;
              buildPageShells();
            applyWidth();
              return renderVisible(true);
            });
          })
          .then(function () {
            $('#loadmsg').style.display = 'none';
            gotoPage(page || (S.last && S.last.docId === id ? S.last.page : 1), true);
          });
      });
    }).catch(function (e) {
      $('#loadmsg').textContent = 'تعذّر فتح الملف — ' + (e.message || e);
    });
  }

  function ocrStore() {
    if (!S.ocr[cur.docId]) S.ocr[cur.docId] = { v: 1, sha256: cur.hash || '', pages: {} };
    if (!S.ocr[cur.docId].pages) S.ocr[cur.docId].pages = {};
    return S.ocr[cur.docId];
  }
  function ensureOcrPage(n) {
    var st = ocrStore();
    if (st.pages[n]) return Promise.resolve(st.pages[n]);
    if (!cur.hash) return Promise.resolve(null);
    return fetch('ocr/' + cur.hash + '/p' + n + '.json', { cache: 'force-cache' })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) {
        st.pages[n] = j.lines || [];
        try { save(); } catch (e) {}
        return st.pages[n];
      })
      .catch(function () { return null; });
  }

  function buildPageShells() {
    var host = $('#pages');
    host.innerHTML = '';
    var ratio = cur.pageW / cur.pageH;
    for (var n = 1; n <= cur.total; n++) {
      var el = document.createElement('div');
      el.className = 'pg';
      el.dataset.page = n;
      el.style.aspectRatio = cur.pageW + ' / ' + cur.pageH;
      el.innerHTML = '<canvas></canvas><div class="txtlayer"></div><div class="paras"></div><div class="pgno">' + n + '</div>';
      host.appendChild(el);
      cur.pages.push({ n: n, el: el, canvas: el.querySelector('canvas'), txt: el.querySelector('.txtlayer'), parasEl: el.querySelector('.paras'), lines: null, paras: [], done: false, busy: null });
    }
    observePages();
  }

  var io = null;
  function observePages() {
    if (io) io.disconnect();
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var pg = cur.pages[+en.target.dataset.page - 1];
        if (!pg) return;
        if (en.isIntersecting) {
          renderPageObj(pg);
          cur.vis = cur.vis || {};
          cur.vis[pg.n] = en.intersectionRatio;
        } else if (cur.vis) { delete cur.vis[pg.n]; }
        if (!(cur.lockAt && Date.now() < cur.lockAt)) {
          var nums = Object.keys(cur.vis || {}).filter(function (k) { return cur.vis[k] > 0.15; }).map(Number).sort(function (a, b) { return a - b; });
          if (nums.length && nums[0] !== cur.at) { cur.at = nums[0]; $('#pageNow').textContent = cur.at; remember(cur.at); }
        }
      });
    }, { root: $('#stage'), rootMargin: '600px 0px', threshold: [0, 0.35, 0.8] });
    cur.pages.forEach(function (pg) { io.observe(pg.el); });
  }

  function renderVisible(force) {
    var stage = $('#stage');
    var top = stage.scrollTop, bot = top + stage.clientHeight;
    return Promise.all(cur.pages.map(function (pg) {
      var r = pg.el.offsetTop, h = pg.el.offsetHeight || 400;
      if (force || (r < bot + 800 && r + h > top - 800)) return renderPageObj(pg);
      return null;
    }));
  }

  function openShelf(shelf, page) {
    show('reader');
    cur.docId = shelf.id; cur.pages = []; cur.sel = null; cur.selText = ''; cur.ocr = null;
    cur.hash = shelf.sha || '';
    $('#docName').textContent = shelf.name;
    $('#pages').innerHTML = '';
    $('#loadmsg').style.display = 'grid';
    $('#loadmsg').textContent = 'بيحمّل الكتاب…';
    setMode(S.mode || 'study', true);
    var got = shelfBuf[shelf.id]
      ? Promise.resolve(shelfBuf[shelf.id])
      : fetch(shelf.file, { cache: 'force-cache' }).then(function (r) {
          if (!r.ok) throw new Error('الكتاب مش متاح');
          return r.arrayBuffer();
        }).then(function (buf) { shelfBuf[shelf.id] = buf; return buf; });
    got.then(function (buf) {
      return ensureLib().then(function (L) { return L.getDocument({ data: new Uint8Array(buf) }).promise; });
    }).then(function (doc) {
      pdf = doc; cur.total = doc.numPages;
      $('#pageTotal').textContent = doc.numPages;
      return pdf.getPage(1).then(function (p) {
        var vp = p.getViewport({ scale: 1 });
        cur.pageW = vp.width; cur.pageH = vp.height;
        buildPageShells(); applyWidth();
        return renderVisible(true);
      });
    }).then(function () {
      $('#loadmsg').style.display = 'none';
      var start = page || (S.last && S.last.docId === shelf.id ? S.last.page : 1);
      gotoPage(start, true);
    }).catch(function (e) {
      $('#loadmsg').textContent = 'تعذّر فتح الكتاب — ' + (e.message || e);
      toast('الكتاب مش متاح دلوقتي');
    });
  }

  function renderPageObj(pg) {
    if (!pdf) return Promise.resolve();
    if (pg.busy) return pg.busy;
    pg.busy = pdf.getPage(pg.n).then(function (page) {
      var stageW = ($('#stage').clientWidth || 360) - (isDesktop() ? 50 : 22);
      var base = page.getViewport({ scale: 1 });
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var fit = Math.min(stageW / base.width, 3) * (cur.zoom || 1);
      var vp = page.getViewport({ scale: fit });
      pg.view = vp; pg.scale = fit;
      pg.canvas.width = Math.round(vp.width * dpr);
      pg.canvas.height = Math.round(vp.height * dpr);
      pg.el.style.aspectRatio = vp.width + ' / ' + vp.height;
      var ctx = pg.canvas.getContext('2d');
      ctx.save(); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, pg.canvas.width, pg.canvas.height); ctx.restore();
      return page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise
        .then(function () { return page.getTextContent(); })
        .then(function (tc) { return ensureOcrPage(pg.n).then(function () { return tc; }); })
        .then(function (tc) {
          var lines = linesFor(pg, tc);
          pg.lines = lines;
          if (lines && lines.length) {
            paintText(pg, lines);
            buildParas(pg, lines);
          } else {
            pg.txt.innerHTML = ''; pg.parasEl.innerHTML = ''; pg.paras = [];
            pg.el.dataset.needsOcr = '1';
          }
          pg.done = true; pg.busy = null;
          if (pg.n === 1) $('#loadmsg').style.display = 'none';
          updateOcrBar();
          return pg;
        });
    }).catch(function (e) { pg.busy = null; console.warn('page render', e); });
    return pg.busy;
  }

  /* lines: OCR (preferred) or embedded text if it is readable */
  function linesFor(pg, tc) {
    var ocr = S.ocr[cur.docId] && S.ocr[cur.docId].pages && S.ocr[cur.docId].pages[pg.n];
    if (ocr && ocr.length) return ocr.map(function (l) {
      var words = l.w || null;
      var text = l.t || (words ? words.map(function (w) { return w[5]; }).join(' ') : '');
      var col = (typeof l.c === 'number') ? l.c : Math.round(l.x / (cur.pageW / 3));
      return { x: l.x, y: l.y, x1: l.x1, h: l.h, c: col, k: l.k || 'body', t: text, w: words, b: l.b, p: l.p };
    });

    var items = (tc.items || []).filter(function (i) { return i.str && i.str.trim(); });
    if (!items.length) return null;
    var joined = items.map(function (i) { return i.str; }).join(' ');
    var letters = (joined.match(/[A-Za-z]/g) || []).length;
    if (joined.length > 40 && letters / joined.length < 0.45) return null;  // broken font encoding

    var H = cur.pageH, out = [], byY = {};
    items.forEach(function (it) {
      var x = it.transform[4], yPdf = it.transform[5];
      var y = H - yPdf;
      var h = it.height || 9;
      var key = Math.round(y);
      var bucket = null;
      Object.keys(byY).forEach(function (k) { if (Math.abs(+k - key) <= Math.max(2, h * 0.4)) bucket = byY[k]; });
      if (bucket) { bucket.x1 = Math.max(bucket.x1, x + (it.width || 0)); bucket.t += ' ' + it.str; }
      else { var nl = { x: x, y: y - h, x1: x + (it.width || 0), h: h, c: Math.round(x / (cur.pageW / 3)), k: 'body', t: it.str }; byY[key] = nl; out.push(nl); }
    });
    return out;
  }

  var measureCv = document.createElement('canvas').getContext('2d');
  function paintText(pg, lines) {
    var scale = pg.scale, host = pg.txt;
    host.innerHTML = '';
    var frag = document.createDocumentFragment();
    var words = [], unc = 0;
    lines.forEach(function (l) {
      if (l.w && l.w.length) {
        l.w.forEach(function (w) {
          var sp = document.createElement('span');
          var fs = Math.max(3, (w[3] || l.h || 9) * scale);
          sp.textContent = w[5] + ' ';
          sp.style.left = (w[0] * scale) + 'px';
          sp.style.top = (w[1] * scale) + 'px';
          sp.style.font = fs + 'px Arial, Helvetica, sans-serif';
          sp.dataset.p = pg.n;
          if (w[4] < 70 && /[A-Za-z]/.test(w[5])) { sp.className = 'unc'; sp.title = 'كلمة غير مؤكدة (OCR)'; unc++; }
          words.push({ sp: sp, target: Math.max(2, w[2] * scale), fs: fs });
          frag.appendChild(sp);
        });
      } else {
        var sp2 = document.createElement('span');
        sp2.textContent = l.t + ' ';
        sp2.style.left = (l.x * scale) + 'px';
        sp2.style.top = (l.y * scale) + 'px';
        sp2.style.font = Math.max(3, (l.h || 9) * scale) + 'px Arial, Helvetica, sans-serif';
        sp2.dataset.p = pg.n;
        words.push({ sp: sp2, target: Math.max(4, (l.x1 - l.x) * scale), fs: Math.max(3, (l.h || 9) * scale) });
        frag.appendChild(sp2);
      }
    });
    host.appendChild(frag);
    words.forEach(function (o) {
      measureCv.font = o.fs + 'px Arial, Helvetica, sans-serif';
      var nat = measureCv.measureText(o.sp.textContent).width;
      if (nat > 2 && o.target > 2) o.sp.style.transform = 'scaleX(' + (o.target / nat).toFixed(3) + ')';
    });
    pg.el.dataset.unc = String(unc);
  }

  function buildParas(pg, lines) {
    var groups = {}, order = [];
    var hasBP = lines.some(function (l) { return typeof l.b === 'number'; });
    if (hasBP) {
      lines.forEach(function (l) {
        var k = (l.b || 0) + ':' + (l.p || 0) + ':' + (l.c || 0);
        if (!groups[k]) { groups[k] = []; order.push(k); }
        groups[k].push(l);
      });
    } else {
      var cols = {};
      lines.forEach(function (l) { var c = l.c || 0; (cols[c] = cols[c] || []).push(l); });
      Object.keys(cols).forEach(function (c) {
        var ls = cols[c].slice().sort(function (a, b) { return a.y - b.y; });
        var curP = null, i = 0;
        ls.forEach(function (l) {
          var h = l.h || 9;
          if (!curP || (l.y - curP.y1) > h * 1.3) {
            var k = c + ':' + (i++);
            groups[k] = []; order.push(k); curP = { y1: l.y + h };
          }
          groups[k] = groups[k] || [];
          groups[k].push(l);
          curP.y1 = Math.max(curP.y1, l.y + h);
        });
      });
    }
    var paras = order.map(function (k) {
      var ls = groups[k].slice().sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
      var x0 = Math.min.apply(null, ls.map(function (l) { return l.x; }));
      var x1 = Math.max.apply(null, ls.map(function (l) { return l.x1; }));
      var y0 = Math.min.apply(null, ls.map(function (l) { return l.y; }));
      var y1 = Math.max.apply(null, ls.map(function (l) { return l.y + (l.h || 9); }));
      return { x: x0, x1: x1, y: y0, y1: y1, text: ls.map(function (l) { return l.t; }).join(' ').replace(/\s+/g, ' ').trim(), lines: ls };
    }).filter(function (p) { return p.text.length > 2 && (p.x1 - p.x) > 6; });
    paras.sort(function (a, b) { return (a.y - b.y) || (a.x - b.x); });
    pg.paras = paras.map(function (p, i) { p.idx = i; return p; });
    paintParas(pg);
  }

  function paintParas(pg) {
    var scale = pg.scale, host = pg.parasEl;
    host.innerHTML = '';
    pg.paras.forEach(function (p) {
      var el = document.createElement('button');
      el.type = 'button';
      el.className = 'para';
      el.dataset.page = pg.n; el.dataset.idx = p.idx;
      el.style.left = (p.x * scale) + 'px';
      el.style.top = (p.y * scale) + 'px';
      el.style.width = Math.max(6, (p.x1 - p.x) * scale) + 'px';
      el.style.height = Math.max(4, (p.y1 - p.y) * scale) + 'px';
      var a = annOf(cur.docId, pg.n, p.idx);
      if (a) {
        if (a.hl) el.classList.add('hl-' + a.hl);
        if (a.hidden) el.classList.add('gone');
        if (a.summary) { var b = document.createElement('i'); b.className = 'pbadge'; b.textContent = 'ملخص'; el.appendChild(b); }
        if (a.note) { var nt = document.createElement('i'); nt.className = 'pnote'; nt.textContent = '✎'; el.appendChild(nt); }
      }
      host.appendChild(el);
    });
    applyMode(pg);
  }

  /* ---------------- Original / Study ---------------- */
  function setMode(mode, silent) {
    S.mode = mode; save();
    $$('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === mode); });
    cur.pages.forEach(applyMode);
    if (!silent) toast(mode === 'original' ? 'النسخة الأصلية — زي ما اترفع بالظبط' : 'نسخة المذاكرة');
  }
  function applyMode(pg) {
    if (!pg || !pg.el) return;
    pg.el.classList.toggle('original', S.mode === 'original');
  }

  /* ---------------- selection ---------------- */
  var selTimer = null;
  document.addEventListener('selectionchange', function () {
    clearTimeout(selTimer);
    selTimer = setTimeout(handleSelection, 120);
  });
  $('#stage').addEventListener('mouseup', function () { setTimeout(handleSelection, 10); });
  $('#stage').addEventListener('touchend', function () { setTimeout(handleSelection, 260); });

  function handleSelection() {
    var s = window.getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return;
    var text = String(s.toString()).replace(/\s+/g, ' ').trim();
    if (!text) return;
    var range = s.getRangeAt(0);
    var node = range.startContainer;
    node = node.nodeType === 1 ? node : node.parentElement;
    var pgEl = node && node.closest ? node.closest('.pg') : null;
    if (!pgEl) return;
    var pg = cur.pages[+pgEl.dataset.page - 1];
    if (!pg) return;
    var rect = range.getBoundingClientRect();
    var target = paraAt(pg, rect) || paraAt(pg, rect, true);
    if (!target) return;
    cur.sel = { page: pg.n, idx: target.idx };
    cur.selText = text;
    $$('.para').forEach(function (x) { x.classList.remove('sel'); });
    var el = $('.para[data-page="' + pg.n + '"][data-idx="' + target.idx + '"]');
    if (el) el.classList.add('sel');
    placeTools(rect);
  }

  function paraAt(pg, rect, near) {
    var cx = rect.left + rect.width / 2, cy = rect.top + Math.min(rect.height / 2, 12);
    var best = null, bestD = 1e9;
    pg.paras.forEach(function (p) {
      var el = $('.para[data-page="' + pg.n + '"][data-idx="' + p.idx + '"]');
      if (!el) return;
      var r = el.getBoundingClientRect();
      if (!near) {
        if (cx >= r.left - 2 && cx <= r.right + 2 && cy >= r.top - 2 && cy <= r.bottom + 2) { best = p; bestD = -1; }
      } else {
        var d = Math.abs((r.top + r.bottom) / 2 - cy) + Math.abs((r.left + r.right) / 2 - cx) * 0.2;
        if (d < bestD) { bestD = d; best = p; }
      }
    });
    return best;
  }

  $('#pages').addEventListener('click', function (e) {
    var el = e.target.closest('.para');
    if (!el) return;
    var s = window.getSelection();
    if (s && !s.isCollapsed && String(s).trim()) return;
    var pg = cur.pages[+el.dataset.page - 1];
    var p = pg && pg.paras[+el.dataset.idx];
    if (!p) return;
    cur.sel = { page: pg.n, idx: p.idx };
    cur.selText = p.text;
    $$('.para').forEach(function (x) { x.classList.remove('sel'); });
    el.classList.add('sel');
    placeTools(el.getBoundingClientRect());
  });

  function placeTools(rect) {
    var t = $('#ptools');
    t.hidden = false;
    var w = t.offsetWidth || 240, h = t.offsetHeight || 46;
    var left = rect.left + rect.width / 2 - w / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    var top = rect.top - h - 8;
    if (top < 58) top = Math.min(rect.bottom + 8, window.innerHeight - h - 10);
    t.style.left = left + 'px'; t.style.top = top + 'px';
    var a = cur.sel ? (annOf(cur.docId, cur.sel.page, cur.sel.idx) || {}) : {};
    $$('#ptools .hlb').forEach(function (b) { b.classList.toggle('on', a.hl === b.dataset.color); });
  }
  function hideTools() { $('#ptools').hidden = true; }
  document.addEventListener('click', function (e) {
    if (e.target.closest('#ptools') || e.target.closest('.para') || e.target.closest('.sheetwrap')) return;
    if (e.target.closest('.txtlayer')) return;
    hideTools();
  });
  window.addEventListener('scroll', function () { hideTools(); }, true);

  $('#ptools').addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || !cur.sel) return;
    var pg = cur.pages[cur.sel.page - 1];
    var p = pg && pg.paras[cur.sel.idx];
    if (!p) return;
    var a = ann(cur.docId, cur.sel.page, cur.sel.idx);
    var act = b.dataset.act;
    if (act === 'hl') {
      var col = b.dataset.color;
      if (a.hl === col) delete a.hl; else a.hl = col;
      save(); paintParas(pg); reselect(pg);
      toast(a.hl ? 'اتظلّلت ✓' : 'شيلنا التظليل');
    } else if (act === 'hide') {
      a.hidden = !a.hidden; save(); paintParas(pg); hideTools();
      toast(a.hidden ? 'اختفت من نسخة المذاكرة — الأصل زي ما هو' : 'رجعت');
    } else if (act === 'restore') {
      delete S.ann[cur.docId][cur.sel.page][cur.sel.idx]; save(); paintParas(pg); hideTools();
      toast('رجعت الفقرة لأصلها');
    } else if (act === 'summary') {
      openSummary(p, a, cur.selText);
    } else if (act === 'note') {
      openNote(p, a);
    }
  });

  function reselect(pg) {
    if (!cur.sel) return;
    var el = $('.para[data-page="' + pg.n + '"][data-idx="' + cur.sel.idx + '"]');
    if (el) { el.classList.add('sel'); placeTools(el.getBoundingClientRect()); }
  }

  /* ---------------- sheet ---------------- */
  function closeSheet() { $('#pwrap').hidden = true; }
  $('#sclose').addEventListener('click', closeSheet);
  $('#pwrap').addEventListener('click', function (e) { if (e.target.id === 'pwrap') closeSheet(); });

  function openSummary(p, a, selText) {
    var body = $('#sbody');
    var sel = (selText || '').replace(/\s+/g, ' ').trim();
    var whole = p.text.replace(/\s+/g, ' ').trim();
    var isSel = sel.length >= 20 && sel !== whole;
    var text = isSel ? sel : whole;
    var words = text.split(/\s+/).filter(Boolean).length;
    $('#stitle').textContent = isSel ? 'ملخص النص المحدد' : 'ملخص الفقرة';
    var existing = a.summary || '';
    body.innerHTML =
      '<div class="quote">' + esc(text.slice(0, 300)) + (text.length > 300 ? '…' : '') + '</div>' +
      '<div class="sum" id="sumOut">' + (isSel ? '' : (existing ? esc(existing) : '…')) + '</div>' +
      '<div class="srow"><span class="chip gray">' +
        (isSel ? 'المصدر: النص اللي حددته (' + words + ' كلمة)' : 'المصدر: الفقرة كاملة (' + words + ' كلمة)') +
      '</span><span class="chip gray">استخلاص محلي — مش AI</span></div>' +
      '<div class="srow"><button class="btn primary" id="sumSave">' +
        (isSel ? 'احفظه على الفقرة' : (existing ? 'أعد التلخيص' : 'احفظ الملخص')) + '</button>' +
      (isSel ? '<button class="btn" id="sumWhole">لخّص الفقرة كاملة</button>' : '') +
      (existing && !isSel ? '<button class="btn" id="sumDel">شيل</button>' : '') +
      '<button class="btn" id="sumCopy">انسخ النص</button></div>';
    $('#pwrap').hidden = false;
    var out = localSummary(text);
    $('#sumOut').textContent = out;
    $('#sumSave').onclick = function () {
      a.summary = out; save(); paintParas(cur.pages[cur.sel.page - 1]); closeSheet();
      toast(isSel ? 'اتحفظ ملخص النص المحدد على الفقرة ✓' : 'اتحفظ الملخص ✓');
    };
    if (isSel) $('#sumWhole').onclick = function () { openSummary(p, a, ''); };
    if (existing && !isSel) $('#sumDel').onclick = function () { delete a.summary; save(); paintParas(cur.pages[cur.sel.page - 1]); closeSheet(); toast('اتشال'); };
    $('#sumCopy').onclick = function () {
      navigator.clipboard && navigator.clipboard.writeText(text).then(function () { toast('اتنسخ ✓'); }, function () { toast('النسخ محتاج إذن'); });
    };
  }

  function openNote(p, a) {
    $('#stitle').textContent = 'ملاحظة شخصية';
    var body = $('#sbody');
    body.innerHTML =
      '<div class="quote">' + esc(p.text.slice(0, 220)) + (p.text.length > 220 ? '…' : '') + '</div>' +
      '<textarea id="noteText" placeholder="اكتب ملاحظتك…">' + esc(a.note || '') + '</textarea>' +
      '<div class="srow"><button class="btn primary" id="noteSave">حفظ</button>' +
      (a.note ? '<button class="btn" id="noteDel">مسح</button>' : '') + '</div>';
    $('#pwrap').hidden = false;
    $('#noteText').focus();
    $('#noteSave').onclick = function () {
      var v = $('#noteText').value.trim();
      if (v) a.note = v; else delete a.note;
      save(); paintParas(cur.pages[cur.sel.page - 1]); closeSheet(); toast(v ? 'اتحفظت ✓' : 'اتمسحت');
    };
    if (a.note) $('#noteDel').onclick = function () { delete a.note; save(); paintParas(cur.pages[cur.sel.page - 1]); closeSheet(); toast('اتمسحت'); };
  }

  /* ---------------- local summary ---------------- */
  var STOP = ('the and for with that this from are was were which such into their they them than then when where while also have has had not but can may more most other used using use your you its it is of to in on or as at by an a be been being within without between during these those there here about above below after before both each few how if only same so some such own out over under very what who whom why will would should could does do did doing').split(' ');
  function localSummary(text) {
    var clean = String(text).replace(/\s+/g, ' ').trim();
    if (clean.length < 90) return clean;
    var sents = clean.match(/[^.!?;]+[.!?;]?/g) || [clean];
    sents = sents.map(function (s) { return s.trim(); }).filter(function (s) { return s.length > 25; });
    if (sents.length <= 2) return clean;
    var freq = {};
    clean.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).forEach(function (w) {
      if (w.length < 4 || STOP.indexOf(w) > -1) return;
      freq[w] = (freq[w] || 0) + 1;
    });
    var scored = sents.map(function (s, i) {
      var words = s.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/);
      var sc = 0; words.forEach(function (w) { if (freq[w]) sc += freq[w]; });
      sc = sc / Math.sqrt(words.length || 1);
      if (/^(classification|mechanism|function|types|clinical|important|note|remember)/i.test(s)) sc *= 1.25;
      if (/[A-Z]{2,}/.test(s)) sc *= 1.05;
      return { i: i, s: s, sc: sc };
    });
    var want = Math.min(4, Math.max(2, Math.round(sents.length * 0.4)));
    scored.sort(function (a, b) { return b.sc - a.sc; });
    return scored.slice(0, want).sort(function (a, b) { return a.i - b.i; }).map(function (x) { return x.s; }).join(' ');
  }

  /* ---------------- find ---------------- */
  var findState = { hits: [], at: 0 };
  $('#btnFind').addEventListener('click', function () {
    var f = $('#findbar'); f.hidden = !f.hidden;
    if (!f.hidden) $('#findIn').focus();
  });
  $('#findClose').addEventListener('click', function () { $('#findbar').hidden = true; $('#findIn').value = ''; });
  var findT = null;
  $('#findIn').addEventListener('input', function () {
    clearTimeout(findT); var q = this.value.trim();
    findT = setTimeout(function () { runFind(q); }, 240);
  });
  $('#findNext').addEventListener('click', function () { stepFind(1); });
  $('#findPrev').addEventListener('click', function () { stepFind(-1); });
  $('#findIn').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); stepFind(e.shiftKey ? -1 : 1); } });

  function ensureLines(n) {
    var pg = cur.pages[n - 1];
    if (!pg) return Promise.resolve(null);
    if (pg.lines) return Promise.resolve(pg);
    return renderPageObj(pg).then(function () { return pg; });
  }
  function runFind(q) {
    findState.hits = []; findState.at = 0;
    if (!q || !pdf) { $('#findCount').textContent = '0/0'; return; }
    var lq = q.toLowerCase();
    var all = [];
    for (var n = 1; n <= cur.total; n++) all.push(ensureLines(n));
    Promise.all(all).then(function () {
      cur.pages.forEach(function (pg) {
        (pg.lines || []).forEach(function (l) {
          if (l.t.toLowerCase().indexOf(lq) > -1) findState.hits.push({ page: pg.n, t: l.t });
        });
      });
      $('#findCount').textContent = findState.hits.length ? '1/' + findState.hits.length : '0/0';
      if (findState.hits.length) gotoHit(0);
    });
  }
  function stepFind(d) {
    if (!findState.hits.length) return;
    findState.at = (findState.at + d + findState.hits.length) % findState.hits.length;
    gotoHit(findState.at);
  }
  function gotoHit(i) {
    var h = findState.hits[i]; if (!h) return;
    $('#findCount').textContent = (i + 1) + '/' + findState.hits.length;
    var q = $('#findIn').value.trim().toLowerCase();
    var pg = cur.pages[h.page - 1];
    var p = (pg.paras || []).filter(function (x) { return x.text.toLowerCase().indexOf(q) > -1; })[0];
    var el = p ? $('.para[data-page="' + h.page + '"][data-idx="' + p.idx + '"]') : null;
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add('hit');
      setTimeout(function () { el.classList.remove('hit'); }, 1600);
    }
  }

  /* ---------------- navigation ---------------- */
  function gotoPage(n, instant) {
    n = Math.min(Math.max(1, n || 1), cur.total || 1);
    var pg = cur.pages[n - 1];
    if (!pg) return;
    var stage = $('#stage');
    stage.scrollTo({ top: pg.el.offsetTop - 6, behavior: instant ? 'auto' : 'smooth' });
    cur.at = n; cur.lockAt = Date.now() + 1000; $('#pageNow').textContent = n;
    remember(n);
  }
  function remember(n) {
    if (!cur.docId) return;
    S.last = { docId: cur.docId, page: n };
    if (!S.progress[cur.docId]) S.progress[cur.docId] = { pages: {} };
    S.progress[cur.docId].pages[n] = 1;
    save();
  }
  $('#prevPage').addEventListener('click', function () { gotoPage(cur.at - 1); });
  $('#nextPage').addEventListener('click', function () { gotoPage(cur.at + 1); });
  $('#zoomIn').addEventListener('click', function () { setZoom((cur.zoom || 1) + 0.15); });
  $('#zoomOut').addEventListener('click', function () { setZoom((cur.zoom || 1) - 0.15); });
  $('#zoomFit').addEventListener('click', function () { setZoom(1); });
  function applyWidth() {
    var pages = $('#pages');
    pages.style.width = Math.round((cur.zoom || 1) * 100) + '%';
    pages.style.transform = '';
  }
  function setZoom(z, focal) {
    var prev = cur.zoom || 1;
    cur.zoom = Math.max(0.6, Math.min(4, z));
    $('#zoomVal').textContent = Math.round(cur.zoom * 100) + '%';
    var stage = $('#stage');
    var f = focal || { x: stage.clientWidth / 2, y: stage.clientHeight / 2 };
    var relX = (stage.scrollLeft + f.x) / prev;
    var relY = (stage.scrollTop + f.y) / prev;
    applyWidth();
    var at = cur.at;
    Promise.all(cur.pages.map(function (pg) { pg.done = false; return renderPageObj(pg); })).then(function () {
      stage.scrollLeft = relX * cur.zoom - f.x;
      stage.scrollTop = relY * cur.zoom - f.y;
      cur.lockAt = Date.now() + 900;
      cur.at = at; $('#pageNow').textContent = at;
    });
  }

  /* ---- pinch zoom, panning and double tap (mobile) ---- */
  var pinch = null, lastTap = 0, lastTapXY = null;
  function touchDist(t) {
    var dx = t[0].clientX - t[1].clientX, dy = t[0].clientY - t[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }
  $('#stage').addEventListener('touchstart', function (e) {
    if (e.touches.length === 2) {
      var r = $('#stage').getBoundingClientRect();
      pinch = {
        d0: touchDist(e.touches) || 1, z0: cur.zoom || 1,
        cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left,
        cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top
      };
      $('#pages').style.transformOrigin = pinch.cx + 'px ' + pinch.cy + 'px';
      hideTools();
    }
  }, { passive: true });
  $('#stage').addEventListener('touchmove', function (e) {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    var k = touchDist(e.touches) / pinch.d0;
    var live = Math.max(0.6, Math.min(4, pinch.z0 * k));
    $('#pages').style.transform = 'scale(' + (live / (cur.zoom || 1)).toFixed(3) + ')';
    $('#zoomVal').textContent = Math.round(live * 100) + '%';
    pinch.live = live;
  }, { passive: false });
  $('#stage').addEventListener('touchend', function (e) {
    if (pinch && pinch.live) {
      var z = pinch.live, f = { x: pinch.cx, y: pinch.cy };
      pinch = null;
      setZoom(z, f);
      return;
    }
    if (e.touches.length === 0) pinch = null;
    if (e.changedTouches.length === 1) {
      var t = e.changedTouches[0], now = Date.now();
      if (lastTap && now - lastTap < 320 && lastTapXY &&
          Math.abs(t.clientX - lastTapXY.x) < 40 && Math.abs(t.clientY - lastTapXY.y) < 40) {
        var r = $('#stage').getBoundingClientRect();
        var focal = { x: t.clientX - r.left, y: t.clientY - r.top };
        var target = (cur.zoom || 1) > 1.15 ? 1 : 2.2;
        lastTap = 0; lastTapXY = null;
        setZoom(target, focal);
        e.preventDefault();
      } else { lastTap = now; lastTapXY = { x: t.clientX, y: t.clientY }; }
    }
  }, { passive: false });
  $('#btnFull').addEventListener('click', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
  });

  /* thumbnails */
  $('#btnThumbs').addEventListener('click', function () {
    var t = $('#thumbs');
    if (!t.hidden) { t.hidden = true; return; }
    t.hidden = false; t.innerHTML = '';
    cur.pages.forEach(function (pg) {
      var b = document.createElement('button');
      b.className = 'th' + (pg.n === cur.at ? ' on' : '');
      b.innerHTML = '<canvas></canvas><i>' + pg.n + '</i>';
      b.addEventListener('click', function () { gotoPage(pg.n); t.hidden = true; });
      t.appendChild(b);
      pdf.getPage(pg.n).then(function (page) {
        var vp = page.getViewport({ scale: 110 / cur.pageW });
        var cv = b.querySelector('canvas');
        cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
        page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
      });
    });
  });

  /* ---------------- OCR fallback (on demand) ---------------- */
  function updateOcrBar() {
    var pg = cur.pages[cur.at - 1];
    var need = pg && pg.el.dataset.needsOcr === '1';
    $('#ocrbar').hidden = !need;
    if (need) $('#ocrMsg').textContent = 'نص الصفحة ' + cur.at + ' مش مقروء في الملف — محتاج OCR';
    $('#uncnote').hidden = !(pg && +(pg.el.dataset.unc || 0) > 0);
  }
  $('#ocrGo').addEventListener('click', function () {
    var pg = cur.pages[cur.at - 1];
    if (!pg || !pg.done) return;
    var btn = this; btn.textContent = 'بيشتغل…';
    loadTesseract().then(function (T) {
      return T.recognize(pg.canvas.toDataURL('image/png'), 'eng', {}, { blocks: true }).then(function (res) {
        var words = [];
        (res.data.blocks || []).forEach(function (bl) {
          (bl.paragraphs || []).forEach(function (pa) {
            (pa.lines || []).forEach(function (ln) {
              (ln.words || []).forEach(function (w) { if (w.text && w.text.trim()) words.push(w); });
            });
          });
        });
        if (!words.length && res.data.words) words = res.data.words;
        var scale = pg.scale * (window.devicePixelRatio || 1);
        var lines = [];
        words.forEach(function (w) {
          var x0 = w.bbox.x0 / scale, y0 = w.bbox.y0 / scale, x1 = w.bbox.x1 / scale, y1 = w.bbox.y1 / scale;
          var line = lines.filter(function (l) { return Math.abs(l.y - y0) < 6; })[0];
          if (line) { line.x1 = Math.max(line.x1, x1); line.t += ' ' + w.text; }
          else lines.push({ x: x0, y: y0, x1: x1, h: Math.max(6, y1 - y0), c: Math.round(x0 / (pg.view.width / 3)), k: 'body', t: w.text });
        });
        if (!lines.length) throw new Error('مفيش نص اتقرأ');
        if (!S.ocr[cur.docId]) S.ocr[cur.docId] = { v: 1, pages: {} };
        S.ocr[cur.docId].pages[pg.n] = lines;
        try { save(); } catch (e) {}
        cur.ocr = S.ocr[cur.docId];
        pg.lines = lines; paintText(pg, lines); buildParas(pg, lines);
        delete pg.el.dataset.needsOcr;
        updateOcrBar();
        toast('خلص OCR للصفحة ' + pg.n + ' ✓');
      });
    }).catch(function (e) {
      toast('OCR مش متاح دلوقتي: ' + (e.message || e));
    }).then(function () { btn.textContent = 'اعمل OCR للصفحة'; });
  });

  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    return new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
      s.onload = function () { window.Tesseract ? res(window.Tesseract) : rej(new Error('محمّلش')); };
      s.onerror = function () { rej(new Error('مفيش إنترنت')); };
      document.head.appendChild(s);
    });
  }

  /* ---------------- chat ---------------- */
  function openChat() {
    var p = $('#chatpane'); p.hidden = false;
    $('#app').classList.add('chat-open');
    requestAnimationFrame(function () { p.classList.add('open'); });
  }
  function closeChat() {
    var p = $('#chatpane'); p.classList.remove('open');
    $('#app').classList.remove('chat-open');
    setTimeout(function () { p.hidden = true; }, 220);
  }
  $('#btnChatTop').addEventListener('click', function () { $('#chatpane').hidden ? openChat() : closeChat(); });
  $('#chatClose').addEventListener('click', closeChat);
  $('#chatForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var q = $('#chatIn').value.trim(); if (!q) return;
    $('#chatIn').value = ''; askChat(q);
  });
  $('#chatChips').addEventListener('click', function (e) {
    var b = e.target.closest('[data-q]'); if (b) askChat(b.dataset.q);
  });
  function addMsg(kind, html) {
    var d = document.createElement('div');
    d.className = 'cmsg ' + kind; d.innerHTML = html;
    $('#chatBody').appendChild(d);
    $('#chatBody').scrollTop = $('#chatBody').scrollHeight;
    return d;
  }
  function askChat(q) {
    addMsg('me', esc(q));
    if (!pdf) { addMsg('bot', 'افتح ملف الأول.'); return; }
    var pg = cur.pages[cur.at - 1];
    if (!pg) return;
    ensureLines(pg.n).then(function () {
      var terms = q.toLowerCase().replace(/[^a-z0-9\u0600-\u06FF\s]/g, ' ').split(/\s+/)
        .filter(function (w) { return w.length > 3 && STOP.indexOf(w) < 0; });
      var best = null, bestSc = 0;
      pg.paras.forEach(function (p) {
        var t = p.text.toLowerCase(), sc = 0;
        terms.forEach(function (w) { if (t.indexOf(w) > -1) sc++; });
        if (sc > bestSc) { bestSc = sc; best = p; }
      });
      var answer = best ? localSummary(best.text) : localSummary((pg.lines || []).map(function (l) { return l.t; }).join(' '));
      var html = esc(answer || 'مفيش نص كفاية في الصفحة دي.') +
        (best ? '<span class="src">ظلّلت الفقرة اللي الجواب جاي منها — صفحة ' + pg.n + '</span>'
              : '<span class="src">الجواب من نص الصفحة، من غير فقرة محددة</span>') +
        '<div class="cchips" style="padding:8px 0 0">' +
        '<button data-follow="same">توضيح في نفس الملف</button>' +
        '<button data-follow="new">توضيح في ملف جديد</button>' +
        '<button data-follow="sum">لخّص</button></div>';
      var el = addMsg('bot', html);
      if (best) {
        var pe = $('.para[data-page="' + pg.n + '"][data-idx="' + best.idx + '"]');
        if (pe) { pe.scrollIntoView({ block: 'center', behavior: 'smooth' }); pe.classList.add('hit'); setTimeout(function () { pe.classList.remove('hit'); }, 1600); }
      }
      el.querySelectorAll('[data-follow]').forEach(function (b) {
        b.addEventListener('click', function () {
          askChat(b.dataset.follow === 'sum' ? 'لخّص الفقرة اللي ظلّلتها'
            : b.dataset.follow === 'same' ? 'وضّح أكتر من نفس الملف' : 'وضّح في نقطة جديدة');
        });
      });
    });
  }

  /* ---------------- library ---------------- */
  var fileIn = $('#fileIn');
  $('#drop').addEventListener('click', function () { fileIn.click(); });
  $('#btnNew').addEventListener('click', function () { fileIn.click(); closeRail(); });
  var ab = $('#btnAddBook'); if (ab) ab.addEventListener('click', function () { fileIn.click(); });
  $('#drop').addEventListener('dragover', function (e) { e.preventDefault(); this.classList.add('over'); });
  $('#drop').addEventListener('dragleave', function () { this.classList.remove('over'); });
  $('#drop').addEventListener('drop', function (e) { e.preventDefault(); this.classList.remove('over'); handleFiles(e.dataTransfer.files); });
  fileIn.addEventListener('change', function (e) { handleFiles(e.target.files); e.target.value = ''; });

  function handleFiles(files) {
    var list = Array.prototype.slice.call(files || []).filter(function (f) { return /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name); });
    if (!list.length) { toast('اختار ملف PDF'); return; }
    list.forEach(function (f) {
      var id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      var rec = { id: id, name: f.name, size: f.size, blob: f, added: Date.now() };
      toast('بستورد ' + f.name + '…');
      ensureLib()
        .then(function (L) { return f.arrayBuffer().then(function (b) { return L.getDocument({ data: new Uint8Array(b) }).promise; }); })
        .then(function (doc) {
          rec.pages = doc.numPages;
          return putDoc(rec).then(function () {
            S.docs.unshift({ id: id, name: f.name, size: f.size, pages: rec.pages, added: rec.added });
            save(); renderHome(); toast('اتضاف ✓ ' + f.name);
          });
        })
        .catch(function (e) { toast('مشكلة في الملف: ' + (e.message || e)); });
    });
  }

  function renderHome() {
    var g = $('#libGrid'), empty = $('#libEmpty');
    g.innerHTML = '';
    var total = S.docs.length + SHELF.length;
    $('#libCount').textContent = total ? total + ' ملف' : '';
    empty.hidden = total > 0;
    SHELF.forEach(function (b) {
      var el = document.createElement('button');
      el.className = 'doc shelf';
      var done = Object.keys((S.progress[b.id] || {}).pages || {}).length;
      var pct = b.pages ? Math.min(100, Math.round(done / b.pages * 100)) : 0;
      el.innerHTML = '<span class="dname">' + esc(b.name) + '</span>' +
        '<span class="dmeta">' + b.pages + ' صفحة · ' + pct + '% · جاهز من الموقع</span>' +
        '<span class="dbar"><i style="width:' + pct + '%"></i></span>';
      el.addEventListener('click', function () { openDoc(b.id, 1); });
      g.appendChild(el);
    });
    S.docs.forEach(function (d) {
      var el = document.createElement('button');
      el.className = 'doc';
      var done = Object.keys((S.progress[d.id] || {}).pages || {}).length;
      var pct = d.pages ? Math.min(100, Math.round(done / d.pages * 100)) : 0;
      el.innerHTML = '<span class="dname">' + esc(niceName(d.name)) + '</span>' +
        '<span class="dmeta">' + (d.pages || '?') + ' صفحة · ' + pct + '%</span>' +
        '<span class="dbar"><i style="width:' + pct + '%"></i></span><span class="del" title="حذف">✕</span>';
      el.addEventListener('click', function (e) {
        if (e.target.classList.contains('del')) {
          e.stopPropagation();
          if (confirm('تحذف "' + d.name + '"؟')) {
            delDocRec(d.id).then(function () {
              S.docs = S.docs.filter(function (x) { return x.id !== d.id; });
              delete S.ann[d.id]; delete S.progress[d.id]; delete S.ocr[d.id];
              if (S.last && S.last.docId === d.id) S.last = null;
              save(); renderHome(); toast('اتحذف');
            });
          }
          return;
        }
        openDoc(d.id, 1);
      });
      g.appendChild(el);
    });

    var rd = $('#railDocs'); rd.innerHTML = '';
    S.docs.slice(0, 12).forEach(function (d) {
      var b = document.createElement('button');
      b.className = 'rd';
      b.innerHTML = '<span class="ico">▤</span><span>' + esc(niceName(d.name)) + '</span>';
      b.addEventListener('click', function () { openDoc(d.id, 1); });
      rd.appendChild(b);
    });

    var last = S.last && (S.docs.filter(function (d) { return d.id === S.last.docId; })[0]
      || SHELF.filter(function (b) { return b.id === S.last.docId; })[0]);
    if (last) {
      $('#cardContinue').hidden = false;
      $('#contName').textContent = niceName(last.name);
      $('#contMeta').textContent = 'صفحة ' + (S.last.page || 1) + ' من ' + (last.pages || '?');
      $('#btnContinue').onclick = function () { openDoc(last.id, S.last.page || 1); };
    } else $('#cardContinue').hidden = true;

    var hl = 0, pgc = 0;
    Object.keys(S.ann).forEach(function (d) {
      Object.keys(S.ann[d]).forEach(function (p) {
        Object.keys(S.ann[d][p]).forEach(function (k) { if (S.ann[d][p][k].hl) hl++; });
      });
    });
    Object.keys(S.progress).forEach(function (d) { pgc += Object.keys(S.progress[d].pages || {}).length; });
    $('#hlCount').textContent = hl + ' تظليل';
    $('#pgCount').textContent = pgc + ' صفحة';
  }

  /* ---------------- chrome ---------------- */
  $('#btnRail').addEventListener('click', openRail);
  $('#scrim').addEventListener('click', closeRail);
  $('#btnHome').addEventListener('click', function () { show('home'); });
  $('#modeSeg').addEventListener('click', function (e) {
    var b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode);
  });
  $$('.nav button, .qc').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.go === 'home') { show('home'); return; }
      toast('قريب — ' + b.textContent.trim()); closeRail();
    });
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { hideTools(); closeSheet(); closeRail(); $('#thumbs').hidden = true; }
  });
  var stageScrollT = null;
  $('#stage').addEventListener('scroll', function () {
    clearTimeout(stageScrollT);
    stageScrollT = setTimeout(function () {
      if (cur.lockAt && Date.now() < cur.lockAt) return;
      var mid = $('#stage').scrollTop + 90;
      var best = cur.pages[0], bd = 1e9;
      cur.pages.forEach(function (pg) { var d = Math.abs(pg.el.offsetTop - mid); if (d < bd) { bd = d; best = pg; } });
      if (best && best.n !== cur.at) {
        cur.at = best.n; $('#pageNow').textContent = best.n; remember(best.n);
        updateOcrBar();
        $$('#thumbs .th').forEach(function (t, i) { t.classList.toggle('on', i + 1 === best.n); });
      }
    }, 120);
  });

  /* ---------------- boot ---------------- */
  setMode(S.mode || 'study', true);
  $('#zoomVal').textContent = '100%';
  renderHome();
  show('home');

  window.SR = {
    state: S, open: openDoc, mode: setMode, summary: localSummary,
    at: function () { return cur.at; },
    zoom: function (z) { if (z) setZoom(z); return cur.zoom; },
    paras: function (n) { var pg = cur.pages[(n || cur.at) - 1]; return pg ? pg.paras.length : 0; },
    pageText: function (n) { var pg = cur.pages[(n || cur.at) - 1]; return pg && pg.lines ? pg.lines.map(function (l) { return l.t; }).join(' ') : ''; }
  };
})();
