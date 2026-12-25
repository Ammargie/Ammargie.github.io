#!/usr/bin/env python3
"""منطق البوت — مستقل عن طريقة التشغيل.

بيستخدمه bot/poll.py على GitHub Actions (polling)، وينفع نفس الملف يشتغل
على Cloudflare Worker أو أي webhook: بتبعت له الـ update + دالة إرسال + مخزن
(store) وهو بيقرر يرد إيه. مفيش أي اعتماد على شبكة أو ملفات هنا.

عقد الاستخدام:
    handle(update, api, store)
      update : dict زي اللي جاي من getUpdates
      api    : دالة api(method, params) بتبعت لتيليجرام وترجع الرد
      store  : كائن فيه subs (قائمة chat ids) و recent (آخر الرسائل)
               ودوال add_sub(cid) و add_recent(entry)
"""

OWNER_CHAT_ID = "5462972077"
SITE = "https://ammargie.github.io"

FILES = {
    "micro": SITE + "/books/micro-309-complete.pdf",
    "quiz59": SITE + "/micro-quiz.html",
    "quiz133": SITE + "/micro-quiz-133.html",
    "mcq": SITE + "/mcq-general.html",
}

WELCOME = (
    "أهلًا بيك في بوت StudyDeck 👋\n"
    "بوت موديول 309 — مايكرو.\n\n"
    "من هنا تلاقي الملفات والكويزات، وأي حاجة محتاجها تقدر تكلم عمار بيها على طول."
)

CONTACT_TEXT = "اكتب رسالتك هنا وأنا هوصلها لعمار على طول ✍️"

KEYWORDS = [
    (("ملفات", "ملف", "مايكرو", "micro", "pdf", "بكتيريا", "فيروسات", "فطريات"), "files"),
    (("كويز", "quiz", "امتحان", "امتحانات", "أسئلة", "اسئلة", "اختبار"), "quizzes"),
    (("بارا", "para", "طفيليات", "بارازيتولوجي"), "para"),
    (("فارما", "pharma", "أدوية", "ادوية"), "pharma"),
    (("محاضرة", "محاضرات", "سلايد", "سلايدات"), "files"),
]

FALLBACK = "قولّي عايز إيه وأنا أوصله لعمار 🙂"


def _btn(text, data):
    return {"text": text, "callback_data": data}


def keyboard_for(chat_id):
    rows = [[_btn("📚 الملفات", "files"), _btn("🧠 الكويزات", "quizzes"), _btn("✍️ كلّم عمار", "contact")]]
    if str(chat_id) == OWNER_CHAT_ID:
        rows.append([_btn("📣 إذاعة", "broadcast"), _btn("👥 الناس", "people"), _btn("📥 آخر الرسائل", "inbox")])
    return {"inline_keyboard": rows}


def route(text):
    t = (text or "").strip().lower()
    for words, key in KEYWORDS:
        for w in words:
            if w in t:
                return key
    return None


def files_text():
    return ("📚 ملفات المايكرو:\n"
            "• الملف الكامل (Module 309 — General + Bacteriology + Virology + Mycology):\n" + FILES["micro"])


def quizzes_text():
    return ("🧠 الكويزات:\n"
            "• كويز الـ59 سؤال (أسئلة د. هشام):\n" + FILES["quiz59"] + "\n\n"
            "• كويز أسئلة متجمعة من سنين (133 سؤال):\n" + FILES["quiz133"] + "\n\n"
            "• ملخصات أهم نقاط الـ MCQ (A3):\n" + FILES["mcq"])


def para_text():
    return "ملفات البارا لسه بتترفع — عمار هيبقى ينزلها هنا أول ما تجهز."


def pharma_text():
    return "ملفات الفارما لسه بتترفع — عمار هيبقى ينزلها هنا أول ما تجهز."


def _answer(api, cb_id, text=None):
    params = {"callback_query_id": cb_id}
    if text:
        params["text"] = text
    api("answerCallbackQuery", params)


def _send(api, chat_id, text, markup=None):
    params = {"chat_id": str(chat_id), "text": text[:4000], "disable_web_page_preview": "false"}
    if markup:
        import json as _json
        params["reply_markup"] = _json.dumps(markup, ensure_ascii=False)
    api("sendMessage", params)


def _name(msg):
    f = msg.get("from") or {}
    return " ".join(x for x in [f.get("first_name"), f.get("last_name")] if x).strip() or "غير معروف"


def _username(msg):
    u = (msg.get("from") or {}).get("username")
    return ("@" + u) if u else "بدون يوزر"


def _describe(msg):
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


def handle_callback(update, api, store):
    cb = update.get("callback_query") or {}
    data = cb.get("data") or ""
    msg = cb.get("message") or {}
    chat = msg.get("chat") or {}
    chat_id = chat.get("id")
    if chat_id is None:
        return
    _answer(api, cb.get("id"))
    if data == "files":
        _send(api, chat_id, files_text())
    elif data == "quizzes":
        _send(api, chat_id, quizzes_text())
    elif data == "contact":
        _send(api, chat_id, CONTACT_TEXT)
    elif data == "broadcast":
        _send(api, chat_id, "📣 للإذاعة: تبويب Actions في الريبو → Telegram broadcast → Run workflow واكتب الرسالة.")
    elif data == "people":
        subs = list(store.subs)
        _send(api, chat_id, "👥 عدد الناس اللي كلّموا البوت: %d\n\n%s" % (len(subs), "\n".join(subs) or "مفيش حد لسه"))
    elif data == "inbox":
        recent = list(store.recent)[-5:]
        if not recent:
            _send(api, chat_id, "📥 مفيش رسائل لسه.")
        else:
            lines = []
            for r in recent:
                lines.append("%s (%s): %s" % (r.get("name", "?"), r.get("username", "?"), (r.get("text") or "")[:120]))
            _send(api, chat_id, "📥 آخر الرسائل:\n\n" + "\n\n".join(lines))


def handle(update, api, store):
    if update.get("callback_query"):
        handle_callback(update, api, store)
        return

    msg = update.get("message") or update.get("edited_message") or {}
    chat = msg.get("chat") or {}
    chat_id = chat.get("id")
    if chat_id is None:
        return
    cid = str(chat_id)
    store.add_sub(cid)
    text = (msg.get("text") or "").strip()
    is_owner = cid == OWNER_CHAT_ID

    if text.startswith("/start"):
        _send(api, chat_id, WELCOME, keyboard_for(cid))
        return

    if is_owner:
        if text.startswith("/people"):
            handle_callback({"callback_query": {"id": "0", "data": "people", "message": msg}}, api, store)
            return
        if text.startswith("/inbox"):
            handle_callback({"callback_query": {"id": "0", "data": "inbox", "message": msg}}, api, store)
            return

    key = route(text)
    if key == "files":
        _send(api, chat_id, files_text())
    elif key == "quizzes":
        _send(api, chat_id, quizzes_text())
    elif key == "para":
        _send(api, chat_id, para_text())
    elif key == "pharma":
        _send(api, chat_id, pharma_text())
    else:
        _send(api, chat_id, FALLBACK)

    # تحويل الرسالة لصاحب الموقع
    if not is_owner:
        store.add_recent({"name": _name(msg), "username": _username(msg), "text": _describe(msg), "id": cid})
        forward = "📩 رسالة جديدة على البوت\nمن: %s\nيوزر: %s\nID: %s\n\n%s" % (
            _name(msg), _username(msg), cid, _describe(msg))
        _send(api, OWNER_CHAT_ID, forward)
