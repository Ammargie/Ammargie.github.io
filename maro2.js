/* MARO — the account layer on top of the deck: profile menu, settings extras, rank, goals,
   statistics, history and library. Everything here reads the deck through window.MARO and
   stores its own state through the account snapshot, so it follows him to any phone. */
(function(){
'use strict';
var MARO = window.MARO;
if(!MARO) return;

/* ------------------------------------------------------------------ */
/* points: the only place the formula lives. change the numbers here.  */
var POINTS = { cardKnown: 2, mcqAnswered: 1, mcqCorrect: 5 };
/* ------------------------------------------------------------------ */

var TIERS = [
  { name: 'Orbit',   at: 0 },
  { name: 'Moon',    at: 100 },
  { name: 'Mercury', at: 250 },
  { name: 'Venus',   at: 500 },
  { name: 'Earth',   at: 900 },
  { name: 'Mars',    at: 1400 },
  { name: 'Jupiter', at: 2000 },
  { name: 'Saturn',  at: 2800 },
  { name: 'Uranus',  at: 3800 },
  { name: 'Neptune', at: 5000 }
];
var BOARD_MIN = 5;          /* no leaderboard until this many real accounts share the year */

var DEF = { ghost: false, theme: 'dark', font: 100, tapExplain: false, tapTwice: false, explLang: 'en', repeatMistakes: false };
var prefs = {};
Object.keys(DEF).forEach(function(k){ prefs[k] = DEF[k]; });
var goal = null;
var applying = false;

function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
function byId(id){ return document.getElementById(id); }
function me(){ return (window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.profile) ? window.MARO_ACCOUNTS.profile() : null; }
function client(){ return (window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.client) || null; }
function signedIn(){ return !!(window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.me && window.MARO_ACCOUNTS.me()); }
function push(){ if(!applying && window.MARO_ONCHANGE) window.MARO_ONCHANGE(); }

/* ---------------- preferences ---------------- */
function readLocal(){
  try{ var raw = localStorage.getItem('maro.prefs.v1'); if(raw){ var o = JSON.parse(raw) || {}; Object.keys(DEF).forEach(function(k){ if(o[k] !== undefined) prefs[k] = o[k]; }); } }catch(e){}
}
function savePrefs(silent){
  try{ localStorage.setItem('maro.prefs.v1', JSON.stringify(prefs)); }catch(e){}
  applyPrefs();
  if(!silent) push();
}
var lastTheme = null;
function applyPrefs(){
  var want = prefs.theme === 'light' ? 'light' : 'dark';
  if(MARO.theme) MARO.theme(want);
  if(lastTheme !== null && lastTheme !== want){ setTimeout(function(){ try{ MARO.render(); }catch(e){} }, 0); }
  lastTheme = want;
  var f = Math.max(90, Math.min(140, +prefs.font || 100));
  try{ document.body.style.zoom = (f === 100 ? '' : (f / 100)); }catch(e){}
  var b = byId('themeBtn');
  if(b) b.textContent = prefs.theme === 'dark' ? 'Light' : 'Dark';
}
window.MARO_PREFS = function(){ return prefs; };
window.MARO_SET_PREFS = function(o){
  if(!o) return;
  applying = true;
  Object.keys(DEF).forEach(function(k){ if(o[k] !== undefined) prefs[k] = o[k]; });
  savePrefs(true);
  applying = false;
};

/* ---------------- goal ---------------- */
function readGoal(){ try{ var raw = localStorage.getItem('maro.goal.v1'); goal = raw ? JSON.parse(raw) : null; }catch(e){ goal = null; } }
function saveGoal(silent){
  try{ localStorage.setItem('maro.goal.v1', JSON.stringify(goal)); }catch(e){}
  if(!silent) push();
}
window.MARO_GOAL = function(){ return goal; };
window.MARO_SET_GOAL = function(g){
  applying = true; goal = g || null; saveGoal(true); applying = false;
};

/* ---------------- deck helpers ---------------- */
function yearCards(){ return (window.MARO_YEAR_CARDS ? window.MARO_YEAR_CARDS() : MARO.cards()); }
function statusOf(){ var l = MARO.local() || {}; return l.status || {}; }
function yearName(){ return (window.YEARS_BY && MARO_YEAR()) ? window.YEARS_BY(window.MARO_YEAR()).name : 'your year'; }
function MARO_YEAR(){ return window.MARO_YEAR ? window.MARO_YEAR() : 'y3'; }
function tally(){
  var t = window.MCQ_TALLY ? window.MCQ_TALLY() : { answered: 0, correct: 0 };
  return { answered: t.answered || 0, correct: t.correct || 0 };
}
function pointsNow(){
  var st = statusOf(), known = 0;
  Object.keys(st).forEach(function(k){ if(st[k] === 'known') known++; });
  var t = tally();
  return Math.round(known * POINTS.cardKnown + t.answered * POINTS.mcqAnswered + t.correct * POINTS.mcqCorrect);
}
function tierOf(p){
  var cur = TIERS[0], next = null;
  for(var i = 0; i < TIERS.length; i++){
    if(p >= TIERS[i].at) cur = TIERS[i];
    if(p < TIERS[i].at){ next = TIERS[i]; break; }
  }
  return { cur: cur, next: next };
}
function goalProgress(g){
  if(!g) return null;
  var st = statusOf();
  var cards = yearCards().filter(function(c){ return (g.chaps || []).indexOf(c.chapter) > -1; });
  var done = cards.filter(function(c){ return st[c.id] === 'known'; }).length;
  var total = +g.target > 0 ? +g.target : cards.length;
  return { done: Math.min(done, total), total: total, cards: cards.length };
}

/* ---------------- css ---------------- */
var css = ''
+ '.acctmenu{position:fixed;z-index:95;inset:0;background:rgba(10,10,10,.35)}'
+ '.amenu{position:absolute;top:64px;inset-inline-end:12px;width:246px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:8px;box-shadow:0 18px 40px rgba(0,0,0,.35)}'
+ '.amenu button{display:flex;align-items:center;gap:11px;width:100%;background:none;border:0;font-family:inherit;font-size:14.5px;font-weight:800;color:inherit;padding:11px 12px;border-radius:12px;cursor:pointer;text-align:start}'
+ '.amenu button:hover{background:var(--card-2)}'
+ '.amenu .ic{width:30px;height:30px;border-radius:9px;background:var(--card-2);border:1px solid var(--line);display:flex;align-items:center;justify-content:center;font-size:14px}'
+ '.amenu .sep{height:1px;background:var(--line);margin:6px 8px}'
+ '.amenu .badge{margin-inline-start:auto;font-size:11px;font-weight:900;color:#fff;background:#b3261e;border-radius:999px;padding:2px 7px}'
+ '.rankhead{display:flex;flex-direction:column;gap:6px;padding:18px 16px;border-radius:18px;border:1px solid var(--line);background:linear-gradient(160deg,var(--card-2),var(--card))}'
+ '.rankhead .lab{font-size:11px;font-weight:900;letter-spacing:.7px;text-transform:uppercase;color:var(--muted)}'
+ '.rankhead .tier{font-size:30px;font-weight:900;letter-spacing:-.5px}'
+ '.rankhead .pts{font-size:15px;font-weight:800;color:var(--muted)}'
+ '.rbar{height:10px;border-radius:999px;background:var(--track);overflow:hidden;margin:10px 0 6px}'
+ '.rbar span{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,var(--teal),var(--gold,#c9a227))}'
+ '.rladder{display:flex;flex-direction:column;gap:6px;margin-top:10px}'
+ '.rladder .row{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;border:1px solid var(--line);background:var(--card-2);font-size:13.5px;font-weight:800}'
+ '.rladder .row.on{border-color:var(--teal);background:var(--teal-soft);color:var(--teal-d)}'
+ '.rladder .row .n{margin-inline-start:auto;font-size:12px;color:var(--muted);font-weight:800}'
+ '/* goals: one calm card, rows with real padding, no chip wall */'
+ '.glist{display:flex;flex-direction:column;margin-top:6px}'
+ '.gitem{border:0;border-top:1px solid var(--line);background:none;border-radius:0}'
+ '.ghead{display:flex;align-items:center;gap:12px;padding:16px 2px}'
+ '.gchev{width:24px;height:24px;border:0;background:none;color:var(--muted);font-size:16px;font-weight:900;cursor:pointer;line-height:1;flex:0 0 auto}'
+ '.gname{flex:1;min-width:0;border:0;background:none;font-family:inherit;color:inherit;text-align:start;cursor:pointer;display:flex;flex-direction:column;gap:3px}'
+ '.gname b{font-size:15.5px;font-weight:800;letter-spacing:-.1px}'
+ '.gname span{font-size:12.5px;color:var(--muted);font-weight:700}'
+ '.gbox{width:30px;height:30px;border-radius:10px;border:1px solid var(--line);background:var(--card-2);color:var(--teal-d);font-size:14px;font-weight:900;cursor:pointer;flex:0 0 auto}'
+ '.gbox.on{background:var(--teal-soft);border-color:var(--teal)}'
+ '.gbox.some{border-color:var(--teal);background:var(--card-2)}'
+ '.gchaps{display:flex;flex-direction:column;padding:2px 0 10px}'
+ '.gchap{display:flex;align-items:center;gap:12px;padding:12px 2px 12px 36px;border:0;border-top:1px solid var(--line);background:none;font-family:inherit;color:inherit;font-size:14px;font-weight:700;text-align:start;cursor:pointer}'
+ '.gchap .cb{width:20px;height:20px;border-radius:6px;border:1px solid var(--line);background:var(--card-2);font-size:11px;font-weight:900;display:flex;align-items:center;justify-content:center;color:var(--teal-d);flex:0 0 auto}'
+ '.gchap .cb.on{background:var(--teal-soft);border-color:var(--teal)}'
+ '.gchap .cn{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.35}'
+ '.gchap .cc{font-size:12px;color:var(--muted);font-weight:800;flex:0 0 auto}'
+ '/* settings rows: label left, control right, one thing per row */'
+ '.setrow{display:flex;align-items:center;gap:14px;padding:16px 2px;border-bottom:1px solid var(--line)}'
+ '.setrow:last-of-type{border-bottom:0}'
+ '.setrow .st{flex:1;min-width:0}'
+ '.setrow .st b{display:block;font-size:15px;font-weight:800;letter-spacing:-.1px}'
+ '.setrow .st span{display:block;font-size:12.5px;color:var(--muted);line-height:1.5;margin-top:3px}'
+ '.segsm{display:flex;gap:8px;margin-top:10px;max-width:280px}'
+ '.segsm button{flex:1;min-height:42px;border-radius:12px;border:1px solid var(--line);background:var(--card-2);font-family:inherit;font-weight:800;font-size:13.5px;color:inherit;cursor:pointer}'
+ '.segsm button.on{border-color:var(--teal);background:var(--teal-soft);color:var(--teal-d)}'
+ '.frow{display:flex;align-items:center;gap:12px;margin-top:12px}'
+ '.frow input[type=range]{flex:1;min-width:0}'
+ '.frow b{font-size:13.5px;font-weight:900;min-width:46px;text-align:end}'
+ '.sw{width:54px;height:32px;border-radius:999px;border:1px solid var(--line);background:var(--track);position:relative;cursor:pointer;flex:0 0 auto}'
+ '.sw i{position:absolute;top:3px;inset-inline-start:3px;width:24px;height:24px;border-radius:50%;background:#fff;transition:inset-inline-start .15s}'
+ '.sw.on{background:var(--teal);border-color:var(--teal)}'
+ '.sw.on i{inset-inline-start:27px}'
+ '/* year picker: quiet rows */'
+ '.ysel{display:flex;flex-direction:column;margin-top:4px}'
+ '.ysel .yopt{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;background:none;border:0;border-top:1px solid var(--line);border-radius:0;padding:16px 2px;margin:0;font-family:inherit;color:inherit;cursor:pointer;text-align:start}'
+ '.ysel .yopt.on{background:none;color:var(--teal-d)}'
+ '.ysel .yopt .yname{font-size:15.5px;font-weight:800}'
+ '.ysel .yopt .ycount{font-size:12.5px;font-weight:700;color:var(--muted)}'
+ '.ysel .yopt.on .yname::after{content:" \\2713";color:var(--teal)}'
+ '.goalcard{display:flex;flex-direction:column;gap:6px;padding:14px 16px;border-radius:16px;border:1px solid var(--line);background:var(--card);margin:0 0 14px}'
+ '.goalcard .st{display:flex;flex-direction:column;gap:2px}'
+ '.vtitle{display:flex;flex-direction:column;align-items:center;gap:2px;margin:2px 0 6px}'
+ '.vtitle .vwrap{font-family:\'Noto Naskh Arabic\',\'Noto Sans Arabic\',\'Geeza Pro\',\'Cairo\',system-ui,sans-serif;font-size:22px;font-weight:800;color:var(--ink);direction:rtl;unicode-bidi:isolate}'
+ '.vtitle .vref{font-size:11.5px;font-weight:800;color:var(--muted);letter-spacing:.4px}'
+ '.mline{text-align:center;font-size:13.5px;font-weight:700;color:var(--muted);margin:0 0 10px}'
+ '.climb{width:100%;height:auto;display:block;margin:2px 0 8px}'
+ '.climb .mnt{fill:var(--card-2);stroke:none}'
+ '.climb .ridge{fill:none;stroke:var(--line);stroke-width:2}'
+ '.climb .ground{fill:var(--track);opacity:.5}'
+ '.climb .stn{fill:var(--track);stroke:var(--line);stroke-width:1.5}'
+ '.climb .stn.on{fill:var(--teal);stroke:var(--teal-d)}'
+ '.climb .flag line{stroke:var(--teal);stroke-width:2.5}'
+ '.climb .flag path{fill:var(--teal)}'
+ '.climb .climber{transition:transform .6s cubic-bezier(.2,.7,.2,1)}'
+ '.climb .climber .head{fill:var(--ink)}'
+ '.climb .climber .body{fill:none;stroke:var(--ink);stroke-width:2.2;stroke-linecap:round}'
+ '.climb .climber.step .head{animation:hop .6s ease}'
+ '@keyframes hop{0%{transform:translateY(0)}45%{transform:translateY(-6px)}100%{transform:translateY(0)}}'
+ '.climb .conf{fill:var(--teal);opacity:.9;animation:fall 1.6s ease-in forwards}'
+ '.climb .conf.c1{animation-delay:.1s}.climb .conf.c2{animation-delay:.2s}.climb .conf.c3{animation-delay:.3s}.climb .conf.c4{animation-delay:.15s}.climb .conf.c5{animation-delay:.25s}'
+ '@keyframes fall{0%{transform:translateY(0) rotate(0);opacity:1}100%{transform:translateY(26px) rotate(160deg);opacity:0}}'
+ '.rankhead .rrow{display:flex;align-items:baseline;justify-content:space-between;gap:10px}'
+ '.stlist{display:flex;flex-direction:column;gap:4px}'
+ '.strow{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:10px;font-size:13.5px;font-weight:800;color:var(--muted)}'
+ '.strow.on{background:var(--teal-soft);color:var(--teal-d)}'
+ '.strow.done{color:var(--ink)}'
+ '.strow .sdot{width:8px;height:8px;border-radius:50%;background:var(--track);flex:0 0 auto}'
+ '.strow.on .sdot,.strow.done .sdot{background:var(--teal)}'
+ '.strow .sn{margin-inline-start:auto;font-size:12px;font-weight:800;color:var(--muted)}'
+ '.goalcard .gt{font-size:12px;font-weight:900;letter-spacing:.6px;text-transform:uppercase;color:var(--muted)}'
+ '.goalcard .gv{font-size:15px;font-weight:900}'
+ '.setrow{display:flex;align-items:center;gap:12px;padding:12px 2px;border-bottom:1px solid var(--line)}'
+ '.setrow:last-child{border-bottom:0}'
+ '.setrow .st{flex:1;min-width:0}'
+ '.setrow .st b{display:block;font-size:14.5px}'
+ '.setrow .st span{display:block;font-size:12.5px;color:var(--muted);line-height:1.45;margin-top:2px}'
+ '.sw{width:52px;height:30px;border-radius:999px;border:1px solid var(--line);background:var(--track);position:relative;cursor:pointer;flex:0 0 auto}'
+ '.sw i{position:absolute;top:3px;inset-inline-start:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:inset-inline-start .15s}'
+ '.sw.on{background:var(--teal);border-color:var(--teal)}'
+ '.sw.on i{inset-inline-start:25px}'
+ '.segsm{display:flex;gap:6px;margin-top:8px}'
+ '.segsm button{flex:1;min-height:38px;border-radius:11px;border:1px solid var(--line);background:var(--card-2);font-family:inherit;font-weight:800;font-size:13px;color:inherit;cursor:pointer}'
+ '.segsm button.on{border-color:var(--teal);background:var(--teal-soft);color:var(--teal-d)}'
+ '.frow{display:flex;align-items:center;gap:10px;margin-top:10px}'
+ '.frow input[type=range]{flex:1}'
+ '.hrow{display:flex;gap:10px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line);font-size:13.5px}'
+ '.hrow:last-child{border-bottom:0}'
+ '.hrow .hn{flex:1;min-width:0;font-weight:700}'
+ '.hrow .hk{font-size:11.5px;font-weight:800;color:var(--muted);white-space:nowrap}'
+ '.hrow .hy{font-size:11.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:var(--card-2);border:1px solid var(--line)}'
+ '.hrow .hy.known{color:#1c7a44}'
+ '.hrow .hy.forgot{color:#b3261e}';
(function(){ var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); })();

/* ---------------- account menu ---------------- */
function menuHTML(){
  var un = 0;
  try{ un = (window.MARO_NEWS_UNREAD && window.MARO_NEWS_UNREAD()) || 0; }catch(e){}
  var rows = [
    ['account', '\u25CB', 'My profile'],
    ['stats', '\u25A4', 'Statistics'],
    ['history', '\u25D4', 'History'],
    ['library', '\u25A3', 'My Library'],
    ['news', '\u25C9', 'Notifications', un ? '<span class="badge">' + un + '</span>' : ''],
    ['sep'],
    ['rank', '\u2726', 'Rank'],
    ['goals', '\u25CE', 'Goals']
  ];
  return '<div class="acctmenu" data-b="menu-close"><div class="amenu" data-b="menu-stop">' +
    rows.map(function(r){
      if(r[0] === 'sep') return '<div class="sep"></div>';
      return '<button type="button" data-b="menu-go" data-view="' + r[0] + '"><span class="ic">' + r[1] + '</span>' + r[2] + (r[3] || '') + '</button>';
    }).join('') + '</div></div>';
}
function openMenu(){
  if(byId('acctmenu')) return;
  var d = document.createElement('div');
  d.id = 'acctmenu';
  d.innerHTML = menuHTML();
  document.body.appendChild(d);
}
function closeMenu(){ var d = byId('acctmenu'); if(d) d.remove(); }

/* ---------------- settings extras ---------------- */
function swRow(key, title, sub){
  return '<div class="setrow"><span class="st"><b>' + title + '</b><span>' + sub + '</span></span>' +
    '<button type="button" class="sw' + (prefs[key] ? ' on' : '') + '" data-b="pref" data-k="' + key + '" aria-pressed="' + (!!prefs[key]) + '"><i></i></button></div>';
}
window.MARO_SETTINGS_EXTRA = function(){
  var h = '';
  h += '<div class="panel"><h2>Appearance</h2>' +
    swRow('ghost', 'Ghost mode', 'Hide me from the leaderboard.') +
    '<div class="setrow"><span class="st"><b>Theme</b><span>Applies instantly and saves to your account.</span>' +
      '<span class="segsm"><button type="button" class="' + (prefs.theme === 'light' ? 'on' : '') + '" data-b="theme" data-v="light">Light</button>' +
      '<button type="button" class="' + (prefs.theme === 'dark' ? 'on' : '') + '" data-b="theme" data-v="dark">Dark</button></span></span></div>' +
    '<div class="setrow"><span class="st"><b>Font size</b><span>Scales the text across the whole site.</span>' +
      '<span class="frow"><input type="range" min="90" max="140" step="5" value="' + (+prefs.font || 100) + '" data-b="font">' +
      '<b id="fontval">' + (+prefs.font || 100) + '%</b></span></span></div>' +
    '<div class="row" style="margin-top:12px"><button class="btn ghost" data-b="reset-appearance">Reset appearance</button></div></div>';

  h += '<div class="panel"><h2>Studying</h2>' +
    swRow('tapExplain', 'Tap to show the explanation', 'After you answer, keep the explanation hidden until you tap to reveal it.') +
    swRow('tapTwice', 'Tap twice to choose an answer', 'The first tap selects a choice, the second tap confirms it.') +
    '<div class="setrow"><span class="st"><b>Explanation language</b><span>The explanation under each question. The interface stays English.</span>' +
      '<span class="segsm"><button type="button" class="' + (prefs.explLang === 'en' ? 'on' : '') + '" data-b="expl" data-v="en">English</button>' +
      '<button type="button" class="' + (prefs.explLang === 'ar' ? 'on' : '') + '" data-b="expl" data-v="ar">Arabic</button></span></span></div>' +
    swRow('repeatMistakes', 'Repeat my mistakes in this session', 'Every question you miss goes to the end of the set and keeps coming back until you solve it.') +
    '</div>';
  return h;
};

/* ---------------- views ---------------- */
function statsView(){
  var cards = yearCards(), st = statusOf();
  var known = 0, forgot = 0, hard = 0;
  cards.forEach(function(c){ if(st[c.id] === 'known') known++; if(st[c.id] === 'forgot') forgot++; });
  try{ hard = (MARO.hard() || []).length; }catch(e){}
  var pct = cards.length ? Math.round(known * 100 / cards.length) : 0;
  var h = '<h1>Statistics</h1>';
  h += '<div class="panel"><h2>' + esc(yearName()) + '</h2>' +
    '<div class="stats"><div class="stat"><div class="nums">' +
      '<div class="num"><b>' + known + '</b><span>Known</span></div>' +
      '<div class="num"><b>' + forgot + '</b><span>Missed</span></div>' +
      '<div class="num"><b>' + (cards.length - known) + '</b><span>Left</span></div>' +
      '<div class="num"><b>' + hard + '</b><span>Hard</span></div>' +
    '</div><div class="mini"><span style="width:' + pct + '%"></span></div></div></div>' +
    '<p class="muted" style="margin-top:10px">' + pct + '% of this year is known. These numbers are on your account, so they follow you to any phone.</p></div>';
  var g = goalProgress(goal);
  if(g) h += '<div class="panel"><h2>Your goal</h2>' + goalLine(g) + '</div>';
  h += '<div class="panel"><h2>Points</h2><p class="muted">Points come from cards you mark known and questions you solve. <b>' + pointsNow() + '</b> so far.</p></div>';
  h += '<div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  return h;
}
function historyView(){
  var st = statusOf(), at = (MARO.local() || {}).at || {};
  var cards = yearCards(), byId = {};
  cards.forEach(function(c){ byId[c.id] = c; });
  var rows = Object.keys(at).filter(function(id){ return byId[id]; }).map(function(id){ return { c: byId[id], t: +at[id] || 0, s: st[id] }; })
    .sort(function(a, b){ return b.t - a.t; }).slice(0, 60);
  var h = '<h1>History</h1>';
  if(!rows.length) return h + '<div class="panel"><p class="muted">Nothing here yet. Mark a card known or missed and it shows up here.</p></div>' +
    '<div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  var day = '';
  h += '<div class="panel">';
  rows.forEach(function(r){
    var d = new Date(r.t);
    var key = d.toDateString();
    if(key !== day){
      day = key;
      h += '<div class="gt" style="font-size:11px;font-weight:900;letter-spacing:.6px;text-transform:uppercase;color:var(--muted);margin:10px 0 4px">' +
        esc(key === new Date().toDateString() ? 'Today' : key) + '</div>';
    }
    h += '<div class="hrow"><span class="hn">' + esc(r.c.name || r.c.chapter || '') + '<br><span class="hk">' + esc(MARO.kindInfo(r.c.kind).label) + '</span></span>' +
      '<span class="hy ' + (r.s === 'known' ? 'known' : 'forgot') + '">' + (r.s === 'known' ? 'Known' : 'Missed') + '</span></div>';
  });
  h += '</div><div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  return h;
}
function libraryView(){
  var mine = ((MARO.local() || {}).cards) || [];
  var hard = [];
  try{ hard = MARO.hard() || []; }catch(e){}
  var h = '<h1>My Library</h1>';
  h += '<div class="panel"><h2>Your own cards</h2>';
  h += mine.length ? '<ul class="mine">' + mine.map(function(c){
      return '<li><span class="t"><b>' + esc(MARO.kindInfo(c.kind).label) + '</b>' + esc(c.q) + '</span></li>';
    }).join('') + '</ul>' : '<p class="muted">No cards of your own yet. Add one from the home screen.</p>';
  h += '</div>';
  h += '<div class="panel"><h2>Hard cards</h2><p class="muted">' + hard.length + ' cards marked hard in this year.</p>' +
    '<div class="row"><button class="btn secondary" data-act="sheet">Hard sheet + PDF</button></div></div>';
  h += '<div class="panel"><h2>My mistakes</h2><div class="row"><button class="btn secondary" data-act="open" data-kind="review">Open my mistakes</button></div></div>';
  h += '<div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  return h;
}
function goalLine(g){
  var p = goalProgress(g) || { done: 0, total: 0 };
  var pct = p.total ? Math.round(p.done * 100 / p.total) : 0;
  return '<div class="goalcard"><span class="gt">Your goal</span>' +
    '<span class="gv">' + esc((g.chaps || []).length) + ' chapters · target ' + p.total + '</span>' +
    '<div class="rbar"><span style="width:' + pct + '%"></span></div>' +
    '<span class="muted" style="font-size:13px">' + p.done + ' of ' + p.total + ' done · ' + pct + '%</span></div>';
}
/* the climb: one mountain, ten stations, a character that steps up as points come in */
var LINES = [
  'One more station today, ya doctor.',
  'Small steps, every day.',
  'You are closer than you were yesterday.',
  'Keep the pace, do not rush it.',
  'The summit is a habit, not a night.',
  'Review what you missed, then climb.'
];
var lastPoints = null, stepUp = false;
function mountainSVG(tierIndex, frac){
  var W = 340, H = 210, top = 26, base = 190;
  var n = TIERS.length - 1;
  var yOf = function(i){ return base - (base - top) * (i / n); };
  var xOf = function(i){ return 22 + (W - 44) * (i / n); };
  var pts = [];
  for(var i = 0; i <= n; i++){ pts.push([xOf(i), yOf(i)]); }
  var ridge = pts.map(function(p, i){ return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
  var back = 'M6 ' + base + ' L' + (W - 6) + ' ' + base + ' L' + (W - 6) + ' ' + (base + 6) + ' L6 ' + (base + 6) + ' Z';
  var cy = yOf(tierIndex) - (yOf(tierIndex) - (TIERS[tierIndex + 1] ? yOf(tierIndex + 1) : yOf(tierIndex))) * frac;
  var cx = xOf(tierIndex) + ((xOf(tierIndex + 1) || xOf(tierIndex)) - xOf(tierIndex)) * frac;
  var steps = '';
  for(var k = 0; k <= n; k++){
    var p = pts[k], on = k <= tierIndex;
    steps += '<circle class="stn' + (on ? ' on' : '') + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (k === tierIndex ? 5.5 : 3.6) + '"/>';
  }
  var flag = (tierIndex >= TIERS.length - 1) ? '<g class="flag"><line x1="' + pts[n][0] + '" y1="' + pts[n][1] + '" x2="' + pts[n][0] + '" y2="' + (pts[n][1] - 26) + '"/><path d="M' + pts[n][0] + ' ' + (pts[n][1] - 26) + ' l18 6 l-18 6 z"/></g>' : '';
  var conf = '';
  if(tierIndex >= TIERS.length - 1){
    for(var c = 0; c < 12; c++){
      conf += '<rect class="conf c' + c + '" x="' + (pts[n][0] + (c % 6) * 6 - 15) + '" y="' + (pts[n][1] - 40) + '" width="4" height="7" rx="1"/>';
    }
  }
  return '<svg class="climb" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Your climb">' +
    '<path class="mnt" d="' + ridge + ' L' + (W - 6) + ' ' + (base + 6) + ' L6 ' + (base + 6) + ' Z"/>' +
    '<path class="ridge" d="' + ridge + '"/>' +
    '<path class="ground" d="' + back + '"/>' +
    steps + flag +
    '<g class="climber' + (stepUp ? ' step' : '') + '" style="transform:translate(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px)">' +
      '<circle class="head" cx="0" cy="-13" r="4.6"/><path class="body" d="M0 -8 v9 M0 -4 l-5 4 M0 -4 l5 4 M0 1 l-4 7 M0 1 l4 7"/>' +
    '</g>' + conf +
  '</svg>';
}
function rankView(){
  var p = pointsNow(), t = tierOf(p);
  var idx = TIERS.indexOf(t.cur);
  var span = t.next ? (t.next.at - t.cur.at) : 1;
  var frac = t.next ? Math.max(0, Math.min(1, (p - t.cur.at) / span)) : 1;
  stepUp = lastPoints !== null && p > lastPoints;
  lastPoints = p;
  var line = LINES[Math.floor(Date.now() / 3600000) % LINES.length];
  var h = '<div class="vtitle"><span class="vwrap" dir="rtl" lang="ar">\u0644\u0627 \u064a\u0643\u0644\u0641 \u0627\u0644\u0644\u0647 \u0646\u0641\u0633\u064b\u0627 \u0625\u0644\u0627 \u0648\u0633\u0639\u0647\u0627</span>' +
    '<span class="vref">Qur\'an 2:286</span></div>';
  h += '<p class="mline">' + esc(line) + '</p>';
  h += '<div class="rankhead"><span class="lab">Your climb</span>' +
    mountainSVG(idx, frac) +
    '<div class="rrow"><span class="tier">' + t.cur.name + '</span><span class="pts">' + p + ' points</span></div>' +
    '<div class="rbar"><span style="width:' + Math.max(3, Math.round(frac * 100)) + '%"></span></div>' +
    '<span class="muted" style="font-size:13px">' + (t.next ? (t.next.at - p) + ' points to ' + t.next.name : 'Summit reached') + '</span>' +
    '<span class="muted" style="font-size:12.5px">' + esc(yearName()) + ' climb</span></div>';
  var g = goalProgress(goal);
  if(g) h += '<div style="margin-top:14px">' + goalLine(goal) + '</div>';
  h += '<div class="panel"><h2>Stations</h2><div class="stlist">' + TIERS.map(function(x, i){
      var on = i === idx, done = i < idx;
      return '<div class="strow' + (on ? ' on' : '') + (done ? ' done' : '') + '">' +
        '<span class="sdot"></span><b>' + x.name + '</b><span class="sn">' + x.at + '</span></div>';
    }).join('') + '</div></div>';
  h += '<div class="panel"><h2>Your year board</h2><div id="boardbox"><p class="muted">Loading…</p></div></div>';
  h += '<div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  setTimeout(loadBoard, 30);
  return h;
}
function loadBoard(){
  var box = byId('boardbox');
  if(!box) return;
  var sb = client();
  if(!sb || !signedIn()){
    box.innerHTML = '<p class="muted">Sign in to appear on the board.</p>';
    return;
  }
  sb.rpc('year_board').then(function(r){
    if(r.error) throw r.error;
    var rows = (r.data || []).filter(function(x){ return x && x.year === MARO_YEAR(); });
    if(rows.length < BOARD_MIN){
      box.innerHTML = '<p class="muted">The board opens when ' + BOARD_MIN + ' people share a year. ' +
        rows.length + ' so far in ' + esc(yearName()) + '.</p>';
      return;
    }
    rows.sort(function(a, b){ return (+b.points || 0) - (+a.points || 0); });
    var mine = me() || {};
    var pos = -1;
    rows.forEach(function(x, i){ if(x.username === mine.username) pos = i; });
    var h = '<p class="muted" style="margin-bottom:8px">' + (pos > -1 ? 'You are #' + (pos + 1) + ' of ' + rows.length + ' on the ' + esc(yearName()) + ' board.' : 'You are not on this board yet.') + '</p>';
    h += rows.slice(0, 20).map(function(x, i){
      return '<div class="hrow"><span class="hn">' + (i + 1) + '. ' + esc(x.username || 'student') + '</span>' +
        '<span class="hy">' + (+x.points || 0) + '</span></div>';
    }).join('');
    box.innerHTML = h;
  }).catch(function(){
    box.innerHTML = '<p class="muted">The board is not open yet. It appears once the site has enough accounts in this year.</p>';
  });
}
var openGroups = {};
function goalsView(){
  var cards = yearCards();
  var g = goal || { src: '', chaps: [], target: 0 };
  var src = g.src || '';
  var groups = (window.MARO_CHAPTER_GROUPS && src) ? window.MARO_CHAPTER_GROUPS(src) : [];
  var h = '<h1>Goals</h1>';
  h += '<div class="panel"><h2>Set a goal</h2>' +
    '<p class="muted">Pick the doctor, the chapters and the number you are aiming for. Progress is measured against the goal, not against the whole site.</p>' +
    '<label class="field" for="g-src">Doctor / source</label><select id="g-src" data-b="g-src">' +
    '<option value="">Choose…</option>' +
    (window.SOURCES || []).map(function(s){ return '<option value="' + esc(s.id) + '"' + (s.id === src ? ' selected' : '') + '>' + esc(s.label) + '</option>'; }).join('') +
    '</select>';
  if(src){
    var picked = g.chaps || [];
    h += '<label class="field">Chapters</label><div class="glist">' +
      groups.map(function(gr, gi){
        var total = 0;
        gr.chaps.forEach(function(ch){ total += cards.filter(function(c){ return c.chapter === ch; }).length; });
        var have = gr.chaps.filter(function(ch){ return picked.indexOf(ch) > -1; }).length;
        var open = !!openGroups[gr.name];
        var all = have === gr.chaps.length;
        return '<div class="gitem' + (open ? ' open' : '') + '">' +
          '<div class="ghead">' +
            '<button type="button" class="gchev" data-b="g-open" data-g="' + esc(gr.name) + '" aria-label="Open ' + esc(gr.name) + '">' + (open ? '\u2304' : '\u203A') + '</button>' +
            '<button type="button" class="gname" data-b="g-open" data-g="' + esc(gr.name) + '"><b>' + esc(gr.name) + '</b>' +
              '<span>' + gr.chaps.length + (gr.chaps.length === 1 ? ' chapter' : ' chapters') + ' · ' + total + ' cards</span></button>' +
            '<button type="button" class="gbox' + (all ? ' on' : '') + (have && !all ? ' some' : '') + '" data-b="g-all" data-g="' + esc(gr.name) + '" aria-label="Select all ' + esc(gr.name) + '">' + (all ? '\u2713' : (have ? '\u2013' : '')) + '</button>' +
          '</div>' +
          (open ? '<div class="gchaps">' + gr.chaps.map(function(ch){
            var on = picked.indexOf(ch) > -1;
            var n = cards.filter(function(c){ return c.chapter === ch; }).length;
            return '<button type="button" class="gchap' + (on ? ' on' : '') + '" data-b="g-chap" data-ch="' + esc(ch) + '">' +
              '<span class="cb' + (on ? ' on' : '') + '">' + (on ? '\u2713' : '') + '</span>' +
              '<span class="cn">' + esc(ch) + '</span><span class="cc">' + n + '</span></button>';
          }).join('') + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
    var n = cards.filter(function(c){ return (c.src || 'moussa') === src && (g.chaps || []).indexOf(c.chapter) > -1; }).length;
    h += '<label class="field" for="g-target">Target (cards)</label><input class="inp" id="g-target" type="number" min="1" value="' + (g.target || n || '') + '">' +
      '<p class="muted" style="margin-top:6px">' + n + ' cards in the chapters you picked.</p>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" data-b="g-save">Save goal</button>' +
      (goal ? '<button class="btn ghost" data-b="g-clear">Remove goal</button>' : '') + '</div>';
  }
  h += '</div>';
  if(goal){
    var p = goalProgress(goal);
    h += '<div class="panel"><h2>Now</h2>' + goalLine(goal) +
      '<p class="muted" style="margin-top:8px">' + (p.done >= p.total ? 'Goal reached.' : (p.total - p.done) + ' to go.') + '</p></div>';
  }
  h += '<div class="row"><button class="btn ghost" data-act="home">Back to the cards</button></div>';
  return h;
}

var VIEWS = { rank: rankView, goals: goalsView, stats: statsView, history: historyView, library: libraryView };

var baseView = window.MARO_VIEW;
window.MARO_VIEW = function(v, el){
  if(VIEWS[v]){
    document.body.classList.add('acctview');
    el.innerHTML = VIEWS[v]();
    if(window.MARO_I18N) window.MARO_I18N(el);
    return true;
  }
  return baseView ? baseView(v, el) : false;
};

/* ---------------- the account button opens the menu ---------------- */
document.addEventListener('click', function(ev){
  var t = ev.target;
  var btn = t && t.closest ? t.closest('#acctBtn') : null;
  if(btn){
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if(byId('acctmenu')) closeMenu(); else openMenu();
    return;
  }
  var el = t && t.closest ? t.closest('[data-b]') : null;
  if(!el) return;
  var b = el.getAttribute('data-b');
  if(b === 'menu-close'){ closeMenu(); return; }
  if(b === 'menu-stop'){ return; }
  if(b === 'menu-go'){
    var v = el.getAttribute('data-view');
    closeMenu();
    if(v === 'account'){ MARO.state.view = 'account'; MARO.render(); }
    else { MARO.state.view = v; MARO.render(); }
    return;
  }
  if(b === 'pref'){
    var k = el.getAttribute('data-k');
    prefs[k] = !prefs[k];
    savePrefs();
    MARO.render();
    return;
  }
  if(b === 'theme'){ prefs.theme = el.getAttribute('data-v'); savePrefs(); MARO.render(); return; }
  if(b === 'expl'){ prefs.explLang = el.getAttribute('data-v'); savePrefs(); MARO.render(); return; }
  if(b === 'reset-appearance'){ prefs.theme = DEF.theme; prefs.font = DEF.font; prefs.ghost = false; savePrefs(); MARO.render(); return; }
  if(b === 'g-chap'){
    var ch = el.getAttribute('data-ch');
    var cur = (goal && goal.chaps) ? goal.chaps.slice() : [];
    var i = cur.indexOf(ch);
    if(i > -1) cur.splice(i, 1); else cur.push(ch);
    var srcSel = byId('g-src');
    goal = { src: (goal && goal.src) || (srcSel ? srcSel.value : ''), chaps: cur, target: (goal && goal.target) || 0 };
    saveGoal(true);
    MARO.render();
    return;
  }
  if(b === 'g-save'){
    var sel = byId('g-src'), tg = byId('g-target');
    var src2 = sel ? sel.value : '';
    if(!src2){ MARO.toast('Pick the doctor first.'); return; }
    if(!goal || !goal.chaps || !goal.chaps.length){ MARO.toast('Pick at least one chapter.'); return; }
    goal = { src: src2, chaps: goal.chaps, target: +(tg ? tg.value : 0) || 0, at: Date.now() };
    saveGoal();
    MARO.toast('Goal saved.');
    MARO.render();
    return;
  }
  if(b === 'g-open'){ var gn = el.getAttribute('data-g'); openGroups[gn] = !openGroups[gn]; MARO.render(); return; }
  if(b === 'g-all'){
    var gname = el.getAttribute('data-g');
    var grp = (window.MARO_CHAPTER_GROUPS && goal && goal.src) ? window.MARO_CHAPTER_GROUPS(goal.src).filter(function(x){ return x.name === gname; })[0] : null;
    if(!grp) return;
    var cur = (goal.chaps || []).slice();
    var every = grp.chaps.every(function(ch){ return cur.indexOf(ch) > -1; });
    if(every) cur = cur.filter(function(ch){ return grp.chaps.indexOf(ch) < 0; });
    else grp.chaps.forEach(function(ch){ if(cur.indexOf(ch) < 0) cur.push(ch); });
    goal = { src: goal.src, chaps: cur, target: goal.target || 0 };
    saveGoal(true);
    MARO.render();
    return;
  }
  if(b === 'g-clear'){ goal = null; saveGoal(); MARO.render(); return; }
}, true);

document.addEventListener('input', function(ev){
  var t = ev.target;
  if(!t) return;
  if(t.getAttribute && t.getAttribute('data-b') === 'font'){
    prefs.font = +t.value || 100;
    var v = byId('fontval'); if(v) v.textContent = prefs.font + '%';
    applyPrefs();
    try{ localStorage.setItem('maro.prefs.v1', JSON.stringify(prefs)); }catch(e){}
    push();
  }
  if(t.id === 'g-src'){ goal = { src: t.value, chaps: [], target: 0 }; saveGoal(true); MARO.render(); }
}, true);

document.addEventListener('change', function(ev){
  var t = ev.target;
  if(t && t.getAttribute && t.getAttribute('data-b') === 'font'){ savePrefs(); }
}, true);

/* ---------------- the home page shows the goal and the rank ---------------- */
var _render = MARO.render;
MARO.render = function(){
  var r = _render.apply(MARO, arguments);
  try{ decorate(); }catch(e){}
  return r;
};
function decorate(){
  if(MARO.state.view !== 'home') return;
  var banner = document.querySelector('.banner');
  if(!banner || !banner.parentNode) return;
  var old = byId('homegoal'); if(old) old.remove();
  var p = pointsNow(), t = tierOf(p);
  var box = document.createElement('div');
  box.id = 'homegoal';
  var h = '';
  var g = goalProgress(goal);
  if(g) h += goalLine(goal);
  h += '<div class="goalcard" style="flex-direction:row;align-items:center;gap:10px">' +
    '<span class="st" style="flex:1"><span class="gt">Rank</span><span class="gv">' + t.cur.name + ' · ' + p + ' points</span></span>' +
    '<button class="btn ghost" style="min-height:34px;padding:6px 12px" data-view="rank" data-b="home-rank">Open</button></div>';
  box.innerHTML = h;
  banner.parentNode.insertBefore(box, banner.nextSibling);
  var rb = box.querySelector('[data-b="home-rank"]');
  if(rb) rb.addEventListener('click', function(){ MARO.state.view = 'rank'; MARO.render(); });
}

/* ---------------- boot ---------------- */
readLocal();
readGoal();
applyPrefs();
/* the header avatar follows the theme, so paint the topbar once the theme is settled */
setTimeout(function(){ try{ if(document.getElementById('acctBtn')) MARO.render(); }catch(e){} }, 60);
})();
