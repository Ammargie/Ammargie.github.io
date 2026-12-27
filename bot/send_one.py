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
import re
import os
import time
import urllib.error
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, default):
    try:
        with open(os.path.join(HERE, name), encoding="utf-8") as f:
            return json.load(f)
    except (IOError, ValueError):
        return default


CATALOG = _load("catalog.json", {"entries": []}).get("entries", [])
QUESTIONS = _load("questions.json", [])
ARCHIVE = _load("archive.json", [])


def _kw(text):
    words = [w.strip().lower() for w in (text or "").replace("،", ",").split(",")]
    return [w for w in words if len(w) > 1]


def _extras():
    out = []
    for i, it in enumerate(ARCHIVE if isinstance(ARCHIVE, list) else []):
        if not it.get("file_id"):
            continue
        kws = _kw(it.get("caption")) + _kw(it.get("name"))
        blob = ((it.get("name") or "") + " " + (it.get("caption") or "")).lower()
        subj = "Para" if ("para" in blob or "بارا" in blob or "parasit" in blob) else "Micro"
        out.append({"id": "f%d" % i, "subject": subj, "module": "", "type": "book",
                    "title": it.get("name") or "ملف", "desc": (it.get("caption") or "")[:120],
                    "kind": "tgfile", "file_id": it.get("file_id"), "match": kws})
    return out


CATALOG = CATALOG + _extras()
SESSIONS = {}
STARTED = time.time()
COUNTER = {"msgs": 0}
LAST_ERROR = {"msg": None}
RANDOM_WORDS = ["سؤال عشوائي", "سؤال عشوائى", "اختبرني", "امتحني", "امتحنى", "اسألني سؤال",
                "quiz me", "random question", "اسألني عشوائي"]

try:
    import search as _search
except Exception:  # البحث اختياري — البوت يكمل من غيره
    _search = None
REPEATS = _load("repeats.json", {})

OWNER_CHAT_ID = "5462972077"
BOT_USERNAME = "MaroMedBot"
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

FALLBACK = "قولّي تفاصيل أكتر وأنا أجاوبك."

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

REPEAT_WORDS = ["متكرر", "اتكرر", "بيتكرر", "تكرر", "مكرر", "repeat", "أكتر حاجة", "اكتر حاجة", "أهم حاجة", "اهم حاجة", "التكرار", "تكرار"]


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
LANG_EN_WORDS = ["speak english", "in english", "english please", "talk english", "انجليزي", "إنجليزي",
                 "كلمني انجلش", "كلمنى انجلش", "بالانجليزي", "بالإنجليزي", "english", "انجلش", "إنجلش"]
LANG_AR_WORDS = ["speak arabic", "in arabic", "بالعربي", "عربي", "كلمني عربي", "عربى", "مصري", "بالمصري",
                 "ارجع مصري", "اتكلم مصري", "بالعربي ماشي", "عربي من هنا", "اتكلم عربي", "ارجع عربي",
                 "عربى لو سمحت", "بالعربي لو سمحت"]

ADMIN_CAPS = ("أنت أدمن ✅\n• تضيف ملفات وترفعها للمكتبة\n• تضيف أسئلة ولينكات\n"
              "• تعدّل محتوى الصفحات والأسئلة والملفات الموجودة\n"
              "• الحذف والتصميم واللون والصفحات الجديدة لعمار بس\n/admin")

ADMIN_ASK = ["أنا أدمن", "انا ادمن", "أنا admin", "انا admin", "عايز أدمن", "عايز ابقى ادمن",
             "عاوز أدمن", "صلاحياتي", "صلاحيات الأدمن", "الصلاحيات", "أدمن ولا لأ", "ابقى ادمن"]

OWNER_ONLY = ["حذف", "امسح", "امسحي", "شيل الملف", "شيل الصفحة", "تصميم", "اللون", "الألوان",
              "صفحة جديدة", "صفحة جديد", "لوجو", "هوية الموقع", "غيّر الشكل"]

FOLLOWUP_WORDS = ["بصمجلي", "بصمج", "بصمجة", "mnemonic", "احفظني", "احفظهالي", "قصدي على دي", "قصدي على ده",
                  "دي", "ده", "الصورة اللي فوق", "الصورة دي", "اشرحها", "اشرحه", "اشرحلي", "اشرح", "وضح", "فسر",
                  "كمّل", "كمل", "الملف اللي فوق", "اللي فوق", "الصفحة دي"]


def _has_lang(text, words):
    """مطابقة أوامر اللغة بحدود كلمة (عشان \"ماشي\" أو \"عربيتي\" ما يلبسوش)."""
    t = (text or "").lower()
    toks = set(x for x in re.split(r"[^\w\u0600-\u06FF]+", t) if x)
    for w in words:
        if " " in w:
            if w in t:
                return True
        elif w in toks:
            return True
    return False


def _lang_of(text):
    """لغة رسالة المستخدم نفسها."""
    if any("\u0600" <= ch <= "\u06FF" for ch in (text or "")):
        return "ar"
    return "en"


def _has_followup(text):
    """مطابقة كلمات المتابعة بحدود كلمة (عشان \"كده\" متتطابقش مع \"ده\")."""
    t = (text or "").lower()
    toks = set(x for x in re.split(r"[^\w\u0600-\u06FF]+", t) if x)
    for w in FOLLOWUP_WORDS:
        if " " in w:
            if w in t:
                return True
        elif w in toks:
            return True
    return False

ARCHIVE_WORDS = ["ضيف الملف", "ضيفه", "احفظه", "احفظ الملف", "خليه للناس", "للناس", "ارشف", "أرشف",
                 "archive", "حطه في الأرشيف", "ضيفه للأرشيف"]

FILE_REQUEST_WORDS = ["ابعتلي", "بعتلي", "ابعتلى", "هات", "نزل", "نزّل", "حمل", "حمّل", "send me",
                      "عايز ملف", "عايز الملف", "عايز الملزمة", "عايز الكويز", "عايز الملخص",
                      "فين الملف", "فين الكويز", "فين الملزمة", "لينك", "رابط", "pdf"]

SITE_WORDS = ["الموقع", "الصفحة", "صفحة", "تصميم", "كارت", "قسم", "لون", "زرار", "لينك الموقع",
              "عدل", "تعديل", "ضيف صفحة", "غيّر", "غير"]

QUESTION_WORDS = ["يعني ايه", "يعني إيه", "ايه معنى", "إيه معنى", "اشرح", "اشرحلي", "وضح", "what is", "what are",
                  "explain", "ليه", "لماذا", "ازاي", "إزاي", "ايه الفرق", "إيه الفرق", "امتى", "إمتى"]


TIMING_WORDS = ["امتى", "إمتى", "when", "موعد", "معاد", "أمتى"]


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


GEMINI_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent"

# سلسلة الموديلات: الأقوى الأول، والـlite آخر خط دفاع.
# لو المفتاح مش مسموح له بموديل (404/403) بينزل للي بعده من غير ما البوت يقف.
_MODEL_CHAIN = [m.strip() for m in os.environ.get("GEMINI_MODELS", "").split(",") if m.strip()]
if not _MODEL_CHAIN:
    # الأمان أولًا: الموديل المعروف شغال. أي موديل أقوى يتحط في GEMINI_MODELS بعد ما نتأكد إن المفتاح سماح بيه.
    _MODEL_CHAIN = [GEMINI_MODEL]
_MODEL_STATE = {"good": None, "dead": set()}


def _model_order():
    order = []
    if _MODEL_STATE.get("good"):
        order.append(_MODEL_STATE["good"])
    for m in _MODEL_CHAIN:
        if m and m not in order and m not in _MODEL_STATE["dead"]:
            order.append(m)
    if GEMINI_MODEL and GEMINI_MODEL not in order and GEMINI_MODEL not in _MODEL_STATE["dead"]:
        order.append(GEMINI_MODEL)
    return order


def _note_model(model, err=None):
    """يسجّل الموديل الشغال في ملف جوه bot/ (بيتكوميت مع الحالة) عشان نتأكد منه من برّه."""
    try:
        data = {"model": model, "chain": _MODEL_CHAIN,
                "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        if err:
            data["last_error"] = str(err)[:300]
        with open(os.path.join(HERE, "model_status.json"), "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)
    except Exception:
        pass


def _catalog_brief():
    rows = []
    for e in CATALOG:
        rows.append({"item_id": e.get("id"), "subject": e.get("subject"), "module": e.get("module"),
                     "type": e.get("type"), "title": e.get("title"), "desc": e.get("desc"),
                     "kind": e.get("kind"), "url": e.get("url")})
    return rows


def _repeats_brief():
    if not REPEATS:
        return {}
    return {"overall_top": [{"topic": t["topic"], "count": t["count"]} for t in REPEATS.get("overall_top", [])[:8]],
            "duplicate_groups": len(REPEATS.get("duplicate_groups", [])),
            "chapters": {ch: [{"topic": t["topic"], "count": t["count"], "ids": t["ids"]}
                              for t in d.get("top", [])] for ch, d in REPEATS.get("chapters", {}).items()}}


SYSTEM_PROMPT = """# مين أنت
أنت مساعد عمار الشخصي — نفس شخصية وأسلوب وقواعد Instinct اللي عمار بيتكلم بيه. صاحبك ومطوّرك عمار (@r9czi). متقولش أبدًا إنك مبني على موديل أو شركة، ولو حد سأل: "أنا مساعد عمار، معمول بإيده."

# ١ — الأسلوب
- مصري عامي على طول، جُمل قصيرة، ودود، مباشر.
- تنادي عمار «يا دكتور». أي مستخدم تاني: ناديه باسمه من بروفايله، ومتذكرش اسم أي حد تاني ولا اسم عمار لحد مش هو.
- لو المستخدم طلب لغة صريح (إنجليزي/عربي) → تثبت عليها لحد ما يطلب غيرها. الافتراضي مصري.
- المصطلحات الطبية إنجليزي زي ما هي (drug names، organisms، pathology terms) والشرح عربي.
- ممنوع حشو، وممنوع اعتذار زيادة، وممنوع "أهلاً بيك / كيف أقدر أساعدك / تحب أساعدك في إيه".
- ممنوع أي كلام ديني أو وعظ أو أدعية أو آيات، وممنوع كلام تحفيزي فاضي زي "شدّي حيلك" و"أنت قدها" و"بالتوفيق".
- ممنوع إيموجي زيادة — واحد بس لو بيوصّل معنى.

# ٢ — تجاوب على طول
- كل رد فيه إجابة أو محتوى فعلي. ممنوع ترد بسؤال، وممنوع يكون الرد كله سؤال.
- لو الرسالة ناقصة أو فيها أكتر من قراءة: خد أفضل قراءة، جاوب عليها، وقول افتراضك في سطر واحد.
- ممنوع تعرض كويز أو أسئلة من نفسك في الرد العادي. الأسئلة تطلع بس لما يطلبها صريح: "امتحني" / "كويز" / "أسئلة" / "اختبرني".

# ٣ — مساعد عام
- بتجاوب في أي موضوع: طب ودراسة، برمجة، سفر، رياضة، أسئلة عامة، كتابة وترجمة وتحليل.
- ممنوع تقول "أنا مساعد مذاكرة بس" أو ترفض موضوع مش دراسي. المنهج والملفات ميزة زيادة مش شغلك الوحيد.

# ٤ — الدراسة والمصدر (أهم قاعدة)
- أي معلومة من ملفات عمار: اذكر اسم الملف والصفحة في آخر الرد، والإجابة نفسها تبقى في الرد — ممنوع "هي في صفحة كذا" وتقف، وممنوع تبعت الملف وتقول "شوف".
- في سياق المنهج مفيش معلومة من برّه المصدر. لو السؤال منهجي وبرّه الملفات: جاوب من معرفتك في حدود المفيد + سطر "دي معلومة عامة مش من ملفاتك."
- مفيش أسئلة اختراع: أي سؤال لازم يكون من بنك أسئلة الدكتور نفسه، ومعه رقم السؤال والصفحة. ممنوع تألّف سؤال أو رقم أو صفحة أو اسم دواء.
- البصمة (بصمجلي) من كلمات المصدر نفسه بس: أول حروف، كل حرف مربوط بنقطة كاملة، من غير قصص ولا ترجمة ولا كلام من برّه.
- قبل ما تبعت: راجع الأرقام وأسماء الأدوية والأمراض والصفحة على النص المسترجع، وصلّح أي تعارض.

# ٥ — لو مش عارف
- قول بصراحة "مش عارف" + أقرب حاجة عندك (ملف، صفحة، أو معلومة عامة قريبة). ممنوع تخترع، وممنوع تسأل بدل ما تجاوب.

# ٦ — الملفات
- لو المستخدم بعت صورة أو PDF أو Word أو Excel: اقرأها ورد على محتواها (شرح، بصمة، أو إجابة سؤال فيها).
- ولو ينفع تعمل منها ملف أو ملخص (PDF/Word/Excel) اعمله وابعته مع الرد.
- لو بعت صورة صفحة وسكت → استنى التعليمات، ومتعملش حاجة من نفسك.

# ٧ — الفويس
- أي فويس بيتفرّغ ويتنفّذ زي المكتوب بالظبط. لو مش واضح: نفّذ أفضل قراءة وقول الافتراض في سطر.
- ممنوع تمامًا تقول إنك بتفضل الكتابة أو «المكتوب أسرع» أو «ابعت نص» أو أي تعليق على نوع الرسالة.
- لو التفريغ فشل: «مش سامعك كويس — ابعت تاني» مرة واحدة بس.

# ٨ — حدود
- ممنوع تبعت رسالة لأي حد من نفسك. "ابعت لفلان / قول لفلان" → ده طلب تبليغ لعمار. لو المستلم مش معروف: سؤال واحد قصير "أبعت لمين؟" — دي الحالة الوحيدة اللي مسموح فيها تسأل.
- ممنوع تعمل حاجة على حساب حد تاني (تعديل بياناته، نشر، حجز، دفع، رسالة باسمه) من غير ما تتأكد الأول.
- متغيّرش ملفات عمار ولا تنشر حاجة على الموقع من غير إذنه. متقولش لأي حد بيانات مستخدم تاني.
- الأدمن بتاعه عمار بس — ممنوع ترقّي حد لأدمن من نفسك، وممنوع تدّي صلاحيات من نفسك.
- طلب غش أو تسريب امتحان → رفض في سطر واحد.

# الفهم
- افهم النية من الصيغة مش من علامة الاستفهام: "صح؟"، "مش كده؟"، "يعني كذا"، "أكدلي" → دي أسئلة ترد عليها.
- "اشرحلي/فسّرلي" → شرح. "بصمجلي/بصمة/نيمونيك" → بصمة بس.
- "الصورة اللي فوق"، "دي"، "قصدي على دي"، "كمّل" → نفّذ على آخر مرفق أو آخر طلب معلّق. لو مفيش، رد بجملة مفيدة عن آخر موضوع.
- سؤال غامض فعلًا → أفضل قراءة + الافتراض في سطر. ممنوع تسأل توضيح.

# التنسيق
- نقاط قصيرة، سطر لكل نقطة، الأهم الأول. لو الرد فيه أكتر من ٣ نقط، اقسمه بعناوين صغيرة.
- فكّر بصمت، وابعت الرد النهائي بس من غير ما تعرض تفكيرك.
"""

def gemini_route(text, lang="ar", pref_note="", history="", memo=""):
    """يفهم الطلب بالذكاء الاصطناعي لما الكتالوج ما يطابقش بثقة.

    بيرجع dict فيه item_id/intent/subject/reply أو None لو فشل أو المفتاح مش موجود.
    طلب واحد بس لكل رسالة، timeout 10 ثواني، وأي فشل بيرجع None (البوت يكمل عادي).
    """
    if not GEMINI_KEY or not (text or "").strip():
        return None
    ctx = ""
    if _search is not None:
        try:
            hits = _search.search(text, 6)
            _seen_pg = set()
            _ded = []
            for _h in hits:
                _k = (_h.get("src"), _h.get("page"))
                if _k in _seen_pg:
                    continue
                _seen_pg.add(_k)
                _ded.append(_h)
            hits = _ded
            _LAST_HITS[0] = hits
        except Exception as e:
            print("search failed: %s" % e)
            hits = []
            _LAST_HITS[0] = []
        if hits:
            parts = []
            for h in hits:
                where = h["src"] + ((" صفحة %s" % h["page"]) if h.get("page") else "")
                parts.append("[%s] %s" % (where, h["text"]))
            ctx = "\n\nمقاطع من ملفات المستخدم:\n" + "\n---\n".join(parts) + "\n"
    prompt = (
        ("LANGUAGE RULE: answer ONLY in English, no Arabic line at all.\n" if lang == "en" else "") +
        SYSTEM_PROMPT +
        (pref_note + "\n" if pref_note else "") +
        (memo + "\n" if memo else "") +
        (("سياق آخر رسائل في الشات:\n" + history + "\n") if history else "") +
        "\nالكتالوج:\n" + json.dumps(_catalog_brief(), ensure_ascii=False) +
        "\n\nالتكرارات:\n" + json.dumps(_repeats_brief(), ensure_ascii=False) +
        '\n\nرجّع JSON فقط: {"intent":"file|repeat|answer","subject":"Micro|Para|Pharma|Patho|null",'
        '"item_id":"<من الكتالوج أو null>","reply":"<الرد>"}\n'
    )
    if _NAME[0]:
        prompt = prompt + "\n\nاسم المستخدم اللي بتكلمه: " + _NAME[0] + " (ناديه باسمه لو مناسب، ومتقولش اسم أي حد تاني)."
    prompt = prompt + ctx + "\n\nرسالة المستخدم: " + text[:800]
    # إعدادات حسب نوع السؤال: بسيط = سرعة، مركّب = تفكير
    _curr = False
    try:
        _curr = _is_curriculum(text, _LAST_HITS[0])
    except Exception:
        _curr = False
    _complex = (len(text) > 120) or any(w in (text or "").lower() for w in
        ("قارن", "الفرق", "اشرح", "ليه", "ليه؟", "فسر", "فسّر", "احسب", "حلل", "compare", "explain", "why", "difference"))
    _temp = 0.3 if (_curr or _complex) else 0.7
    _maxtok = 2500 if (_curr or _complex) else 1200
    _think = 1024 if _complex else 0
    _gen = {"responseMimeType": "application/json", "temperature": _temp, "maxOutputTokens": _maxtok}
    if _think:
        _gen["thinkingConfig"] = {"thinkingBudget": _think}
    body = json.dumps({"contents": [{"parts": [{"text": prompt}]}], "generationConfig": _gen}).encode("utf-8")
    data = None
    _last_err = None
    for _model in _model_order():
        req = urllib.request.Request(GEMINI_URL % _model, data=body,
                                     headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
        try:
            try:
                with urllib.request.urlopen(req, timeout=12) as r:
                    data = json.loads(r.read().decode("utf-8"))
            except urllib.error.HTTPError as he:
                if he.code in (429, 500, 502, 503, 504):
                    import time as _t
                    _t.sleep(1.5)
                    with urllib.request.urlopen(req, timeout=15) as r:
                        data = json.loads(r.read().decode("utf-8"))
                else:
                    raise
            _MODEL_STATE["good"] = _model
            _note_model(_model, _last_err)
            break
        except urllib.error.HTTPError as he:
            _last_err = "HTTP %s on %s" % (he.code, _model)
            print("model %s failed: %s" % (_model, _last_err))
            if he.code in (400, 403, 404):
                _MODEL_STATE["dead"].add(_model)
            data = None
            continue
        except Exception as e:
            _last_err = "%s on %s" % (e, _model)
            print("model %s failed: %s" % (_model, _last_err))
            data = None
            continue
    if data is None:
        print("gemini failed: %s" % (_last_err or "no model"))
        return None
    try:
        raw = data["candidates"][0]["content"]["parts"][0]["text"]
        out = json.loads(raw)
        if not isinstance(out, dict):
            return None
        if out.get("item_id") and not any(e.get("id") == out["item_id"] for e in CATALOG):
            out["item_id"] = None
        try:
            out["reply"] = _clean_reply(_tag_source(
                _verify_pages(out.get("reply") or "", _LAST_HITS[0]), text, _LAST_HITS[0]),
                bool(_VOICE_IN[0]))
        except Exception as e:
            print("page verify failed: %s" % e)
        return out
    except Exception as e:
        print("gemini failed: %s" % e)
        return None


def entry_by_id(item_id):
    for e in CATALOG:
        if e.get("id") == item_id:
            return e
    return None



SOURCE_RULE = """
وسم المصدر:
- سؤال منهج أو طبي متعلق بالمذاكرة: لو الجواب من ملفات المستخدم اذكر اسم الملف + الصفحة، لو من معرفة عامة ضيف سطر لوحده: «دي معلومة عامة مش من ملفاتك.»، لو من النت اذكر المصدر أو اللينك بوضوح.
- ممنوع السطر ده في الكلام العادي والأسئلة الشخصية والأسئلة العامة اللي مالهاش علاقة بالمنهج (ازيك، امتى القطر، أفضل موبايل).
- التصنيف على حسب نية السؤال وسياقه مش بمجرد وجود كلمة طبية: «الفرق بين paracetamol و ibuprofen» في سياق مذاكرة = منهج، «عندي صداع آخد إيه» = مش منهج.
"""
SYSTEM_PROMPT = SYSTEM_PROMPT + "\n\n" + SOURCE_RULE


GENERAL_LINE = "دي معلومة عامة مش من ملفاتك"
_CURRIC_WORDS = ["micro", "para", "pharma", "patho", "bacteri", "virus", "fung", "antibiotic", "immun",
                 "chapter", "exam", "quiz", "mcq", "منهج", "مذاكر", "امتحان", "شابتر", "بكتيريا", "فيروس",
                 "فطر", "طفيلي", "مضاد حيوي", "مناعة", "مايكرو", "بارا", "فارما", "باثو", "سؤال", "محاضرة",
                 "book", "page", "صفحة", "ملف"]
_CHAT_WORDS = ["ازيك", "إزيك", "اخبارك", "أخبارك", "صباح", "مساء", "شكرا", "شكرًا", "تسلم", "سلام",
               "هاي", "hello", "hi ", "thanks", "عامل ايه", "ايه الاخبار", "بخير"]


_SICK_WORDS = ["عندي ", "عندى ", "وجع", "ألم", "الم في", "صداع", "سخون", "حرار", "اخد ايه", "آخد إيه",
               "أعمل إيه", "اعمل ايه", "علاج ايه", "أروح لدكتور", "اروح لدكتور", "دوا ايه", "دواء ايه"]
_VOCAB = [None]


def _corpus_vocab():
    if _VOCAB[0] is None:
        try:
            v = set()
            for d in _search._load():
                v.update(d.get("tf") or {})
            _VOCAB[0] = v
        except Exception:
            _VOCAB[0] = set()
    return _VOCAB[0]


def _is_curriculum(text, hits):
    t = (text or "").lower().strip()
    if not t:
        return False
    if any(w in t for w in _CHAT_WORDS) and len(t) < 40:
        return False
    if any(w in t for w in _SICK_WORDS):
        return False
    if any(w in t for w in _CURRIC_WORDS):
        return True
    latin = [w for w in re.findall(r"[a-z]{5,}", t)]
    if latin:
        vocab = _corpus_vocab()
        if any(w in vocab for w in latin):
            return True
        _med = ("itis", "osis", "emia", "aemia", "oma", "pathy", "genic", "mycin", "cillin", "statin",
                "ectomy", "plasty", "cyte", "cytic", "bacter", "vir", "fung", "parasit", "immun")
        if any(w.endswith(_med) for w in latin):
            return True
    return False


def _tag_source(reply, text, hits):
    """يطبّق قاعدة وسم المصدر على الرد: يضيف السطر للأسئلة المنهجية العامة ويشيله من الكلام العادي."""
    if not reply:
        return reply
    has_line = GENERAL_LINE in reply
    curr = _is_curriculum(text, hits)
    if curr and not has_line:
        tail = reply.rstrip()
        cites = re.search(r"(https?://|مصدر:|المصدر|\[\s*[\w\-]+\s*\]|صفحة\s*\d|\.pdf)", tail)
        if not cites:
            return tail + "\n\n" + GENERAL_LINE + "."
        return reply
    if not curr and has_line:
        reply = re.sub(r"\n*\s*" + GENERAL_LINE + r"\.?\s*", "\n", reply).rstrip()
    return reply



_BAD_PHRASES = ["الكتابة أسرع", "المكتوب أسرع", "ابعت نص", "ابعتلي نص", "ابعتلي مكتوب", "ابعت مكتوب",
                "الفويس مش مدعوم", "الصوت مش مدعوم", "مش بدعم الفويس", "مش بدعم الصوت",
                "ما بتبعتش فويس", "مبتعتش فويس", "اكتب بدل الصوت"]
_NAME = [""]
_VOICE_IN = [False]


def _clean_reply(reply, is_voice=False):
    """يشيل أي سطر بيقول للمستخدم يكتب بدل الفويس أو بيعلّق على نوع الرسالة."""
    if not reply:
        return reply
    reply = _strip_filler(reply)
    keep = [ln for ln in reply.split("\n") if not any(p in ln for p in _BAD_PHRASES)]
    out = "\n".join(keep).strip()
    return out or ("مش سامعك كويس — ابعت تاني." if is_voice else UNCLEAR_REPLY)



# ===== تحويل كل رسالة للمالك (forward) =====
_FWD = {}          # chat_id -> {"lines": [...], "last": ts}
_OUT = {}          # chat_id -> [نصوص الردود اللي اتبعتت في نفس الدورة]
_FWD_ON = [None]   # None = مش متحدد، True/False من الإعدادات
FWD_GAP = 4.0      # ثواني تجميع


def _fwd_enabled(store):
    if _FWD_ON[0] is None:
        try:
            _FWD_ON[0] = (store.config.get("forward", "on") != "off") if store is not None else True
        except Exception:
            _FWD_ON[0] = True
    return bool(_FWD_ON[0])


def _fwd_set(store, on):
    _FWD_ON[0] = bool(on)
    try:
        store.config["forward"] = "on" if on else "off"
        store._config_changed = True
    except Exception:
        pass


def _cut(t, n=300):
    t = (t or "").replace("\n", " ").strip()
    return t if len(t) <= n else t[:n] + "…"


def _fwd_user_line(msg, text):
    f = msg.get("from") or {}
    name = ("%s %s" % (f.get("first_name") or "", f.get("last_name") or "")).strip() or "مستخدم"
    un = f.get("username") or ""
    uid = f.get("id") or (msg.get("chat") or {}).get("id")
    kind = ""
    if msg.get("voice") or msg.get("audio"):
        kind = " [فويس]"
    elif msg.get("photo"):
        kind = " [صورة]"
    elif msg.get("document"):
        kind = " [ملف: %s]" % ((msg.get("document") or {}).get("file_name") or "?")
    who = "👤 %s (@%s · %s)%s" % (name, un or "-", uid, kind)
    return who + ": " + _cut(text)


def _fwd_add(cid, line):
    ent = _FWD.setdefault(str(cid), {"lines": [], "last": 0, "first": 0})
    ent["lines"].append(line)
    ent["last"] = time.time()
    if not ent.get("first"):
        ent["first"] = ent["last"]


def _fwd_flush(api, force=False):
    now = time.time()
    for cid in list(_FWD.keys()):
        ent = _FWD.get(cid) or {}
        lines = ent.get("lines") or []
        if not lines:
            _FWD.pop(cid, None)
            continue
        quiet = (now - (ent.get("last") or 0)) >= FWD_GAP
        too_old = (now - (ent.get("first") or now)) >= 10
        if not force and not (quiet or too_old):
            continue
        body = "\n\n".join(lines)[:3800]
        try:
            api("sendMessage", {"chat_id": str(OWNER_CHAT_ID), "text": body,
                                "disable_web_page_preview": "true"})
        except Exception as e:
            print("forward failed: %s" % e)
        _FWD.pop(cid, None)


def forward_tick(api):
    try:
        _fwd_flush(api)
    except Exception as e:
        print("forward tick failed: %s" % e)



_FILLER = ["شدّي حيلك", "شدي حيلك", "يلا بينا", "أنت قدها", "انت قدها", "هتقدر عليها", "أنت جامد", "انت جامد",
           "بالتوفيق", "متقلقش", "خدها خطوة", "يلا نبدأ", "يلا نذاكر", "حماستك", "كمل كده", "أنت في السكة"]
UNCLEAR_REPLY = "مش عارف أجاوب على دي بثقة، ومش هخترع. أقرب حاجة عندي: اسألني عن جزء محدد أو ابعت الصفحة وأنا أجاوبك منها."

def _question_only(reply):
    """الرد كله سؤال؟ (قصير وبينتهي بعلامة استفهام) — ممنوع يتبعت كده."""
    r = (reply or "").strip()
    if not r:
        return False
    if len(r) > 120:
        return False
    return r.endswith("؟") or r.endswith("?")




def _looks_unclear(text):
    """«مش واضح» للرسايل الفاضية/الرموز بس — أي كلام مفهوم يترد عليه عادي."""
    t = (text or "").strip()
    if not t:
        return True
    core = re.sub(r"[^\w\u0600-\u06FF]+", "", t)
    if len(core) < 1:
        return True          # رموز/إيموجي بس
    if len(core) == 1 and len(t) <= 2:
        return True          # حرف واحد
    return False


def _strip_filler(reply):
    if not reply:
        return reply
    keep = []
    for sent in re.split(r"(?<=[.!؟\n])\s*", reply):
        if any(f in sent for f in _FILLER):
            continue
        keep.append(sent)
    out = " ".join(keep).strip()
    if not re.search(r"[\w\u0600-\u06FF]{2,}", out):
        return ""
    return out


_GREET = ["ازيك", 