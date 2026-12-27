#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بث آمن لكل مستخدمي البوت.

الوضعين:
  MODE=dry-run  → يعدّ المستقبلين ويكتب تقرير بالأرقام بس (مفيش أي إرسال).
  MODE=send     → يبعت فعلاً، ولازم CONFIRM=SEND كمان.

المستقبلين: اتحاد subscribers.json + users/*.json + chats_log.json،
شاتات خاصة بس (الجروبات سالبة ومستثناة).
الملف اللي بيتكتب في الريبو فيه أرقام بس — مفيش أي chat id (الريبو عام).
"""
import datetime
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SUBS = os.path.join(HERE, "subscribers.json")
USERS = os.path.join(HERE, "users")
CHATS = os.path.join(HERE, "chats_log.json")
LOG = os.path.join(HERE, "broadcast_log.json")     # بيتحفظ في الكاش، فيه ids
REPORT = os.path.join(HERE, "broadcast_report.json")  # بيتعمله كوميت، أرقام بس

SLEEP = float(os.environ.get("SLEEP", "0.09"))


def now():
    return datetime.datetime.utcnow().replace(microsecond=0).isoformat() + "Z"


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def save(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)


def recipients():
    ids = set()
    raw = load(SUBS, [])
    if isinstance(raw, list):
        ids.update(str(x) for x in raw)
    elif isinstance(raw, dict):
        ids.update(str(k) for k in raw)
    if os.path.isdir(USERS):
        for fn in os.listdir(USERS):
            if fn.endswith(".json"):
                ids.add(fn[:-5])
    chats = load(CHATS, {})
    if isinstance(chats, dict):
        ids.update(str(k) for k in chats)
    # شاتات خاصة بس: الجروبات والسوبرجروب ids سالبة
    ids = set(i for i in ids if i and not i.startswith("-") and i.lstrip("-").isdigit())
    return sorted(ids, key=lambda x: (len(x), x))


def api(method, token, params):
    url = "https://api.telegram.org/bot%s/%s" % (token, method)
    data = urllib.parse.urlencode(params).encode("utf-8")
    req = urllib.request.Request(url, data=data)
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            return json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        try:
            return json.loads(body)
        except ValueError:
            return {"ok": False, "description": body}
    except Exception as e:
        return {"ok": False, "description": str(e)}


def main():
    mode = (os.environ.get("MODE") or "dry-run").strip().lower()
    confirm = (os.environ.get("CONFIRM") or "").strip()
    token = (os.environ.get("BOT_TOKEN") or "").strip()
    text = (os.environ.get("MESSAGE") or "").strip()

    ids = recipients()
    _subs = load(SUBS, None)
    _users = len([f for f in os.listdir(USERS)]) if os.path.isdir(USERS) else 0
    _chats = load(CHATS, None)
    _files = {}
    try:
        for fn in sorted(os.listdir(HERE)):
            fp = os.path.join(HERE, fn)
            if os.path.isfile(fp):
                _files[fn] = os.path.getsize(fp)
            elif os.path.isdir(fp):
                _files[fn + "/"] = len(os.listdir(fp))
    except Exception:
        pass
    _state = load(os.path.join(HERE, "state.json"), None)
    _shape = {}
    if isinstance(_state, dict):
        for k, v in _state.items():
            if isinstance(v, (list, dict)):
                _shape[k] = len(v)
            else:
                _shape[k] = type(v).__name__
    rep = {"mode": mode, "started": now(), "total": len(ids),
           "botdir": _files, "state_shape": _shape,
           "found": {"subscribers": (len(_subs) if isinstance(_subs, (list, dict)) else 0),
                     "users_files": _users,
                     "chats_log": (len(_chats) if isinstance(_chats, dict) else 0)},
           "sent": 0, "failed": 0, "blocked": 0, "retried": 0,
           "finished": None, "note": ""}

    if mode != "send":
        rep["note"] = "dry-run: مفيش أي رسالة اتبعتت"
        save(REPORT, rep)
        print("dry-run · recipients: %d" % len(ids))
        return 0

    if confirm != "SEND":
        rep["note"] = "مرفوض: مفيش CONFIRM=SEND"
        save(REPORT, rep)
        print("مرفوض — الإرسال محتاج CONFIRM=SEND")
        return 2
    if not token:
        rep["note"] = "مفيش BOT_TOKEN"
        save(REPORT, rep)
        print("BOT_TOKEN مش موجود")
        return 1
    if not text:
        rep["note"] = "النص فاضي"
        save(REPORT, rep)
        print("النص فاضي")
        return 1

    log = load(LOG, {})
    if not isinstance(log, dict):
        log = {}

    for cid in ids:
        res = api("sendMessage", token, {"chat_id": cid, "text": text[:4000],
                                         "disable_web_page_preview": "true"})
        if not res.get("ok") and res.get("error_code") == 429:
            wait = int(((res.get("parameters") or {}).get("retry_after") or 3)) + 1
            rep["retried"] += 1
            time.sleep(min(wait, 30))
            res = api("sendMessage", token, {"chat_id": cid, "text": text[:4000],
                                             "disable_web_page_preview": "true"})
        if res.get("ok"):
            rep["sent"] += 1
            log[cid] = now()
        else:
            desc = (res.get("description") or "").lower()
            if "blocked" in desc or "deactivated" in desc or "chat not found" in desc or "kicked" in desc:
                rep["blocked"] += 1
            else:
                rep["failed"] += 1
            print("fail %s…: %s" % (cid[-4:], desc[:90]))
        time.sleep(SLEEP)

    rep["finished"] = now()
    rep["note"] = "تم البث"
    save(LOG, log)
    save(REPORT, rep)
    print("sent: %d · failed: %d · blocked: %d · total: %d" %
          (rep["sent"], rep["failed"], rep["blocked"], rep["total"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
