/* MARO — accounts layer: sign-up / sign-in, profile + avatar, friends, owner page, cross-device sync.
   Local-only mode is untouched: if this file fails to load, or nobody signs in, the site behaves exactly as before. */
(function(){
'use strict';
var SB_URL = 'https://uuojpbkdsvyvspaublak.supabase.co';
var SB_KEY = 'sb_publishable_4lHicdJjea7wbKH4CaLA5w_xa3BOiOd';
var AVATARS = ['a1','a2','a3','a4','a5','a6','a7','a8'];
var MARO = window.MARO;
if(!MARO) return;
if(!window.supabase || !window.supabase.createClient) return;

var sb = window.supabase.createClient(SB_URL, SB_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
});

/* ---------------- helpers ---------------- */
var ARD = '٠١٢٣٤٥٦٧٨٩';
function ar(n){ if(document.documentElement.getAttribute('data-lang') === 'en') return String(n); return String(n).replace(/[0-9]/g, function(d){ return ARD[+d]; }); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]; }); }
function byId(id){ return document.getElementById(id); }
function toast(m){ try{ MARO.toast(m); }catch(e){} }
function go(v){ MARO.state.view = v; MARO.render(); }
function avSrc(a){
  if(a === 'mephoto'){
    var dark = document.documentElement.getAttribute('data-theme') === 'dark';
    return 'icons/avatar-engraved-' + (dark ? 'dark' : 'light') + '.png';
  }
  if(window.AVATAR) return window.AVATAR.uri(a);
  return 'avatars/' + (AVATARS.indexOf(a) > -1 ? a : 'a1') + '.png';
}
/* the owner's account: a one-tap add button wherever his name can be seen */
var ownerProf = null;
function loadOwnerProf(){
  if(ownerProf) return Promise.resolve(ownerProf);
  return sb.from('profiles').select('id,username,is_owner').eq('is_owner', true).limit(1)
    .then(function(r){ ownerProf = (r.data && r.data[0]) || null; return ownerProf; }, function(){ return null; });
}
function pendingWith(uid){
  if(!friendsCache || !session) return false;
  var me = session.user.id;
  var all = (friendsCache.friends || []).concat(friendsCache.outgoing || [], friendsCache.incoming || []);
  return all.some(function(x){ return (x.requester === me ? x.addressee : x.requester) === uid; });
}
function addMeBtn(uid){
  if(!session || !ownerProf || !ownerProf.id) return '';
  if(uid !== ownerProf.id) return '';
  if(uid === session.user.id) return '';
  if(pendingWith(uid)) return '';
  return '<button class="btn primary addme" data-a="add-friend" data-id="' + esc(uid) + '">Add me</button>';
}
window.MARO_ADDFRIEND = function(){
  if(!session){ go('account'); toast('Sign in first so you can add me.'); return; }
  go('friends');
  loadOwnerProf().then(function(o){
    setTimeout(function(){
      var q = byId('fr-q');
      if(q && o && o.username){ q.value = o.username; searchFriends(); }
    }, 150);
  });
};

function enNow(){ return document.documentElement.getAttribute('data-lang') === 'en'; }
function when(iso){
  if(!iso) return '';
  var t = new Date(iso).getTime();
  if(!t) return '';
  var d = Math.floor((Date.now() - t) / 86400000);
  if(enNow()){
    if(d <= 0) return 'today';
    if(d === 1) return 'yesterday';
    if(d < 30) return d + ' days ago';
    return Math.floor(d / 30) + ' months ago';
  }
  if(d <= 0) return 'Today';
  if(d === 1) return 'Yesterday';
  if(d < 30) return 'of ' + ar(d) + ' days';
  return ar(Math.floor(d / 30)) + ' months';
}
function i18nNow(root){ try{ if(window.MARO_I18N) window.MARO_I18N(root || document.body); }catch(e){} }

var SEC_NAME = {};
(function(){
  var ex = window.EXPLAIN || [];
  ex.forEach(function(e){
    var m = /^SECTION\s+(\d+)\s*:\s*(.+)$/.exec(e.sec || '');
    if(m) SEC_NAME['SECTION ' + m[1]] = m[2].trim();
  });
})();
function chapterLabel(ch){ return SEC_NAME[ch] || ch; }

var css = ''
+ '.av{width:44px;height:44px;border-radius:50%;object-fit:cover;border:1px solid var(--line);background:var(--card-2);display:block}'
+ '.av.sm{width:30px;height:30px}'
+ '.av.lg{width:84px;height:84px;box-shadow:var(--shadow)}'
+ '.avgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:10px 0 4px}'
+ '.avopt{padding:0;border:2px solid transparent;border-radius:50%;background:none;cursor:pointer;line-height:0}'
+ '.avopt img{width:100%;height:auto;border-radius:50%;display:block}'
+ '.avopt.sel{border-color:var(--teal);box-shadow:0 0 0 3px var(--teal-soft)}'
+ '.bnews{display:inline-flex;align-items:center;gap:7px;margin-top:12px;font-family:inherit;font-size:13px;font-weight:800;color:var(--teal-d);background:var(--teal-soft);border:1px solid var(--line);border-radius:999px;padding:6px 12px;cursor:pointer}'
+ '.bnews .bdot{width:7px;height:7px;border-radius:50%;background:var(--red)}'
+ '#acctBtn{position:relative}'
+ '#addFriendBtn,#newsBtn{position:relative;margin-inline-end:0}'
+ '.frow{display:flex;align-items:center;gap:10px;width:100%;padding:13px 2px;border:0;border-bottom:1px dashed var(--line);background:none;font-family:inherit;font-size:15.5px;font-weight:700;color:var(--ink);cursor:pointer;text-align:start}'
+ '.frow:last-child{border-bottom:0}'
+ '.frow .flab{flex:1;min-width:0}'
+ '.frow .fcount{font-size:13px;font-weight:700;color:var(--muted)}'
+ '.frow .fgo{color:var(--muted);font-size:19px;line-height:1}'
+ '@media (max-width:430px){#acctBtn span{display:none}#acctBtn{padding:5px 6px}#addFriendBtn,#newsBtn{width:30px;height:30px;flex:0 0 30px}#addFriendBtn svg,#newsBtn svg{width:17px;height:17px}}'
+ '#newsBtn[hidden],#addFriendBtn[hidden]{display:none}'
+ '.ndot{position:absolute;top:6px;inset-inline-end:8px;width:8px;height:8px;border-radius:50%;background:var(--red);border:2px solid var(--card)}'
+ '.nhead{display:flex;align-items:center;gap:8px;justify-content:space-between}'
+ '.ntitle{font-size:17px;font-weight:900;color:var(--teal-d)}'
+ '.cust{margin:10px 0 4px;border:1px solid var(--line);border-radius:14px;padding:10px 12px;background:var(--card-2)}'
+ '.cust .crow{display:flex;align-items:center;gap:10px;padding:6px 0}'
+ '.cust .clab{font-size:13px;font-weight:700;color:var(--muted);min-width:66px}'
+ '.cust .swrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}'
+ '.cust .sw{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}'
+ '.cust .sw.sel{border-color:var(--teal);box-shadow:0 0 0 2px var(--teal-soft)}'
+ '.cust .swimg{width:34px;height:34px;border-radius:50%;border:2px solid transparent;background:none;padding:0;cursor:pointer;line-height:0}'
+ '.cust .swimg img{width:100%;height:100%;border-radius:50%;display:block}'
+ '.cust .swimg.sel{border-color:var(--teal);box-shadow:0 0 0 2px var(--teal-soft)}'
+ '.seg{display:flex;gap:8px;margin:6px 0 14px}'
+ '.seg button{flex:1;font-family:inherit;font-size:16px;font-weight:700;padding:10px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--muted);cursor:pointer}'
+ '.seg button.sel{background:var(--sel-bg);color:var(--teal-d);border-color:var(--teal)}'
+ '.inp{width:100%;font-family:inherit;font-size:16px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);direction:ltr;text-align:left}'
+ '.lrow{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px dashed var(--line)}'
+ '.lrow:last-child{border-bottom:0}'
+ '.lrow .who{flex:1;min-width:0}'
+ '.lrow .who b{display:block;font-size:16px;line-height:1.3;word-break:break-word}'
+ '.lrow .who span{font-size:13px;color:var(--muted)}'
+ '.lrow .btn{min-height:36px;padding:6px 12px;font-size:14px}'
+ '.note{font-size:14px;border-radius:12px;padding:10px 12px;margin:10px 0;border:1px solid var(--line);background:var(--card-2);color:var(--muted)}'
+ '.note.err{color:var(--red);border-color:#e7c8c5;background:#fdf1ef}'
+ '[data-theme="dark"] .note.err{background:#221312;border-color:#4a2622}'
+ '.note.ok{color:var(--green);border-color:#cfe0d1;background:#f1f7f2}'
+ '[data-theme="dark"] .note.ok{background:#122016;border-color:#24402c}'
+ '.who-top{display:flex;align-items:center;gap:14px;margin-bottom:6px}'
+ '.who-top .t{flex:1;min-width:0}'
+ '.who-top .t b{display:block;font-size:20px;line-height:1.3}'
+ '.badge-owner{background:var(--teal);color:var(--on-teal);border-radius:8px;padding:1px 9px;font-size:12px;font-weight:800;margin-inline-start:6px}'
+ '.statgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0 4px}'
+ '.statbox{border:1px solid var(--line);border-radius:14px;padding:12px;background:var(--card-2)}'
+ '.statbox b{display:block;font-size:22px;line-height:1.2;color:var(--teal-d)}'
+ '.statbox span{font-size:13px;color:var(--muted)}'
+ '.mini-av{display:flex;align-items:center;gap:8px}'
+ 'body.acctview #topnote{display:none}'
+ '.rank{width:22px;font-weight:800;color:var(--teal-d);font-size:15px;text-align:center}'
+ '.cmprow{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px dashed var(--line);font-size:15px}'
+ '.cmprow:last-of-type{border-bottom:0}'
+ '.cmprow .cn{flex:1;min-width:0;font-weight:700;direction:ltr;text-align:right;unicode-bidi:isolate;font-size:13.5px;letter-spacing:.2px}'
+ '.cmprow .cv{font-weight:800;color:var(--teal-d);white-space:nowrap}'
+ '.cmprow .cv i{font-style:normal;font-weight:600;color:var(--muted);font-size:12.5px}'
+ '@media (prefers-reduced-motion: reduce){.avopt{transition:none!important}}';
(function(){ var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s); })();

/* ---------------- state ---------------- */
var session = null;
var profile = null;      /* {id, username, avatar, is_owner} */
var tab = 'signin';
/* a device with no account yet lands on the account page first; a device that has
   signed in before goes straight into the app, connection or no connection. */
var landing = false;
var showAbout = false;
var pickAv = 'a1';
var note = { text: '', kind: '' };
var busy = false;
var friendsCache = { friends: [], incoming: [], outgoing: [], profiles: {} };
var draft = { email: '', pass: '', name: '', year: '' };
var news = [];
var seenAt = '';
try{ seenAt = localStorage.getItem('maro.news.v1') || ''; }catch(e){}
function unreadNews(){
  return news.filter(function(n){ return !seenAt || new Date(n.created_at) > new Date(seenAt); });
}
var applying = false;

function setNote(text, kind){ note = { text: text || '', kind: kind || '' }; }
function noteHTML(){ return note.text ? '<div class="note ' + note.kind + '">' + esc(note.text) + '</div>' : ''; }

/* ---------------- topbar button ---------------- */
function mountButton(){
  if(byId('acctBtn')) return;
  var themeBtn = byId('themeBtn');
  if(!themeBtn || !themeBtn.parentNode) return;
  var b = document.createElement('button');
  b.className = 'btn ghost';
  b.id = 'acctBtn';
  b.type = 'button';
  b.setAttribute('data-a', 'account');
  themeBtn.parentNode.insertBefore(b, themeBtn);

  /* add a friend, right beside the name chip */
  var af = document.createElement('button');
  af.className = 'hbtn';
  af.id = 'addFriendBtn';
  af.type = 'button';
  af.setAttribute('data-a', 'add-friend-top');
  af.setAttribute('aria-label', 'Add a friend');
  af.title = 'Add a friend';
  af.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<circle cx="9.5" cy="8" r="3.6"/><path d="M3.4 20.2c.5-3.6 3.1-5.6 6.1-5.6 1.2 0 2.3.3 3.2 1"/>' +
    '<path d="M18 13.4v6"/><path d="M15 16.4h6"/></svg>';
  themeBtn.parentNode.insertBefore(af, themeBtn);

  /* what is new */
  var nb = document.createElement('button');
  nb.className = 'hbtn';
  nb.id = 'newsBtn';
  nb.type = 'button';
  nb.setAttribute('data-a', 'news');
  nb.setAttribute('aria-label', 'What is new');
  nb.title = 'What is new';
  nb.hidden = true;
  nb.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 3.4a5.4 5.4 0 0 0-5.4 5.4c0 4.3-1.3 5.6-2.1 6.5h15c-.8-.9-2.1-2.2-2.1-6.5A5.4 5.4 0 0 0 12 3.4Z"/>' +
    '<path d="M10.2 19a1.9 1.9 0 0 0 3.6 0"/></svg><span class="ndot" id="newsDot" hidden></span>';
  themeBtn.parentNode.insertBefore(nb, themeBtn);
  paintButton();
}
function notifCount(){
  var n = unreadNews().length;
  if(session) n += (friendsCache.incoming || []).length;
  return n;
}
function paintButton(){
  var b = byId('acctBtn');
  var nb = byId('newsBtn');
  if(nb){
    nb.hidden = !session;
    var dot2 = byId('newsDot');
    if(dot2) dot2.hidden = !notifCount();
  }
  var af = byId('addFriendBtn');
  if(af) af.hidden = false;
  if(!b) return;
  if(session && profile){
    var dot = notifCount() ? '<span class="ndot"></span>' : '';
    b.innerHTML = dot + '<img class="av sm" src="' + avSrc(profile.avatar) + '" alt=""><span style="margin-inline-start:6px">' + esc(profile.username || 'My account') + '</span>';
  } else if(session){
    b.textContent = 'My account';
  } else {
    b.textContent = 'Sign in';
  }
}


/* the reset link has to come back to the site itself: Supabase falls back to its own
   Site URL (which was a local address) when the redirect it is given is not allowed. */
var SITE_URL = 'https://ammargie.github.io/';
function resetRedirect(){
  var h = location.hostname || '';
  if(!h || h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0') return location.origin + location.pathname;
  return SITE_URL;
}

/* ---------------- signing in: optional, never in the way ---------------- */
var GATE_KEY = 'maro.signedin.v1';
/* nothing in the sign-in path may hang: every call ends with an answer */
function withTimeout(p, ms){
  return new Promise(function(res, rej){
    var t = setTimeout(function(){ rej({ message: 'timeout' }); }, ms || 20000);
    Promise.resolve(p).then(function(v){ clearTimeout(t); res(v); },
                            function(e){ clearTimeout(t); rej(e); });
  });
}
function gateSigned(){ try{ return localStorage.getItem(GATE_KEY) === '1'; }catch(e){ return false; } }
function gateMark(on){ try{ if(on) localStorage.setItem(GATE_KEY, '1'); else localStorage.removeItem(GATE_KEY); }catch(e){} }
function gateEl(){ return document.getElementById('authgate'); }
function inAppBrowser(){
  var ua = navigator.userAgent || '';
  return /Telegram|FBAN|FBAV|Instagram|Line\/|MicroMessenger|Twitter/i.test(ua);
}
function gateBusy(on){
  var b = document.getElementById('gt-go');
  if(!b) return;
  b.disabled = !!on;
  var g = gateEl();
  var signup = g && g.getAttribute('data-mode') === 'signup';
  b.textContent = on ? (signup ? 'Creating the account\u2026' : 'Signing in\u2026') : (signup ? 'Create my account' : 'Sign in');
}
function gateNote(t, kind){
  var n = document.getElementById('gt-note');
  if(n){ n.textContent = t; n.className = 'gnote' + (kind ? ' ' + kind : ''); }
}
function gateMode(m){
  var g = gateEl(); if(!g) return;
  g.setAttribute('data-mode', m || 'signin');
  g.querySelectorAll('.gtab').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-m') === (m || 'signin')); });
  var t = document.getElementById('gt-title');
  if(t) t.textContent = (m === 'signup') ? 'Create your account' : 'Sign in to MARO';
  gateNote('', '');
}
function gateShow(){
  if(gateEl()) return;
  var d = document.createElement('div');
  d.id = 'authgate';
  d.setAttribute('data-mode', 'signin');
  d.innerHTML =
    '<div class="gwrap">' +
      '<div class="gbrand"><img src="icons/maro-180.png" alt="" width="34" height="34"><span>' + '\u0639\u0645\u0627\u0631' + ' / MARO</span></div>' +
      '<button type="button" class="gclose" data-b="gt-close" aria-label="Close">\u00d7</button>' +
      '<h1 class="gtitle" id="gt-title">Sign in to MARO</h1>' +
      '<p class="gsub">Signing in keeps your progress on your account and brings it to any phone. You can use the site without one.</p>' +
      '<div class="gtabs"><button type="button" class="gtab on" data-m="signin" data-b="gtab">Sign in</button>' +
        '<button type="button" class="gtab" data-m="signup" data-b="gtab">Create account</button></div>' +
      '<label class="field" for="gt-email">Email or username</label>' +
      '<input class="inp" id="gt-email" type="text" autocomplete="username" autocapitalize="none" spellcheck="false">' +
      '<label class="field" for="gt-pass">Password <button type="button" class="gshow" data-b="gt-show">Show</button></label>' +
      '<input class="inp" id="gt-pass" type="password" autocomplete="current-password">' +
      '<div id="gt-extra" hidden>' +
        '<label class="field" for="gt-name">Your name on the site</label>' +
        '<input class="inp" id="gt-name" type="text" autocomplete="nickname">' +
      '</div>' +
      '<div class="row" style="margin-top:14px"><button type="button" class="btn primary" data-b="gt-go" id="gt-go" style="width:100%">Sign in</button></div>' +
      '<p class="gnote" id="gt-note"></p>' +
      '<button type="button" class="gforgot" data-b="gt-forgot">Forgot your password?</button>' +
      '<p class="gfoot">A signed-in device keeps you in, even with no connection.</p>' +
      (inAppBrowser() ? '<p class="gfoot gwebview">You are reading this inside another app. Open it in your own browser, or add it to your home screen, so it keeps you signed in.</p>' : '') +
    '</div>';
  document.body.appendChild(d);
}
function gateHide(){
  var g = gateEl(); if(g && g.parentNode) g.parentNode.removeChild(g);
  document.documentElement.classList.remove('locked');
}
function gateSignIn(){
  var who = ((document.getElementById('gt-email') || {}).value || '').trim();
  var pass = (document.getElementById('gt-pass') || {}).value || '';
  if(!who || !pass){ gateNote('Type your email or username and password.', 'err'); gateBusy(false); return; }
  gateNote('Signing in\u2026', ''); gateBusy(true);
  var emailP;
  if(who.indexOf('@') > -1) emailP = Promise.resolve(who);
  else emailP = withTimeout(sb.rpc('login_email', { uname: who, pass: pass }), 20000).then(function(r){
    if(r.error) throw r.error;
    var f = r.data; if(Array.isArray(f)) f = f[0];
    if(f && typeof f === 'object') f = f.email || null;
    if(!f) throw { message: 'no-username' };
    if(f === 'BAD') throw { message: 'bad-password' };
    return f;
  });
  emailP.then(function(email){ return withTimeout(sb.auth.signInWithPassword({ email: email, password: pass }), 25000); })
    .then(function(r){
      if(r.error) throw r.error;
      session = r.data.session;
      if(!session) throw { message: 'no-session' };
      gateMark(true);
      /* the door opens on the session itself; the profile loads behind it and can never
         keep him standing outside */
      gateHide(); gateBusy(false); paintButton();
      try{ toast('Welcome back, ya doctor.'); }catch(e){}
      var behind = loadProfile().then(function(){ paintButton(); pullSync(true); MARO.render(); });
      Promise.resolve(behind).catch(function(){});
      return true;
    })
    .catch(function(e){
      gateBusy(false);
      gateMark(false);
      gateNote(gateError(e), 'err');
    });
}
function gateError(e){
  var m = (e && (e.message || e.error_description || e.msg)) ? String(e.message || e.error_description || e.msg) : '';
  var code = (e && (e.code || e.error_code)) ? String(e.code || e.error_code) : '';
  if(m === 'no-username') return 'No account with that username. Check the spelling, or sign in with your email instead.';
  if(m === 'bad-password') return 'That username exists, but the password does not match it. Check the password (tap Show to see it), or sign in with your email instead.';
  if(m === 'no-session') return 'The password was accepted but no session came back. Try once more; if it repeats, the account may need its password reset.';
  if(/invalid login credentials/i.test(m) || code === 'invalid_credentials') return 'Wrong email or password.';
  if(/email not confirmed/i.test(m)) return 'This account still needs its email confirmed before it can sign in.';
  if(/failed to fetch|networkerror|load failed|network request failed/i.test(m)) return 'No connection to the account server. Check the connection and try again.';
  if(m === 'timeout') return 'The account server did not answer. Check the connection and try again.';
  if(/rate limit|too many/i.test(m)) return 'Too many tries just now. Wait a minute and try again.';
  return m ? ('Could not sign in: ' + m) : 'Could not sign in, and the server gave no reason. Try once more.';
}

function gateSignUp(){
  var email = ((document.getElementById('gt-email') || {}).value || '').trim();
  var pass = (document.getElementById('gt-pass') || {}).value || '';
  var name = ((document.getElementById('gt-name') || {}).value || '').trim();
  if(!email || email.indexOf('@') < 0){ gateNote('Type your email.', 'err'); gateBusy(false); return; }
  if(pass.length < 6){ gateNote('The password needs 6 characters or more.', 'err'); gateBusy(false); return; }
  gateNote('Creating the account\u2026', ''); gateBusy(true);
  withTimeout(sb.auth.signUp({ email: email, password: pass }), 25000).then(function(r){
    if(r.error) throw r.error;
    if(!r.data.session) throw { message: 'needs-confirm' };
    session = r.data.session;
    return sb.from('profiles').update({ username: name || null, last_seen: new Date().toISOString() }).eq('id', session.user.id)
      .then(function(u){ if(u.error) throw u.error; return loadProfile(); })
      .then(function(){
        gateMark(true);
        gateHide(); paintButton(); pullSync(true); MARO.render();
      });
  }).catch(function(e){
    gateBusy(false);
    if(e && e.message === 'needs-confirm') gateNote('The account is made, but the email needs confirming before you can sign in.', 'err');
    else gateNote(gateError(e), 'err');
  });
}
document.addEventListener('click', function(ev){
  var t = ev.target; if(!t || !t.getAttribute) return;
  var b = t.getAttribute('data-b');
  if(b === 'gt-close'){ gateHide(); return; }
  if(b === 'gtab'){ gateMode(t.getAttribute('data-m')); return; }
  if(b === 'gt-forgot'){
    var em = ((document.getElementById('gt-email') || {}).value || '').trim();
    if(!em || em.indexOf('@') < 0){ gateNote('Type your email first, then tap Forgot your password.', 'err'); return; }
    gateNote('Sending the reset link\u2026', '');
    withTimeout(sb.auth.resetPasswordForEmail(em, { redirectTo: resetRedirect() }), 20000).then(function(r){
      if(r && r.error) throw r.error;
      gateNote('If an account exists for ' + em + ', a reset link is on its way. Open it, set a new password, then sign in here.', 'ok');
    }).catch(function(e){
      gateNote(gateError(e), 'err');
    });
    return;
  }
  if(b === 'gt-show'){
    var pi = document.getElementById('gt-pass');
    if(pi){ var show = pi.type === 'password'; pi.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; }
    return;
  }
  if(b === 'gt-go'){
    var g = gateEl(); var m = g ? g.getAttribute('data-mode') : 'signin';
    var ex = document.getElementById('gt-extra');
    var go = document.getElementById('gt-go');
    if(m === 'signup'){
      if(ex && ex.hidden){ ex.hidden = false; if(go) go.textContent = 'Create my account'; return; }
      gateSignUp();
    } else gateSignIn();
    return;
  }
}, true);

/* ---------------- auth bootstrap ---------------- */
function boot(){
  mountButton();
  gateHide();
  if(startRecovery()) return;
  /* a device that has never signed in lands on the account page, with a clear way past it.
     A device that has signed in goes straight into the app, even with no connection. */
  /* never take an open deck away from him: the account page is only a landing screen */
  var inDeck = MARO.state && MARO.state.view === 'kind' && (MARO.state.queue || []).length > 0;
  if(!gateSigned() && !inDeck){ landing = true; MARO.state.view = 'account'; }
  paintButton();
  if(landing) MARO.render();
  sb.auth.getSession().then(function(r){
    session = (r && r.data && r.data.session) || null;
    if(session){ gateMark(true); leaveLanding(); afterSignIn(); }
    else if(!gateSigned() && !(MARO.state.view === 'kind' && (MARO.state.queue || []).length)){ landing = true; MARO.state.view = 'account'; MARO.render(); }
    else paintButton();
  }).catch(function(){ paintButton(); });
  sb.auth.onAuthStateChange(function(ev, s){
    session = s || null;
    if(session){ gateMark(true); leaveLanding(); afterSignIn(); }
    else {
      profile = null; paintButton();
      if(ev === 'SIGNED_OUT' && deliberateSignOut){ deliberateSignOut = false; gateMark(false); }
    }
  });
}

/* a reset link lands here with #access_token=...&type=recovery (or an error).
   Nothing else on the site looked at that, so the link used to do nothing at all. */
var recovering = false;
var recoverErr = '';
function recoveryParams(){
  var h = location.hash || '';
  if(!h || h.length < 3) return null;
  if(h.indexOf('access_token=') < 0 && h.indexOf('type=recovery') < 0 && h.indexOf('error_description=') < 0) return null;
  var q = {};
  h.replace(/^#/, '').split('&').forEach(function(pair){
    var i = pair.indexOf('=');
    if(i < 0) return;
    var k = decodeURIComponent(pair.slice(0, i));
    var v = decodeURIComponent((pair.slice(i + 1) || '').replace(/\+/g, ' '));
    q[k] = v;
  });
  return q;
}
function recoverHTML(){
  if(recoverErr){
    return '<h1>Set a new password</h1><div class="panel">' +
      '<p class="muted">This reset link did not work: ' + esc(recoverErr) + '</p>' +
      '<p class="muted">Links expire, and they only work once. Ask for a fresh one and open it on this phone.</p>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" data-a="account">Ask for a new link</button>' +
      '<button class="btn ghost" data-act="home">Home</button></div></div>';
  }
  return '<h1>Set a new password</h1><div class="panel">' +
    '<p class="muted">You opened a reset link. Type the new password twice and it becomes your password from now on.</p>' +
    '<label class="field" for="rc-p1">New password</label><input class="inp" id="rc-p1" type="password" autocomplete="new-password" placeholder="6 characters or more">' +
    '<label class="field" for="rc-p2">Type it again</label><input class="inp" id="rc-p2" type="password" autocomplete="new-password">' +
    '<div class="row" style="margin-top:14px"><button class="btn primary" data-a="save-recover">Save the new password</button></div>' +
    noteHTML() +
    '<p class="muted" style="margin-top:10px">After this you sign in with your username and this password.</p></div>';
}
function saveRecover(){
  var p1 = ((byId('rc-p1') || {}).value || '');
  var p2 = ((byId('rc-p2') || {}).value || '');
  if(p1.length < 6){ setNote('The password needs 6 characters or more.', 'err'); MARO.render(); return; }
  if(p1 !== p2){ setNote('The two passwords are not the same.', 'err'); MARO.render(); return; }
  busy = true; setNote('Saving\u2026', ''); MARO.render();
  sb.auth.updateUser({ password: p1 }).then(function(r){
    if(r && r.error) throw r.error;
    busy = false; recovering = false;
    gateMark(true);
    setNote('Password saved. You are signed in.', 'ok');
    landing = false;
    MARO.state.view = 'home';
    afterSignIn();
    MARO.render();
    toast('New password saved.');
  }).catch(function(e){
    busy = false;
    setNote(errText(e), 'err');
    MARO.render();
  });
}
function startRecovery(){
  var q = recoveryParams();
  if(!q) return false;
  if(q.error_description || q.error){
    recovering = true; landing = false;
    recoverErr = q.error_description || q.error || 'the link was not accepted';
    MARO.state.view = 'recover';
    MARO.render();
    try{ history.replaceState(null, '', location.pathname); }catch(e){}
    return true;
  }
  if(!q.access_token) return false;
  recovering = true; landing = false;
  MARO.state.view = 'recover';
  try{ history.replaceState(null, '', location.pathname); }catch(e){}
  var p = sb.auth.setSession ? sb.auth.setSession({ access_token: q.access_token, refresh_token: q.refresh_token || '' }) : Promise.resolve(null);
  Promise.resolve(p).then(function(r){
    if(r && r.error) throw r.error;
    if(r && r.data && r.data.session){ session = r.data.session; gateMark(true); }
    MARO.render();
  }).catch(function(e){
    recoverErr = errText(e);
    MARO.render();
  });
  return true;
}

/* signing in from the landing page opens the site itself */
function leaveLanding(){
  if(!landing) return;
  landing = false;
  MARO.state.view = 'home';
  MARO.render();
}

function loadNews(){
  if(!session) return Promise.resolve();
  return sb.from('announcements').select('id,title,body,created_at').order('created_at', { ascending: false }).limit(5)
    .then(function(r){
      news = (r && r.data) || [];
      paintButton();
      decorateHome();
    }).catch(function(){});
}

function fillHomeFriends(){
  var box = byId('home-friends');
  if(!box || !session) return;
  var start = new Date(); start.setHours(0, 0, 0, 0);
  sb.rpc('friends_progress', { since_ms: start.getTime() }).then(function(r){
    if(r && r.error){ box.innerHTML = '<h2>Friends</h2><p class="muted">Cannot load your friends right now.</p>'; return; }
    var rows = ((r && r.data) || []).filter(function(u){ return u.u_id !== session.user.id; });
    if(!rows.length){
      box.innerHTML = '<h2>Friends</h2><p class="muted">No friends yet. Add someone and their day shows here.</p>' +
        '<div class="row" style="margin-top:10px"><button class="btn secondary" data-a="fr-go" data-sub="find">Add a friend</button></div>';
      return;
    }
    rows.sort(function(a, b){ return (b.n_today - a.n_today) || (b.n_known - a.n_known); });
    box.innerHTML = '<h2>Friends today</h2>' + rows.map(function(u){
      return '<div class="lrow"><img class="av sm" src="' + avSrc(u.av) + '" alt="">' +
        '<div class="who"><b>' + esc(u.uname || 'user') + '</b><span>Today ' + ar(u.n_today) + ' \u00b7 known ' + ar(u.n_known) + '</span></div>' +
        '<button class="btn ghost" data-a="fr-compare" data-id="' + esc(u.u_id) + '" data-name="' + esc(u.uname || '') + '">Chapters</button></div>';
    }).join('');
  }, function(){ box.innerHTML = '<h2>Friends</h2><p class="muted">Cannot load your friends right now.</p>'; });
}
function homeFriendsSection(){
  var view = byId('view');
  if(!view || !session || view.querySelector('#home-friends')) return;
  var sec = document.createElement('div');
  sec.className = 'panel';
  sec.id = 'home-friends';
  sec.innerHTML = '<h2>Friends</h2><p class="muted">Loading…</p>';
  var rp = view.querySelector('[data-act="reset-progress"]');
  var row = (rp && rp.closest) ? rp.closest('.row') : rp;
  if(row && row.parentNode) row.parentNode.insertBefore(sec, row); else view.appendChild(sec);
  fillHomeFriends();
}
function decorateHome(){
  if(!session) return;
  homeFriendsSection();
  var banner = document.querySelector('.banner');
  if(!banner) return;
  var un = unreadNews();
  if(!un.length){ var old = banner.querySelector('.bnews'); if(old) old.remove(); return; }
  if(banner.querySelector('.bnews')) return;
  var b = document.createElement('button');
  b.type = 'button';
  b.className = 'bnews';
  b.setAttribute('data-a', 'news');
  b.innerHTML = '<span class="bdot"></span>' + esc(un.length === 1 ? un[0].title : (enNow() ? (un.length + ' updates') : (ar(un.length) + ' updates')));
  banner.appendChild(b);
  i18nNow(b);
}

function afterSignIn(){
  loadProfile().then(function(){
    paintButton();
    pullSync();
    loadNews();
    if(MARO.state.view === 'account' || MARO.state.view === 'friends' || MARO.state.view === 'owner') MARO.render();
  });
}

function loadProfile(){
  if(!session) return Promise.resolve(null);
  var uid = session.user.id;
  return sb.from('profiles').select('id,username,avatar,is_owner').eq('id', uid).maybeSingle()
    .then(function(r){
      if(r.error) throw r.error;
      if(r.data){ profile = r.data; return profile; }
      /* the trigger should have created it; if not, make it now */
      return sb.from('profiles').insert({ id: uid }).select('id,username,avatar,is_owner').maybeSingle().then(function(r2){
        if(r2.data) profile = r2.data;
        return profile;
      });
    })
    .then(function(p){
      sb.from('profiles').update({ last_seen: new Date().toISOString() }).eq('id', uid).then(function(){}, function(){});
      loadOwnerProf();
      return p;
    })
    .catch(function(){ return profile; });
}

/* ---------------- sync ---------------- */
var pushTimer = null, dirty = false, lastPull = 0;

var SENT_KEY = 'maro.sent.v1';
function getSent(){
  try{ var v = JSON.parse(localStorage.getItem(SENT_KEY) || '{}'); return (v && typeof v === 'object') ? v : {}; }catch(e){ return {}; }
}
function setSent(o){ try{ localStorage.setItem(SENT_KEY, JSON.stringify(o || {})); }catch(e){} }

function acctTag(){ try{ return localStorage.getItem('maro.acct.v1') || ''; }catch(e){ return ''; } }
function setAcctTag(uid){ try{ localStorage.setItem('maro.acct.v1', uid); }catch(e){} }
function stashLocal(uid){ try{ localStorage.setItem('maro.stash.' + uid, JSON.stringify(localSnap())); }catch(e){} }
function unstash(uid){ try{ var raw = localStorage.getItem('maro.stash.' + uid); return raw ? JSON.parse(raw) : null; }catch(e){ return null; } }

function localSnap(){
  var l = MARO.local ? MARO.local() : {};
  return { v: 1, cards: l.cards || [], hard: l.hard || [], review: l.review || [],
           status: l.status || {}, at: l.at || {}, sent: getSent(),
           done: l.done || [], pos: l.pos || {}, last: l.last || null,
           year: (window.MARO_YEAR ? window.MARO_YEAR() : 'y3'),
           theme: (window.MARO.themeNow ? window.MARO.themeNow() : ''),
           prefs: (window.MARO_PREFS ? window.MARO_PREFS() : null),
           goal: (window.MARO_GOAL ? window.MARO_GOAL() : null), updated: Date.now() };
}
function uniq(a){
  var seen = {}, out = [];
  a.forEach(function(x){ if(x != null && !seen[String(x)]){ seen[String(x)] = 1; out.push(x); } });
  return out;
}
function unionById(a, b){
  var seen = {}, out = [];
  (a || []).concat(b || []).forEach(function(c){
    if(!c || !c.id || seen[c.id]) return;
    seen[c.id] = 1; out.push(c);
  });
  return out;
}
function marksOf(snap){
  if(!snap) return 0;
  return Object.keys(snap.status || {}).length +
    (snap.hard || []).length + (snap.review || []).length +
    (snap.done || []).length + (snap.cards || []).length;
}
function mergeSnaps(remote, local){
  remote = remote || {}; local = local || {};
  var rs = remote.status || {}, ls = local.status || {}, ra = remote.at || {}, la = local.at || {};
  var status = {}, at = {};
  Object.keys(ls).concat(Object.keys(rs)).forEach(function(id){
    var l = ls[id], r = rs[id];
    if(l && r){ status[id] = (l === r) ? l : (((la[id] || 0) >= (ra[id] || 0)) ? l : r); }
    else status[id] = l || r;
    at[id] = Math.max(la[id] || 0, ra[id] || 0);
  });
  var sent = {}, lsent = local.sent || {}, rsent = remote.sent || {};
  Object.keys(lsent).concat(Object.keys(rsent)).forEach(function(uid){
    var l = lsent[uid], r = rsent[uid];
    if(!l) sent[uid] = r;
    else if(!r) sent[uid] = l;
    else sent[uid] = ((l.at || 0) >= (r.at || 0)) ? l : r;
  });
  var pos = {}, lpos = local.pos || {}, rpos = remote.pos || {};
  Object.keys(lpos).concat(Object.keys(rpos)).forEach(function(k){
    var l = lpos[k], r = rpos[k];
    if(!l) pos[k] = r;
    else if(!r) pos[k] = l;
    else pos[k] = ((l.at || 0) >= (r.at || 0)) ? l : r;
  });
  return {
    v: 1,
    cards: unionById(local.cards || [], remote.cards || []),
    hard: uniq((local.hard || []).concat(remote.hard || [])),
    review: uniq((local.review || []).concat(remote.review || [])),
    done: uniq((local.done || []).concat(remote.done || [])),
    pos: pos,
    /* the year chosen in Settings is the account's, so the server copy wins on a fresh device */
    year: (remote && remote.year) || local.year || 'y3',
    theme: (remote && remote.theme) || local.theme || '',
    prefs: (remote && remote.prefs) || local.prefs || null,
    group: (remote && remote.group) || (window.MARO_EXAMS ? window.MARO_EXAMS.group() : 'B'),
    goal: (remote && remote.goal) || local.goal || null,
    status: status, at: at, sent: sent, updated: Date.now()
  };
}

function applySnap(snap){
  if(!snap || !MARO.setLocal) return;
  applying = true;
  setSent(snap.sent || {});
  if(window.MARO_SET_YEAR && snap.year) window.MARO_SET_YEAR(snap.year);
  if(snap.theme && window.MARO.theme){ try{ window.MARO.theme(snap.theme); }catch(e){} }
  if(snap.prefs && window.MARO_SET_PREFS){ try{ window.MARO_SET_PREFS(snap.prefs); }catch(e){} }
  if(snap.group && window.MARO_EXAMS){ try{ window.MARO_EXAMS.setGroup(snap.group); }catch(e){} }
  if(window.MARO_SET_GOAL){ try{ window.MARO_SET_GOAL(snap.goal || null); }catch(e){} }
  try{
    MARO.setLocal({ cards: snap.cards || [], hard: snap.hard || [], review: snap.review || [], status: snap.status || {}, at: snap.at || {}, done: snap.done || [], pos: snap.pos || {}, last: snap.last || null });
  } finally { applying = false; }
}

function pullSync(force){
  if(!session) return Promise.resolve();
  var now = Date.now();
  if(!force && now - lastPull < 45000) return Promise.resolve();
  lastPull = now;
  var uid = session.user.id;
  var tag = acctTag();
  var foreign = !!tag && tag !== uid;   /* someone else's cards are on this device */
  if(foreign) stashLocal(tag);
  return sb.from('study_state').select('data').eq('user_id', uid).maybeSingle()
    .then(function(r){
      if(r.error) throw r.error;
      var remote = (r.data && r.data.data) || null;
      var base = foreign ? (unstash(uid) || {}) : localSnap();
      var merged = mergeSnaps(remote, base);
      /* a pull must never throw away a local state that carries more marks than the server copy */
      if(marksOf(base) > marksOf(merged)) merged = mergeSnaps(merged, base);
      if(marksOf(base) > marksOf(merged)) merged = base;
      applySnap(merged);
      setAcctTag(uid);
      queuePush(merged);
      if(MARO.state.view !== 'kind') MARO.render();
    })
    .catch(function(){ /* offline: local keeps working */ });
}

function queuePush(snap){
  if(!session) return;
  dirty = true;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(function(){ doPush(snap); }, 1200);
}

function doPush(snap){
  if(!session) return;
  setAcctTag(session.user.id);
  var data = snap || mergeSnaps(null, localSnap());
  dirty = false;
  sb.from('study_state').upsert({ user_id: session.user.id, data: data, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    .then(function(r){ if(r.error){ dirty = true; pushWhenBack(); } }, function(){ dirty = true; pushWhenBack(); });
}

window.MARO_ONCHANGE = function(){
  if(applying || !session) return;
  queuePush();
};

/* Offline work is kept in localStorage; when the connection comes back, merge with the account
   and push once. The merge is by card id and by timestamp, so nothing is lost and nothing doubles. */
var retryTimer = null;
function pushWhenBack(){
  if(!session) return;
  clearTimeout(retryTimer);
  retryTimer = setTimeout(function(){
    if(!navigator.onLine){ pushWhenBack(); return; }
    pullSync(true).then(function(){ doPush(); });
  }, 4000);
}
window.addEventListener('online', function(){
  if(!session) return;
  pullSync(true).then(function(){ doPush(); });
});
window.addEventListener('offline', function(){
  setNote('Offline: everything is saved on this device and syncs by itself when the connection returns.', 'warn');
  if(MARO.state.view !== 'kind') MARO.render();
});
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState === 'visible' && session && navigator.onLine) pullSync(false);
});


/* ---------------- views ---------------- */
window.MARO_VIEW = function(v, el){
  if(v === 'home') setTimeout(decorateHome, 0);
  var mine = (v === 'account' || v === 'friends' || v === 'owner' || v === 'settings');
  document.body.classList.toggle('acctview', mine);
  if(v === 'account'){
    el.innerHTML = accountHTML();
    if(session && !pvLoaded) loadPrivacy().then(function(){ if(MARO.state.view === 'account') MARO.render(); });
    return true;
  }
  if(v === 'settings'){ el.innerHTML = settingsHTML(); return true; }
  if(v === 'friends'){ if(!el.querySelector('.frow')) frView = 'index'; el.innerHTML = friendsHTML(); loadFriends(); return true; }
  if(v === 'owner'){ el.innerHTML = ownerHTML(); loadOwner(); return true; }
  if(v === 'news'){ el.innerHTML = newsHTML(); markNewsSeen(); return true; }
  if(v === 'recover'){ el.innerHTML = recoverHTML(); return true; }
  return false;
};

/* ---- account / sign-up / profile ---- */
function avatarGrid(sel){
  var list = (window.AVATAR ? window.AVATAR.presets : AVATARS);
  var cur = window.AVATAR ? window.AVATAR.norm(sel) : sel;
  /* the owner's own photo — his account only, never in the shared set */
  var mine = [];
  return '<div class="avgrid">' + mine.concat(list).map(function(a){
    var on = (a === 'mephoto') ? (sel === a) : (a === cur);
    return '<button type="button" class="avopt' + (on ? ' sel' : '') + '" data-a="pick-av" data-av="' + a + '" aria-label="Avatar"><img src="' + avSrc(a) + '" alt=""></button>';
  }).join('') + '</div>';
}

function customizerHTML(sel){
  if(!window.AVATAR) return '';
  var p = window.AVATAR.parts(sel);
  var skins = window.AVATAR.skins.map(function(k){
    return '<button type="button" class="sw' + (k === p.skin ? ' sel' : '') + '" data-a="av-skin" data-v="' + k + '" style="background:' + window.AVATAR.swatch('skin', k) + '" aria-label="Skin colour"></button>';
  }).join('');
  var styles = window.AVATAR.styles.map(function(k){
    var code = window.AVATAR.build(p.skin, k, p.colour, p.hat === '1');
    return '<button type="button" class="swimg' + (k === p.hair ? ' sel' : '') + '" data-a="av-style" data-v="' + k + '"><img src="' + avSrc(code) + '" alt=""></button>';
  }).join('');
  var colours = window.AVATAR.colours.map(function(k){
    return '<button type="button" class="sw' + (k === p.colour ? ' sel' : '') + '" data-a="av-colour" data-v="' + k + '" style="background:' + window.AVATAR.swatch('hair', k) + '" aria-label="Hair colour"></button>';
  }).join('');
  return '<div class="cust"><div class="crow"><span class="clab">Skin colour</span><div class="swrow">' + skins + '</div></div>' +
    '<div class="crow"><span class="clab">Hair</span><div class="swrow">' + styles + '</div></div>' +
    '<div class="crow"><span class="clab">Hair colour</span><div class="swrow">' + colours + '</div></div>' +
    '<div class="crow"><span class="clab">Hat</span><button type="button" class="btn ghost' + (p.hat === '1' ? ' sel' : '') + '" data-a="av-hat">' + (p.hat === '1' ? 'Take it off' : 'Put it on') + '</button></div>' +
    '</div>';
}

/* ---- privacy: what friends are allowed to see ---- */
var pvAll = false, pvMap = {}, pvFriends = null, pvLoaded = false;
function loadPvFriends(){
  if(pvFriends) return Promise.resolve(pvFriends);
  var uid = session.user.id;
  return sb.from('friendships').select('id,requester,addressee,status')
    .eq('status', 'accepted').or('requester.eq.' + uid + ',addressee.eq.' + uid)
    .then(function(r){
      var rows = r.data || [];
      var ids = rows.map(function(x){ return x.requester === uid ? x.addressee : x.requester; });
      if(!ids.length){ pvFriends = []; return pvFriends; }
      return sb.from('profiles').select('id,username,avatar').in('id', ids).then(function(r2){
        pvFriends = (r2.data || []).map(function(p){ return { id: p.id, username: p.username, avatar: p.avatar }; });
        return pvFriends;
      });
    }, function(){ pvFriends = []; return pvFriends; });
}
function loadPrivacy(force){
  if(!session) return Promise.resolve();
  if(pvLoaded && !force) return Promise.resolve();
  var uid = session.user.id;
  return Promise.all([
    sb.from('profile_privacy').select('hide_all').eq('user_id', uid).maybeSingle(),
    sb.from('friend_privacy').select('friend_id,hidden').eq('user_id', uid)
  ]).then(function(r){
    pvAll = !!(r[0] && r[0].data && r[0].data.hide_all);
    pvMap = {};
    ((r[1] && r[1].data) || []).forEach(function(x){ pvMap[x.friend_id] = !!x.hidden; });
    return loadPvFriends();
  }).then(function(){ pvLoaded = true; }, function(){ pvLoaded = true; });
}
function savePvAll(v){
  if(!session) return;
  pvAll = v;
  sb.from('profile_privacy').upsert({ user_id: session.user.id, hide_all: v, updated_at: new Date().toISOString() })
    .then(function(r){ if(r.error) toast(errText(r.error)); else toast(v ? 'Your numbers are now hidden from all friends.' : 'Your friends can see your numbers.'); },
          function(e){ toast(errText(e)); });
  MARO.render();
}
function savePvFriend(fid, hidden){
  if(!session || !fid) return;
  pvMap[fid] = hidden;
  sb.from('friend_privacy').upsert({ user_id: session.user.id, friend_id: fid, hidden: hidden, updated_at: new Date().toISOString() })
    .then(function(r){ if(r.error) toast(errText(r.error)); }, function(e){ toast(errText(e)); });
  MARO.render();
}
function privacyHTML(){
  var h = '<div class="panel"><h2>Privacy</h2>' +
    '<p class="muted">You decide who sees your numbers: what you know, your achievements and your progress. Being friends does not mean someone sees anything.</p>' +
    '<button class="modeopt ' + (pvAll ? 'sel' : '') + '" data-a="pv-all">' +
      '<span class="mt">' + (pvAll ? 'Your numbers are hidden from every friend' : 'Friends can see your numbers') + '</span>' +
      '<span class="md">' + (pvAll ? 'No friend can see your progress right now. Tap to let them again.' : 'Tap to hide all your numbers from every friend at once.') + '</span></button>';
  var list = pvFriends || [];
  if(pvAll){
    h += '<p class="muted" style="margin-top:10px">The key above is locked to everything, so the choices below are off right now.</p>';
  }
  if(list.length){
    h += '<p class="field">One by one:</p>' + list.map(function(p){
      var hidden = !!pvMap[p.id];
      return '<div class="lrow"><img class="av" src="' + avSrc(p.avatar) + '" alt="">' +
        '<div class="who"><b>' + esc(p.username || 'user') + '</b><span>' + (hidden ? 'cannot see your numbers' : 'can see your numbers') + '</span></div>' +
        '<button class="btn ' + (hidden ? 'secondary' : 'ghost') + '" data-a="pv-friend" data-id="' + esc(p.id) + '">' + (hidden ? 'Let them' : 'Hide from them') + '</button></div>';
    }).join('');
  } else {
    h += '<p class="muted">No friends yet. Once you add someone they appear here and you can hide your numbers from them.</p>';
  }
  return h + '</div>';
}

function studyModeHTML(){
  var mm = 'repeat';
  try{ mm = JSON.parse(localStorage.getItem('maro.mistmode.v1') || '"repeat"'); }catch(e){}
  if(mm !== 'repeat' && mm !== 'log') mm = 'repeat';
  return '<div class="panel"><h2>Question mode</h2>' +
    '<p class="muted">Choose what happens when you get a question wrong.</p>' +
    '<button class="modeopt ' + (mm === 'repeat' ? 'sel' : '') + '" data-a="mm-repeat"><span class="mt">Repeat until I know it</span>' +
      '<span class="md">A card you miss goes to the end of the round and keeps coming back until you know it.</span></button>' +
    '<button class="modeopt ' + (mm === 'log' ? 'sel' : '') + '" data-a="mm-collect"><span class="mt">Collect them in My mistakes</span>' +
      '<span class="md">A card you miss is saved to My mistakes and stays on the home screen until you know it and clear it.</span></button></div>';
}

function accountHTML(){
  var h = '<h1>Your account</h1>';

  if(!session){
    h += '<div class="panel"><div class="seg">' +
      '<button type="button" class="' + (tab === 'signin' ? 'sel' : '') + '" data-a="tab" data-tab="signin">Sign in</button>' +
      '<button type="button" class="' + (tab === 'signup' ? 'sel' : '') + '" data-a="tab" data-tab="signup">New account</button>' +
      '</div>';
    h += noteHTML();
    if(tab === 'signup'){
      h += '<label class="field" for="au-email">Email</label><input class="inp" id="au-email" type="email" autocomplete="email" placeholder="you@example.com" value="' + esc(draft.email) + '">' +
           '<label class="field" for="au-pass">Password</label><input class="inp" id="au-pass" type="password" autocomplete="new-password" placeholder="6 characters or more" value="' + esc(draft.pass) + '">' +
           '<label class="field" for="au-name">Your name on the site</label><input class="inp" id="au-name" type="text" autocomplete="username" placeholder="e.g. ammar" style="direction:rtl;text-align:right" value="' + esc(draft.name) + '">' +
           '<label class="field">Choose your picture</label>' + avatarGrid(pickAv) + customizerHTML(pickAv) + customizerHTML(pickAv) +
           '<label class="field">Your year</label>' +
           (window.MARO_YEAR_CHOICES ? window.MARO_YEAR_CHOICES(draft.year || (window.MARO_YEAR ? window.MARO_YEAR() : 'y3'), 'draft-year') : '') +
           '<p class="muted" style="margin-top:8px">The site shows only the year you pick. You can change it any time in Settings.</p>' +
           '<div class="row" style="margin-top:14px"><button class="btn primary" data-a="signup" ' + (busy ? 'disabled' : '') + '>Create an account</button></div>' +
           '<p class="muted" style="margin-top:10px">Once the account is made, the cards on this device upload with it by themselves.</p>';
    } else {
      h += '<label class="field" for="au-email">Email or username</label><input class="inp" id="au-email" type="text" autocomplete="username" placeholder="ammar or you@example.com" value="' + esc(draft.email) + '">' +
           '<label class="field" for="au-pass">Password</label><input class="inp" id="au-pass" type="password" autocomplete="current-password" value="' + esc(draft.pass) + '">' +
           '<div class="row" style="margin-top:14px"><button class="btn primary" data-a="signin" ' + (busy ? 'disabled' : '') + '>Sign in</button></div>' +
           '<button type="button" class="gforgot" data-a="forgot">Forgot your password?</button>';
    }
    h += '</div>';
    h += '<p class="anonline">' +
      '<button type="button" class="glink" data-a="about">' + (showAbout ? 'Hide' : 'What an account gives you') + '</button>' +
      '</p>' +
      (showAbout ? '<p class="muted aboutbody">An account keeps your cards and stats with you on any device, and lets you add friends. Without an account the site works exactly as it is, with everything saved on this device.</p>' : '') +
      '<div class="guestcard">' +
        '<button type="button" class="btn secondary guestbtn" data-a="anon">Continue without an account</button>' +
        '<p class="muted guestnote">Everything works without one: the cards, the book pages and your progress. It all stays on this device.</p>' +
      '</div>';
    return h;
  }

  /* signed in */
  var name = profile && profile.username;
  h += '<div class="panel"><div class="who-top">' +
    '<img class="av lg" src="' + avSrc(profile && profile.avatar) + '" alt="">' +
    '<div class="t"><b>' + esc(name || 'no name') + (profile && profile.is_owner ? '<span class="badge-owner">Owner</span>' : '') + '</b>' +
    '<span class="muted" style="font-size:14px">' + esc(session.user.email || '') + '</span></div></div>' +
    noteHTML() +
    (profile && profile.is_owner && name ? '<p class="muted" style="margin:6px 0 0">The name people add you by: <b style="direction:ltr;unicode-bidi:isolate">' + esc(name) + '</b> ' +
      '<button class="btn ghost" style="min-height:32px;padding:4px 10px;font-size:13px" data-a="copy-name">Copy the name</button></p>' : '');

  if(!name){
    h += '<label class="field" for="au-name">Choose your name on the site</label><input class="inp" id="au-name" type="text" placeholder="e.g. ammar" style="direction:rtl;text-align:right" value="' + esc(draft.name) + '">' +
      '<label class="field">Choose your picture</label>' + avatarGrid(pickAv) + customizerHTML(pickAv) + customizerHTML(pickAv) +
      '<div class="row" style="margin-top:14px"><button class="btn primary" data-a="save-name">Done</button></div>';
  } else {
    h += '<label class="field">Your picture</label>' + avatarGrid(profile.avatar || 'a1') + customizerHTML(profile.avatar || 'a1') +
      '<label class="field" for="au-name">Your name</label><input class="inp" id="au-name" type="text" value="' + esc(name) + '" style="direction:rtl;text-align:right">' +
      '<div class="row" style="margin-top:12px"><button class="btn secondary" data-a="save-name">Save changes</button></div>';
  }

  h += studyModeHTML();
  h += privacyHTML();
  h += '<div class="row" style="margin-top:16px">' +
    '<button class="btn secondary" data-a="settings">Settings</button>' +
    '<button class="btn secondary" data-a="friends">My friends</button>' +
    (profile && profile.is_owner ? '<button class="btn secondary" data-a="owner">Owner page</button>' : '') +
    '<button class="btn ghost" data-a="sync">Sync now</button>' +
    '<button class="btn ghost" data-a="signout">Sign out</button>' +
    '</div>';
  h += '<p class="muted" style="margin-top:12px">Your work syncs with your account as soon as you open the site and while you study. If you sign out, the cards stay on this device as they are.</p>';
  h += '</div>';
  h += '<div class="row"><button class="btn ghost" data-act="home">Back to the home screen</button></div>';
  return h;
}

/* ---- settings ---- */
function yearChoicesHTML(sel){
  return window.MARO_YEAR_CHOICES ? window.MARO_YEAR_CHOICES(sel, 'set-year') : '';
}
/* the group decides which practical sittings are his, so the countdown shows the right ones */
function groupChoicesHTML(){
  if(!window.MARO_EXAMS) return '';
  var cur = window.MARO_EXAMS.group();
  return '<div class="ysel">' + window.MARO_EXAMS.groups.map(function(g){
    var own = window.MARO_EXAMS.list(g).filter(function(x){ return x.kind === 'practical'; });
    var txt = own.map(function(x){ var p = x.date.split('-'); return (+p[2]) + '/' + (+p[1]); }).join(' \u00b7 ');
    return '<button type="button" class="yopt' + (g === cur ? ' on' : '') + '" data-a="pick-group" data-group="' + g + '">' +
      '<span class="yname">' + (g === 'IPKA' ? 'IPKA' : 'Group ' + g) + '</span>' +
      '<span class="ycount">' + (txt || 'no practicals') + '</span></button>';
  }).join('') + '</div>';
}
function settingsHTML(){
  var h = '<h1>Settings</h1>';
  if(!session){
    h += '<div class="panel"><p class="muted">Sign in first, then your settings live on your account and follow you to any phone.</p>' +
      '<button class="btn primary" data-a="account">Sign in / new account</button></div>';
    return h;
  }
  var y = window.MARO_YEAR ? window.MARO_YEAR() : 'y3';
  h += '<div class="panel"><h2>Year</h2>' +
    '<p class="muted">The site shows only this year: its modules, its cards and its progress. Change it here and it changes on every device you sign in on.</p>' +
    yearChoicesHTML(y) + '</div>';

  h += '<div class="panel"><h2>Your group</h2>' +
    '<p class="muted">Your practical dates follow your group. Pick it here and the home page counts down to the right sittings.</p>' +
    groupChoicesHTML() + '</div>';

  h += '<div class="panel"><h2>Username</h2>' +
    '<label class="field" for="st-name">Your username</label>' +
    '<input class="inp" id="st-name" type="text" autocomplete="username" value="' + esc((profile && profile.username) || '') + '">' +
    '<div class="row" style="margin-top:12px"><button class="btn secondary" data-a="save-username" ' + (busy ? 'disabled' : '') + '>Save username</button></div>' +
    '<p class="muted" style="margin-top:10px">2 to 20 letters, numbers, _ and . — this is the name your friends add you by.</p></div>';

  h += '<div class="panel"><h2>Password</h2>' +
    '<label class="field" for="st-p1">New password</label><input class="inp" id="st-p1" type="password" autocomplete="new-password" placeholder="6 characters or more">' +
    '<label class="field" for="st-p2">Type it again</label><input class="inp" id="st-p2" type="password" autocomplete="new-password">' +
    '<div class="row" style="margin-top:12px"><button class="btn secondary" data-a="save-pass" ' + (busy ? 'disabled' : '') + '>Change password</button></div>' +
    '<p class="muted" style="margin-top:10px">You stay signed in on this device after the change.</p></div>';

  h += '<div class="panel"><h2>Account</h2>' +
    '<p class="muted">Signed in as <b style="direction:ltr;unicode-bidi:isolate">' + esc(session.user.email || '') + '</b></p>' +
    '<div class="row" style="margin-top:12px"><button class="btn ghost" data-a="signout">Sign out</button></div></div>';

  h += (window.MARO_SETTINGS_EXTRA ? window.MARO_SETTINGS_EXTRA() : '');
  h += '<div class="row"><button class="btn ghost" data-a="account">Back to account</button></div>';
  return h;
}
function changeYear(id){
  if(!id) return;
  if(window.MARO_SET_YEAR) window.MARO_SET_YEAR(id);
  if(window.MARO_ONCHANGE) window.MARO_ONCHANGE();
  setNote('Year saved on your account.', 'ok');
  MARO.render();
}
function saveUsername(){
  if(!session) return;
  var name = ((byId('st-name') || {}).value || '').trim();
  if(!/^[\u0600-\u06FFa-zA-Z0-9_. ]{2,20}$/.test(name)){ setNote('2 to 20 letters, numbers, _ and . only.', 'err'); MARO.render(); return; }
  busy = true;
  sb.from('profiles').update({ username: name }).eq('id', session.user.id).then(function(r){
    if(r.error) throw r.error;
    return loadProfile();
  }).then(function(){
    busy = false; setNote('Username saved.', 'ok'); paintButton(); MARO.render();
  }).catch(function(e){ busy = false; setNote(errText(e), 'err'); MARO.render(); });
}
function savePassword(){
  if(!session) return;
  var p1 = ((byId('st-p1') || {}).value || '');
  var p2 = ((byId('st-p2') || {}).value || '');
  if(p1.length < 6){ setNote('The password needs 6 characters or more.', 'err'); MARO.render(); return; }
  if(p1 !== p2){ setNote('The two passwords are not the same.', 'err'); MARO.render(); return; }
  busy = true; setNote('Saving the new password...', ''); MARO.render();
  sb.auth.updateUser({ password: p1 }).then(function(r){
    busy = false;
    if(r.error) throw r.error;
    var a = byId('st-p1'), b = byId('st-p2');
    if(a) a.value = ''; if(b) b.value = '';
    setNote('Password changed.', 'ok'); MARO.render();
  }).catch(function(e){ busy = false; setNote(errText(e), 'err'); MARO.render(); });
}

/* ---- friends ---- */
var frView = 'index';
function frRow(label, sub, count, id){
  return '<button class="frow" type="button" data-a="fr-go" data-sub="' + sub + '">' +
    '<span class="flab">' + esc(label) + '</span>' +
    '<span class="fcount"' + (id ? ' id="' + id + '"' : '') + '>' + esc(count || '') + '</span>' +
    '<span class="fgo">\u203a</span></button>';
}
function frBackRow(){
  return '<div class="row" style="margin-top:14px"><button class="btn ghost" data-a="fr-back">Back to friends</button>' +
    '<button class="btn ghost" data-act="home">Home</button></div>';
}
function findBoxHTML(){
  return '<p class="muted">Type their name on the site (not the email).</p>' +
    '<input class="inp" id="fr-q" type="text" placeholder="Username" style="direction:rtl;text-align:right">' +
    '<div class="row" style="margin-top:10px"><button class="btn secondary" data-a="search-friends">Search</button></div>' +
    '<div id="fr-results"></div>';
}
function friendsHTML(){
  if(!session) return '<h1>My friends</h1><div class="panel"><p class="muted">You need an account first.</p><button class="btn primary" data-a="account">Sign in / new account</button></div>';
  var h = '<h1>My friends</h1>';
  var inc = (friendsCache.incoming || []).length;
  var outg = (friendsCache.outgoing || []).length;
  var fr = (friendsCache.friends || []).length;
  if(frView === 'requests'){
    return h + '<div class="panel"><h2>Requests you got</h2><div id="fr-incoming"><p class="muted">Loading…</p></div>' +
      '<p class="field" style="margin-top:12px">Waiting for them</p><div id="fr-outgoing"><p class="muted">Loading…</p></div></div>' + frBackRow();
  }
  if(frView === 'list'){
    return h + '<div class="panel"><h2>Your friends</h2><div id="fr-list"><p class="muted">Loading…</p></div><div id="fr-cmp"></div></div>' + frBackRow();
  }
  if(frView === 'rank'){
    return h + '<div class="panel"><h2>Order today</h2><div id="fr-rank"><p class="muted">Loading…</p></div>' +
      '<p class="muted" style="margin-top:8px">Who solved the most today, and how many are known and left. You and your friends only.</p></div>' + frBackRow();
  }
  if(frView === 'sent'){
    return h + '<div class="panel"><h2>Hard cards sent between friends</h2><div id="fr-sent"><p class="muted">Loading…</p></div></div>' + frBackRow();
  }
  if(frView === 'privacy'){
    return h + privacyHTML() + frBackRow();
  }
  if(frView === 'find'){
    return h + '<div class="panel"><h2>Find a friend</h2>' + findBoxHTML() + '</div>' + frBackRow();
  }
  h += '<div class="panel" style="padding:6px 14px">' +
    frRow('Requests', 'requests', inc ? ar(inc) + ' waiting' : (outg ? ar(outg) + ' sent' : 'none'), 'fr-count-requests') +
    frRow('Your friends', 'list', fr ? ar(fr) : 'none', 'fr-count-friends') +
    frRow('Order today', 'rank', '') +
    frRow('Hard cards sent between friends', 'sent', '') +
    frRow('Privacy', 'privacy', pvAll ? 'hidden' : '') +
    frRow('Find a friend', 'find', '') +
    '</div>' +
    '<div class="row"><button class="btn ghost" data-a="account">Back to your account</button><button class="btn ghost" data-act="home">Home</button></div>';
  return h;
}

function loadFriends(){
  if(!session) return;
  loadRank();
  loadSent();
  sb.from('friendships').select('id,requester,addressee,status,created_at').then(function(r){
    if(r.error){ paintFriends({ error: r.error.message }); return; }
    var rows = r.data || [];
    var me = session.user.id;
    var inc = rows.filter(function(x){ return x.addressee === me && x.status === 'pending'; });
    var outg = rows.filter(function(x){ return x.requester === me && x.status === 'pending'; });
    var fr = rows.filter(function(x){ return x.status === 'accepted'; });
    var ids = {};
    rows.forEach(function(x){ ids[x.requester] = 1; ids[x.addressee] = 1; });
    var list = Object.keys(ids);
    var fetchP = list.length ? sb.from('profiles').select('id,username,avatar').in('id', list) : Promise.resolve({ data: [] });
    fetchP.then(function(r2){
      var map = {};
      ((r2 && r2.data) || []).forEach(function(p){ map[p.id] = p; });
      friendsCache = { friends: fr, incoming: inc, outgoing: outg, profiles: map };
      paintFriends({});
      var cr = byId('fr-count-requests'), cf = byId('fr-count-friends');
      if(cr) cr.textContent = inc.length ? ar(inc.length) + ' waiting' : (outg.length ? ar(outg.length) + ' sent' : 'none');
      if(cf) cf.textContent = fr.length ? ar(fr.length) : 'none';
      paintButton();
    });
  });
}

function personRow(p, uid, actions){
  p = p || { username: 'new user', avatar: 'a1' };
  return '<div class="lrow"><img class="av" src="' + avSrc(p.avatar) + '" alt="">' +
    '<div class="who"><b>' + esc(p.username || 'new user') + '</b><span>' + (uid && uid === session.user.id ? 'You' : '') + '</span></div>' + actions + '</div>';
}

function paintFriends(opt){
  var box = byId('fr-incoming'), list = byId('fr-list');
  if(opt && opt.error){
    if(list) list.innerHTML = '<p class="muted">Something went wrong: ' + esc(opt.error) + '</p>';
    if(box) box.innerHTML = '<p class="muted">—</p>';
    return;
  }
  var me = session.user.id;
  var pm = friendsCache.profiles;
  var other = function(x){ return x.requester === me ? x.addressee : x.requester; };

  if(box){
    box.innerHTML = friendsCache.incoming.length ? friendsCache.incoming.map(function(x){
      var uid = other(x);
      return personRow(pm[uid], uid, '<button class="btn primary" data-a="accept" data-id="' + esc(x.id) + '">Accept</button><button class="btn ghost" data-a="decline" data-id="' + esc(x.id) + '">Decline</button>');
    }).join('') : '<p class="muted">No new requests.</p>';
  }
  var outBox = byId('fr-outgoing');
  var outHTML = friendsCache.outgoing.length ? friendsCache.outgoing.map(function(x){
      var uid = other(x);
      return personRow(pm[uid], uid, '<button class="btn ghost" data-a="decline" data-id="' + esc(x.id) + '">Cancel</button>');
    }).join('') : '<p class="muted">No requests waiting on them.</p>';
  if(outBox){ outBox.innerHTML = outHTML; }
  if(list){
    var html = '';
    if(friendsCache.outgoing.length && !outBox){
      html += '<p class="muted" style="margin:0 0 4px">Requests still waiting:</p>' + outHTML;
    }
    html += friendsCache.friends.length ? friendsCache.friends.map(function(x){
      var uid = other(x);
      var name = (pm[uid] && pm[uid].username) || '';
      return personRow(pm[uid], uid,
        '<button class="btn ghost" data-a="compare" data-id="' + esc(uid) + '" data-name="' + esc(name) + '">Chapters</button>' +
        '<button class="btn ghost" data-a="unfriend" data-id="' + esc(x.id) + '">Remove</button>');
    }).join('') : '<p class="muted">No friends yet. Search your friend name above.</p>';
    list.innerHTML = html;
  }
}

/* ---- who solved more today ---- */
function loadRank(){
  if(!session) return;
  var box = byId('fr-rank'); if(!box) return;
  var start = new Date(); start.setHours(0, 0, 0, 0);
  sb.rpc('friends_progress', { since_ms: start.getTime() }).then(function(r){
    if(r.error){ box.innerHTML = '<p class="muted">Cannot load the numbers: ' + esc(r.error.message) + '</p>'; return; }
    var rows = r.data || [];
    if(!rows.length){ box.innerHTML = '<p class="muted">No numbers yet.</p>'; return; }
    var base = MARO.cards().length - (MARO.local().cards || []).length;
    rows = rows.slice().sort(function(a, b){
      return (b.n_today - a.n_today) || (b.n_known - a.n_known);
    });
    var me = session.user.id;
    box.innerHTML = rows.map(function(u, i){
      var total = base + (u.n_custom || 0);
      var left = Math.max(0, total - u.n_known);
      return '<div class="lrow"><span class="rank">' + ar(i + 1) + '</span>' +
        '<img class="av sm" src="' + avSrc(u.av) + '" alt="">' +
        '<div class="who"><b>' + esc(u.uname || 'new user') + (u.u_id === me ? ' <span class="chip">You</span>' : '') + '</b>' +
        '<span>Today ' + ar(u.n_today) + ' · known ' + ar(u.n_known) + ' · left ' + ar(left) + '</span></div>' + addMeBtn(u.u_id) + '</div>';
    }).join('');
  });
}

/* ---- hard cards friends sent me ---- */
function loadSent(){
  if(!session) return;
  var box = byId('fr-sent'); if(!box) return;
  sb.rpc('friends_sent').then(function(r){
    if(r.error){ box.innerHTML = '<p class="muted">' + esc(r.error.message) + '</p>'; return; }
    var rows = (r.data || []).filter(function(x){ return x.ids && x.ids.length; });
    if(!rows.length){ box.innerHTML = '<p class="muted">Nobody has sent you their hard cards yet. When a friend taps "Send them my hard cards" it lands here.</p>'; return; }
    box.innerHTML = rows.map(function(x){
      return '<div class="lrow"><img class="av" src="' + avSrc(x.av) + '" alt="">' +
        '<div class="who"><b>' + esc(x.uname || 'new user') + '</b>' +
        '<span>' + ar((x.ids || []).length) + ' hard cards' + (x.sent_at ? ' · ' + when(new Date(x.sent_at).toISOString()) : '') + '</span></div>' +
        '<button class="btn secondary" data-a="take-sent" data-id="' + esc(x.from_user) + '">Add them to revision</button></div>';
    }).join('');
  });
}

function takeSent(uid){
  sb.rpc('friends_sent').then(function(r){
    var row = (r.data || []).filter(function(x){ return x.from_user === uid; })[0];
    if(!row || !row.ids || !row.ids.length){ toast('No cards.'); return; }
    var review = (MARO.local().review || []).slice();
    var added = 0;
    row.ids.forEach(function(id){ if(review.indexOf(id) < 0){ review.push(id); added++; } });
    MARO.setLocal({ review: review });
    queuePush();
    toast(added + ' cards added to My mistakes.');
    loadSent();
  });
}

function sendHard(uid, name){
  var hard = MARO.local().hard || [];
  if(!hard.length){ toast('You have no cards marked hard.'); return; }
  var sent = getSent();
  sent[uid] = { ids: hard.slice(), at: Date.now() };
  setSent(sent);
  queuePush();
  toast(hard.length + ' hard cards sent' + (name ? ' to ' + name : '') + '.');
}

/* ---- one friend, chapter by chapter ---- */
function showCompare(uid, name){
  var box = byId('fr-cmp'); if(!box) return;
  box.innerHTML = '<div class="panel"><h2>Chapter comparison</h2><p class="muted">Loading…</p></div>';
  var loc = MARO.local();
  var mine = {};
  Object.keys(loc.status || {}).forEach(function(k){ if(loc.status[k] === 'known') mine[k] = 1; });
  sb.rpc('friend_known', { target: uid }).then(function(r){
    if(r.error){
      box.innerHTML = '<div class="panel"><h2>Chapter comparison</h2><p class="muted">' + esc(errText(r.error)) + '</p></div>';
      return;
    }
    var theirs = {};
    (r.data || []).forEach(function(id){ theirs[id] = 1; });
    var tot = {}, myK = {}, thK = {}, order = [];
    MARO.cards().forEach(function(c){
      var ch = c.chapter || 'other';
      if(!tot[ch]){ tot[ch] = 0; myK[ch] = 0; thK[ch] = 0; order.push(ch); }
      tot[ch]++;
      if(mine[c.id]) myK[ch]++;
      if(theirs[c.id]) thK[ch]++;
    });
    order.sort(function(a, b){
      var na = /SECTION\s+(\d+)/.exec(a), nb = /SECTION\s+(\d+)/.exec(b);
      if(na && nb) return (+na[1]) - (+nb[1]);
      if(na) return -1; if(nb) return 1; return 0;
    });
    box.innerHTML = '<div class="panel"><h2>Chapter comparison' + (name ? ' — ' + esc(name) : '') + '</h2>' +
      '<p class="muted">Chapter · you / them · out of how many</p>' +
      order.map(function(ch){
        return '<div class="cmprow"><span class="cn">' + esc(chapterLabel(ch)) + '</span>' +
          '<span class="cv">' + ar(myK[ch]) + ' / ' + ar(thK[ch]) + ' <i>of ' + ar(tot[ch]) + '</i></span></div>';
      }).join('') +
      '<div class="row" style="margin-top:14px"><button class="btn secondary" data-a="send-hard" data-id="' + esc(uid) + '" data-name="' + esc(name || '') + '">Send them my hard cards</button>' +
      '<button class="btn ghost" data-a="close-cmp">Close</button></div></div>';
    try{ box.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }catch(e){}
  });
}

function paintResults(rows, q){
  var box = byId('fr-results');
  if(!box) return;
  var me = session.user.id;
  var friends = {}, sent = {}, recv = {};
  friendsCache.friends.forEach(function(x){ friends[x.requester === me ? x.addressee : x.requester] = 1; });
  friendsCache.outgoing.forEach(function(x){ sent[x.addressee] = x.id; });
  friendsCache.incoming.forEach(function(x){ recv[x.requester] = x.id; });
  if(!rows.length){ box.innerHTML = '<p class="muted" style="margin-top:10px">Nobody with that name.</p>'; return; }
  box.innerHTML = '<div style="margin-top:10px">' + rows.map(function(p){
    var act = friends[p.id] ? '<span class="chip">friend</span>'
      : recv[p.id] ? '<button class="btn primary" data-a="accept" data-id="' + esc(recv[p.id]) + '">Accept</button>'
      : sent[p.id] ? '<span class="chip">pending</span>'
      : '<button class="btn secondary" data-a="add-friend" data-id="' + esc(p.id) + '">Add</button>';
    return personRow(p, p.id, act);
  }).join('') + '</div>';
}

/* ---- what's new ---- */
function newsHTML(){
  if(!session) return '<h1>Notifications</h1><div class="panel"><p class="muted">You need an account first.</p><button class="btn primary" data-a="account">Sign in / new account</button></div>';
  var html = '<h1>Notifications</h1>';
  var inc = friendsCache.incoming || [];
  if(inc.length){
    html += '<div class="panel"><h2>Friend requests</h2>' + inc.map(function(x){
      var uid = x.requester;
      var pm = friendsCache.profiles[uid] || {};
      return personRow(pm, uid,
        '<button class="btn primary" data-a="accept" data-id="' + esc(x.id) + '">Accept</button>' +
        '<button class="btn ghost" data-a="decline" data-id="' + esc(x.id) + '">Decline</button>');
    }).join('') + '</div>';
  }
  html += '<div class="panel" style="padding:6px 14px">' +
    frRow('Hard cards friends sent you', 'sent', '') +
    frRow('Your friends', 'list', (friendsCache.friends || []).length ? ar((friendsCache.friends || []).length) : '') +
    frRow('Order today', 'rank', '') +
    '</div>';
  html += '<h2 style="margin:18px 0 6px;font-size:17px">New from عمار</h2>';
  if(!news.length){
    html += '<div class="panel"><p class="muted">Nothing new yet. Anything that comes out shows up here.</p></div>';
  } else {
    html += news.map(function(n, i){
      var fresh = !seenAt || new Date(n.created_at) > new Date(seenAt);
      return '<div class="panel"><div class="nhead"><span class="ntitle">' + esc(n.title) + '</span>' +
        (fresh ? '<span class="chip">new</span>' : '') + '</div>' +
        '<span class="muted" style="font-size:13px">' + esc(when(n.created_at)) + '</span>' +
        (n.body ? '<p style="margin-top:8px">' + esc(n.body) + '</p>' : '') + '</div>';
    }).join('');
  }
  if(profile && profile.is_owner){
    html += '<div class="panel"><h2>Publish something new</h2>' +
      '<label class="field" for="nw-title">Title</label><input class="inp" id="nw-title" type="text" placeholder="e.g. a new chapter is up" style="direction:rtl;text-align:right">' +
      '<label class="field" for="nw-body">Details (optional)</label><textarea id="nw-body" placeholder="Write what changed"></textarea>' +
      '<div class="row" style="margin-top:12px"><button class="btn primary" data-a="publish-news">Publish</button></div></div>';
  }
  html += '<div class="row"><button class="btn ghost" data-a="account">Back to your account</button><button class="btn ghost" data-act="home">Home</button></div>';
  return html;
}

function markNewsSeen(){
  if(!news.length) return;
  seenAt = news[0].created_at;
  try{ localStorage.setItem('maro.news.v1', seenAt); }catch(e){}
  paintButton();
  decorateHome();
}

function publishNews(){
  if(!session || !profile || !profile.is_owner) return;
  var t = (byId('nw-title') || {}).value || '';
  var b = (byId('nw-body') || {}).value || '';
  t = t.trim();
  if(!t){ toast('Write a title first.'); return; }
  sb.from('announcements').insert({ title: t, body: b.trim() || null }).then(function(r){
    if(r.error){ toast(errText(r.error)); return; }
    toast('Published.');
    loadNews().then(function(){ MARO.render(); });
  });
}

/* ---- owner ---- */
function ownerHTML(){
  if(!session) return '<h1>Owner page</h1><div class="panel"><p class="muted">Sign in first.</p><button class="btn primary" data-a="account">Sign in</button></div>';
  if(!profile || !profile.is_owner){
    return '<h1>Owner page</h1><div class="panel"><p class="muted">This page is for the site owner only.</p><button class="btn ghost" data-act="home">Back</button></div>';
  }
  return '<h1>Owner page</h1>' +
    '<div class="panel"><h2>Numbers</h2><div id="ow-stats"><p class="muted">Loading…</p></div></div>' +
    '<div class="panel"><h2>Accounts</h2><div id="ow-users"><p class="muted">Loading…</p></div>' +
    '<p class="muted" style="margin-top:10px">Every account on the site. You study and test from the same page as everyone else - your own page is the account screen.</p></div>' +
    '<div class="row"><button class="btn ghost" data-a="owner-refresh">Refresh</button><button class="btn ghost" data-a="account">Back to your account</button><button class="btn ghost" data-act="home">Home</button></div>';
}

function loadOwner(){
  if(!session || !profile || !profile.is_owner) return;
  var st = byId('ow-stats'), us = byId('ow-users');
  Promise.all([
    sb.from('profiles').select('id,username,avatar,is_owner,created_at,last_seen').order('created_at', { ascending: false }),
    sb.from('study_state').select('user_id,data,updated_at')
  ]).then(function(res){
    var pr = res[0], sr = res[1];
    if(pr.error || sr.error){
      if(st) st.innerHTML = '<p class="muted">Something went wrong: ' + esc((pr.error || sr.error).message) + '</p>';
      return;
    }
    var users = pr.data || [];
    var states = {};
    (sr.data || []).forEach(function(s){ states[s.user_id] = s; });
    var totals = { known: 0, forgot: 0, hard: 0, cards: 0, review: 0, studied: 0 };
    users.forEach(function(u){
      var s = states[u.id];
      var d = (s && s.data) || {};
      var known = 0, forgot = 0;
      var status = d.status || {};
      Object.keys(status).forEach(function(k){ if(status[k] === 'known') known++; else if(status[k] === 'forgot') forgot++; });
      var hard = (d.hard || []).length, cards = (d.cards || []).length, review = (d.review || []).length;
      if(s) totals.studied++;
      totals.known += known; totals.forgot += forgot; totals.hard += hard; totals.cards += cards; totals.review += review;
      u._k = known; u._f = forgot; u._h = hard; u._c = cards; u._r = review; u._seen = s ? s.updated_at : null;
    });
    var today = new Date(); today.setHours(0, 0, 0, 0);
    var newToday = users.filter(function(u){ return new Date(u.created_at) >= today; }).length;
    var activeToday = users.filter(function(u){ return u.last_seen && new Date(u.last_seen) >= today; }).length;

    if(st){
      st.innerHTML = '<div class="statgrid">' +
        '<div class="statbox"><b>' + ar(users.length) + '</b><span>registered accounts</span></div>' +
        '<div class="statbox"><b>' + ar(newToday) + '</b><span>signed up today</span></div>' +
        '<div class="statbox"><b>' + ar(activeToday) + '</b><span>signed in today</span></div>' +
        '<div class="statbox"><b>' + ar(totals.studied) + '</b><span>started studying</span></div>' +
        '<div class="statbox"><b>' + ar(totals.known) + '</b><span>a card everyone knows</span></div>' +
        '<div class="statbox"><b>' + ar(totals.hard) + '</b><span>card marked hard</span></div>' +
        '<div class="statbox"><b>' + ar(totals.cards) + '</b><span>a card added in their words</span></div>' +
        '<div class="statbox"><b>' + ar(totals.review) + '</b><span>in revision lists</span></div>' +
        '</div>';
    }
    if(us){
      us.innerHTML = users.length ? users.map(function(u){
        return '<div class="lrow"><img class="av" src="' + avSrc(u.avatar) + '" alt="">' +
          '<div class="who"><b>' + esc(u.username || 'new user') + (u.is_owner ? '<span class="badge-owner">Owner</span>' : '') + '</b>' +
          '<span>Known ' + ar(u._k) + ' · missed ' + ar(u._f) + ' · hard ' + ar(u._h) + ' · its cards ' + ar(u._c) + '</span>' +
          '<span style="display:block;font-size:12px;color:var(--muted)">' + (u._seen ? 'Last studied ' + when(u._seen) : 'has not studied yet') + ' · signed up ' + when(u.created_at) + '</span></div></div>';
      }).join('') : '<p class="muted">No accounts yet.</p>';
    }
  }).catch(function(e){
    if(st) st.innerHTML = '<p class="muted">Something went wrong: ' + esc(e && e.message) + '</p>';
  });
}

/* ---------------- actions ---------------- */
function errText(e){
  var m = (e && (e.message || e.error_description || e.msg)) || '';
  var c = (e && e.code) || (e && e.status) || '';
  if(/invalid login credentials/i.test(m)) return 'Wrong email or password.';
  if(/already registered|already been registered|user already exists/i.test(m)) return 'That email is already registered - try "Sign in".';
  if(/email not confirmed/i.test(m)) return 'Confirm your email first from the link we sent you.';
  if(/password.*(6|length|short)/i.test(m)) return 'The password needs 6 characters or more.';
  if(/invalid email|email address .* is invalid/i.test(m)) return 'The email is not valid.';
  if(c === '23505' || /duplicate key/i.test(m)) return 'That name is taken. Choose another one.';
  if(m === 'timeout') return 'The account server did not answer. Check the connection and try again.';
  if(/rate limit|too many/i.test(m)) return 'Too many attempts. Wait a moment and try again.';
  if(/fetch|network|Failed to fetch/i.test(m)) return 'No connection, or the server is not answering. Try again.';
  return m || 'Something went wrong. Try again.';
}

function signUp(){
  var email = (byId('au-email') || {}).value || '';
  var pass = (byId('au-pass') || {}).value || '';
  var name = ((byId('au-name') || {}).value || '').trim();
  email = email.trim();
  if(!email || !pass){ setNote('Type the email and the password.', 'err'); MARO.render(); return; }
  if(pass.length < 6){ setNote('The password needs 6 characters or more.', 'err'); MARO.render(); return; }
  if(name && !/^[\u0600-\u06FFa-zA-Z0-9_. ]{2,20}$/.test(name)){ setNote('The name is 2 to 20 characters: letters, numbers, _ and . only.', 'err'); MARO.render(); return; }
  busy = true; setNote('Creating the account…', ''); MARO.render();
  sb.auth.signUp({ email: email, password: pass }).then(function(r){
    if(r.error) throw r.error;
    busy = false;
    if(!r.data.session){
      setNote('The account is made, but the email needs confirming before you sign in.', 'ok');
      tab = 'signin'; MARO.render(); return;
    }
    session = r.data.session;
    if(draft.year && window.MARO_SET_YEAR) window.MARO_SET_YEAR(draft.year);
    /* the name is saved on its own, so a name that is already taken never costs him the account */
    var nameTaken = false;
    return sb.from('profiles').update({ avatar: pickAv, last_seen: new Date().toISOString() }).eq('id', session.user.id)
      .then(function(u){
        if(u.error) throw u.error;
        if(!name) return null;
        return sb.from('profiles').update({ username: name }).eq('id', session.user.id).then(function(u2){
          if(u2.error){
            if(u2.error.code === '23505' || /duplicate key|already exists/i.test(u2.error.message || '')) nameTaken = true;
            else throw u2.error;
          }
        });
      }).then(function(){
        return loadProfile();
      }).then(function(){
        draft = { email: '', pass: '', name: '', year: '' };
        if(nameTaken){
          tab = 'signin';
          setNote('That name is taken. Your account is made and you are signed in - open Settings and pick another name.', 'err');
        } else {
          setNote('Welcome. Your account is ready, and the work on this device uploaded with it.', 'ok');
        }
        paintButton(); pullSync(true);
        MARO.render();
      });
  }).catch(function(e){
    busy = false;
    setNote(errText(e), 'err');
    MARO.render();
  });
}

function signIn(){
  var who = ((byId('au-email') || {}).value || '').trim();
  var pass = (byId('au-pass') || {}).value || '';
  if(!who || !pass){ setNote('Type your email or username and password.', 'err'); MARO.render(); return; }
  busy = true; setNote('Signing in…', ''); MARO.render();
  var emailP;
  if(who.indexOf('@') > -1){
    emailP = Promise.resolve(who);
  } else {
    emailP = withTimeout(sb.rpc('login_email', { uname: who, pass: pass }), 20000).then(function(r){
      if(r.error) throw r.error;
      var found = r.data;
      if(Array.isArray(found)) found = found[0];
      if(found && typeof found === 'object') found = found.email || null;
      if(!found) throw { message: 'no-username' };
      if(found === 'BAD') throw { message: 'bad-password' };
      return found;
    });
  }
  emailP.then(function(email){
    return withTimeout(sb.auth.signInWithPassword({ email: email, password: pass }), 25000);
  }).then(function(r){
    if(r.error) throw r.error;
    busy = false;
    session = r.data.session;
    draft = { email: '', pass: '', name: '' };
    setNote('Welcome back.', 'ok');
    gateMark(true);
    landing = false;
    MARO.state.view = 'home';
    return loadProfile().then(function(){ paintButton(); pullSync(true); MARO.render(); });
  }).catch(function(e){
    busy = false;
    if(e && e.message === 'no-username') setNote('No account with that username.', 'err');
    else if(e && e.message === 'bad-password') setNote('Wrong password.', 'err');
    else setNote(errText(e), 'err');
    MARO.render();
  });
}

function repaintAvatar(){
  var grid = document.querySelector('.avgrid');
  if(grid){
    Array.prototype.forEach.call(grid.querySelectorAll('.avopt'), function(b){
      var av = b.getAttribute('data-av');
      b.classList.toggle('sel', av === 'mephoto' ? (pickAv === 'mephoto') : (window.AVATAR ? (window.AVATAR.norm(av) === pickAv) : false));
    });
  }
  var box = document.querySelector('.cust');
  if(box){
    var html = customizerHTML(pickAv);
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    box.parentNode.replaceChild(tmp.firstChild, box);
  }
  var big = document.querySelector('.av.lg');
  if(big) big.src = avSrc(pickAv);
  paintButton();
}

function saveAvatar(code){
  if(!session) return;
  sb.from('profiles').update({ avatar: code }).eq('id', session.user.id).then(function(r){
    if(r.error) toast(errText(r.error));
    else { profile.avatar = code; paintButton(); }
  });
}

function saveName(){
  if(!session) return;
  var name = ((byId('au-name') || {}).value || '').trim();
  if(name && !/^[\u0600-\u06FFa-zA-Z0-9_. ]{2,20}$/.test(name)){ setNote('The name is 2 to 20 characters: letters, numbers, _ and . only.', 'err'); MARO.render(); return; }
  var patch = { avatar: pickAv };
  if(name) patch.username = name;
  sb.from('profiles').update(patch).eq('id', session.user.id).then(function(r){
    if(r.error){ setNote(errText(r.error), 'err'); MARO.render(); return; }
    return loadProfile().then(function(){
      setNote('Saved.', 'ok');
      paintButton(); MARO.render();
    });
  }).catch(function(e){ setNote(errText(e), 'err'); MARO.render(); });
}

var deliberateSignOut = false;
function signOut(){
  deliberateSignOut = true;
  sb.auth.signOut().then(function(){
    session = null; profile = null; setNote('Signed out. Your cards are still on this device.', 'ok');
    gateMark(false);
    landing = true;
    paintButton(); go('account');
  });
}

function searchFriends(){
  var q = ((byId('fr-q') || {}).value || '').trim();
  if(q.length < 2){ toast('Type at least two letters.'); return; }
  sb.from('profiles').select('id,username,avatar').ilike('username', '%' + q + '%').neq('id', session.user.id).limit(12).then(function(r){
    if(r.error){ toast('Something went wrong with the search.'); return; }
    paintResults(r.data || [], q);
  });
}

function addFriend(uid){
  var mine = friendsCache.incoming.filter(function(x){ return x.requester === uid; })[0];
  if(mine){ setFriendStatus(mine.id, 'accepted'); return; }
  sb.from('friendships').insert({ requester: session.user.id, addressee: uid, status: 'pending' }).then(function(r){
    if(r.error){ toast(errText(r.error)); return; }
    toast('Request sent.');
    loadFriends();
    var q = ((byId('fr-q') || {}).value || '').trim();
    if(q) searchFriends();
  });
}

function setFriendStatus(id, status){
  sb.from('friendships').update({ status: status }).eq('id', id).then(function(r){
    if(r.error){ toast(errText(r.error)); return; }
    toast(status === 'accepted' ? 'You are friends now.' : 'Removed.');
    loadFriends();
  });
}

function removeFriend(id){
  sb.from('friendships').delete().eq('id', id).then(function(r){
    if(r.error){ toast(errText(r.error)); return; }
    toast('Removed from your friends.');
    loadFriends();
  });
}

document.addEventListener('input', function(ev){
  var t = ev.target;
  if(!t || !t.id) return;
  if(t.id === 'au-email') draft.email = t.value;
  else if(t.id === 'au-pass') draft.pass = t.value;
  else if(t.id === 'au-name') draft.name = t.value;
});

/* one delegated listener for everything this layer adds */
document.addEventListener('click', function(ev){
  var el = ev.target.closest ? ev.target.closest('[data-a]') : null;
  if(!el) return;
  var a = el.getAttribute('data-a');
  if(a === 'account'){ note = { text: '', kind: '' }; go('account'); return; }
  if(a === 'anon'){ landing = false; note = { text: '', kind: '' }; MARO.state.view = 'home'; MARO.render(); return; }
  if(a === 'about'){ showAbout = !showAbout; MARO.render(); return; }
  if(a === 'forgot'){
    var fem = ((byId('au-email') || {}).value || '').trim();
    if(!fem || fem.indexOf('@') < 0){ setNote('Type your email first, then tap Forgot your password.', 'err'); MARO.render(); return; }
    setNote('Sending the reset link\u2026', ''); MARO.render();
    withTimeout(sb.auth.resetPasswordForEmail(fem, { redirectTo: resetRedirect() }), 20000).then(function(r){
      if(r && r.error) throw r.error;
      setNote('If an account exists for ' + fem + ', a reset link is on its way. Open it, set a new password, then sign in here.', 'ok');
      MARO.render();
    }).catch(function(e){ setNote(errText(e), 'err'); MARO.render(); });
    return;
  }
  if(a === 'tab'){ tab = el.getAttribute('data-tab') || 'signup'; note = { text: '', kind: '' }; MARO.render(); return; }
  if(a === 'av-skin' || a === 'av-style' || a === 'av-colour' || a === 'av-hat'){
    if(!window.AVATAR) return;
    var cur = window.AVATAR.parts(pickAv);
    if(a === 'av-skin') cur.skin = el.getAttribute('data-v');
    if(a === 'av-style') cur.hair = el.getAttribute('data-v');
    if(a === 'av-colour') cur.colour = el.getAttribute('data-v');
    if(a === 'av-hat') cur.hat = (cur.hat === '1' ? '0' : '1');
    pickAv = window.AVATAR.build(cur.skin, cur.hair, cur.colour, cur.hat === '1');
    repaintAvatar();
    if(session && profile && profile.username) saveAvatar(pickAv);
    return;
  }
  if(a === 'mm-repeat' || a === 'mm-collect'){
    var mmv = (a === 'mm-repeat') ? 'repeat' : 'log';
    try{ localStorage.setItem('maro.mistmode.v1', JSON.stringify(mmv)); }catch(e){}
    try{ if(window.MARO_SETMODE) window.MARO_SETMODE(mmv); }catch(e){}
    MARO.render(); return;
  }
  if(a === 'pv-all'){ savePvAll(!pvAll); return; }
  if(a === 'pv-friend'){ var pid = el.getAttribute('data-id'); savePvFriend(pid, !pvMap[pid]); return; }
  if(a === 'copy-name'){
    var nm = (profile && profile.username) || '';
    if(!nm) return;
    try{
      if(navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(nm);
      else { var t = document.createElement('textarea'); t.value = nm; document.body.appendChild(t); t.select(); document.execCommand('copy'); document.body.removeChild(t); }
      toast('Username copied: ' + nm);
    }catch(e){ toast('Username: ' + nm); }
    return;
  }
  if(a === 'pick-av'){
    pickAv = el.getAttribute('data-av') || 'a1';
    var grid = el.parentNode;
    if(grid && grid.querySelectorAll){
      Array.prototype.forEach.call(grid.querySelectorAll('.avopt'), function(b){ b.classList.toggle('sel', b === el); });
    }
    if(session && profile && profile.username){
      profile.avatar = pickAv;
      paintButton();
      saveAvatar(pickAv);
    }
    return;
  }
  if(a === 'signup'){ signUp(); return; }
  if(a === 'signin'){ signIn(); return; }
  if(a === 'save-name'){ saveName(); return; }
  if(a === 'signout'){ signOut(); return; }
  if(a === 'settings'){ note = { text: '', kind: '' }; go('settings'); return; }
  if(a === 'set-year'){ changeYear(el.getAttribute('data-year')); return; }
  if(a === 'pick-group'){
    if(window.MARO_EXAMS) window.MARO_EXAMS.setGroup(el.getAttribute('data-group'));
    setNote('Group saved. Your practical dates follow it.', 'ok');
    MARO.render();
    return;
  }
  if(a === 'draft-year'){ draft.year = el.getAttribute('data-year') || ''; MARO.render(); return; }
  if(a === 'save-username'){ saveUsername(); return; }
  if(a === 'save-pass'){ savePassword(); return; }
  if(a === 'friends'){ go('friends'); return; }
  if(a === 'news'){ go('news'); return; }
  if(a === 'add-friend-top'){ if(window.MARO_ADDFRIEND) window.MARO_ADDFRIEND(); else go('account'); return; }
  if(a === 'fr-go'){
    frView = el.getAttribute('data-sub') || 'index';
    if(MARO.state.view !== 'friends'){ MARO.state.view = 'friends'; }
    MARO.render();
    loadFriends();
    if(frView === 'privacy') loadPrivacy(true).then(function(){ MARO.render(); });
    return;
  }
  if(a === 'fr-back'){ frView = 'index'; MARO.render(); return; }
  if(a === 'save-recover'){ saveRecover(); return; }
  if(a === 'fr-compare'){
    frView = 'list';
    if(MARO.state.view !== 'friends'){ MARO.state.view = 'friends'; }
    MARO.render();
    var cid = el.getAttribute('data-id'), cname = el.getAttribute('data-name') || '';
    setTimeout(function(){ showCompare(cid, cname); }, 80);
    return;
  }
  if(a === 'publish-news'){ publishNews(); return; }
  if(a === 'owner'){ go('owner'); return; }
  if(a === 'owner-refresh'){ loadOwner(); return; }
  if(a === 'sync'){ pullSync(true).then(function(){ toast('Synced.'); }); return; }
  if(a === 'search-friends'){ searchFriends(); return; }
  if(a === 'add-friend'){ addFriend(el.getAttribute('data-id')); return; }
  if(a === 'accept'){ setFriendStatus(el.getAttribute('data-id'), 'accepted'); return; }
  if(a === 'decline'){ removeFriend(el.getAttribute('data-id')); return; }
  if(a === 'unfriend'){ removeFriend(el.getAttribute('data-id')); return; }
  if(a === 'compare'){ showCompare(el.getAttribute('data-id'), el.getAttribute('data-name')); return; }
  if(a === 'close-cmp'){ var c = byId('fr-cmp'); if(c) c.innerHTML = ''; return; }
  if(a === 'send-hard'){ sendHard(el.getAttribute('data-id'), el.getAttribute('data-name')); return; }
  if(a === 'take-sent'){ takeSent(el.getAttribute('data-id')); return; }
});

/* keep two devices close: pull when the tab comes back, push anything pending */
document.addEventListener('visibilitychange', function(){
  if(document.visibilityState !== 'visible' || !session) return;
  if(dirty) doPush();
  pullSync(false);
});
window.addEventListener('online', function(){ if(session && dirty) doPush(); });

/* keep the button label in sync with deck re-renders */
var _render = MARO.render;
MARO.render = function(){
  var args = Array.prototype.slice.call(arguments);
  document.body.classList.toggle('landing', landing);
  if(landing){
    MARO.state.view = 'account';
    if(args.length && typeof args[0] === 'string') args[0] = 'account';
  }
  paintButton();
  return _render.apply(null, args);
};

boot();
window.MARO_NEWS_UNREAD = function(){ try{ return unreadNews().length; }catch(e){ return 0; } };
window.MARO_ACCOUNTS = { client: sb, me: function(){ return session; }, profile: function(){ return profile; }, merge: mergeSnaps };
})();
