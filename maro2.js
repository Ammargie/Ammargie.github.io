/* MARO — the account layer on top of the deck: profile menu, settings extras, rank, goals,
   statistics, history and library. Everything here reads the deck through window.MARO and
   stores its own state through the account snapshot, so it follows him to any phone. */
(function(){
'use strict';
var MARO = window.MARO;
if(!MARO) return;

/* ------------------------------------------------------------------ */
/* points: the only place the formula lives. change the numbers here.  */
var POINTS = { cardKnown: 2, mcqAnswered: 1, mcqCorrect: 5, itemDone: 3 };
/* ------------------------------------------------------------------ */

var TIERS = [
  { name: 'First step',         at: 0 },
  { name: 'Getting going',      at: 100 },
  { name: 'Finding the rhythm', at: 250 },
  { name: 'Halfway',            at: 500 },
  { name: 'The long middle',    at: 900 },
  { name: 'Steady ground',      at: 1400 },
  { name: 'High ground',        at: 2000 },
  { name: 'Almost there',       at: 2800 },
  { name: 'The last push',      at: 3800 },
  { name: 'The summit',         at: 5000 }
];
function stageLabel(i){ return 'Stage ' + (i + 1) + ' \u00b7 ' + TIERS[i].name; }
var BOARD_MIN = 5;          /* no leaderboard until this many real accounts share the year */

var DEF = { ghost: false, theme: 'dark', font: 100, tapExplain: false, tapTwice: false, explLang: 'ar', repeatMistakes: false };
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
  var done = (MARO.local() || {}).done || [];
  return Math.round(known * POINTS.cardKnown + t.answered * POINTS.mcqAnswered + t.correct * POINTS.mcqCorrect + done.length * POINTS.itemDone);
}
function tierOf(p){
  var cur = TIERS[0], next = null;
  for(var i = 0; i < TIERS.length; i++){
    if(p >= TIERS[i].at) cur = TIERS[i];
    if(p < TIERS[i].at){ next = TIERS[i]; break; }
  }
  return { cur: cur, next: next };
}
function progressNow(){
  var cards = yearCards(), st = statusOf(), known = 0;
  cards.forEach(function(c){ if(st[c.id] === 'known') known++; });
  var total = cards.length;
  return { known: known, total: total, pct: total ? Math.round(known * 100 / total) : 0 };
}
/* ten stages, and the summit only when every card is known */
function stageOf(pct){
  var n = TIERS.length;
  return Math.max(0, Math.min(n - 1, Math.floor(pct * n / 100)));
}
function cardsToNextStage(pr){
  var idx = stageOf(pr.pct);
  if(idx >= TIERS.length - 1) return 0;
  var need = Math.ceil(pr.total * (idx + 1) / TIERS.length);
  return Math.max(0, need - pr.known);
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
+ '.ayah{position:relative;margin:4px auto 16px;max-width:520px;padding:15px 18px 13px;border-radius:18px;text-align:center;border:1px solid rgba(201,162,63,.30);background:radial-gradient(130% 150% at 50% 0%,rgba(201,162,63,.10),rgba(201,162,63,0) 72%)}'
+ '.ayah .arule{display:flex;align-items:center;justify-content:center;gap:10px}'
+ '.ayah .arule:before,.ayah .arule:after{content:\'\';height:1px;flex:1;background:linear-gradient(90deg,rgba(201,162,63,0),#c9a23f,rgba(201,162,63,0))}'
+ '.ayah .adia{width:7px;height:7px;flex:0 0 7px;transform:rotate(45deg);background:linear-gradient(135deg,#f3d98b,#b98a2a);box-shadow:0 0 9px rgba(201,162,63,.55)}'
+ '.ayah .atext{margin:10px 0 0;direction:rtl;unicode-bidi:isolate;text-align:center;font-family:\'Amiri\',\'Noto Naskh Arabic\',\'Geeza Pro\',\'Cairo\',serif;font-size:clamp(21px,6.2vw,28px);line-height:1.95;font-weight:700;color:#9a6a18;overflow-wrap:break-word;word-break:normal;text-wrap:balance}'
+ '.ayah .aref{margin:8px 0 0;font-size:11px;font-weight:800;letter-spacing:.7px;color:#9a6a18;opacity:.8;direction:ltr;unicode-bidi:isolate}'
+ '.ayah .arule.b{margin-top:10px}'
+ '@supports ((-webkit-background-clip:text) or (background-clip:text)){'
+ '.ayah .atext{background:linear-gradient(180deg,#c9a23f,#a9761f 60%,#7d540f);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent}'
+ '}'
+ '[data-theme="dark"] .ayah{border-color:rgba(201,162,63,.34);background:radial-gradient(130% 150% at 50% 0%,rgba(226,193,110,.13),rgba(226,193,110,0) 72%)}'
+ '[data-theme="dark"] .ayah .atext{color:#e2c16e}'
+ '[data-theme="dark"] .ayah .aref{color:#d8b567;opacity:.9}'
+ '@supports ((-webkit-background-clip:text) or (background-clip:text)){'
+ '[data-theme="dark"] .ayah .atext{background:linear-gradient(180deg,#f7e6b4,#e2c16e 50%,#b98a2a);-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;color:transparent}'
+ '}'
+ '.climb{width:100%;height:auto;display:block;margin:2px 0 10px;border-radius:16px}'
+ '.climb .sky{fill:url(#clSky)}'
+ '.climb .g1{stop-color:var(--sky-a)}'
+ '.climb .g2{stop-color:var(--sky-b)}'
+ '.climb .sun{fill:var(--sun);opacity:.9}'
+ '.climb .sunhalo{fill:var(--sun);opacity:.13}'
+ '.climb .far{fill:var(--ridge-far)}'
+ '.climb .mid{fill:var(--ridge-mid)}'
+ '.climb .massif{fill:var(--rock);stroke:var(--rock-line);stroke-width:1.2;stroke-linejoin:round}'
+ '.climb .face{fill:var(--rock-dark)}'
+ '.climb .snow{fill:var(--snow);opacity:.95}'
+ '.climb .tex{fill:none;stroke:var(--rock-line);stroke-width:1.4;stroke-linecap:round;opacity:.75}'
+ '.climb .trail{fill:none;stroke:var(--trail);stroke-width:9;stroke-linecap:round;stroke-linejoin:round}'
+ '.climb .tread{stroke:var(--trail-dash);stroke-linecap:round;opacity:.85}'
+ '.climb .pose .drop{fill:var(--rock-line)}'
+ '.climb .pose.p0{animation:drag 2.4s ease-in-out infinite}'
+ '.climb .pose.p1{animation:bob 1.5s ease-in-out infinite}'
+ '.climb .pose.p2{animation:bob 1.1s ease-in-out infinite}'
+ '.climb .pose.p3{animation:cheer 1.2s ease-in-out infinite}'
+ '.climb .pose.p4{animation:joy .9s ease-in-out infinite}'
+ '@keyframes drag{0%{transform:translateY(0) rotate(-2deg)}50%{transform:translateY(1px) rotate(2deg)}100%{transform:translateY(0) rotate(-2deg)}}'
+ '@keyframes bob{0%{transform:translateY(0)}50%{transform:translateY(-2px)}100%{transform:translateY(0)}}'
+ '@keyframes cheer{0%{transform:translateY(0) rotate(-1.5deg)}50%{transform:translateY(-3px) rotate(1.5deg)}100%{transform:translateY(0) rotate(-1.5deg)}}'
+ '@keyframes joy{0%{transform:translateY(0) scale(1)}45%{transform:translateY(-5px) scale(1.03)}100%{transform:translateY(0) scale(1)}}'
+ '.climb .traildash{fill:none;stroke:var(--trail-dash);stroke-width:1.6;stroke-dasharray:4 6;stroke-linecap:round;opacity:.9}'
+ '.climb .stn{fill:var(--card);stroke:var(--line);stroke-width:1.6}'
+ '.climb .stn.done{fill:var(--teal);stroke:var(--teal)}'
+ '.climb .stn.on{fill:var(--teal);stroke:var(--teal-d);stroke-width:2}'
+ '.climb .halo{fill:var(--teal);opacity:.22}'
+ '.climb .flagpole{stroke:var(--ink);stroke-width:2.2;stroke-linecap:round}'
+ '.climb .flagcloth{fill:var(--teal)}'
+ '.climb .climber{transition:transform .6s cubic-bezier(.2,.7,.2,1)}'
+ '.climb .climber .head{fill:var(--ink)}'
+ '.climb .climber .limb{fill:none;stroke:var(--ink);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}'
+ '.climb .climber .pack{fill:var(--teal);opacity:.9}'
+ '.climb .climber .shadow{fill:var(--ink);opacity:.14}'
+ '.climb .climber.step{animation:hop .7s ease}'
+ '@keyframes hop{0%{transform:translateY(0)}40%{transform:translateY(-9px)}70%{transform:translateY(-2px)}100%{transform:translateY(0)}}'
+ '.climb .conf{fill:var(--teal);opacity:.95;animation:fall 1.8s ease-in forwards}'
+ '.climb .conf.c1{animation-delay:.1s}.climb .conf.c2{animation-delay:.25s}.climb .conf.c3{animation-delay:.4s}.climb .conf.c4{animation-delay:.15s}.climb .conf.c5{animation-delay:.35s}'
+ '@keyframes fall{0%{transform:translateY(0) rotate(0);opacity:1}100%{transform:translateY(34px) rotate(200deg);opacity:0}}'
+ '.rankhead .rrow{display:flex;align-items:baseline;justify-content:space-between;gap:10px}'
+ '.stlist{display:flex;flex-direction:column;gap:4px}'
+ '.strow{display:flex;align-items:center;gap:9px;padding:8px 10px;border-radius:10px;font-size:13.5px;font-weight:800;color:var(--muted)}'
+ '.strow.on{background:var(--teal-soft);color:var(--teal-d)}'
+ '.strow.done{color:var(--ink)}'
+ '.strow .sdot{width:8px;height:8px;border-radius:50%;background:var(--track);flex:0 0 auto}'
+ '.strow.on .sdot,.strow.done .sdot{background:var(--teal)}'
+ '/* home: the two ways in, his own totals, the next target */'
+ '.hrow{display:flex;gap:10px;margin:0 0 12px}'
+ '.hcard{flex:1;display:flex;flex-direction:column;gap:4px;align-items:flex-start;text-align:start;padding:16px 14px;border-radius:16px;border:1px solid var(--line);background:var(--card);font-family:inherit;color:inherit;cursor:pointer}'
+ '.hcard.primary{background:linear-gradient(160deg,var(--teal-soft),var(--card));border-color:var(--teal)}'
+ '.hcard.off{opacity:.55}'
+ '.hcard .hk{font-size:15px;font-weight:900;letter-spacing:-.2px}'
+ '.hcard .hs{font-size:12.5px;color:var(--muted);line-height:1.45}'
+ '.totals{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}'
+ '.scell{flex:1 1 28%;min-width:88px;display:flex;flex-direction:column;gap:2px;padding:12px 10px;border-radius:14px;border:1px solid var(--line);background:var(--card-2);text-align:center}'
+ '.scell b{font-size:20px;font-weight:900;letter-spacing:-.4px}'
+ '.scell span{font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.4px}'
+ '.target{padding:16px;border-radius:18px;border:1px solid var(--line);background:var(--card);margin:0 0 12px}'
+ '.target .thead{display:flex;align-items:center;justify-content:space-between;gap:10px}'
+ '.target .tk{font-size:11px;font-weight:900;letter-spacing:.7px;text-transform:uppercase;color:var(--muted)}'
+ '.target .tbtn{min-height:32px;padding:4px 12px;font-size:12.5px}'
+ '.target .tname{font-size:19px;font-weight:900;letter-spacing:-.3px;margin:8px 0 2px}'
+ '.target .tkind{font-size:10.5px;font-weight:900;letter-spacing:.6px;text-transform:uppercase;color:var(--teal-d);background:var(--teal-soft);border:1px solid var(--line);border-radius:999px;padding:2px 9px}'
+ '.target .twhere{display:block;margin-top:8px;font-size:12px;line-height:1.5;color:var(--muted)}'
+ '.target.tnext{padding:14px 16px}'
+ '.climbcard{flex-direction:column;align-items:stretch;gap:9px;margin:0 0 12px}'
+ '.climbcard .cbar{height:8px;border-radius:999px;background:var(--card-2);border:1px solid var(--line);overflow:hidden}'
+ '.climbcard .cbar span{display:block;height:100%;background:linear-gradient(90deg,#c9a23f,#e2c16e);border-radius:999px;transition:width .4s ease}'
+ '.climbcard .cnote{font-size:12.5px;color:var(--muted);font-weight:700}'
+ '.target .tline{display:flex;align-items:baseline;justify-content:space-between;gap:12px;padding:9px 0;border-top:1px solid var(--line);font-size:13.5px}'
+ '.target .tline b{font-weight:700;color:var(--ink);min-width:0}'
+ '.target .tline span{color:var(--muted);white-space:nowrap;font-size:12.5px;font-weight:700}'
+ '.tcd{display:flex;gap:8px;margin-top:8px}'
+ '.tcd .tn{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:10px 4px;border-radius:12px;background:var(--card-2);border:1px solid var(--line)}'
+ '.tcd .tn b{font-size:22px;font-weight:900;letter-spacing:-.6px;animation:tin .5s ease}'
+ '.tcd .tn i{font-size:10.5px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;font-style:normal}'
+ '@keyframes tin{0%{transform:translateY(6px);opacity:0}100%{transform:translateY(0);opacity:1}}'
+ '.tform{margin-top:12px;border-top:1px solid var(--line);padding-top:12px}'
+ '.tform[hidden]{display:none}'
+ '.tpast{font-size:13px;font-weight:800;color:var(--muted);margin-top:6px}'
+ '.tleft{display:block;font-size:12px;font-weight:700;color:var(--muted);margin-top:8px}'
+ '.ttrack{position:relative;height:6px;border-radius:99px;background:var(--track);margin:18px 0 30px}'
+ '.ttrack .tfill{position:absolute;inset-inline-start:0;top:0;bottom:0;border-radius:99px;background:var(--teal);transition:width .6s ease}'
+ '.ttrack .trunner{position:absolute;top:50%;width:24px;height:26px;margin-top:-6px;margin-inline-start:-12px;transition:left .7s cubic-bezier(.2,.7,.2,1)}'
+ '.ttrack .trunner svg{overflow:visible;animation:runbob .5s ease-in-out infinite alternate}'
+ '.ttrack .trunner .rh{fill:var(--teal)}'
+ '.ttrack .trunner .rl{fill:none;stroke:var(--teal);stroke-width:2.1;stroke-linecap:round;stroke-linejoin:round}'
+ '.ttrack .trunner .armA{transform-box:view-box;transform-origin:11px 11px;animation:gripA 1.1s ease-in-out infinite alternate}'
+ '.ttrack .trunner .armB{transform-box:view-box;transform-origin:11px 11px;animation:gripB 1.1s ease-in-out infinite alternate}'
+ '.ttrack .trunner .legA{transform-box:view-box;transform-origin:11px 20px;animation:kickA 1.1s ease-in-out infinite alternate}'
+ '.ttrack .trunner .legB{transform-box:view-box;transform-origin:11px 20px;animation:kickB 1.1s ease-in-out infinite alternate}'
+ '@keyframes gripA{from{transform:rotate(-9deg)}to{transform:rotate(7deg)}}'
+ '@keyframes gripB{from{transform:rotate(9deg)}to{transform:rotate(-7deg)}}'
+ '@keyframes kickA{from{transform:rotate(6deg)}to{transform:rotate(-10deg)}}'
+ '@keyframes kickB{from{transform:rotate(-6deg)}to{transform:rotate(10deg)}}'
+ '@keyframes runbob{from{transform:translateY(0)}to{transform:translateY(-1.5px)}}'
+ '.tstats{display:flex;gap:8px;margin-top:12px}'
+ '.tstats span{flex:1;display:flex;flex-direction:column;gap:2px;padding:10px 8px;border-radius:12px;background:var(--card-2);border:1px solid var(--line);font-size:10.5px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;text-align:center}'
+ '.tstats span b{font-size:17px;font-weight:900;color:var(--ink);letter-spacing:-.3px;text-transform:none}'
+ '.tlist{display:flex;flex-direction:column;margin:4px 0 10px}'
+ '.trow{display:flex;align-items:center;gap:12px;padding:14px 2px;border-top:1px solid var(--line)}'
+ '.trow .st{flex:1;min-width:0}'
+ '.trow .st b{display:block;font-size:14.5px;font-weight:800}'
+ '.trow .st span{display:block;font-size:12px;color:var(--muted);margin-top:2px}'
+ '/* the verse that greets him once per open */'
+ '.moti{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;padding:22px;background:rgba(0,0,0,.55);backdrop-filter:blur(3px);animation:motiin .28s ease}'
+ '.moti.out{animation:motiout .24s ease forwards}'
+ '.moticard{position:relative;width:100%;max-width:340px;padding:26px 22px 22px;border-radius:22px;border:1px solid var(--line);background:var(--card);box-shadow:0 24px 60px rgba(0,0,0,.45);text-align:center;animation:cardin .34s cubic-bezier(.2,.8,.2,1)}'
+ '.moticard .motik{display:block;font-size:10.5px;font-weight:900;letter-spacing:2px;color:var(--muted);margin-bottom:14px}'
+ '.moticard .motiv{font-family:\'Noto Naskh Arabic\',\'Noto Sans Arabic\',\'Geeza Pro\',\'Cairo\',system-ui,sans-serif;font-size:25px;line-height:1.85;font-weight:700;color:var(--ink);direction:rtl;unicode-bidi:isolate;margin:0 0 12px}'
+ '.moticard .motir{font-size:11.5px;font-weight:800;color:var(--teal-d);letter-spacing:.4px}'
+ '.moticlose{position:absolute;top:10px;inset-inline-end:10px;width:32px;height:32px;border-radius:50%;border:1px solid var(--line);background:var(--card-2);color:var(--muted);font-size:18px;line-height:1;cursor:pointer}'
+ '@keyframes motiin{from{opacity:0}to{opacity:1}}'
+ '@keyframes motiout{to{opacity:0}}'
+ '@keyframes cardin{from{transform:translateY(10px) scale(.97);opacity:0}to{transform:none;opacity:1}}'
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
    ['goals', '\u25CE', 'Goals'],
    ['sep'],
    ['settings', '\u2699', 'Settings', '', 'settings']
  ];
  var signedIn = false;
  try{ signedIn = !!(window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.me && window.MARO_ACCOUNTS.me()); }catch(e){}
  rows.push(['signout', '\u21A5', signedIn ? 'Sign out' : 'Sign in', '', signedIn ? 'signout' : 'account']);
  return '<div class="acctmenu" data-b="menu-close"><div class="amenu" data-b="menu-stop">' +
    rows.map(function(r){
      if(r[0] === 'sep') return '<div class="sep"></div>';
      if(r[4]) return '<button type="button" class="mact" data-a="' + r[4] + '"><span class="ic">' + r[1] + '</span>' + r[2] + (r[3] || '') + '</button>';
      return '<button type="button" data-b="menu-go" data-view="' + r[0] + '"><span class="ic">' + r[1] + '</span>' + r[2] + (r[3] || '') + '</button>';
    }).join('') + '</div></div>';
}
function signedInNow(){
  try{ return !!(window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.me && window.MARO_ACCOUNTS.me()); }catch(e){ return false; }
}
function openMenu(){
  /* before signing in there is no menu: the button goes to the account page itself */
  if(!signedInNow()){
    if(window.MARO){ MARO.state.view = 'account'; MARO.render(); }
    return;
  }
  if(byId('acctmenu')) return;
  var d = document.createElement('div');
  d.id = 'acctmenu';
  d.innerHTML = menuHTML();
  document.body.appendChild(d);
  d.addEventListener('click', function(ev){
    var el = ev.target && ev.target.closest ? ev.target.closest('[data-a]') : null;
    if(!el) return;
    setTimeout(closeMenu, 0);
  });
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

  var tgs = targetsOf();
  h += '<div class="panel"><h2>Your targets</h2>' +
    '<p class="muted">Each target shows on the home page with its own countdown. The home page only displays them.</p>';
  if(tgs.length){
    h += '<div class="tlist">' + tgs.map(function(t, i){
      return '<div class="trow"><span class="st"><b>' + esc(t.name || 'The target') + '</b><span>' +
        esc(prettyDate(t.date)) + (t.cards ? ' \u00b7 ' + t.cards + ' cards' : '') + '</span></span>' +
        '<button class="btn ghost" type="button" data-b="tgt-del" data-i="' + i + '">Remove</button></div>';
    }).join('') + '</div>';
  }
  h += '<div class="setrow" style="flex-direction:column;align-items:stretch;gap:8px;border-bottom:0">' +
      '<span class="st"><b>Add a target</b><span>Name it, pick the day, and how many cards it covers.</span></span>' +
      '<input class="inp" id="tgt-name" type="text" placeholder="e.g. Immunity exam">' +
      '<input class="inp" id="tgt-date" type="date">' +
      '<input class="inp" id="tgt-cards" type="number" inputmode="numeric" min="0" placeholder="cards it covers, e.g. 400">' +
      '<div class="row" style="margin-top:4px"><button class="btn secondary" type="button" data-b="tgt-save">Add target</button></div>' +
    '</div></div>';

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
var CLIMB_PTS = [[70,246],[130,232],[172,240],[138,208],[194,196],[158,168],[210,156],[178,128],[220,116],[200,92],[226,80],[234,54]];
function climbD(){
  return CLIMB_PTS.map(function(p,i){ return (i?'L':'M') + p[0] + ' ' + p[1]; }).join(' ');
}
function climbAt(f){
  var segs = [], total = 0, i;
  for(i = 1; i < CLIMB_PTS.length; i++){
    var a = CLIMB_PTS[i-1], b = CLIMB_PTS[i];
    var d = Math.sqrt((b[0]-a[0])*(b[0]-a[0]) + (b[1]-a[1])*(b[1]-a[1]));
    segs.push(d); total += d;
  }
  var target = Math.max(0, Math.min(1, f)) * total, acc = 0;
  for(i = 0; i < segs.length; i++){
    if(acc + segs[i] >= target || i === segs.length - 1){
      var u = segs[i] ? (target - acc) / segs[i] : 0;
      var p = CLIMB_PTS[i], q = CLIMB_PTS[i+1];
      return [p[0] + (q[0]-p[0])*u, p[1] + (q[1]-p[1])*u];
    }
    acc += segs[i];
  }
  return CLIMB_PTS[CLIMB_PTS.length-1];
}
function climberPose(f){
  if(f >= 0.999) return 4;
  if(f >= 0.75) return 3;
  if(f >= 0.45) return 2;
  if(f >= 0.15) return 1;
  return 0;
}
function climberSVG(pose){
  var shadow = '<ellipse class="shadow" cx="0" cy="2" rx="9" ry="2.4"/>';
  if(pose === 0){
    return '<g class="pose p0">' + shadow +
      '<rect class="pack" x="-12" y="-24" width="6" height="12" rx="2.6"/>' +
      '<circle class="head" cx="2" cy="-29" r="5.6"/>' +
      '<path class="limb" d="M1 -23 Q4 -18 3 -12 M1 -21 L-6 -14 M1 -21 L8 -18 M2 -12 L-6 -3 M2 -12 L7 -1"/>' +
      '<circle class="drop" cx="10" cy="-30" r="1.9"/></g>';
  }
  if(pose === 1){
    return '<g class="pose p1">' + shadow +
      '<rect class="pack" x="-11" y="-26" width="6" height="12" rx="2.6"/>' +
      '<circle class="head" cx="1" cy="-32" r="5.7"/>' +
      '<path class="limb" d="M1 -26 V-11 M1 -23 L-8 -18 M1 -23 L8 -17 M1 -11 L-4.5 0 M1 -11 L6 0"/></g>';
  }
  if(pose === 2){
    return '<g class="pose p2">' + shadow +
      '<rect class="pack" x="-11" y="-27" width="6" height="12" rx="2.6"/>' +
      '<circle class="head" cx="1" cy="-33" r="5.8"/>' +
      '<path class="limb" d="M1 -27 V-11 M1 -23 L-8 -18 M1 -23 L9 -30 M1 -11 L-4.5 0 M1 -11 L6 0"/></g>';
  }
  if(pose === 3){
    return '<g class="pose p3">' + shadow +
      '<rect class="pack" x="-11" y="-27" width="6" height="12" rx="2.6"/>' +
      '<circle class="head" cx="1" cy="-33" r="5.8"/>' +
      '<path class="limb" d="M1 -27 V-11 M1 -23 L-9 -32 M1 -23 L10 -31 M1 -11 L-4.5 0 M1 -11 L6 0"/></g>';
  }
  return '<g class="pose p4">' + shadow +
    '<rect class="pack" x="-11" y="-27" width="6" height="12" rx="2.6"/>' +
    '<circle class="head" cx="1" cy="-33" r="5.8"/>' +
    '<path class="limb" d="M1 -27 V-11 M1 -23 L-10 -34 M1 -23 L11 -34 M1 -11 L-6 -4 M1 -11 L8 -4"/></g>';
}
function mountainSVG(tierIndex, frac){
  var n = TIERS.length - 1;
  var f = Math.min(1, (tierIndex + (frac || 0)) / n);
  var c = climbAt(f);
  var top = CLIMB_PTS[CLIMB_PTS.length-1];
  var d = climbD();
  var st = '';
  for(var k = 0; k <= n; k++){
    var p = climbAt(k / n);
    var cls = k < tierIndex ? ' done' : (k === tierIndex ? ' on' : '');
    if(k === tierIndex) st += '<circle class="halo" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="11"/>';
    st += '<circle class="stn' + cls + '" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (5.4 - 1.8 * k / n).toFixed(1) + '"/>';
  }
  /* steps across the path, smaller as they climb, so the way up reads as depth */
  var treads = '', steps = 34;
  for(var t = 1; t < steps; t++){
    var ft = t / steps;
    var a = climbAt(ft - 0.004), b = climbAt(ft + 0.004);
    var p2 = climbAt(ft);
    var dx = b[0] - a[0], dy = b[1] - a[1];
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var half = (7.5 - 4.4 * ft);
    treads += '<line class="tread" x1="' + (p2[0] - nx * half).toFixed(1) + '" y1="' + (p2[1] - ny * half).toFixed(1) +
      '" x2="' + (p2[0] + nx * half).toFixed(1) + '" y2="' + (p2[1] + ny * half).toFixed(1) +
      '" style="stroke-width:' + (2.4 - 1.2 * ft).toFixed(2) + '"/>';
  }
  var atTop = tierIndex >= n;
  var flag = atTop ? '<g class="flag"><line class="flagpole" x1="' + top[0] + '" y1="' + top[1] + '" x2="' + top[0] + '" y2="' + (top[1] - 34) + '"/>' +
      '<path class="flagcloth" d="M' + top[0] + ' ' + (top[1] - 33) + ' q10 -5 19 -1 q-8 5 0 11 q-10 3 -19 -1 z"/></g>' : '';
  var conf = '';
  if(atTop){
    for(var ci = 0; ci < 10; ci++){
      conf += '<rect class="conf c' + (ci % 5) + '" x="' + (top[0] - 22 + (ci % 5) * 11) + '" y="' + (top[1] - 46 + (ci > 4 ? 6 : 0)) + '" width="4" height="7" rx="1"/>';
    }
  }
  return '<svg class="climb" viewBox="0 0 360 268" role="img" aria-label="Your climb up the mountain">' +
    '<defs><linearGradient id="clSky" x1="0" y1="0" x2="0" y2="1"><stop class="g1" offset="0"/><stop class="g2" offset="1"/></linearGradient></defs>' +
    '<rect class="sky" x="0" y="0" width="360" height="268" rx="16"/>' +
    '<circle class="sunhalo" cx="300" cy="46" r="24"/><circle class="sun" cx="300" cy="46" r="12"/>' +
    '<path class="far" d="M-4 200 L52 128 L96 166 L142 118 L196 176 L242 146 L298 194 L364 152 L364 268 L-4 268 Z"/>' +
    '<path class="mid" d="M-4 224 L46 176 L92 204 L140 156 L198 212 L240 182 L300 220 L364 190 L364 268 L-4 268 Z"/>' +
    '<path class="massif" d="M234 54 L210 88 L186 104 L156 128 L134 150 L104 176 L78 200 L44 228 L4 252 L4 268 L356 268 L356 250 L332 202 L306 150 L280 104 L254 76 Z"/>' +
    '<path class="face" d="M234 54 L254 76 L280 104 L306 150 L332 202 L356 250 L356 268 L240 268 Z"/>' +
    '<path class="snow" d="M234 54 L250 76 L243 72 L238 84 L231 73 L222 82 L212 88 L204 100 L214 90 L224 96 L230 84 L236 96 L244 84 Z"/>' +
    '<path class="tex" d="M196 110 L176 144 M164 146 L142 182 M120 176 L98 206 M188 192 L166 228 M120 218 L100 250 M270 174 L294 222 M286 238 L306 262 M248 192 L264 228"/>' +
    '<path class="trail" d="' + d + '"/>' +
    treads +
    '<path class="traildash" d="' + d + '"/>' +
    st + flag +
    '<g class="climber' + (stepUp ? ' step' : '') + '" style="transform:translate(' + c[0].toFixed(1) + 'px,' + c[1].toFixed(1) + 'px) scale(1.35)">' +
      climberSVG(climberPose(f)) +
    '</g>' + conf +
  '</svg>';
}
function rankView(){
  var pr = progressNow();
  var idx = stageOf(pr.pct);
  var frac = Math.max(0, Math.min(1, pr.pct / 100));
  stepUp = lastPoints !== null && pr.pct > lastPoints;
  lastPoints = pr.pct;
  var toNext = cardsToNextStage(pr);
  var line = LINES[Math.floor(Date.now() / 3600000) % LINES.length];
  var mv = MOTI[Math.floor(Date.now() / 86400000) % MOTI.length];
  var h = '<div class="ayah">' +
    '<div class="arule" aria-hidden="true"><span class="adia"></span></div>' +
    '<p class="atext" dir="rtl" lang="ar">' + mv.a + '</p>' +
    '<div class="aref">' + mv.r + '</div>' +
    '<div class="arule b" aria-hidden="true"><span class="adia"></span></div>' +
    '</div>';
  h += '<div class="rankhead"><span class="lab">Your climb</span>' +
    '<div class="rrow"><span class="tier">' + esc(stageLabel(idx)) + '</span><span class="pts">' + pr.pct + '%</span></div>' +
    mountainSVG(idx, frac) +
    '<div class="rbar"><span style="width:' + Math.max(3, Math.round(frac * 100)) + '%"></span></div>' +
    '<span class="muted" style="font-size:13px">' + (idx < TIERS.length - 1 ? (pr.known + ' of ' + pr.total + ' cards · ' + toNext + ' to Stage ' + (idx + 2) + ' · ' + esc(TIERS[idx + 1].name)) : ('All ' + pr.total + ' cards known. The summit.')) + '</span>' +
    '<span class="muted" style="font-size:12.5px">' + esc(yearName()) + ' · finishing every module is the summit</span></div>';
  var g = goalProgress(goal);
  if(g) h += '<div style="margin-top:14px">' + goalLine(goal) + '</div>';
  h += '<div class="panel"><h2>Stations</h2><div class="stlist">' + TIERS.map(function(x, i){
      var on = i === idx, done = i < idx;
      return '<div class="strow' + (on ? ' on' : '') + (done ? ' done' : '') + '">' +
        '<span class="sdot"></span><b>Stage ' + (i + 1) + ' \u00b7 ' + esc(x.name) + '</b><span class="sn">' + x.at + '</span></div>';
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

document.addEventListener('click', function(ev){
  var t = ev.target;
  if(!t || !t.getAttribute) return;
  var b = t.getAttribute('data-b');
  if(b === 'tgt-save'){
    var nm = byId('tgt-name'), dt = byId('tgt-date'), cd = byId('tgt-cards');
    var name = nm ? nm.value.trim() : '', date = dt ? dt.value : '';
    var cards = cd ? (parseInt(cd.value, 10) || 0) : 0;
    if(!date){ toast('Pick a date for the target.'); return; }
    goal = goal || { src: '', chaps: [], target: 0 };
    goal.targets = targetsOf();
    goal.targets.push({ id: 't' + Date.now(), name: name || 'The target', date: date, cards: cards });
    goal.name = goal.targets[0].name; goal.date = goal.targets[0].date; goal.target = goal.targets[0].cards;
    saveGoal(true);
    toast('Target saved.');
    MARO.render();
    return;
  }
  if(b === 'tgt-del'){
    var i = parseInt(t.getAttribute('data-i'), 10) || 0;
    goal = goal || {};
    var list = targetsOf();
    list.splice(i, 1);
    goal.targets = list;
    if(list.length){ goal.name = list[0].name; goal.date = list[0].date; goal.target = list[0].cards; }
    else { delete goal.name; delete goal.date; delete goal.target; }
    saveGoal(true);
    toast('Target removed.');
    MARO.render();
    return;
  }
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

/* ---------------- the verse that greets him once per open ---------------- */
var MOTI = [
  { a: '\u0641\u064e\u0625\u0650\u0646\u0651\u064e \u0645\u064e\u0639\u064e \u0627\u0644\u0639\u064f\u0633\u0631\u0650 \u064a\u064f\u0633\u0631\u064b\u0627', r: "Qur'an 94:5" },
  { a: '\u0648\u064e\u0642\u064f\u0644 \u0631\u0651\u064e\u0628\u0651\u0650 \u0632\u0650\u062f\u0646\u0650\u064a \u0639\u0650\u0644\u0645\u064b\u0627', r: "Qur'an 20:114" },
  { a: '\u0644\u064e\u0627 \u064a\u064f\u0643\u064e\u0644\u0651\u0650\u0641\u064f \u0627\u0644\u0644\u0651\u064e\u0647\u064f \u0646\u064e\u0641\u0633\u064b\u0627 \u0625\u0650\u0644\u0651\u064e\u0627 \u0648\u064f\u0633\u0652\u0639\u064e\u0647\u064e\u0627', r: "Qur'an 2:286" },
  { a: '\u0642\u064f\u0644 \u0647\u064e\u0644 \u064a\u064e\u0633\u062a\u064e\u0648\u0650\u064a \u0627\u0644\u0651\u064e\u0630\u0650\u064a\u0646\u064e \u064a\u064e\u0639\u0644\u064e\u0645\u064f\u0648\u0646\u064e \u0648\u064e\u0627\u0644\u0651\u064e\u0630\u0650\u064a\u0646\u064e \u0644\u064e\u0627 \u064a\u064e\u0639\u0644\u064e\u0645\u064f\u0648\u0646\u064e', r: "Qur'an 39:9" },
  { a: '\u064a\u064e\u0631\u0641\u064e\u0639\u0650 \u0627\u0644\u0644\u0651\u064e\u0647\u064f \u0627\u0644\u0651\u064e\u0630\u0650\u064a\u0646\u064e \u0622\u0645\u064e\u0646\u064f\u0648\u0627 \u0645\u0650\u0646\u0643\u064f\u0645\u0652 \u0648\u064e\u0627\u0644\u0651\u064e\u0630\u0650\u064a\u0646\u064e \u0623\u064f\u0648\u062a\u064f\u0648\u0627 \u0627\u0644\u0639\u0650\u0644\u0645\u064e \u062f\u064e\u0631\u064e\u062c\u064e\u0627\u062a\u064d', r: "Qur'an 58:11" }
];
function showMoti(){
  try{ if(sessionStorage.getItem('maro.moti.v1')) return; sessionStorage.setItem('maro.moti.v1', '1'); }catch(e){}
  var m = MOTI[Math.floor(Date.now() / 86400000) % MOTI.length];
  var d = document.createElement('div');
  d.className = 'moti';
  d.innerHTML = '<div class="moticard" role="dialog" aria-label="A verse for today">' +
    '<button class="moticlose" type="button" aria-label="Close">\u00d7</button>' +
    '<span class="motik">MARO</span>' +
    '<p class="motiv" dir="rtl" lang="ar">' + m.a + '</p>' +
    '<span class="motir">' + m.r + '</span></div>';
  document.body.appendChild(d);
  d.addEventListener('click', function(ev){
    if(ev.target === d || (ev.target.classList && ev.target.classList.contains('moticlose'))){
      d.classList.add('out');
      setTimeout(function(){ if(d.parentNode) d.parentNode.removeChild(d); }, 240);
    }
  });
}

/* ---------------- the home page: sessions, his own totals, the next target ---------------- */
function lastSec(){ try{ return JSON.parse(localStorage.getItem('maro.lastsec.v1') || 'null'); }catch(e){ return null; } }
function setLastSec(o){ try{ localStorage.setItem('maro.lastsec.v1', JSON.stringify(o)); }catch(e){} }
document.addEventListener('click', function(ev){
  var el = ev.target && ev.target.closest ? ev.target.closest('[data-act="open-doctor"],[data-act="open"],[data-act="mcq-open"]') : null;
  if(!el) return;
  var nm = el.querySelector('.name');
  setLastSec({ act: el.getAttribute('data-act'), src: el.getAttribute('data-src') || el.getAttribute('data-kind') || '',
               label: nm ? nm.textContent.trim() : '' });
}, true);
function totalsNow(){
  var st = statusOf(), known = 0, days = {}, answers = 0;
  Object.keys(st).forEach(function(k){ if(st[k] === 'known') known++; });
  var at = (MARO.local() || {}).at || {};
  Object.keys(at).forEach(function(k){
    answers++;
    var d = new Date(at[k]);
    if(!isNaN(d.getTime())) days[d.toDateString()] = 1;
  });
  var t = tally() || {};
  if((t.answered || 0) > answers) answers = t.answered;
  var y = window.MARO_YEAR ? window.MARO_YEAR() : 'y2';
  var mcq = window.MCQ_COUNT ? (window.MCQ_COUNT(y) || 0) : 0;
  var mods = (window.MARO_YEAR_MODULES ? window.MARO_YEAR_MODULES(y) : null);
  return { known: known, answers: answers, days: Object.keys(days).length, questions: mcq,
           modules: mods ? mods.length : 0 };
}
function statCell(k, v, lbl){
  return '<div class="scell"><b>' + v + '</b><span>' + lbl + '</span></div>';
}
function countdown(dateStr, timeStr){
  var end = new Date(dateStr + 'T' + (timeStr || '21:00') + ':00').getTime();
  var ms = end - Date.now();
  if(isNaN(end)) return null;
  if(ms <= 0) return { past: true };
  var m = Math.floor(ms / 60000);
  return { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60), m: m % 60 };
}
function targetsOf(){
  var g = goal || {};
  var list = Array.isArray(g.targets) ? g.targets.slice() : [];
  if(!list.length && g.date) list = [{ id: 't0', name: g.name || 'The target', date: g.date, cards: g.target || 0 }];
  return list;
}
function prettyDate(d){
  var dt = new Date(d + 'T21:00:00');
  if(isNaN(dt.getTime())) return d;
  var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getMonth()];
  var hh = dt.getHours(), mm = dt.getMinutes();
  var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12; if(!hh) hh = 12;
  return m + ' ' + dt.getDate() + ', ' + dt.getFullYear() + ', ' + hh + ':' + (mm < 10 ? '0' + mm : mm) + ' ' + ap;
}
function prettyWhen(t){
  var dt = new Date(t.date + 'T' + (t.start || '00:00') + ':00');
  if(isNaN(dt.getTime())) return t.date;
  var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getMonth()];
  var wd = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dt.getDay()];
  var hh = dt.getHours(), mm = dt.getMinutes();
  var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12; if(!hh) hh = 12;
  return wd + ' ' + dt.getDate() + ' ' + m + ' ' + dt.getFullYear() + ', ' + hh + ':' + (mm < 10 ? '0' + mm : mm) + ' ' + ap;
}
function runnerSVG(){
  /* a small climber hanging from the track: hands gripping the line, feet pushing up */
  return '<svg viewBox="0 0 24 28" width="24" height="26" aria-hidden="true">' +
    '<path class="rl armA" d="M10 11 L6 1.5"/>' +
    '<path class="rl armB" d="M12 11 L16.5 1.5"/>' +
    '<circle class="rh" cx="11" cy="11" r="3.4"/>' +
    '<path class="rl body" d="M11 14.5 V20"/>' +
    '<path class="rl legA" d="M11 20 L7 26"/>' +
    '<path class="rl legB" d="M11 20 L15.5 25"/>' +
  '</svg>';
}
function targetCard(t, first){
  var c = countdown(t.date, t.start);
  var known = totalsNow().known;
  var total = +t.cards || 0;
  var pct = total ? Math.min(100, Math.round(known * 100 / total)) : 0;
  var left = c && !c.past ? (c.d * 1440 + c.h * 60 + c.m) : 0;
  var daysLeft = c && !c.past ? Math.max(1, Math.ceil(left / 1440)) : 0;
  var remaining = total ? Math.max(0, total - known) : 0;
  var todayN = daysLeft ? Math.ceil(remaining / daysLeft) : 0;
  var exam = !!t.exam;
  var h = '<div class="target en" data-date="' + esc(t.date) + '" data-time="' + esc(t.start || '21:00') + '">' +
    '<div class="thead"><span class="tk">' + (exam ? (first ? 'Next exam' : 'Exam') : (first ? 'Your next target' : 'Target')) + '</span>' +
    (exam && t.kind === 'practical' ? '<span class="tkind">practical</span>' : '') +
    (exam && t.kind === 'hall' ? '<span class="tkind">in hall</span>' : '') + '</div>' +
    '<div class="tname">' + esc(t.name || 'The target') + '</div>';
  if(c && !c.past){
    h += '<div class="tcd">' +
      '<span class="tn"><b>' + c.d + '</b><i>days</i></span>' +
      '<span class="tn"><b>' + c.h + '</b><i>hours</i></span>' +
      '<span class="tn"><b>' + c.m + '</b><i>minutes</i></span></div>' +
      '<span class="tleft">left until ' + (exam ? 'the exam' : 'the target') + ' \u00b7 ' + esc(exam ? prettyWhen(t) : prettyDate(t.date)) + '</span>' +
      (exam && t.note ? '<span class="twhere">' + esc(t.note) + '</span>' : '');
  } else if(c && c.past){
    h += '<span class="tpast">The date has passed.</span>';
  }
  if(total){
    h += '<div class="ttrack">' +
      '<span class="tfill" style="width:' + pct + '%"></span>' +
      '<span class="trunner" style="left:' + pct + '%">' + runnerSVG() + '</span>' +
      '</div>' +
      '<div class="tstats">' +
        '<span><b>' + known + '</b>solved</span>' +
        '<span><b>' + remaining + '</b>remaining</span>' +
        '<span><b>' + todayN + '</b>today\u2019s target</span>' +
      '</div>';
  }
  h += '</div>';
  return h;
}
function examTargets(n){
  if(!window.MARO_EXAMS) return [];
  return window.MARO_EXAMS.upcoming(null, n || 1).map(function(x){
    var o = {}; for(var k in x) if(Object.prototype.hasOwnProperty.call(x, k)) o[k] = x[k];
    o.exam = true; o.cards = 0;
    return o;
  });
}
/* the two after the next one, kept to a line each so the page stays calm */
function examSoonHTML(){
  if(!window.MARO_EXAMS) return '';
  var rest = window.MARO_EXAMS.upcoming(null, 3).slice(1);
  if(!rest.length) return '';
  return '<div class="target tnext en"><div class="thead"><span class="tk">Then</span></div>' +
    rest.map(function(x){
      return '<div class="tline"><b>' + esc(x.name) + '</b><span>' + esc(shortWhen(x)) + '</span></div>';
    }).join('') + '</div>';
}
function shortWhen(t){
  var dt = new Date(t.date + 'T' + (t.start || '00:00') + ':00');
  if(isNaN(dt.getTime())) return t.date;
  var m = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getMonth()];
  var wd = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][dt.getDay()];
  var hh = dt.getHours(), mm = dt.getMinutes();
  var ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12; if(!hh) hh = 12;
  return wd + ' ' + dt.getDate() + ' ' + m + ' \u00b7 ' + hh + ':' + (mm < 10 ? '0' + mm : mm) + ' ' + ap;
}
function targetHTML(){
  /* the home shows the exam countdown and nothing else: an older target saved on the
     device or the account is not drawn here any more */
  var list = examTargets(1);
  if(!list.length){
    return '<div class="target en" id="targetbox"><div class="thead"><span class="tk">Next exam</span>' +
      '<button class="btn ghost tbtn" type="button" data-b="tgt-settings">Settings</button></div>' +
      '<p class="muted" style="margin:8px 0 0">No exam ahead in the schedule.</p></div>';
  }
  return '<div id="targetbox">' + list.map(function(t, i){ return targetCard(t, i === 0); }).join('') +
    (list[0] && list[0].exam ? examSoonHTML() : '') + '</div>';
}
function decorate(){
  if(MARO.state.view !== 'home') return;
  var banner = document.querySelector('.banner');
  if(!banner || !banner.parentNode) return;
  var old = byId('homegoal'); if(old) old.remove();
  var box = document.createElement('div');
  box.id = 'homegoal';
  var rs = (window.MARO_RESUME ? window.MARO_RESUME() : null);
  var t = totalsNow();
  var h = '';
  h += '<div class="hrow">' +
    '<button class="hcard primary" type="button" data-b="begin"><span class="hk">Begin a session</span>' +
      '<span class="hs">Pick a section and start from the first card.</span></button>' +
    '<button class="hcard' + (rs ? '' : ' off') + '" type="button" data-b="cont"' + (rs ? '' : ' disabled') + '>' +
      '<span class="hk">Continue</span><span class="hs">' + (rs ? (esc(rs.label || 'Pick up where you stopped') + (rs.i ? ' \u00b7 card ' + (rs.i + 1) + (rs.total ? ' of ' + rs.total : '') : '')) : 'Nothing to continue yet.') + '</span></button>' +
    '</div>';
  var pr = progressNow();
  var cidx = stageOf(pr.pct);
  var toNext = cardsToNextStage(pr);
  h += '<div class="goalcard climbcard">' +
    '<div style="display:flex;align-items:center;gap:10px">' +
      '<span class="st" style="flex:1"><span class="gt">Your climb · finish everything</span>' +
      '<span class="gv">' + esc(stageLabel(cidx)) + ' · ' + pr.known + ' of ' + pr.total + ' cards</span></span>' +
      '<button class="btn ghost" style="min-height:34px;padding:6px 12px" data-view="rank" data-b="home-rank">Open</button>' +
    '</div>' +
    '<div class="cbar"><span style="width:' + Math.max(2, pr.pct) + '%"></span></div>' +
    '<span class="cnote">' + (cidx < TIERS.length - 1 ? (pr.pct + '% of the year · ' + toNext + ' cards to ' + esc(TIERS[cidx + 1].name)) : 'Every card known. The summit.') + '</span>' +
    '</div>';
  h += targetHTML();
  h += '<div class="totals">' +
    statCell('known', t.known, 'cards known') +
    statCell('answers', t.answers, 'answers') +
    statCell('days', t.days, 'days studied') +
    statCell('questions', t.questions, 'questions') +
    statCell('modules', t.modules, 'modules') +
    '</div>';
  box.innerHTML = h;
  banner.parentNode.insertBefore(box, banner.nextSibling);

  var begin = box.querySelector('[data-b="begin"]');
  if(begin) begin.addEventListener('click', function(){
    var first = document.querySelector('.section[data-act="open-doctor"]');
    if(first) first.click();
  });
  var cont = box.querySelector('[data-b="cont"]');
  if(cont) cont.addEventListener('click', function(){
    if(window.MARO_CONTINUE && window.MARO_CONTINUE()) return;
    toast('Nothing to continue yet.');
  });
  var rb = box.querySelector('[data-b="home-rank"]');
  if(rb) rb.addEventListener('click', function(){ MARO.state.view = 'rank'; MARO.render(); });
  var eb = box.querySelector('[data-b="tgt-settings"]');
  if(eb) eb.addEventListener('click', function(){
    if(window.MARO_ACCOUNTS && window.MARO_ACCOUNTS.go) window.MARO_ACCOUNTS.go('settings');
    else { MARO.state.view = 'settings'; MARO.render(); }
  });
  startCountdown();
}
var _cdTimer = null;
function startCountdown(){
  if(_cdTimer) clearInterval(_cdTimer);
  _cdTimer = setInterval(function(){
    if(MARO.state.view !== 'home') return;
    var cards = document.querySelectorAll('#targetbox .target[data-date]');
    for(var i = 0; i < cards.length; i++){
      var el = cards[i];
      var c = countdown(el.getAttribute('data-date'), el.getAttribute('data-time'));
      if(!c || c.past) continue;
      var bs = el.querySelectorAll('.tcd .tn b');
      if(bs.length === 3){ bs[0].textContent = c.d; bs[1].textContent = c.h; bs[2].textContent = c.m; }
    }
  }, 30000);
}
window.MARO_DECORATE = decorate;
var _render = MARO.render;
MARO.render = function(){
  var r = _render.apply(MARO, arguments);
  try{ decorate(); }catch(e){}
  return r;
};

/* ---------------- boot ---------------- */
readLocal();
readGoal();
applyPrefs();
/* the verse no longer opens on him: it waits to be asked for (the MARO mark in the header) */
window.MARO_SHOW_VERSE = showMoti;
/* the header avatar follows the theme, so paint the topbar once the theme is settled */
setTimeout(function(){ try{ if(document.getElementById('acctBtn')) MARO.render(); }catch(e){} }, 60);
})();
