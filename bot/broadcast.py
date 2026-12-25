#!/usr/bin/env python3
"""يبعت رسالة لكل الـ chat ids المسجلة في subscribers.json."""
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
SUBS_PATH = os.path.join(HERE, "subscribers.json")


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
    token = os.environ.get("BOT_TOKEN", "").strip()
    text = (os.environ.get("MESSAGE") or "").strip()
    if not token:
        print("BOT_TOKEN is missing (add it as a repository secret).")
        return 1
    if not text:
        print("MESSAGE is empty — اكتب نص الرسالة في الـ workflow.")
        return 1
    try:
        with open(SUBS_PATH, encoding="utf-8") as f:
            subs = json.load(f)
    except (IOError, ValueError):
        subs = []
    if not isinstance(subs, list) or not subs:
        print("مفيش مشتركين في subscribers.json لحد دلوقتي.")
        return 0

    ok = 0
    fail = 0
    for cid in subs:
        res = api("sendMessage", token, {"chat_id": str(cid), "text": text[:4000], "disable_web_page_preview": "true"})
        if res.get("ok"):
            ok += 1
        else:
            fail += 1
            print("failed %s: %s" % (cid, res.get("description")))
        time.sleep(0.06)
    print("sent: %d · failed: %d · total: %d" % (ok, fail, len(subs)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
