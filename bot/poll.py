#!/usr/bin/env python3
"""يقرأ رسائل البوت الجديدة، يسجّل الـ chat ids، ويحوّل كل رسالة لصاحب الموقع.
بيستخدم urllib بس (من غير مكتبات خارجية)."""
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request

OWNER_CHAT_ID = "5462972077"
STATE_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "state.json")
SUBS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "subscribers.json")


def api(method, token, params=None):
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
    except Exception as e:  # network/timeout
        print("error on %s: %s" % (method, e))
        return {"ok": False, "description": str(e)}


def load(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (IOError, ValueError):
        return default


def save(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=1, sort_keys=True)
        f.write("\n")


def sender_name(msg):
    f = msg.get("from") or {}
    name = " ".join(x for x in [f.get("first_name"), f.get("last_name")] if x).strip()
    return name or "غير معروف"


def sender_username(msg):
    f = msg.get("from") or {}
    u = f.get("username")
    return ("@" + u) if u else "بدون يوزر"


def describe(msg):
    if msg.get("text"):
        return msg["text"]
    if msg.get("photo"):
        return "[صورة] " + (msg.get("caption") or "")
    if msg.get("voice"):
        return "[رسالة صوتية]"
    if msg.get("document"):
        return "[ملف] " + (msg.get("caption") or "")
    if msg.get("video"):
        return "[فيديو]"
    return "[رسالة]"


def main():
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token:
        print("BOT_TOKEN is missing (add it as a repository secret).")
        return 1

    state = load(STATE_PATH, {"offset": 0})
    offset = int(state.get("offset") or 0)
    subs = load(SUBS_PATH, [])
    if not isinstance(subs, list):
        subs = []

    res = api("getUpdates", token, {"offset": offset, "timeout": 0, "allowed_updates": json.dumps(["message"])})
    if not res.get("ok"):
        print("getUpdates failed: %s" % res.get("description"))
        return 1

    updates = res.get("result") or []
    changed_state = False
    changed_subs = False

    for up in updates:
        uid = up.get("update_id")
        if isinstance(uid, int) and uid + 1 > offset:
            offset = uid + 1
            changed_state = True
        msg = up.get("message") or up.get("edited_message") or {}
        chat = msg.get("chat") or {}
        chat_id = chat.get("id")
        if chat_id is None:
            continue

        cid = str(chat_id)
        if cid not in subs:
            subs.append(cid)
            changed_subs = True

        # مفيش تحويل لصاحب الموقع لو الرسالة منه هو
        if cid == OWNER_CHAT_ID:
            continue

        who = sender_name(msg)
        uname = sender_username(msg)
        body = describe(msg)
        text = "📩 رسالة جديدة على البوت\nمن: %s\nيوزر: %s\nID: %s\n\n%s" % (who, uname, cid, body)
        out = api("sendMessage", token, {"chat_id": OWNER_CHAT_ID, "text": text[:4000], "disable_web_page_preview": "true"})
        if not out.get("ok"):
            print("forward failed for %s: %s" % (cid, out.get("description")))

    if changed_state:
        save(STATE_PATH, {"offset": offset})
    if changed_subs:
        save(SUBS_PATH, sorted(set(subs), key=lambda x: (len(x), x)))
    print("updates: %d · subscribers: %d · offset: %d" % (len(updates), len(subs), offset))
    return 0


if __name__ == "__main__":
    sys.exit(main())
