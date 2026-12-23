/* MARO — accounts, friends and cross-device progress.
   Loaded only when the account panel is opened, so the page stays light.
   If supabase is unreachable or nobody signs in, the site works exactly as before. */
(function () {
  'use strict';
  var SB_URL = 'https://uuojpbkdsvyvspaublak.supabase.co';
  var SB_KEY = 'sb_publishable_4lHicdJjea7wbKH4CaLA5w_xa3BOiOd';
  var LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js';
  var sb = null, session = null, prof = null, friendsCache = null, loading = false;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function lib() {
    if (window.supabase && window.supabase.createClient) return Promise.resolve(true);
    if (loading) return new Promise(function (r) { setTimeout(function () { r(lib()); }, 120); });
    loading = true;
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      s.src = LIB;
      s.onload = function () { loading = false; resolve(true); };
      s.onerror = function () { loading = false; resolve(false); };
      document.head.appendChild(s);
    });
  }

  function client() {
    if (sb) return Promise.resolve(sb);
    return lib().then(function (ok) {
      if (!ok) return null;
      sb = window.supabase.createClient(SB_URL, SB_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
      });
      return sb;
    });
  }

  /* ---------- panel ---------- */
  function overlay() {
    var el = $('#accOverlay');
    if (!el) {
      el = document.createElement('div');
      el.className = 'overlay';
      el.id = 'accOverlay';
      el.hidden = true;
      el.innerHTML = '<div class="ovcard"><div class="ovhead"><h2>حسابي وأصحابي</h2>' +
        '<button class="ibtn" id="accClose" aria-label="قفل">✕</button></div>' +
        '<div class="ovbody" id="accBody"></div></div>';
      document.body.appendChild(el);
      el.addEventListener('click', function (e) { if (e.target === el) close(); });
      $('#accClose', el).addEventListener('click', close);
    }
    return el;
  }
  function close() { var o = $('#accOverlay'); if (o) o.hidden = true; }
  function body(html) { $('#accBody').innerHTML = html; }
  function msg(t, bad) {
    var el = $('#accMsg');
    if (el) { el.textContent = t; el.className = 'accmsg' + (bad ? ' bad' : ''); }
  }

  function open() {
    overlay().hidden = false;
    body('<div class="empty">بيحمّل…</div>');
    client().then(function (c) {
      if (!c) { body('<div class="empty"><b>مش قادر أوصل للسيرفر</b>جرّب تاني لما النت يرجع.</div>'); return; }
      return c.auth.getSession().then(function (r) {
        session = r.data.session;
        if (!session) return renderAuth();
        return loadProfile().then(renderAccount);
      });
    }).catch(function (e) {
      body('<div class="empty"><b>حصلت مشكلة</b>' + esc(e.message || e) + '</div>');
    });
  }

  function renderAuth() {
    body(
      '<div class="accform">' +
      '<label>الإيميل<input class="search" id="accEmail" type="email" autocomplete="email" placeholder="you@mail.com"></label>' +
      '<label>الباسورد<input class="search" id="accPass" type="password" autocomplete="current-password" placeholder="••••••••"></label>' +
      '<div class="audiobar"><button class="btn primary" id="accIn">دخول</button>' +
      '<button class="btn ghost" id="accUp">حساب جديد</button></div>' +
      '<div class="accmsg" id="accMsg">الحساب بيعمل اسم وصحابك. حفظ التقدم على السيرفر متوقف مؤقتًا، وتقدمك محفوظ على الجهاز ده.</div>' +
      '</div>');
    $('#accIn').addEventListener('click', function () { auth(false); });
    $('#accUp').addEventListener('click', function () { auth(true); });
  }

  function auth(isNew) {
    var email = ($('#accEmail').value || '').trim();
    var pass = $('#accPass').value || '';
    if (!email || pass.length < 6) { msg('اكتب إيميل وباسورد 6 حروف على الأقل.', true); return; }
    msg('لحظة…');
    client().then(function (c) {
      var p = isNew ? c.auth.signUp({ email: email, password: pass }) : c.auth.signInWithPassword({ email: email, password: pass });
      return p.then(function (r) {
        if (r.error) { msg(r.error.message, true); return; }
        if (isNew && !r.data.session) { msg('اتعمل الحساب — أكّد الإيميل من اللينك اللي وصلك وبعدين ادخل.', false); return; }
        session = r.data.session;
        return loadProfile().then(renderAccount);
      });
    }).catch(function (e) { msg(e.message || 'مشكلة في الاتصال', true); });
  }

  function loadProfile() {
    return client().then(function (c) {
      return c.from('profiles').select('id,username,avatar,is_owner').eq('id', session.user.id).limit(1)
        .then(function (r) { prof = (r.data && r.data[0]) || { id: session.user.id, username: '', avatar: 'a1' }; return prof; });
    });
  }

  function renderAccount() {
    var av = (window.AVATAR && prof.avatar) ? window.AVATAR.uri(prof.avatar) : 'icons/maro-180.png';
    body(
      '<div class="accme"><img src="' + esc(av) + '" alt=""><div><b>' + esc(prof.username || 'من غير اسم') + '</b>' +
      '<span class="meta">' + esc(session.user.email) + '</span></div>' +
      '<button class="btn ghost" id="accOut">خروج</button></div>' +
      '<div class="accform">' +
      '<label>اسمك (بيشوفه أصحابك)<input class="search" id="accName" value="' + esc(prof.username || '') + '" placeholder="مثال: maro"></label>' +
      '<div class="avrow" id="accAv"></div>' +
      '<div class="audiobar"><button class="btn primary" id="accSave">حفظ</button>' +
      '<button class="btn ghost" id="accSync">ارفع تقدمي دلوقتي</button></div>' +
      '<div class="accmsg" id="accMsg"></div>' +
      '</div>' +
      '<h3 class="acch">أصحابي</h3>' +
      '<div class="accform"><div class="audiobar">' +
      '<input class="search" id="frQ" placeholder="دوّر باسم صاحبك…" style="flex:1">' +
      '<button class="btn ghost" id="frFind">دوّر</button></div><div id="frOut"></div></div>');

    $('#accOut').addEventListener('click', function () {
      client().then(function (c) { return c.auth.signOut(); }).then(function () { session = null; renderAuth(); });
    });
    $('#accSave').addEventListener('click', saveProfile);
    $('#accSync').addEventListener('click', function () {
      msg('لحظة…');
      pushProgress(true).then(function (res) {
        if (res.ok) { msg('اترفع ✓'); return; }
        if (res.off) { msg('الرفع للسيرفر متوقف مؤقتًا لحد ما نتأكد مفيش تعارض — تقدمك محفوظ على الجهاز ده ✓', false); return; }
        msg('مش اترفع: ' + res.reason, true);
      });
    });
    $('#frFind').addEventListener('click', findPeople);

    var presets = (window.AVATAR && window.AVATAR.presets) || [];
    $('#accAv').innerHTML = presets.map(function (code) {
      return '<button class="avpick' + (code === prof.avatar ? ' on' : '') + '" data-av="' + esc(code) + '">' +
        '<img src="' + esc(window.AVATAR.uri(code)) + '" alt=""></button>';
    }).join('');
    Array.prototype.forEach.call(document.querySelectorAll('#accAv .avpick'), function (b) {
      b.addEventListener('click', function () {
        prof.avatar = b.dataset.av;
        Array.prototype.forEach.call(document.querySelectorAll('#accAv .avpick'), function (x) { x.classList.remove('on'); });
        b.classList.add('on');
      });
    });
    loadFriends();
  }

  function saveProfile() {
    var name = ($('#accName').value || '').trim();
    if (name.length < 2) { msg('الاسم قصير قوي.', true); return; }
    client().then(function (c) {
      return c.from('profiles').update({ username: name, avatar: prof.avatar || 'a1', last_seen: new Date().toISOString() })
        .eq('id', session.user.id).then(function (r) {
          if (r.error) { msg(r.error.message, true); return; }
          prof.username = name; msg('اتحفظ ✓');
          pushProgress(true);
        });
    });
  }

  /* ---------- progress ----------
     Cross-device WRITES are disabled until they are verified: the old code
     upserted this device's snapshot over the whole study_state row, which
     could destroy a record written from another device. Reads still work.
     When writes are enabled the row is read first and merged, never replaced. */
  var WRITE_STUDY = false;

  function myScope() {
    var st = window.CRUNCH_SNAPSHOT ? window.CRUNCH_SNAPSHOT() : { done: [], total: 0 };
    var status = {};
    (st.done || []).forEach(function (k) { status[k] = 'known'; });
    return { status: status, done: (st.done || []).length, total: st.total || 0, at: new Date().toISOString() };
  }

  /* Keep every field already stored; union the status maps; take the larger
     counts. Unknown fields written by other versions are copied untouched. */
  function mergeStudy(existing, mine) {
    var out = {}, prev = (existing && typeof existing === 'object') ? existing : {};
    Object.keys(prev).forEach(function (k) { out[k] = prev[k]; });
    var ps = (prev.status && typeof prev.status === 'object') ? prev.status : {};
    var ns = {};
    Object.keys(ps).forEach(function (k) { ns[k] = ps[k]; });
    Object.keys(mine.status || {}).forEach(function (k) { ns[k] = mine.status[k]; });
    out.status = ns;
    var pc = prev.crunch || {};
    out.crunch = { done: Math.max(pc.done || 0, mine.done || 0), total: Math.max(pc.total || 0, mine.total || 0) };
    var pv = (prev.crunch_v1 && typeof prev.crunch_v1 === 'object') ? prev.crunch_v1 : {};
    var vs = {};
    Object.keys(pv.status || {}).forEach(function (k) { vs[k] = pv.status[k]; });
    Object.keys(mine.status || {}).forEach(function (k) { vs[k] = mine.status[k]; });
    out.crunch_v1 = {
      status: vs,
      done: Math.max(pv.done || 0, mine.done || 0),
      total: Math.max(pv.total || 0, mine.total || 0),
      at: mine.at
    };
    return out;
  }

  function pushProgress(now) {
    if (!session) return Promise.resolve({ ok: false, reason: 'مش مسجّل دخول' });
    if (!WRITE_STUDY) {
      return Promise.resolve({ ok: false, off: true, reason: 'الرفع للسيرفر متوقف مؤقتًا' });
    }
    return client().then(function (c) {
      return c.from('study_state').select('data').eq('user_id', session.user.id).limit(1)
        .then(function (r) {
          if (r.error) throw r.error;
          var stored = (r.data && r.data[0] && r.data[0].data) || null;
          var merged = mergeStudy(stored, myScope());
          return c.from('study_state').upsert({
            user_id: session.user.id, data: merged, updated_at: new Date().toISOString()
          }).then(function (r2) {
            if (r2.error) throw r2.error;
            return { ok: true };
          });
        });
    }).catch(function (e) {
      return { ok: false, reason: (e && (e.message || e.error_description)) || 'مشكلة في الاتصال' };
    });
  }
  window.CRUNCH_ONSAVE = function () { pushProgress(false); };

  /* test hooks: used by the two-session verification, harmless in the page */
  window.CRUNCH_SYNC = {
    merge: mergeStudy,
    push: pushProgress,
    isEnabled: function () { return WRITE_STUDY; },
    _setEnabled: function (v) { WRITE_STUDY = !!v; },
    _setSession: function (s) { session = s; },
    _setClient: function (c) { sb = c; }
  };

  /* ---------- friends ---------- */
  function loadFriends() {
    if (!session) return;
    client().then(function (c) {
      var out = $('#frOut');
      if (!out) return;
      out.innerHTML = '<div class="meta">بيحمّل…</div>';
      c.from('friendships').select('id,requester,addressee,status')
        .or('requester.eq.' + session.user.id + ',addressee.eq.' + session.user.id)
        .then(function (r) {
          var rows = r.data || [];
          friendsCache = rows;
          var ids = [];
          rows.forEach(function (f) {
            ids.push(f.requester === session.user.id ? f.addressee : f.requester);
          });
          var names = {};
          var prog = {};
          var p1 = ids.length ? c.from('profiles').select('id,username,avatar').in('id', ids).then(function (rr) {
            (rr.data || []).forEach(function (p) { names[p.id] = p; });
          }) : Promise.resolve();
          var p2 = c.rpc('friends_progress', { since_ms: 0 }).then(function (rr) {
            (rr.data || []).forEach(function (x) { prog[x.u_id] = x; });
          }, function () { return null; });
          return Promise.all([p1, p2]).then(function () {
            if (!rows.length) { out.innerHTML = '<div class="meta">لسه مفيش أصحاب — دوّر على اسم صاحبك فوق.</div>'; return; }
            out.innerHTML = rows.map(function (f) {
              var other = f.requester === session.user.id ? f.addressee : f.requester;
              var p = names[other] || { username: '—', avatar: 'a1' };
              var av = window.AVATAR ? window.AVATAR.uri(p.avatar) : 'icons/maro-180.png';
              var pr = prog[other];
              var line = f.status === 'accepted'
                ? (pr ? (pr.n_known || 0) + ' جزئية خلصها' : 'لسه ما رفعش تقدمه')
                : (f.requester === session.user.id ? 'مستني قبولك… إنت اللي بعت' : 'طلب صداقة');
              var act = (f.status !== 'accepted' && f.addressee === session.user.id)
                ? '<button class="btn primary" data-acc="' + esc(f.id) + '">اقبل</button>' : '';
              return '<div class="frrow"><img src="' + esc(av) + '" alt="">' +
                '<div><b>' + esc(p.username) + '</b><span class="meta">' + esc(line) + '</span></div>' + act + '</div>';
            }).join('');
            Array.prototype.forEach.call(out.querySelectorAll('[data-acc]'), function (b) {
              b.addEventListener('click', function () {
                c.from('friendships').update({ status: 'accepted' }).eq('id', b.dataset.acc)
                  .then(function () { loadFriends(); });
              });
            });
          });
        }, function (e) { out.innerHTML = '<div class="meta">' + esc(e.message || 'مشكلة') + '</div>'; });
    });
  }

  function findPeople() {
    var q = ($('#frQ').value || '').trim();
    if (q.length < 2) { msg('اكتب حرفين على الأقل من الاسم.', true); return; }
    client().then(function (c) {
      c.from('profiles').select('id,username,avatar').ilike('username', '%' + q + '%').limit(8)
        .then(function (r) {
          var rows = (r.data || []).filter(function (p) { return p.id !== session.user.id; });
          var out = $('#frOut');
          if (!rows.length) { out.innerHTML = '<div class="meta">مفيش حد بالاسم ده.</div>'; return; }
          out.innerHTML = rows.map(function (p) {
            var av = window.AVATAR ? window.AVATAR.uri(p.avatar) : 'icons/maro-180.png';
            return '<div class="frrow"><img src="' + esc(av) + '" alt=""><div><b>' + esc(p.username) + '</b></div>' +
              '<button class="btn ghost" data-add="' + esc(p.id) + '">أضف</button></div>';
          }).join('');
          Array.prototype.forEach.call(out.querySelectorAll('[data-add]'), function (b) {
            b.addEventListener('click', function () {
              c.from('friendships').insert({ requester: session.user.id, addressee: b.dataset.add, status: 'pending' })
                .then(function (r) {
                  if (r.error) msg(r.error.message, true);
                  else { msg('اتبعت الطلب ✓'); loadFriends(); }
                });
            });
          });
        });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    var b = document.getElementById('btnAccount');
    if (b) b.addEventListener('click', open);
  });
})();
