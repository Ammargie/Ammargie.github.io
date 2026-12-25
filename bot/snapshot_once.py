# -*- coding: utf-8 -*-
"""يرسل صور شاتات المستخدمين للمالك — مرة واحدة (للتجربة أو التشغيل اليدوي)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import render  # noqa: E402


def multipart_photo(token, chat_id, path, caption=""):
    import urllib.request
    import uuid
    boundary = "----sd" + uuid.uuid4().hex
    parts = []
    for k, v in (("chat_id", str(chat_id)), ("caption", caption[:900])):
        parts.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                      % (boundary, k, v)).encode("utf-8"))
    with open(path, "rb") as f:
        blob = f.read()
    parts.append(("--%s\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"chat.png\"\r\n"
                  "Content-Type: image/png\r\n\r\n" % boundary).encode("utf-8") + blob + b"\r\n")
    parts.append(("--%s--\r\n" % boundary).encode("utf-8"))
    body = b"".join(parts)
    req = urllib.request.Request("https://api.telegram.org/bot%s/sendPhoto" % token, data=body,
                                 headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def main():
    token = os.environ.get("BOT_TOKEN", "").strip()
    owner = os.environ.get("OWNER_CHAT_ID", "5462972077").strip()
    if not token:
        print("BOT_TOKEN missing")
        return 1
    path = os.path.join(HERE, "chats_log.json")
    if not os.path.exists(path):
        print("chats_log.json not found")
        return 1
    with open(path, encoding="utf-8") as f:
        chats = json.load(f)
    only = os.environ.get("ONLY_CHAT", "").strip()
    sent = 0
    for cid, c in chats.items():
        if only and str(cid) != only:
            continue
        msgs = (c.get("msgs") or [])[-15:]
        if not msgs:
            continue
        warn = any(any(k in (m.get("text") or "") for k in ("مش قادر", "الصوت قطع", "مش سامعك", "مش فاهم"))
                   for m in msgs)
        note = "⚠️ فيه رد فيه مشكلة — راجعه" if warn else ""
        im = render.render(msgs, c.get("name") or "مستخدم", c.get("username") or "", note)
        out = "/tmp/shot_%s.png" % cid
        im.save(out)
        cap = "👤 %s%s — %d رسالة" % (c.get("name") or "مستخدم",
                                      (" @" + c["username"]) if c.get("username") else "", len(msgs))
        try:
            r = multipart_photo(token, owner, out, cap)
            print("sent %s ok=%s %s" % (cid, r.get("ok"), (r.get("description") or "")[:120]))
            if r.get("ok"):
                sent += 1
        except Exception as e:
            print("send failed for %s: %s" % (cid, e))
    print("total sent: %d" % sent)
    return 0


if __name__ == "__main__":
    sys.exit(main())
