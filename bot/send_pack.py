"""يبعت باكدج ملفات من البوت لمستخدم واحد بالترتيب: سطر تمهيدي → فويسات → ملف → صور."""
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
TOKEN = os.environ.get("BOT_TOKEN", "").strip()
CHAT_ID = os.environ.get("TARGET_CHAT_ID", "").strip()
HEADER = os.environ.get("HEADER_TEXT", "").replace("\\n", "\n")
DO_SEND = os.environ.get("DO_SEND", "false").strip().lower() == "true"
OWNER = os.environ.get("OWNER_CHAT_ID", "5462972077").strip()

MANIFEST = [
    {"file": "demo_2a_rabies.ogg", "kind": "voice"},
    {"file": "demo_2b_arbo.ogg", "kind": "voice"},
    {"file": "demo_2c_filo.ogg", "kind": "voice"},
    {"file": "demo_page2.pdf", "kind": "document"},
    {"file": "demo_s6_01.jpg", "kind": "photo"},
    {"file": "demo_s6_04.jpg", "kind": "photo"},
    {"file": "demo_s6_05.jpg", "kind": "photo"},
    {"file": "demo_s6_06.jpg", "kind": "photo"},
    {"file": "demo_s6_07.jpg", "kind": "photo"},
]


def mask(cid):
    cid = str(cid)
    return cid[:3] + "…" + cid[-3:] if len(cid) > 6 else cid


def api_json(method, payload):
    body = json.dumps(payload).encode()
    req = urllib.request.Request("https://api.telegram.org/bot%s/%s" % (TOKEN, method), data=body,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as he:
        try:
            return json.loads(he.read().decode())
        except Exception:
            return {"ok": False, "description": "HTTP %s" % he.code}
    except Exception as e:
        return {"ok": False, "description": str(e)}


def api_file(method, fields, file_field, path, mime):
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
    body = b"".join(out)
    req = urllib.request.Request("https://api.telegram.org/bot%s/%s" % (TOKEN, method), data=body,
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
    if run(["git", "commit", "-m", "bot: pack report"]) != 0:
        return
    for _ in range(3):
        run(["git", "pull", "--rebase", "--autostash", "origin", "main"])
        if run(["git", "push", "origin", "HEAD:main"]) == 0:
            return
        time.sleep(3)


def send_one(item):
    path = os.path.join(HERE, item["file"])
    if not os.path.exists(path):
        return {"file": item["file"], "ok": False, "error": "missing file", "method": None, "message_id": None}
    kind = item["kind"]
    base = {"chat_id": CHAT_ID}
    if kind == "voice":
        for method, fld in (("sendVoice", "voice"), ("sendAudio", "audio"), ("sendDocument", "document")):
            mime = "audio/ogg" if method != "sendDocument" else "audio/ogg"
            res = api_file(method, dict(base), fld, path, mime)
            if res.get("ok"):
                return {"file": item["file"], "ok": True, "method": method,
                        "message_id": ((res.get("result") or {}).get("message_id")), "error": None}
            print("%s failed for %s: %s" % (method, item["file"], res.get("description")))
            last = res.get("description")
        return {"file": item["file"], "ok": False, "method": "voice/audio/document", "message_id": None, "error": last}
    if kind == "photo":
        for method, fld in (("sendPhoto", "photo"), ("sendDocument", "document")):
            mime = "image/jpeg"
            res = api_file(method, dict(base), fld, path, mime)
            if res.get("ok"):
                return {"file": item["file"], "ok": True, "method": method,
                        "message_id": ((res.get("result") or {}).get("message_id")), "error": None}
            print("%s failed for %s: %s" % (method, item["file"], res.get("description")))
            last = res.get("description")
        return {"file": item["file"], "ok": False, "method": "photo/document", "message_id": None, "error": last}
    res = api_file("sendDocument", dict(base), "document", path, "application/pdf")
    return {"file": item["file"], "ok": bool(res.get("ok")), "method": "sendDocument",
            "message_id": ((res.get("result") or {}).get("message_id")),
            "error": None if res.get("ok") else res.get("description")}


def main():
    if not TOKEN:
        print("BOT_TOKEN missing")
        return 1
    if not CHAT_ID:
        print("TARGET_CHAT_ID missing")
        return 1
    rep = {"at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "chat": mask(CHAT_ID),
           "do_send": DO_SEND, "header_ok": False, "items": []}
    if not DO_SEND:
        rep["note"] = "dry run"
        git_push_report(rep)
        print(json.dumps(rep, ensure_ascii=False))
        return 0
    if HEADER:
        h = api_json("sendMessage", {"chat_id": CHAT_ID, "text": HEADER})
        rep["header_ok"] = bool(h.get("ok"))
        rep["header_message_id"] = ((h.get("result") or {}).get("message_id"))
        if not h.get("ok"):
            rep["header_error"] = h.get("description")
        time.sleep(1)
    for item in MANIFEST:
        rep["items"].append(send_one(item))
        time.sleep(1)
    ok = sum(1 for i in rep["items"] if i["ok"])
    lines = ["📦 باكدج لـ %s: %d/%d ملف" % (CHAT_ID, ok, len(rep["items"])),
             ("السطر: ✅" if rep["header_ok"] else "السطر: ❌ %s" % rep.get("header_error"))]
    for i in rep["items"]:
        lines.append(("✅" if i["ok"] else "❌") + " %s — %s — id %s%s" % (
            i["file"], i["method"], i["message_id"], "" if i["ok"] else (" — " + str(i["error"]))))
    api_json("sendMessage", {"chat_id": OWNER, "text": "\n".join(lines)[:3500]})
    git_push_report(rep)
    print(json.dumps(rep, ensure_ascii=False))
    return 0 if ok == len(rep["items"]) and rep["header_ok"] else 1


if __name__ == "__main__":
    sys.exit(main())
