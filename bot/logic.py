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

import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, default):
    try:
        with open(os.path.join(HERE, name), encoding="utf-8") as f:
            return json.load(f)
    except (IOError, ValueError):
        return default


CATALOG = _load("catalog.json", {"entries": []}).get("entries", [])
REPEATS = _load("repeats.json", {})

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

FALLBACK = "مش لاقي ده 🤔\nقولّي المادة والموضوع وأنا أوصلك اللي عندي، أو اكتب رسالتك لعمار."

CHAPTER_WORDS = {
    "Bacterial Structure": ["تركيب", "structure", "جدار", "cell wall"],
    "Bacterial Growth": ["growth", "نمو", "تنفس", "metabolism"],
    "Bacterial Viruses (Bacteriophage)": ["فيروسات بكتيرية", "bacteriophage", "phage", "فاج"],
    "Bacterial Genetics": ["genetics", "وراثة", "جينات", "plasmid", "بلازميد"],
    "Antimicrobial agents": ["مضادات", "antibiotic", "antimicrobial", "مقاومة"],
    "Bacterial Pathogenesis": ["pathogenesis", "ضراوة", "virulence", "سموم"],
    "General Mycology": ["mycology", "فطريات", "فطر"],
    "Systemic Mycology": ["systemic", "جهازية", "كانديدا", "candida"],
}

REPEAT_WORDS = ["متكرر", "اتكرر", "أكتر حاجة", "اكتر حاجة", "أهم حاجة", "اهم حاجة", "التكرار", "تكرار"]


SUBJECT_WORDS = {
    "Micro": ["مايكرو", "micro", "بكتيريا", "فيروس", "فطر", "309", "موديول 309"],
    "Para": ["بارا", "para", "طفيليات"],
    "Pharma": ["فارما", "pharma", "أدوية", "ادوية"],
    "Patho": ["باثو", "patho", "باثولوجي"],
}
TYPE_WORDS = {
    "quiz": ["كويز", "quiz", "أسئلة", "اسئلة", "اختبار", "امتحان"],
    "summary": ["ملخص", "ملخصات", "a3", "summary"],
    "book": ["ملف", "ملفات", "ملزمة", "كتاب", "book", "pdf", "مذكرة"],
}
PERSONAL_WORDS = ["مشكلة", "شخصي", "خاص", "اشتكي", "شكوى", "كلم عمار", "كلّم عمار", "اتكلم معاك"]


def detect(text):
    """يستنتج (المادة، نوع الملف) من كلام الشخص."""
    t = (text or "").lower()
    subj = None
    for sname, words in SUBJECT_WORDS.items():
        if any(w in t for w in words):
            subj = sname
            break
    typ = None
    for k, words in TYPE_WORDS.items():
        if any(w in t for w in words):
            typ = k
            break
    return subj, typ


def match_catalog(text):
    """أنسب مدخل: الأولوية للمادة + النوع، وبعدين أطول كلمة مفتاحية."""
    t = (text or "").strip().lower()
    subj, typ = detect(t)
    best, best_score = None, 0
    for e in CATALOG:
        score = 0
        if subj and e.get("subject") == subj:
            score += 3
        if typ and e.get("type") == typ:
            score += 2
        for k in e.get("match", []):
            k = k.lower()
            if k and k in t:
                score += 1 + len(k) / 50.0
        if score > best_score:
            best, best_score = e, score
    if best_score < 1.5:
        return None
    return best


def is_personal(text):
    t = (text or "").lower()
    return any(w in t for w in PERSONAL_WORDS)


def subjects_keyboard():
    return {"inline_keyboard": [
        [_btn("🧫 مايكرو 309", "s:Micro"), _btn("🐛 بارا", "s:Para")],
        [_btn("💊 فارما", "s:Pharma"), _btn("🔬 باثو", "s:Patho")],
        [_btn("✍️ كلّم عمار", "contact")],
    ]}


def ask_more():
    return "ممكن توضحلي أكتر؟ 🙂\nعايز ملف، كويز، ولا ملخصات؟ ومسؤول عن أي مادة؟"


def wants_repeats(text):
    t = (text or "").strip().lower()
    return any(w in t for w in REPEAT_WORDS)


def pick_chapter(text):
    t = (text or "").strip().lower()
    for ch, words in CHAPTER_WORDS.items():
        for w in words:
            if w.lower() in t:
                return ch
    return None


def repeats_text(text):
    """إجابة سؤال التكرار من bot/repeats.json (محسوبة من بنك الـ133)."""
    if not REPEATS:
        return None
    ch = pick_chapter(text)
    if ch and ch in REPEATS.get("chapters", {}):
        data = REPEATS["chapters"][ch]
        lines = ["📊 أكتر الموضوعات تكرارًا في فصل *%s* (%d سؤال):" % (ch, data.get("questions", 0))]
        for t in data.get("top", [])[:4]:
            lines.append("• %s — %d سؤال (أسئلة %s)" % (t["topic"], t["count"], ", ".join(str(x) for x in t["ids"][:8])))
        dups = data.get("duplicates", [])
        if dups:
            lines.append("")
            lines.append("🔁 أسئلة متطابقة حرفيًا في الفصل:")
            for d in dups[:6]:
                lines.append("• %s — %s" % (" = ".join("Q%d" % x for x in d["ids"]), d["topic"]))
        return "\n".join(lines)

    lines = ["📊 أكتر الموضوعات تكرارًا في بنك الـ133 سؤال:"]
    for t in REPEATS.get("overall_top", [])[:5]:
        lines.append("• %s — %d سؤال" % (t["topic"], t["count"]))
    dups = REPEATS.get("duplicate_groups", [])
    lines.append("")
    lines.append("🔁 فيه %d مجموعة أسئلة مكررة حرفيًا (زي Q01=Q11، Q02=Q12، Q68=Q80 …)." % len(dups))
    lines.append("اكتب اسم الفصل (structure · genetics · antimicrobial · mycology …) وأنا أقولك تكراره.")
    return "\n".join(lines)


def entry_text(e):
    if e.get("type") == "soon":
        return "⏳ %s — %s" % (e.get("title"), e.get("desc") or "")
    return "%s\n%s\n%s" % (e.get("title"), e.get("desc") or "", e.get("url"))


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

    if is_owner and text.startswith("/people"):
        handle_callback({"callback_query": {"id": "0", "data": "people", "message": msg}}, api, store)
        return
    if is_owner and text.startswith("/inbox"):
        handle_callback({"callback_query": {"id": "0", "data": "inbox", "message": msg}}, api, store)
        return

    answered = False
    if wants_repeats(text):
        rep = repeats_text(text)
        if rep:
            _send(api, chat_id, rep)
            answered = True
    if not answered:
        e = match_catalog(text)
        if e:
            _send(api, chat_id, entry_text(e))
            answered = True
    personal = (not is_owner) and is_personal(text)
    if not answered:
        if personal:
            _send(api, chat_id, "هوصلها لعمار ✍️")
        else:
            _send(api, chat_id, ask_more(), subjects_keyboard())

    # تحويل لصاحب الموقع في حالة واحدة بس: طلب شخصي صريح
    if personal and not answered:
        store.add_recent({"name": _name(msg), "username": _username(msg), "text": _describe(msg), "id": cid})
        forward = "📩 رسالة محتاجة ردك (البوت ملقاش لها إجابة)\nمن: %s\nيوزر: %s\nID: %s\n\n%s" % (
            _name(msg), _username(msg), cid, _describe(msg))
        _send(api, OWNER_CHAT_ID, forward)
