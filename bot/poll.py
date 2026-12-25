#!/usr/bin/env python3
"""تشغيل البوت على GitHub Actions (polling).

المنطق كله في bot/logic.py — الملف ده بس بيتكلم مع تيليجرام وبيحفظ الملفات.
نفس bot/logic.py ينفع يشتغل على Cloudflare Worker/webhook من غير أي تعديل.
"""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import logic  # noqa: E402

STATE_PATH = os.path.join(HERE, "state.json")
SUBS_PATH = os.path.join(HERE, "subscribers.json")
RECENT_PATH = os.path.join(HERE, "recent.json")


class Store(object):
    def __init__(self):
        self.subs = load(SUBS_PATH, [])
        if not isinstance(self.subs, list):
            self.subs = []
        self.recent = load(RECENT_PATH, [])
        if not isinstance(self.recent, list):
            self.recent = []
        self._subs_changed = False
        self._recent_changed = False

    def add_sub(self, cid):
        cid = str(cid)
        if cid not in self.subs:
            self.subs.append(cid)
            self._subs_changed = True

    def add_recent(self, entry):
        self.recent.append(entry)
        self.recent = self.recent[-20:]
        self._recent_changed = True

    def flush(self):
        if self._subs_changed:
            save(SUBS_PATH, sorted(set(self.subs), key=lambda x: (len(x), x)))
        if self._recent_changed:
            save(RECENT_PATH, self.recent)


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (IOError, ValueError):
        return default


def save(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
        f.write("\n")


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


def main():
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token:
        print("BOT_TOKEN is missing (add it as a repository secret).")
        return 1

    api = make_api(token)
    store = Store()
    state = load(STATE_PATH, {"offset": 0})
    offset = int(state.get("offset") or 0)

    res = api("getUpdates", {"offset": offset, "timeout": 0, "allowed_updates": json.dumps(["message", "callback_query"])})
    if not res.get("ok"):
        print("getUpdates failed: %s" % res.get("description"))
        return 1

    updates = res.get("result") or []
    for up in updates:
        uid = up.get("update_id")
        if isinstance(uid, int) and uid + 1 > offset:
            offset = uid + 1
        try:
            logic.handle(up, api, store)
        except Exception as e:  # ما نوقفش كل التشغيل عشان رسالة واحدة
            print("handle failed on update %s: %s" % (uid, e))

    store.flush()
    save(STATE_PATH, {"offset": offset})
    print("updates: %d · subscribers: %d · offset: %d" % (len(updates), len(store.subs), offset))
    return 0


if __name__ == "__main__":
    sys.exit(main())
