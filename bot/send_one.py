"""يبعت رسالة من البوت لمستخدم واحد بالاسم، مع تأكيد الهوية قبل الإرسال.

- بيدوّر في حالة البوت (bot/users/*.json و bot/chats_log.json) على الاسم.
- لو فيه أكتر من مطابقة أو مفيش مطابقة: مفيش إرسال.
- التقرير اللي بيتكوميت في الريبو بيكون مخفي الأرقام (خصوصية)، والتفاصيل الكاملة بتتبعت لعمار على البوت.
"""
import difflib
import json
import os
import subprocess
import sys
import time
import unicodedata
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
TOKEN = os.environ.get("BOT_TOKEN", "").strip()
OWNER = os.environ.get("OWNER_CHAT_ID", "5462972077").strip()
TARGET = os.environ.get("TARGET_NAME", "").strip()
FORCE_ID = os.environ.get("TARGET_CHAT_ID", "").strip()
TARGET_FILE = os.environ.get("TARGET_FILE", "").strip()
TEXT = os.environ.get("TARGET_TEXT", "")
# الأسطر: واجهة GitHub بتشيل النيولайن من حقول الإدخال، فبنبعت "\n" حرفي وبنحوّله هنا
TEXT = TEXT.replace("\\n", "\n")
DO_SEND = os.environ.get("DO_SEND", "false").strip().lower() == "true"


AR2LAT = {"ا": "a", "ب": "b", "ت": "t", "ث": "th", "ج": "g", "ح": "h", "خ": "kh",
          "د": "d", "ذ": "z", "ر": "r", "ز": "z", "س": "s", "ش": "sh", "ص": "s",
          "ض": "d", "ط": "t", "ظ": "z", "ع": "a", "غ": "g", "ف": "f", "ق": "k",
          "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "h", "و": "o", "ي": "i",
          "ء": "", "ة": "h", " ": " "}


def latinize(s):
    s = norm(s)
    return "".join(AR2LAT.get(c, c) for c in s)


def similar(a, b):
    return difflib.SequenceMatcher(None, a, b).ratio()


def norm(s):
    s = (s or "").strip().lower()
    s = "".join(c for c in unicodedata.normalize("NFKD", s) if not unicodedata.combining(c))
    for a, b in (("أ", "ا"), ("إ", "ا"), ("آ", "ا"), ("ة", "ه"), ("ى", "ي"), ("ؤ", "و"), ("ئ", "ي")):
        s = s.replace(a, b)
    return " ".join(s.split())


def load(name, default):
    try:
        with open(os.path.join(HERE, name), encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return default


def mask(cid):
    cid = str(cid)
    if len(cid) <= 6:
        return cid[:2] + "***"
    return cid[:3] + "…" + cid[-3:]


def roster():
    """ملخص إحصائي (بدون أسماء) يساعد نشوف حالة الذاكرة: عدد المستخدمين والأسماء."""
    chats = load("chats_log.json", {}) or {}
    users = {}
    udir = os.path.join(HERE, "users")
    if os.path.isdir(udir):
        for fn in os.listdir(udir):
            if fn.endswith(".json"):
                users[fn[:-5]] = True
    ids = set(list(chats.keys()) + list(users.keys()))
    named = 0
    sample = []
    for cid in ids:
        c = chats.get(cid) or {}
        nm = (c.get("name") or "").strip()
        if nm:
            named += 1
            if len(sample) < 12:
                sample.append({"id": mask(cid), "n": len(nm), "w": len(nm.split()),
                               "lat": bool(any(ch.isascii() and ch.isalpha() for ch in nm)),
                               "msgs": len(c.get("msgs") or [])})
    return {"chats": len(chats), "users": len(users), "ids": len(ids), "named": named, "sample": sample}


def candidates(query):
    toks = [t for t in norm(query).split() if len(t) > 1]
    chats = load("chats_log.json", {}) or {}
    users = {}
    udir = os.path.join(HERE, "users")
    if os.path.isdir(udir):
        for fn in os.listdir(udir):
            if fn.endswith(".json"):
                try:
                    with open(os.path.join(udir, fn), encoding="utf-8") as f:
                        users[fn[:-5]] = json.load(f)
                except Exception:
                    pass
    q_ar = norm(query)
    q_lat = latinize(query)
    out = []
    for cid in set(list(chats.keys()) + list(users.keys())):
        c = chats.get(cid) or {}
        u = users.get(cid) or {}
        names = [c.get("name"), u.get("name"), u.get("first_name"), c.get("last_name"), u.get("last_name")]
        blob = " ".join(norm(x) for x in names if x).strip()
        if not blob or not toks:
            continue
        score = max(similar(blob, q_ar), similar(latinize(blob), q_lat))
        exact = all(t in blob for t in toks) or all(t in latinize(blob) for t in q_lat.split() if len(t) > 1)
        partial = toks[0] in blob or (q_lat.split() or [""])[0] in latinize(blob)
        if exact or partial or score >= 0.62:
            out.append({"chat_id": str(cid), "name": c.get("name") or u.get("name") or "",
                        "username": c.get("username") or u.get("username") or "",
                        "msgs": len(c.get("msgs") or []), "exact": bool(exact),
                        "score": round(score, 2)})
    out.sort(key=lambda x: (not x["exact"], -x["score"], -x["msgs"]))
    return out


def tg_file(method, fields, file_field, path, mime):
    import uuid
    boundary = "----" + uuid.uuid4().hex
    out = []
    for k, v in fields.items():
        out.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n" % (boundary, k, v)).encode())
    out.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"; filename=\"%s\"\r\nContent-Type: %s\r\n\r\n"
                % (boundary, file_field, os.path.basename(path), mime)).encode())
    with open(path, "rb") as f:
        out.append(f.read())
    out.append(b"\r\n")
    out.append(("--%s--\r\n" % boundary).encode())
    req = urllib.request.Request("https://api.telegram.org/bot%s/%s" % (TOKEN, method), data=b"".join(out),
                                 headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary})
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as he:
        try:
            return json.loads(he.read().decode())
        except Exception:
            return {"ok": False, "description": "HTTP %s" % he.code}
    except Exception as e:
        return {"ok": False, "description": str(e)}


def tg(method, payload):
    body = json.dumps(payload).encode()
    req = urllib.request.Request("https://api.telegram.org/bot%s/%s" % (TOKEN, method), data=body,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read().decode())
    except Exception as e:
        return {"ok": False, "description": str(e)}


def git_push_report(rep):
    path = os.path.join(HERE, "send_report.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rep, f, ensure_ascii=False, indent=1)
    if os.environ.get("GIT_PUSH") != "1":
        return
    def run(a):
        r = subprocess.run(a, capture_output=True, text=True)
        print((r.stdout or "") + (r.stderr or ""))
        return r.returncode
    run(["git", "add", "bot/send_report.json"])
    if run(["git", "commit", "-m", "bot: send report"]) != 0:
        return
    for _ in range(3):
        run(["git", "pull", "--rebase", "--autostash", "origin", "main"])
        if run(["git", "push", "origin", "HEAD:main"]) == 0:
            return
        time.sleep(3)


def main():
    if not TOKEN:
        print("BOT_TOKEN missing")
        return 1
    if FORCE_ID:
        cands = [{"chat_id": FORCE_ID, "name": "(بـchat id مباشر)", "username": "",
                  "msgs": 0, "exact": True, "score": 1.0}]
    else:
        cands = candidates(TARGET)
    rep = {"query": TARGET, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "count": len(cands), "do_send": DO_SEND, "state": roster(),
           "candidates": [{"id": mask(c["chat_id"]), "initial": (c["name"] or "?")[:1],
                           "username": c["username"], "msgs": c["msgs"], "exact": c["exact"],
                           "score": c["score"]} for c in cands],
           "sent": False, "sent_to": None, "error": None}

    if len(cands) == 1 and DO_SEND:
        res = tg("sendMessage", {"chat_id": cands[0]["chat_id"], "text": TEXT})
        rep["sent"] = bool(res.get("ok"))
        rep["sent_to"] = mask(cands[0]["chat_id"])
        rep["error"] = None if res.get("ok") else (res.get("description") or "unknown")[:200]
    elif len(cands) != 1:
        rep["error"] = "matches=%d" % len(cands)

    if DO_SEND and TARGET_FILE:
        _p = os.path.join(HERE, TARGET_FILE)
        if os.path.exists(_p):
            _mime = "application/pdf" if _p.lower().endswith(".pdf") else "application/octet-stream"
            _r = tg_file("sendDocument", {"chat_id": cands[0]["chat_id"]}, "document", _p, _mime)
            rep["file"] = {"name": TARGET_FILE, "ok": bool(_r.get("ok")),
                           "message_id": ((_r.get("result") or {}).get("message_id")),
                           "error": None if _r.get("ok") else _r.get("description")}
        else:
            rep["file"] = {"name": TARGET_FILE, "ok": False, "error": "file not found in repo"}

    # التفاصيل الكاملة لعمار على البوت (مش في الريبو)
    lines = ["📤 طلب إرسال: %s" % TARGET, "عدد المطابقات: %d" % len(cands)]
    for c in cands[:8]:
        lines.append("• %s — chat id %s — @%s — %d رسالة%s" % (
            c["name"] or "(بدون اسم)", c["chat_id"], c["username"] or "-", c["msgs"],
            "" if c["exact"] else " (تشابه جزئي)"))
    if not cands:
        chats = load("chats_log.json", {}) or {}
        rows = []
        for cid, c in chats.items():
            nm = (c.get("name") or "").strip()
            if nm:
                rows.append("%s — %s — @%s — %d رسالة" % (nm, cid, c.get("username") or "-", len(c.get("msgs") or [])))
        if rows:
            lines.append("\nكل الأسماء اللي عندي (%d):" % len(rows))
            lines.extend(rows[:30])
    if rep.get("file"):
        lines.append(("✅ الملف %s — id %s" % (rep["file"]["name"], rep["file"].get("message_id"))) if rep["file"]["ok"]
                     else ("❌ الملف فشل: %s" % rep.get("error")))
    if rep["sent"]:
        lines.append("✅ اتبعتت لـ %s" % cands[0]["chat_id"])
        lines.append("النص: " + TEXT)
    elif DO_SEND:
        lines.append("❌ مفيش إرسال: %s" % (rep["error"] or ""))
    else:
        lines.append("ℹ️ تجربة بدون إرسال (dry run)")
    tg("sendMessage", {"chat_id": OWNER, "text": "\n".join(lines)[:3500]})

    git_push_report(rep)
    print(json.dumps(rep, ensure_ascii=False))
    if DO_SEND and not rep["sent"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
