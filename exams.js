/* MARO - the official third-year, semester five exam schedule (2026-2027, Africa/Cairo).
   Times are each sitting's own times. Practicals start 7:30 AM at the departments.
   Nothing here is invented: every line comes from the schedule he was given. */
(function(){
'use strict';

var THEORY = [
  { id:'pat310-eom',   title:'PAT 310 \u00b7 End of module', date:'2026-12-19', start:'10:00', end:'12:00' },
  { id:'pat310-final', title:'PAT 310 \u00b7 Final',          date:'2026-12-22', start:'13:00', end:'16:00' },
  { id:'imm311',       title:'IMM 311 \u00b7 Final (practical, 2023 bylaws)', date:'2026-12-24', start:'13:00', end:'15:00' },
  { id:'ntr319',       title:'NTR 319 \u00b7 Final (practical, 2021 bylaws)', date:'2026-12-24', start:'13:00', end:'15:00' },
  { id:'inf309-eom',   title:'INF 309 \u00b7 End of module',  date:'2026-12-30', start:'13:00', end:'15:00' },
  { id:'inf309-final', title:'INF 309 \u00b7 Final',          date:'2027-01-02', start:'10:00', end:'13:00' },
  { id:'inv314',       title:'INV 314 \u00b7 Final (practical)', date:'2027-01-03', start:'10:00', end:'12:00' }
];

/* the practical sittings by group; the two in-hall ones are sat by everyone */
var PRACT = [
  { date:'2027-01-05', sub:'Micro', groups:['A'] },
  { date:'2027-01-05', sub:'Para',  groups:['B'] },
  { date:'2027-01-06', sub:'Micro', groups:['IPKA'] },
  { date:'2027-01-06', sub:'Path',  groups:['C'] },
  { date:'2027-01-09', sub:'Para',  groups:['A'] },
  { date:'2027-01-09', sub:'Micro', groups:['B'] },
  { date:'2027-01-09', sub:'Path',  groups:['D'] },
  { date:'2027-01-10', sub:'Path',  groups:['IPKA'] },
  { date:'2027-01-10', sub:'Micro', groups:['C'] },
  { date:'2027-01-10', sub:'Para',  groups:['D'] },
  { date:'2027-01-11', sub:'Path',  groups:['B'] },
  { date:'2027-01-11', sub:'Para',  groups:['C'] },
  { date:'2027-01-12', sub:'Para',  groups:['IPKA'] },
  { date:'2027-01-12', sub:'Path',  groups:['A'] },
  { date:'2027-01-12', sub:'Micro', groups:['D'] }
];

var HALL = [
  { id:'p-path-hall',   sub:'Path',   date:'2027-01-14', start:'10:00', end:'11:00' },
  { id:'p-pharma-hall', sub:'Pharma', date:'2027-01-16', start:'10:00', end:'12:00' }
];

var GROUPS = ['IPKA','A','B','C','D'];
var KEY = 'maro.group.v1';

function group(){
  try{ var g = localStorage.getItem(KEY); return GROUPS.indexOf(g) > -1 ? g : 'B'; }catch(e){ return 'B'; }
}
function setGroup(g){
  if(GROUPS.indexOf(g) < 0) return;
  try{ localStorage.setItem(KEY, g); }catch(e){}
  if(window.MARO_ONCHANGE) window.MARO_ONCHANGE();
}

function list(g){
  g = GROUPS.indexOf(g) > -1 ? g : group();
  var out = THEORY.map(function(x){
    return { id:x.id, name:x.title, date:x.date, start:x.start, end:x.end, kind:'theory', note:'' };
  });
  PRACT.forEach(function(p){
    if(p.groups.indexOf(g) < 0) return;
    out.push({ id:'p-' + p.date + '-' + p.sub, name:p.sub + ' practical', date:p.date,
      start:'07:30', end:'', kind:'practical', note:'At the department, from 7:30 AM \u00b7 no phones' });
  });
  HALL.forEach(function(p){
    out.push({ id:p.id, name:p.sub + ' practical', date:p.date, start:p.start, end:p.end,
      kind:'hall', note:'In the halls \u00b7 be there 30 minutes before \u00b7 no phones' });
  });
  out.sort(function(a, b){
    var ka = a.date + ' ' + a.start, kb = b.date + ' ' + b.start;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
  return out;
}

function at(ex){ return new Date(ex.date + 'T' + (ex.start || '00:00') + ':00').getTime(); }
function next(g){
  var now = Date.now(), l = list(g);
  for(var i = 0; i < l.length; i++){ if(at(l[i]) > now) return l[i]; }
  return null;
}
function upcoming(g, n){
  var now = Date.now();
  return list(g).filter(function(x){ return at(x) > now; }).slice(0, n || 4);
}

window.MARO_EXAMS = {
  groups: GROUPS, group: group, setGroup: setGroup,
  list: list, next: next, upcoming: upcoming, at: at
};
})();
