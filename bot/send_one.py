"""يبعت رسالة من البوت لمستخدم واحد بالاسم، مع تأكيد الهوية قبل الإرسال.

- بيدوّر في حالة البوت (bot/users/*.json و bot/chats_log.json) على الاسم.
- لو فيه أكتر من مطابقة أو مفيش مطابقة: مفيش إرسال.
- التقرير اللي بيتكوميت في الريبو بيكون مخفي الأرقام (خصوصية)، والتفاصيل الكاملة بتتبعت لعمار على البوت.
"""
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
TEXT = os.environ.get("TARGET_TEXT", "")
DO_SEND = os.environ.get("DO_SEND", "false").strip().lower() == "true"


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
    out = []
    for cid in set(list(chats.keys()) + list(users.keys())):
        c = chats.get(cid) or {}
        u = users.get(cid) or {}
        names = [c.get("name"), u.get("name"), u.get("first_name"), c.get("last_name"), u.get("last_name")]
        blob = " ".join(norm(x) for x in names if x)
        if not blob or not toks:
            continue
        exact = all(t in blob for t in toks)
        partial = toks[0] in blob
        if exact or partial:
            out.append({"chat_id": str(cid), "name": c.get("name") or u.get("name") or "",
                        "username": c.get("username") or u.get("username") or "",
                        "msgs": len(c.get("msgs") or []), "exact": exact})
    out.sort(key=lambda x: (not x["exact"], -x["msgs"]))
    return out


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
    cands = candidates(TARGET)
    rep = {"query": TARGET, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
           "count": len(cands), "do_send": DO_SEND,
           "candidates": [{"id": mask(c["chat_id"]), "name": c["name"],
                           "username": c["username"], "msgs": c["msgs"], "exact": c["exact"]} for c in cands],
           "sent": False, "sent_to": None, "error": None}

    if len(cands) == 1 and DO_SEND:
        res = tg("sendMessage", {"chat_id": cands[0]["chat_id"], "text": TEXT})
        rep["sent"] = bool(res.get("ok"))
        rep["sent_to"] = mask(cands[0]["chat_id"])
        rep["error"] = None if res.get("ok") else (res.get("description") or "unknown")[:200]
    elif len(cands) != 1:
        rep["error"] = "matches=%d" % len(cands)

    # التفاصيل الكاملة لعمار على البوت (مش في الريبو)
    lines = ["📤 طلب إرسال: %s" % TARGET, "عدد المطابقات: %d" % len(cands)]
    for c in cands[:8]:
        lines.append("• %s — chat id %s — @%s — %d رسالة%s" % (
            c["name"] or "(بدون اسم)", c["chat_id"], c["username"] or "-", c["msgs"],
            "" if c["exact"] else " (تشابه جزئي)"))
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
