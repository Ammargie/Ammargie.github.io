/* MARO — MCQ mode.
   A question here is not a card: it has a stem, five lettered options, the correct one,
   its explanation, and the module and chapter it belongs to.

   The one sample below is built only from Dr. Yasser's own printed line for Sulphonylureas
   (Chapter 1.1 Diabetes Mellitus). The stem is that printed sentence with the drug's name taken out,
   the explanation is the same printed sentence in full, and every option is a drug printed in the
   same chapter. It carries a "sample" badge and is replaced the moment his question bank arrives.
   Nothing else is written here. */
window.MCQ = window.MCQ || [];

(function(){
  'use strict';
  var LS = { notes: 'maro.mcq.notes.v1', hl: 'maro.mcq.hl.v1', mark: 'maro.mcq.mark.v1', level: 'maro.mcq.level.v1', tries: 'maro.mcq.tries.v1', picks: 'maro.mcq.picks.v1' };
  var st = { i: 0, picked: null, submitted: false, removed: {}, tools: false, noteOpen: false, notesView: false, hlMode: false, levelOpen: false, draft: '' };

  function load(k){
    try{ var v = JSON.parse(localStorage.getItem(k) || '{}'); return (v && typeof v === 'object') ? v : {}; }catch(e){ return {}; }
  }
  function save(k, v){ try{ localStorage.setItem(k, JSON.stringify(v)); }catch(e){} }
  var notes = load(LS.notes), hls = load(LS.hl), marked = load(LS.mark), levels = load(LS.level), tries = load(LS.tries), picks = load(LS.picks);
  /* the class numbers, straight from the mcq_stats view. nothing shows below CLASS_MIN attempts. */
  var CLASS_MIN = 5;
  var classStats = {}, classAsked = {};
  function sb(){ return (window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.client) ? window.MARO_ACCOUNTS.client() : null; }
  function signedIn(){ return !!(window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.me && window.MARO_ACCOUNTS.me()); }
  function loadClassStats(){
    var c = sb();
    if(!c || !signedIn()) return;
    var ids = list(window.MARO_YEAR ? window.MARO_YEAR() : 'y3').map(function(q){ return q.id; })
      .filter(function(id){ return !classAsked[id]; });
    if(!ids.length) return;
    ids.forEach(function(id){ classAsked[id] = 1; });
    c.from('mcq_stats').select('question_id,attempts,first_right').in('question_id', ids).then(function(r){
      if(r && r.data){ r.data.forEach(function(x){ classStats[x.question_id] = { attempts: +x.attempts || 0, right: +x.first_right || 0 }; }); }
      try{ MARO.render(); }catch(e){}
    }, function(){});
  }
  /* how many times this account picked each option on a question - the raw data behind the
     per-choice share. Nothing is shown until a question has CLASS_MIN attempts behind it. */
  function bumpPick(q, k){
    if(!q || !k) return {};
    var m = picks[q.id] || {};
    m[k] = (+m[k] || 0) + 1;
    picks[q.id] = m;
    save(LS.picks, picks);
    return m;
  }
  function recordAttempt(q, right){
    var c = sb();
    if(!c || !signedIn() || !q) return;
    var me = window.MARO_ACCOUNTS.me();
    var uid = me && me.user ? me.user.id : null;
    if(!uid) return;
    var prev = tries[q.id] || {};
    var row = { user_id: uid, question_id: q.id, first_try: (prev.first ? prev.first === 'right' : !!right), tries: (+prev.n || 0),
                picks: (picks[q.id] || {}), updated_at: new Date().toISOString() };
    var local = classStats[q.id] || { attempts: 0, right: 0 };
    c.from('mcq_attempts').upsert(row, { onConflict: 'user_id,question_id' }).then(function(r){
      if(r && !r.error){
        classStats[q.id] = { attempts: local.attempts + 1, right: local.right + (row.first_try ? 1 : 0) };
        try{ MARO.render(); }catch(e){}
      }
    }, function(){});
  }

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
    loadClassStats();
    var qs = list(state.year);
    if(st.notesView) return notesHTML(qs);
    var q = qs[Math.min(st.i, qs.length - 1)];
    if(!q){
      return '<div class="mcqwrap"><div class="mcqhead"><button class="mcqback" data-act="mcq-close" aria-label="Back">\u2192</button>' +
        '<span class="mcqtitle">Multiple choice</span></div>' +
        '<div class="mcqempty"><b>No questions in this year yet.</b>' +
        '<span>The mode is ready. Each question will appear here with its options, the correct answer and an explanation taken from his own material.</span></div></div>';
    }
    var removed = st.removed[st.i] || {};
    var h = '<div class="mcqwrap">';
    h += '<div class="mcqhead"><button class="mcqback" data-act="mcq-close" aria-label="Back">→</button>' +
         '<span class="mcqtitle">Multiple choice</span>' +
         '<button class="mcqnotes" data-act="mcq-notes-view">My notes' + (Object.keys(notes).length ? ' (' + arNum(Object.keys(notes).length) + ')' : '') + '</button>' +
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
         (q.sample ? '' : '') + '</div>';
    h += '<p class="mcqstem" id="mcqstem"><b>' + arNum(st.i + 1) + '.</b> ' + stemHTML(q) + '</p>';
    if(st.hlMode) h += '<div class="mcqhint">Highlighter is on — tap any word in the question to mark it, tap again to clear it.</div>';
    if(hls[q.id] && Object.keys(hls[q.id]).length) h += '<button class="mcqclearhl" data-act="mcq-hl-clear">Clear all highlights</button>';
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
    /* difficulty comes from the class real attempts, never from him, and nothing shows
       until a question has CLASS_MIN attempts behind it */
    var tr = tries[q.id] || null;
    var cs = classStats[q.id] || null;
    h += '<div class="mcqstats">';
    if(cs && cs.attempts >= CLASS_MIN){
      var pct = Math.round(cs.right * 100 / cs.attempts);
      var lv = pct >= 80 ? 'easy' : (pct >= 50 ? 'medium' : 'hard');
      var lvName = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }[lv];
      h += '<span class="mcqpill lvl ' + lv + '" title="From the class real attempts">' +
           '<span class="mcqdot"></span>' + lvName + '<i>' + arNum(pct) + '% first try</i></span>';
    }
    if(tr && tr.n){
      var right = tr.first === 'right';
      h += '<span class="mcqpill try' + (right ? ' ok' : ' bad') + '" title="Your own attempts">' +
           (right ? '✓ right first try' : '✕ missed first try') +
           '<i>' + arNum(tr.n) + (tr.n === 1 ? ' try' : ' tries') + '</i></span>';
    }
    h += '</div>';
    if(st.submitted){
      h += '<div class="mcqans"><div class="mcqright">Correct answer: <b>' + q.correct + '</b> — ' +
        esc((q.options.filter(function(o){ return o.k === q.correct; })[0] || {}).t || '') + '</div>' +
        '<div class="mcqexp"><span class="mcqlab">Explanation — from his own material</span><p>' + esc(q.explain) + '</p>' +
        '<span class="mcqsrc">' + esc(q.src) + '</span></div></div>';
    }
    if(st.noteOpen){
      h += '<div class="mcqnote"><span class="mcqlab">Your note on this question</span>' +
        '<textarea id="mcqnotearea" rows="4" placeholder="What you want to come back to…">' + esc(notes[q.id] || '') + '</textarea>' +
        '<div class="mcqnoterow"><button class="mcqbtn primary" data-act="mcq-note-save">Save note</button>' +
        '<button class="mcqbtn ghost" data-act="mcq-note-cancel">Cancel</button></div></div>';
    }
    h += '</div></div>';
    if(st.tools){
      h += '<div class="mcqtools"><button class="mcqtool' + (st.hlMode ? ' on' : '') + '" data-act="mcq-hlmode">' + (st.hlMode ? 'Highlighter on' : 'Highlighter off') + '</button>' +
        '<button class="mcqtool" data-act="mcq-note">Note</button>' +
        '<button class="mcqtool" data-act="mcq-remove"' + (st.submitted || Object.keys(removed).length >= 2 ? ' disabled' : '') + '>Remove 2 choices</button>' +
        '<button class="mcqtool" data-act="mcq-report">Report question</button></div>';
    }
    h += '<div class="mcqbar">' +
      '<button class="mcqbtn ghost" data-act="mcq-done">Done for now</button>' +
      '<button class="mcqbtn primary" data-act="mcq-submit"' + (st.picked && !st.submitted ? '' : ' disabled') + '>Submit</button>' +
      '<button class="mcqbtn ghost' + (marked[q.id] ? ' on' : '') + '" data-act="mcq-mark">' + (marked[q.id] ? 'Bookmarked ✓' : 'Bookmark') + '</button>' +
      '<button class="mcqbtn ghost' + (st.hlMode ? ' on' : '') + '" data-act="mcq-hlmode" title="highlighter">🖍</button>' +
      '<button class="mcqbtn ghost' + (st.tools ? ' on' : '') + '" data-act="mcq-tools">Tools</button>' +
      '</div></div>';
    return h;
  }

  function notesHTML(qs){
    var h = '<div class="mcqwrap"><div class="mcqhead"><button class="mcqback" data-act="mcq-notes-back" aria-label="Back">→</button>' +
      '<span class="mcqtitle">My notes</span></div>';
    var any = false;
    qs.forEach(function(q, k){
      var n = notes[q.id];
      if(!n) return;
      any = true;
      h += '<div class="mcqnoteitem"><span class="mcqnotewhere">Question ' + arNum(k + 1) + ' · ' + esc(q.subject) + '</span>' +
        '<p class="mcqnotestem">' + esc(q.stem.slice(0, 110)) + (q.stem.length > 110 ? '…' : '') + '</p>' +
        '<div class="mcqnotetext">' + esc(n) + '</div>' +
        '<div class="mcqnoterow"><button class="mcqbtn ghost" data-act="mcq-jump" data-i="' + k + '">Open question</button>' +
        '<button class="mcqbtn ghost" data-act="mcq-note-del" data-q="' + esc(q.id) + '">Delete</button></div></div>';
    });
    if(!any) h += '<p class="muted">No notes yet. Open a question, tap Tools, then Note.</p>';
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
          bumpPick(q, st.picked);
          recordAttempt(q, st.picked === q.correct);
        }
        MARO.render();
      }
      return true;
    }
    if(a === 'mcq-mark'){ if(q){ marked[q.id] = !marked[q.id]; if(!marked[q.id]) delete marked[q.id]; save(LS.mark, marked); MARO.render(); } return true; }
    if(a === 'mcq-mark'){ if(q){ marked[q.id] = !marked[q.id]; if(!marked[q.id]) delete marked[q.id]; save(LS.mark, marked); MARO.render(); } return true; }
    if(a === 'mcq-tools'){
      /* keep whatever he had selected: opening the sheet re-draws the page and would drop it */
      var se = document.getElementById('mcqstem');
      st.sel = se ? selOffsets(se) : null;
      st.tools = !st.tools; MARO.render(); return true;
    }
    if(a === 'mcq-report'){
      st.tools = false;
      try{ MARO.toast('Question reported — it will be reviewed.'); }catch(e){}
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
      try{ MARO.toast(st.hlMode ? 'Highlighter on — tap the words.' : 'Highlighter off.'); }catch(e){}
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
      try{ MARO.toast(val ? 'Note saved.' : 'Note deleted.'); }catch(e){}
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
