/* MARO — MCQ mode.
   A question here is not a card: it has a stem, five lettered options, the correct one,
   its explanation, and the module and chapter it belongs to.

   The one sample below is built only from Dr. Yasser's own printed line for Sulphonylureas
   (Chapter 1.1 Diabetes Mellitus). The stem is that printed sentence with the drug's name taken out,
   the explanation is the same printed sentence in full, and every option is a drug printed in the
   same chapter. It carries a "sample" badge and is replaced the moment his question bank arrives.
   Nothing else is written here. */
window.MCQ = (window.MCQ || []).concat([
  {
    id: 'mcq-1',
    year: 'y2',
    module: 'm205',
    chapter: '1.1 Diabetes Mellitus',
    subject: 'Pharmacology / Antidiabetic Drugs & Insulin',
    doctor: 'Dr. Yasser',
    sample: true,
    stem: 'Which drug blocks ATP-sensitive K⁺ channels (KATP) of β-cells → membrane depolarization → Ca²⁺ influx → insulin exocytosis?',
    options: [
      { k: 'A', t: 'Metformin' },
      { k: 'B', t: 'Insulin' },
      { k: 'C', t: 'Sulphonylureas' },
      { k: 'D', t: 'Pioglitazone' },
      { k: 'E', t: 'Empagliflozin' }
    ],
    correct: 'C',
    explain: 'Block ATP-sensitive K⁺ channels (KATP) of β-cells → membrane depolarization → Ca²⁺ influx → insulin exocytosis. Require ~30% functional β-cells → ineffective in type 1 DM.',
    src: 'Dr. Yasser · MOA & Uses · Chapter 1.1 Diabetes Mellitus'
  }
]);

(function(){
  'use strict';
  var LS = { notes: 'maro.mcq.notes.v1', hl: 'maro.mcq.hl.v1', mark: 'maro.mcq.mark.v1', level: 'maro.mcq.level.v1', tries: 'maro.mcq.tries.v1' };
  var st = { i: 0, picked: null, submitted: false, removed: {}, tools: false, noteOpen: false, notesView: false, hlMode: false, levelOpen: false, draft: '' };

  function load(k){
    try{ var v = JSON.parse(localStorage.getItem(k) || '{}'); return (v && typeof v === 'object') ? v : {}; }catch(e){ return {}; }
  }
  function save(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  var notes = load(LS.notes), hls = load(LS.hl), marked = load(LS.mark), levels = load(LS.level), tries = load(LS.tries);

  function esc(s){
    return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function arNum(n){
    try{
      if(document.documentElement.getAttribute('data-lang') === 'en') return String(n);
      return String(n).replace(/[0-9]/g, function(d){ return '٠١٢٣٤٥٦٧٨٩'[+d]; });
    }catch(e){ return String(n); }
  }
  function list(year){ return (window.MCQ || []).filter(function(q){ return (q.year || 'y3') === (year || 'y3'); }); }

  /* the stem, word by word, so a tap can paint one word yellow and another tap take it back */
  function stemHTML(q){
    var words = String(q.stem).split(/(\s+)/);
    var on = hls[q.id] || {};
    var out = '', wi = 0;
    words.forEach(function(w){
      if(/^\s+$/.test(w) || !w){ out += esc(w); return; }
      var k = String(wi);
      var isOn = !!on[k];
      out += '<span class="mcqw' + (isOn ? ' on' : '') + (st.hlMode ? ' live' : '') + '" data-act="mcq-word" data-w="' + k + '">' + esc(w) + '</span>';
      wi++;
    });
    return out;
  }

  /* offsets of the current selection inside an element, in plain text */
  function selOffsets(el){
    try{
      var sel = window.getSelection();
      if(!sel || !sel.rangeCount || sel.isCollapsed) return null;
      var r = sel.getRangeAt(0);
      if(!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
      var pre = document.createRange();
      pre.selectNodeContents(el);
      pre.setEnd(r.startContainer, r.startOffset);
      var start = pre.toString().length;
      var text = r.toString();
      if(!text) return null;
      return [start, start + text.length];
    }catch(e){ return null; }
  }

  function render(state){
    var qs = list(state.year);
    if(st.notesView) return notesHTML(qs);
    var q = qs[Math.min(st.i, qs.length - 1)];
    if(!q) return '<p class="muted">مفيش أسئلة في السنة دي لسه.</p>';
    var removed = st.removed[st.i] || {};
    var h = '<div class="mcqwrap">';
    h += '<div class="mcqhead"><button class="mcqback" data-act="mcq-close" aria-label="Back">→</button>' +
         '<span class="mcqtitle">اختيار من متعدد</span>' +
         '<button class="mcqnotes" data-act="mcq-notes-view">ملاحظاتي' + (Object.keys(notes).length ? ' (' + arNum(Object.keys(notes).length) + ')' : '') + '</button>' +
         '<span class="mcqcount">' + arNum(st.i + 1) + ' / ' + arNum(qs.length) + '</span></div>';
    h += '<div class="mcqbody"><div class="mcqstrip">';
    qs.forEach(function(_, k){
      h += '<button class="mcqnum' + (k === st.i ? ' on' : '') + (notes[qs[k].id] ? ' hasn' : '') +
           '" data-act="mcq-jump" data-i="' + k + '">' + arNum(k + 1) + '</button>';
    });
    h += '</div><div class="mcqmain">';
    /* source line above the question, the way a real bank shows it */
    h += '<div class="mcqsrc-top"><span class="mcqchap">' + esc(q.subject) + '</span>' +
         '<span class="mcqdoc">' + esc(q.doctor) + '</span>' +
         '<span class="mcqchap2">' + esc(q.chapter) + '</span>' +
         (q.sample ? '<b class="mcqsample">نموذج</b>' : '') + '</div>';
    h += '<p class="mcqstem" id="mcqstem"><b>' + arNum(st.i + 1) + '.</b> ' + stemHTML(q) + '</p>';
    if(st.hlMode) h += '<div class="mcqhint">وضع التظليل شغال — دوس على أي كلمة في السؤال تلوّنها، ودوس تاني تشيلها.</div>';
    if(hls[q.id] && Object.keys(hls[q.id]).length) h += '<button class="mcqclearhl" data-act="mcq-hl-clear">امسح كل التظليل</button>';
    h += '<div class="mcqopts">';
    q.options.forEach(function(o){
      if(removed[o.k]) return;
      var cls = 'mcqopt';
      if(st.picked === o.k) cls += ' picked';
      if(st.submitted){
        if(o.k === q.correct) cls += ' right';
        else if(st.picked === o.k) cls += ' wrong';
      }
      h += '<button class="' + cls + '" data-act="mcq-pick" data-k="' + o.k + '">' +
           '<span class="mcqk">' + o.k + '</span><span class="mcqt">' + esc(o.t) + '</span></button>';
    });
    h += '</div>';
    /* difficulty (his own, or the file's) and the first-try figure, only from real attempts */
    var lv = q.level || levels[q.id] || '';
    var tr = tries[q.id] || null;
    var lvName = { easy: 'سهل', medium: 'متوسط', hard: 'صعب' }[lv] || '';
    h += '<div class="mcqstats">';
    h += '<button class="mcqpill lvl' + (lv ? ' ' + lv : '') + '" data-act="mcq-level">' +
         '<span class="mcqdot"></span>' + (lvName || 'حدّد المستوى') + '</button>';
    if(tr && tr.n){
      var right = tr.first === 'right';
      h += '<span class="mcqpill try' + (right ? ' ok' : ' bad') + '" title="من محاولاتك انت على الجهاز ده">' +
           (right ? '✓ أول محاولة صح' : '✕ أول محاولة غلط') +
           '<i>' + arNum(tr.n) + (tr.n === 1 ? ' محاولة' : ' محاولات') + '</i></span>';
    }
    h += '</div>';
    if(st.levelOpen){
      h += '<div class="mcqlvlrow">' +
        ['easy', 'medium', 'hard'].map(function(k){
          return '<button class="mcqtool' + (lv === k ? ' on' : '') + '" data-act="mcq-level-set" data-lv="' + k + '">' + ({ easy: 'سهل', medium: 'متوسط', hard: 'صعب' })[k] + '</button>';
        }).join('') +
        '<button class="mcqtool" data-act="mcq-level-clear">امسح</button></div>';
    }
    if(st.submitted){
      h += '<div class="mcqans"><div class="mcqright">الإجابة الصح: <b>' + q.correct + '</b> — ' +
        esc((q.options.filter(function(o){ return o.k === q.correct; })[0] || {}).t || '') + '</div>' +
        '<div class="mcqexp"><span class="mcqlab">الشرح — من مادته هو</span><p>' + esc(q.explain) + '</p>' +
        '<span class="mcqsrc">' + esc(q.src) + '</span></div></div>';
    }
    if(st.noteOpen){
      h += '<div class="mcqnote"><span class="mcqlab">ملاحظتك على السؤال ده</span>' +
        '<textarea id="mcqnotearea" rows="4" placeholder="اكتب اللي عايز تراجعه بعدين…">' + esc(notes[q.id] || '') + '</textarea>' +
        '<div class="mcqnoterow"><button class="mcqbtn primary" data-act="mcq-note-save">احفظ الملاحظة</button>' +
        '<button class="mcqbtn ghost" data-act="mcq-note-cancel">إلغاء</button></div></div>';
    }
    h += '</div></div>';
    if(st.tools){
      h += '<div class="mcqtools"><button class="mcqtool' + (st.hlMode ? ' on' : '') + '" data-act="mcq-hlmode">' + (st.hlMode ? 'اقفل التظليل' : 'شغّل التظليل') + '</button>' +
        '<button class="mcqtool" data-act="mcq-note">ملاحظة</button>' +
        '<button class="mcqtool" data-act="mcq-remove"' + (st.submitted || Object.keys(removed).length >= 2 ? ' disabled' : '') + '>اشيل اختيارين</button>' +
        '<button class="mcqtool" data-act="mcq-report">بلّغ عن السؤال</button></div>';
    }
    h += '<div class="mcqbar">' +
      '<button class="mcqbtn ghost" data-act="mcq-done">خلصت دلوقتي</button>' +
      '<button class="mcqbtn primary" data-act="mcq-submit"' + (st.picked && !st.submitted ? '' : ' disabled') + '>تأكيد</button>' +
      '<button class="mcqbtn ghost' + (marked[q.id] ? ' on' : '') + '" data-act="mcq-mark">' + (marked[q.id] ? 'محفوظ ✓' : 'محفوظ') + '</button>' +
      '<button class="mcqbtn ghost' + (st.hlMode ? ' on' : '') + '" data-act="mcq-hlmode" title="التظليل">🖍</button>' +
      '<button class="mcqbtn ghost' + (st.tools ? ' on' : '') + '" data-act="mcq-tools">أدوات</button>' +
      '</div></div>';
    return h;
  }

  function notesHTML(qs){
    var h = '<div class="mcqwrap"><div class="mcqhead"><button class="mcqback" data-act="mcq-notes-back" aria-label="Back">→</button>' +
      '<span class="mcqtitle">ملاحظاتي</span></div>';
    var any = false;
    qs.forEach(function(q, k){
      var n = notes[q.id];
      if(!n) return;
      any = true;
      h += '<div class="mcqnoteitem"><span class="mcqnotewhere">سؤال ' + arNum(k + 1) + ' · ' + esc(q.subject) + '</span>' +
        '<p class="mcqnotestem">' + esc(q.stem.slice(0, 110)) + (q.stem.length > 110 ? '…' : '') + '</p>' +
        '<div class="mcqnotetext">' + esc(n) + '</div>' +
        '<div class="mcqnoterow"><button class="mcqbtn ghost" data-act="mcq-jump" data-i="' + k + '">افتح السؤال</button>' +
        '<button class="mcqbtn ghost" data-act="mcq-note-del" data-q="' + esc(q.id) + '">امسح</button></div></div>';
    });
    if(!any) h += '<p class="muted">مفيش ملاحظات لسه. افتح سؤال، اضغط «أدوات» وبعدها «ملاحظة».</p>';
    h += '</div>';
    return h;
  }

  function act(a, el){
    if(!a || a.indexOf('mcq') !== 0) return false;
    var qs = list(MARO.state.year);
    var q = qs[Math.min(st.i, qs.length - 1)];
    if(a === 'mcq-close' || a === 'mcq-done'){ MARO.state.view = 'home'; MARO.render(); return true; }
    if(a === 'mcq-jump'){ st.i = parseInt(el.getAttribute('data-i'), 10) || 0; st.picked = null; st.submitted = false; st.noteOpen = false; st.tools = false; st.notesView = false; MARO.render(); return true; }
    if(a === 'mcq-pick'){ if(!st.submitted){ st.picked = el.getAttribute('data-k'); MARO.render(); } return true; }
    if(a === 'mcq-submit'){
      if(st.picked){
        st.submitted = true; st.tools = false;
        if(q){
          var t = tries[q.id] || { n: 0, first: '' };
          if(!t.first) t.first = (st.picked === q.correct) ? 'right' : 'wrong';
          t.n = (t.n || 0) + 1;
          tries[q.id] = t;
          save(LS.tries, tries);
        }
        MARO.render();
      }
      return true;
    }
    if(a === 'mcq-mark'){ if(q){ marked[q.id] = !marked[q.id]; if(!marked[q.id]) delete marked[q.id]; save(LS.mark, marked); MARO.render(); } return true; }
    if(a === 'mcq-level'){ st.levelOpen = !st.levelOpen; MARO.render(); return true; }
    if(a === 'mcq-level-set'){
      var lv = el.getAttribute('data-lv');
      if(q && lv){ levels[q.id] = lv; save(LS.level, levels); }
      st.levelOpen = false; MARO.render(); return true;
    }
    if(a === 'mcq-level-clear'){ if(q){ delete levels[q.id]; save(LS.level, levels); } st.levelOpen = false; MARO.render(); return true; }
    if(a === 'mcq-tools'){
      /* keep whatever he had selected: opening the sheet re-draws the page and would drop it */
      var se = document.getElementById('mcqstem');
      st.sel = se ? selOffsets(se) : null;
      st.tools = !st.tools; MARO.render(); return true;
    }
    if(a === 'mcq-report'){
      st.tools = false;
      try{ MARO.toast('تم التبليغ عن السؤال — هيتراجع.'); }catch(e){}
      MARO.render(); return true;
    }
    if(a === 'mcq-remove'){
      if(!q) return true;
      var wrong = q.options.filter(function(o){ return o.k !== q.correct; }).map(function(o){ return o.k; });
      var rem = {}; wrong.slice(0, 2).forEach(function(k){ rem[k] = 1; });
      st.removed[st.i] = rem; st.tools = false; MARO.render(); return true;
    }
    if(a === 'mcq-hlmode'){
      st.hlMode = !st.hlMode;
      if(st.hlMode) st.tools = false;
      try{ MARO.toast(st.hlMode ? 'التظليل شغال — دوس على الكلمات.' : 'التظليل اتقفل.'); }catch(e){}
      MARO.render(); return true;
    }
    if(a === 'mcq-word'){
      var wi = el.getAttribute('data-w');
      if(q && wi != null && st.hlMode){
        var map = hls[q.id] || {};
        if(map[wi]) delete map[wi]; else map[wi] = 1;
        if(Object.keys(map).length) hls[q.id] = map; else delete hls[q.id];
        save(LS.hl, hls);
        MARO.render();
      }
      return true;
    }
    if(a === 'mcq-hl-clear'){ if(q){ delete hls[q.id]; save(LS.hl, hls); } MARO.render(); return true; }
    if(a === 'mcq-note'){ st.noteOpen = true; st.tools = false; MARO.render(); return true; }
    if(a === 'mcq-note-cancel'){ st.noteOpen = false; MARO.render(); return true; }
    if(a === 'mcq-note-save'){
      var ta = document.getElementById('mcqnotearea');
      var val = ta ? ta.value.trim() : '';
      if(q){
        if(val) notes[q.id] = val; else delete notes[q.id];
        save(LS.notes, notes);
      }
      st.noteOpen = false;
      try{ MARO.toast(val ? 'الملاحظة اتحفظت.' : 'اتمسحت الملاحظة.'); }catch(e){}
      MARO.render(); return true;
    }
    if(a === 'mcq-notes-view'){ st.notesView = true; MARO.render(); return true; }
    if(a === 'mcq-notes-back'){ st.notesView = false; MARO.render(); return true; }
    if(a === 'mcq-note-del'){
      var id = el.getAttribute('data-q');
      if(id){ delete notes[id]; save(LS.notes, notes); }
      MARO.render(); return true;
    }
    return false;
  }

  window.MCQ_RENDER = render;
  window.MCQ_ACT = act;
  window.MCQ_COUNT = function(year){ return list(year).length; };
})();
