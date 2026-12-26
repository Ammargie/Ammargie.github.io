#!/usr/bin/env python3
"""تشغيل البوت على GitHub Actions (polling).

المنطق كله في bot/logic.py — الملف ده بس بيتكلم مع تيليجرام وبيحفظ الملفات.
نفس bot/logic.py ينفع يشتغل على Cloudflare Worker/webhook من غير أي تعديل.
"""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import logic  # noqa: E402

STATE_PATH = os.path.join(HERE, "state.json")
SUBS_PATH = os.path.join(HERE, "subscribers.json")
RECENT_PATH = os.path.join(HERE, "recent.json")
CONFIG_PATH = os.path.join(HERE, "config.json")
ARCHIVE_PATH = os.path.join(HERE, "archive.json")
ADMINS_PATH = os.path.join(HERE, "admins.json")
REQUESTS_PATH = os.path.join(HERE, "requests.json")
STATS_PATH = os.path.join(HERE, "stats.json")
PREFS_PATH = os.path.join(HERE, "prefs.json")
CHATS_PATH = os.path.join(HERE, "chats_log.json")
MEMBERS_PATH = os.path.join(HERE, "members.json")
ERRORS_PATH = os.path.join(HERE, "errors.json")
UPDATES_PATH = os.path.join(HERE, "updates_log.json")
USERS_DIR = os.path.join(HERE, "users")


class Store(object):
    """subscribers.json = قائمة chat ids بس. مفيش أي بيانات شخصية."""

    def __init__(self):
        raw = load(SUBS_PATH, [])
        ids = []
        if isinstance(raw, list):
            ids = [str(x) for x in raw]
        elif isinstance(raw, dict):
            ids = [str(k) for k in raw.keys()]
        self.subs = sorted(set(ids), key=lambda x: (len(x), x))
        self.config = load(CONFIG_PATH, {"admin_group_id": None})
        if not isinstance(self.config, dict):
            self.config = {"admin_group_id": None}
        self._config_changed = False
        self.admins = load(ADMINS_PATH, {"owner": "5462972077", "admins": []})
        if not isinstance(self.admins, dict):
            self.admins = {"owner": "5462972077", "admins": []}
        self.requests = load(REQUESTS_PATH, {"open": [], "closed": []})
        if not isinstance(self.requests, dict):
            self.requests = {"open": [], "closed": []}
        self.stats = load(STATS_PATH, {"files": {}, "questions": {}})
        if not isinstance(self.stats, dict):
            self.stats = {"files": {}, "questions": {}}
        self.chats = load(CHATS_PATH, {})
        if not isinstance(self.chats, dict):
            self.chats = {}
        self._chats_changed = False
        self.members = load(MEMBERS_PATH, [])
        if not isinstance(self.members, list):
            self.members = []
        self._members_changed = False
        self._errors = load(ERRORS_PATH, [])
        if not isinstance(self._errors, list):
            self._errors = []
        self._errors_changed = False
        self.updates_log = load(UPDATES_PATH, [])
        if not isinstance(self.updates_log, list):
            self.updates_log = []
        self._updates_changed = False
        self.users = {}
        self._users_changed = set()
        self.prefs = load(PREFS_PATH, {})
        if not isinstance(self.prefs, dict):
            self.prefs = {}
        self._prefs_changed = False
        self._requests_changed = False
        self._stats_changed = False
        self.archive_list = load(ARCHIVE_PATH, [])
        if not isinstance(self.archive_list, list):
            self.archive_list = []
        self._archive_changed = False
        self.recent = load(RECENT_PATH, [])
        if not isinstance(self.recent, list):
            self.recent = []
        self._changed = False
        self._recent_changed = False

    def add_sub(self, cid):
        cid = str(cid)
        if cid not in self.subs:
            self.subs.append(cid)
            self._changed = True
            try:
                self.daily_bump("subs")
            except Exception:
                pass

    # توافق مع النسخ القديمة
    def touch(self, cid, msg=None, source=None):
        self.add_sub(cid)
        return False

    def get(self, cid):
        return {}

    def set_admin_group(self, gid):
        if gid in (None, "", "None"):
            return False
        gid = str(gid)
        if self.config.get("admin_group_id") != gid:
            self.config["admin_group_id"] = gid
            self._config_changed = True
            return True
        return False

    def admin_group(self):
        return self.config.get("admin_group_id")

    def add_archive(self, item):
        self.archive_list.append(item)
        self.archive_list = self.archive_list[-200:]
        self._archive_changed = True

    def archive(self):
        return self.archive_list

    def pref(self, cid, key, default=None):
        return (self.prefs.get(str(cid)) or {}).get(key, default)

    def set_pref(self, cid, key, value):
        cid = str(cid)
        rec = self.prefs.setdefault(cid, {})
        if rec.get(key) != value:
            rec[key] = value
            self._prefs_changed = True

    def staff(self, cid):
        cid = str(cid)
        return cid == str(self.admins.get("owner")) or cid in [str(x) for x in self.admins.get("admins", [])]

    def log_msg(self, cid, who, text, name=None, username=None):
        cid = str(cid)
        c = self.chats.setdefault(cid, {"name": name or "", "username": username or "",
                                        "msgs": [], "last_sent": 0, "last_ts": 0, "first_sent": False})
        if name:
            c["name"] = name
        if username:
            c["username"] = username
        c["msgs"].append({"who": who, "text": (text or "")[:900],
                          "t": time.strftime("%H:%M", time.gmtime(time.time() + 2 * 3600))})
        c["msgs"] = c["msgs"][-40:]
        self._chats_changed = True
        return c

    def user_get(self, cid):
        cid = str(cid)
        if cid not in self.users:
            path = os.path.join(USERS_DIR, cid + ".json")
            data = load(path, {})
            if not isinstance(data, dict):
                data = {}
            data.setdefault("memos", [])
            data.setdefault("topics", [])
            data.setdefault("wrong", [])
            data.setdefault("prefs", {})
            self.users[cid] = data
        return self.users[cid]

    def user_save(self, cid):
        cid = str(cid)
        if cid in self.users:
            self._users_changed.add(cid)

    def log_update(self, up):
        """يسجل آخر التحديثات الخام (رسائل/فويس/أزرار) عشان تفضل متاحة للصور والتشخيص."""
        m = up.get("message") or up.get("edited_message") or {}
        cq = up.get("callback_query") or {}
        cm = up.get("chat_member") or {}
        entry = {"t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        if m:
            chat = m.get("chat") or {}
            f = m.get("from") or {}
            entry.update({"chat": chat.get("id"), "chat_type": chat.get("type"),
                          "from": f.get("id"),
                          "name": ("%s %s" % (f.get("first_name") or "", f.get("last_name") or "")).strip(),
                          "username": f.get("username") or "",
                          "text": (m.get("text") or m.get("caption") or "")[:500],
                          "voice": bool(m.get("voice") or m.get("audio")),
                          "photo": bool(m.get("photo")), "doc": bool(m.get("document")),
                          "mid": m.get("message_id")})
        elif cq:
            entry.update({"chat": (cq.get("message") or {}).get("chat", {}).get("id"),
                          "from": (cq.get("from") or {}).get("id"),
                          "text": "[button] " + (cq.get("data") or ""), "mid": None})
        elif cm:
            u = (cm.get("new_chat_member") or {}).get("user") or {}
            entry.update({"chat": (cm.get("chat") or {}).get("id"), "from": u.get("id"),
                          "name": ("%s %s" % (u.get("first_name") or "", u.get("last_name") or "")).strip(),
                          "username": u.get("username") or "", "text": "[member]"})
        else:
            return
        self.updates_log.append(entry)
        self.updates_log = self.updates_log[-300:]
        self._updates_changed = True

    def add_error(self, entry):
        self._errors.append(entry)
        self._errors = self._errors[-200:]
        self._errors_changed = True

    def errors(self):
        return list(self._errors)

    def log_member(self, entry):
        key = (str(entry.get("id")), entry.get("at", "")[:10])
        for m in self.members:
            if (str(m.get("id")), (m.get("at") or "")[:10]) == key:
                return False
        self.members.append(entry)
        self.members = self.members[-500:]
        self._members_changed = True
        return True

    def add_staff(self, cid):
        cid = str(cid)
        adm = [str(x) for x in self.admins.get("admins", [])]
        if cid not in adm:
            adm.append(cid)
            self.admins["admins"] = adm
            self._changed = True
        return True

    def del_staff(self, cid):
        cid = str(cid)
        self.admins["admins"] = [str(x) for x in self.admins.get("admins", []) if str(x) != cid]
        self._changed = True

    def add_request(self, req):
        self.requests.setdefault("open", []).append(req)
        self._requests_changed = True

    def open_requests(self):
        return self.requests.get("open", [])

    def _today(self):
        return time.strftime("%Y-%m-%d")

    def daily(self):
        d = self.stats.get("daily") or {}
        if d.get("date") != self._today():
            d = {"date": self._today(), "new_subs": 0, "files": {}, "errors": 0}
            self.stats["daily"] = d
            self._stats_changed = True
        return d

    def daily_bump(self, kind, key=None):
        d = self.daily()
        if kind == "subs":
            d["new_subs"] = int(d.get("new_subs", 0)) + 1
        elif kind == "files" and key:
            d.setdefault("files", {})[str(key)] = int(d.get("files", {}).get(str(key), 0)) + 1
        elif kind == "errors":
            d["errors"] = int(d.get("errors", 0)) + 1
        self._stats_changed = True

    def bump(self, kind, key):
        bucket = self.stats.setdefault(kind, {})
        bucket[str(key)] = int(bucket.get(str(key), 0)) + 1
        self._stats_changed = True

    def top(self, kind, n=5):
        b = self.stats.get(kind, {})
        return sorted(b.items(), key=lambda x: -x[1])[:n]

    def people(self):
        return list(self.subs)

    def add_recent(self, entry):
        self.recent.append(entry)
        self.recent = self.recent[-20:]
        self._recent_changed = True

    def flush(self):
        try:
            self._flush_inner()
        except Exception as e:
            print("flush failed: %s" % e)

    def _flush_inner(self):
        if self._changed:
            save(SUBS_PATH, sorted(set(self.subs), key=lambda x: (len(x), x)))
            self._changed = False
        if self._recent_changed:
            save(RECENT_PATH, self.recent)
            self._recent_changed = False
        if self._config_changed:
            if self.config.get("admin_group_id") in (None, "", "None"):
                self.config["admin_group_id"] = (load(CONFIG_PATH, {}) or {}).get("admin_group_id")
            save(CONFIG_PATH, self.config)
            self._config_changed = False
        if self._prefs_changed:
            save(PREFS_PATH, self.prefs)
            self._prefs_changed = False
        if self._requests_changed:
            save(REQUESTS_PATH, self.requests)
            self._requests_changed = False
        if self._stats_changed:
            save(STATS_PATH, self.stats)
            self._stats_changed = False
        if self._chats_changed:
            save(CHATS_PATH, self.chats)
            self._chats_changed = False
        if self._users_changed:
            try:
                os.makedirs(USERS_DIR, exist_ok=True)
                for cid in list(self._users_changed):
                    save(os.path.join(USERS_DIR, cid + ".json"), self.users.get(cid, {}))
                self._users_changed = set()
            except Exception as e:
                print("user save failed: %s" % e)
        if self._updates_changed:
            save(UPDATES_PATH, self.updates_log)
            self._updates_changed = False
        if self._errors_changed:
            save(ERRORS_PATH, self._errors)
            self._errors_changed = False
        if self._members_changed:
            save(MEMBERS_PATH, self.members)
            self._members_changed = False
        if self._archive_changed:
            save(ARCHIVE_PATH, self.archive_list)
            self._archive_changed = False


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (IOError, ValueError):
        return default


def save(path, obj):
    """best-effort: أي فشل في الكتابة ما يوقّفش البوت."""
    try:
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
            f.write("\n")
        os.replace(tmp, path)
        return True
    except Exception as e:
        print("save failed (%s): %s" % (path, e))
        return False


def make_api(token):
    def api(method, params=None):
        url = "https://api.telegram.org/bot%s/%s" % (token, method)
        data = None
        if params is not None:
            data = urllib.parse.urlencode(params).encode("utf-8")
        req = urllib.request.Request(url, data=data)
        try:
            with urllib.request.urlopen(req, timeout=25) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            body = e.read().decode("utf-8", "replace")
            print("HTTP %s on %s: %s" % (e.code, method, body))
            try:
                return json.loads(body)
            except ValueError:
                return {"ok": False, "description": body}
        except Exception as e:
            print("error on %s: %s" % (method, e))
            return {"ok": False, "description": str(e)}
    return api


MAX_SECONDS = int(os.environ.get("MAX_SECONDS", "21000"))   # 5 ساعات و50 دقيقة
COMMIT_EVERY = int(os.environ.get("COMMIT_EVERY", "900"))     # commit كل 15 دقيقة
LONG_POLL = int(os.environ.get("LONG_POLL", "25"))


def git_commit():
    """يحفظ الحالة في الريبو عشان الـ offset ما يضيعش لو الـ job اتقفل."""
    if os.environ.get("GIT_PUSH", "") != "1":
        return
    def run(args):
        r = subprocess.run(args, capture_output=True, text=True)
        out = (r.stdout or "") + (r.stderr or "")
        print("git %s -> %s %s" % (" ".join(args[1:3]), r.returncode, out.strip()[:200]))
        return r.returncode
    run(["git", "add", "-A", "bot"])
    if run(["git", "diff", "--cached", "--quiet"]) == 0:
        return  # مفيش حاجة جديدة تستاهل كوميت (ملفات الحالة بقت في الكاش)
    if run(["git", "commit", "-m", "bot: update content"]) != 0:
        return
    for attempt in (1, 2, 3):
        run(["git", "pull", "--rebase", "--autostash", "origin", "main"])
        if run(["git", "push", "origin", "HEAD:main"]) == 0:
            return
        time.sleep(3)


def one_pass(api, store, offset):
    res = api("getUpdates", {"offset": offset, "timeout": LONG_POLL,
                             "allowed_updates": json.dumps(["message", "callback_query", "my_chat_member", "channel_post",
                                                               "chat_member", "chat_join_request"])})
    if not res.get("ok"):
        print("getUpdates failed: %s" % res.get("description"))
        return offset, 0
    updates = res.get("result") or []
    for up in updates:
        try:
            store.log_update(up)
        except Exception as e:
            print("update log failed: %s" % e)
        uid = up.get("update_id")
        if isinstance(uid, int) and uid + 1 > offset:
            offset = uid + 1
        try:
            logic.handle(up, api, store)
        except Exception as e:
            print("handle failed on update %s: %s" % (uid, e))
    return offset, len(updates)


def main():
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token:
        print("BOT_TOKEN is missing (add it as a repository secret).")
        return 1

    once = "--once" in sys.argv
    api = make_api(token)
    store = Store()
    state = load(STATE_PATH, {"offset": 0})
    offset = int(state.get("offset") or 0)

    started = time.time()
    last_commit = time.time()
    total = 0

    while True:
        offset, n = one_pass(api, store, offset)
        total += n
        save(STATE_PATH, {"offset": offset})
        store.flush()
        if time.time() - last_commit > COMMIT_EVERY:
            git_commit()
            last_commit = time.time()
        # تحويل الرسايل للمالك (تجميع 4 ثواني)
        try:
            logic.forward_tick(api)
        except Exception as e:
            print("forward tick failed: %s" % e)
        # صور شات المستخدمين للمالك (كل ~10 دقايق لو فيه جديد)
        try:
            logic.flush_chat_snapshots(api, store)
        except Exception as e:
            print("chat snapshots failed: %s" % e)
        # ملخص يومي للمالك الساعة 9 بالليل بتوقيت القاهرة
        try:
            cairo = time.gmtime(time.time() + 2 * 3600)
            today = time.strftime("%Y-%m-%d", cairo)
            if cairo.tm_hour >= 21 and store.config.get("last_digest") != today:
                txt = logic.digest_text(store)
                if txt:
                    api("sendMessage", {"chat_id": logic.OWNER_CHAT_ID, "text": txt})
                store.config["last_digest"] = today
                store._config_changed = True
        except Exception as e:
            print("digest failed: %s" % e)
        if once or (time.time() - started) > MAX_SECONDS:
            break
        if n == 0:
            time.sleep(1)

    save(STATE_PATH, {"offset": offset})
    store.flush()
    try:
        logic._fwd_flush(api, force=True)
    except Exception as e:
        print("final forward failed: %s" % e)
    git_commit()
    print("updates: %d · subscribers: %d · offset: %d" % (total, len(store.subs), offset))
    return 0


if __name__ == "__main__":
    sys.exit(main())
