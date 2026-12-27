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
    "سلام عليكم 👋\n"
    "اطلب طلبك — عايز تذاكر إيه؟ وابعتلي المصدر بتاعك PDF، ورسالتك هتتظبط إن شاء الله.\n\n"
    "عمار هو اللي بيشوف رسالتك بنفسه ويرد عليك."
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


_GREET = ["ازيك", "إزيك", "اخبارك", "أخبارك", "عامل ايه", "عامله ايه", "صباح", "مساء", "هاي", "hello", "hi ",
          "سلام", "ازيكم", "وحشتني", "شكرا", "شكرًا", "تسلم", "thanks", "thank"]


def _is_greeting(text):
    t = (text or "").lower().strip()
    return len(t) < 30 and any(g in t for g in _GREET)


_STOP = set("في من على عن إلى الى مع هذا هذه ذلك التي الذي كل بعض غير بين عند لكن أو او ثم قد كان كانت هو هي ايه إيه يعني".split())


def _answers_question(q, reply):
    """هل الرد فيه أي كلمة من السؤال (أو اعتذار صريح)؟ لو لأ يبقى مش بيجاوب."""
    if not reply:
        return False
    if any(k in reply for k in ("مش متأكد", "مش واضح", "مش عارف", "مش فاهم")):
        return True
    qs = set(w for w in re.findall(r"[\w\u0600-\u06FF]{3,}", (q or "").lower()) if w not in _STOP)
    if not qs:
        return True
    rs = set(re.findall(r"[\w\u0600-\u06FF]{3,}", reply.lower()))
    return bool(qs & rs)


_LAST_HITS = [[]]


def _verify_pages(reply, hits):
    """يتأكد إن أي رقم صفحة مذكور موجود فعلًا في المقاطع المسترجعة؛ لو لأ يستبدله بصفحة أعلى نتيجة."""
    if not reply:
        return reply
    pages = []
    for h in (hits or []):
        pg = h.get("page")
        if pg and pg not in pages:
            pages.append(pg)
    if not pages:
        return reply
    cited = re.findall(r"(?:صفحة|page)\s*(\d+)", reply)
    bad = [int(c) for c in cited if int(c) not in pages]
    if not bad:
        return reply
    top = pages[0]
    for b in set(bad):
        reply = re.sub(r"((?:صفحة|page)\s*)%d\b" % b, r"\g<1>%s" % top, reply)
    return reply


def _bump(store, kind, key):
    try:
        if hasattr(store, "bump") and key:
            store.bump(kind, key)
        if hasattr(store, "daily_bump") and key:
            store.daily_bump(kind, key)
    except Exception:
        pass


def _corpus_size():
    try:
        return len(_search._load())
    except Exception:
        return 0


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
    return "مش عارف أجاوب على دي بثقة. ابعت السؤال أو الصفحة اللي فيها وأنا أجاوبك على طول."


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
    if e.get("kind") == "tgfile":
        return "📄 %s\n%s" % (e.get("title"), e.get("desc") or "")
    if e.get("type") == "soon":
        return "⏳ %s — %s" % (e.get("title"), e.get("desc") or "")
    return "%s\n%s\n%s" % (e.get("title"), e.get("desc") or "", e.get("url"))


def _btn(text, data):
    return {"text": text, "callback_data": data}


VOICE_MODEL = os.environ.get("GEMINI_MEDIA_MODEL", "gemini-3-flash-preview").strip()


def _download_tg_file(token, file_id):
    url = "https://api.telegram.org/bot%s/getFile" % token
    try:
        req = urllib.request.Request(url, data=("file_id=" + file_id).encode())
        with urllib.request.urlopen(req, timeout=15) as r:
            info = json.loads(r.read().decode("utf-8"))
        path = (info.get("result") or {}).get("file_path")
        if not path:
            return None, 0
        with urllib.request.urlopen("https://api.telegram.org/file/bot%s/%s" % (token, path), timeout=25) as r:
            data = r.read(21 * 1024 * 1024)
        return data, len(data)
    except Exception as e:
        print("voice download failed: %s" % e)
        return None, 0


def _media_of(msg):
    """يرجع (file_id, mime, caption) من رسالة فيها صورة/ملف."""
    doc = msg.get("document") or {}
    if doc.get("file_id"):
        return doc["file_id"], (doc.get("mime_type") or "application/pdf"), (msg.get("caption") or "")
    sizes = msg.get("photo") or []
    if sizes:
        return sizes[-1].get("file_id"), "image/jpeg", (msg.get("caption") or "")
    return None, None, ""


_UNCLEAR = ["مش واضح", "غير واضح", "مش قادر أقرأ", "مش قادر اقرأ", "لا أستطيع قراءة", "الصورة غير",
            "unclear", "can't read", "cannot read", "not legible", "too blurry"]


def _enhance_image(data):
    """يحسّن صورة ضعيفة (تكبير + تباين + حدة) قبل محاولة قراءة تانية."""
    try:
        import io as _io
        from PIL import Image, ImageOps, ImageEnhance
        im = Image.open(_io.BytesIO(data)).convert("L")
        w, h = im.size
        if max(w, h) < 1400:
            sc = 2
            im = im.resize((w * sc, h * sc), Image.LANCZOS)
        im = ImageOps.autocontrast(im, cutoff=1)
        im = ImageEnhance.Sharpness(im).enhance(2.0)
        out = _io.BytesIO()
        im.save(out, format="PNG")
        return out.getvalue()
    except Exception as e:
        print("enhance failed: %s" % e)
        return None


def _ocr_retry(data, ask):
    """محاولة قراءة تانية على صورة محسّنة لما الأولى تطلع مش واضحة."""
    try:
        import base64 as _b
        enh = _enhance_image(data)
        if not enh:
            return ""
        body = json.dumps({
            "contents": [{"parts": [
                {"text": ("الصورة دي صفحة/سؤال من كتاب طب. اقرأ النص الموجود فيها حرفيًا وقدّمه، "
                          "ولو فيه سؤال وجاوب عليه. متقولش إنها مش واضحة إلا لو فعلًا مفيش أي حروف. "
                          "الطلب: " + (ask or "")[:200])},
                {"inline_data": {"mime_type": "image/png", "data": _b.b64encode(enh).decode()}},
            ]}],
            "generationConfig": {"temperature": 0.1, "maxOutputTokens": 3000, "thinkingConfig": {"thinkingBudget": 0}},
        }).encode("utf-8")
        req = urllib.request.Request(GEMINI_URL % VOICE_MODEL, data=body,
                                     headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
        with urllib.request.urlopen(req, timeout=75) as r:
            out = json.loads(r.read().decode("utf-8"))
        parts = out["candidates"][0]["content"].get("parts") or []
        txt = "".join(pt.get("text", "") for pt in parts).strip()
        print("ocr retry chars=%s" % len(txt))
        return txt
    except Exception as e:
        print("ocr retry failed: %s" % e)
        return ""


def explain_media(api, chat_id, msg, mode="explain", extra=""):
    """يشرح صورة/ملف بعته المستخدم (مش أرشفة)."""
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token or not GEMINI_KEY:
        _send(api, chat_id, "مش قادر أفتح الملف دلوقتي — ابعت السؤال كتابة.")
        return
    doc = msg.get("document") or {}
    if doc:
        file_id, mime = doc.get("file_id"), (doc.get("mime_type") or "application/pdf")
    else:
        sizes = msg.get("photo") or []
        file_id = sizes[-1].get("file_id") if sizes else None
        mime = "image/jpeg"
    if not file_id:
        _send(api, chat_id, "مش لاقي الملف — ابعته تاني.")
        return
    data, size = _download_tg_file(token, file_id)
    if not data:
        _send(api, chat_id, "مش قادر أفتح الملف — ابعت السؤال كتابة.")
        return
    if size > 18 * 1024 * 1024:
        _send(api, chat_id, "الملف كبير أوي — ابعت صفحة واحدة أو اسأل كتابة.")
        return
    import base64 as _b64
    ask = (msg.get("caption") or "اشرح اللي في الملف ده").strip()
    if mime != "image/jpeg" and not mime.startswith("image/"):
        _txt = _doc_text(data, mime, (msg.get("document") or {}).get("file_name") or "")
        if _txt.strip():
            _prompt = ("الملف: %s\n\nالمحتوى:\n%s\n\nالطلب: %s\n\n"
                       "لخّص/اشرح المطلوب من المحتوى، والإنجليزي بصياغة الكتاب وتحته سطر عربي، "
                       "واذكر رقم الصفحة لو ظاهر. لو المستخدم طلب بصمة اعملها من كلمات الملف." %
                       ((msg.get("document") or {}).get("file_name") or "ملف", _txt[:20000], ask))
            _body = json.dumps({
                "contents": [{"parts": [{"text": SYSTEM_PROMPT + "\n\n" + _prompt}]}],
                "generationConfig": {"temperature": 0.2, "maxOutputTokens": 2500,
                                     "thinkingConfig": {"thinkingBudget": 0}},
            }).encode("utf-8")
            _req = urllib.request.Request(GEMINI_URL % VOICE_MODEL, data=_body,
                                          headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
            try:
                with urllib.request.urlopen(_req, timeout=90) as r:
                    _out = json.loads(r.read().decode("utf-8"))
                _parts = _out["candidates"][0]["content"].get("parts") or []
                _ans = "".join(pt.get("text", "") for pt in _parts).strip()
                if _ans:
                    _send(api, chat_id, _ans[:3800])
                    SESSIONS.setdefault(chat_id, {})["last_media"] = {"file_id": file_id, "mime": mime, "caption": ask}
                    SESSIONS.setdefault(chat_id, {})["last_doc_text"] = _txt[:12000]
                    return
            except Exception as e:
                print("doc answer failed: %s" % e)
        else:
            _send(api, chat_id, "الملف ده مش قادر أطلع منه نص — لو صورة ابعتها كصورة.")
            return
    if mode == "mnemonic":
        instr = ("اعمل بصمجة (mnemonic) للمحتوى اللي في الصورة. قواعد صارمة:\n"
                 "1) الحروف الأولية تكون من كلمات المصدر نفسه اللي في الصورة — مش ترجمة ولا كلمات من بره.\n"
                 "2) كل حرف مكتوب جنبه النقطة كاملة زي ما هي في الصورة، وكل صف/نقطة لازم يبقى ليها حرف.\n"
                 "3) ابدأ بالبصمة على طول من غير مقدمة ولا ترحيب ولا جُمل حشو ولا تحذيرات.\n"
                 "4) ممنوع أي تناقض أو كلام عن إنك مش هتشرح.\n"
                 "5) في الآخر سطر واحد: المصدر (اسم الملف — صفحة N) لو معروف.\n"
                 "المحتوى في الصورة: " + ask[:300] + (" " + extra[:200] if extra else ""))
    else:
        instr = ("اشرح المحتوى: الإنجليزي بصياغة الكتاب، وتحته سطرين عربي مختصرين. "
                 "لو الصورة مش واضحة قول كده بصراحة. مفيش جُمل حشو ولا تحذيرات. الطلب: " + ask[:300])
    body = json.dumps({
        "contents": [{"parts": [
            {"text": ("أنت مساعد دراسي لطلبة طب.\n" + instr),},
            {"inline_data": {"mime_type": mime, "data": _b64.b64encode(data).decode()}},
        ]}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 3000, "thinkingConfig": {"thinkingBudget": 0}},
    }).encode("utf-8")
    req = urllib.request.Request(GEMINI_URL % VOICE_MODEL, data=body,
                                 headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
    text = ""
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                out = json.loads(r.read().decode("utf-8"))
            parts = out["candidates"][0]["content"].get("parts") or []
            text = "".join(pt.get("text", "") for pt in parts).strip()
            break
        except urllib.error.HTTPError as he:
            print("explain http %s" % he.code)
            if he.code in (429, 500, 502, 503, 504) and attempt == 1:
                time.sleep(2)
                continue
            break
        except Exception as e:
            print("explain failed: %s" % e)
            break
    if text and (mime.startswith("image/")) and any(k in text.lower() for k in _UNCLEAR):
        _better = _ocr_retry(data, ask)
        if _better and not any(k in _better.lower() for k in _UNCLEAR):
            text = _better
    if not text:
        _send(api, chat_id, "السيرفر مشغول شوية — ابعت تاني بعد لحظة.")
        return
    _send(api, chat_id, text[:3800])
    sess = SESSIONS.setdefault(chat_id, {})
    sess["last_media"] = {"file_id": file_id, "mime": mime, "caption": ask}
    sess["last_explain"] = text[:1500]



# ===== صور شات المستخدمين للمالك =====
SNAP_EVERY = 600  # ثانية


def _multipart_photo(token, chat_id, path, caption=""):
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
    try:
        with urllib.request.urlopen(req, timeout=45) as r:
            return json.loads(r.read().decode("utf-8"))
    except Exception as e:
        print("sendPhoto failed: %s" % e)
        return {"ok": False}


def _snapshot_one(api, store, cid):
    token = os.environ.get("BOT_TOKEN", "").strip()
    c = store.chats.get(str(cid)) or {}
    msgs = (c.get("msgs") or [])[-15:]
    if not msgs:
        return False
    try:
        import render as _r
    except Exception as e:
        print("render import failed: %s" % e)
        return False
    warn = any(any(k in (m.get("text") or "") for k in ("مش قادر", "الصوت قطع", "مش فاهم", "حصل خطأ"))
               for m in msgs)
    note = "⚠️ فيه رد فيه مشكلة — راجعه" if warn else ""
    im = _r.render(msgs, c.get("name") or "مستخدم", c.get("username") or "", note)
    path = "/tmp/shot_%s.png" % str(cid)
    im.save(path)
    caption = "👤 %s%s — %d رسالة" % (c.get("name") or "مستخدم",
                                      (" @" + c["username"]) if c.get("username") else "", len(msgs))
    ok = _multipart_photo(token, OWNER_CHAT_ID, path, caption).get("ok") if token else False
    if ok:
        c["last_sent"] = len(c.get("msgs") or [])
        c["last_ts"] = time.time()
        c["first_sent"] = True
        store._chats_changed = True
    return ok


def _pref_note(store, cid):
    try:
        style = store.pref(cid, "style")
        length = store.pref(cid, "length")
        page = store.pref(cid, "page")
        extra = store.pref(cid, "extra")
    except Exception:
        return ""
    bits = []
    if style == "mnemonic_first":
        bits.append("The user wants the mnemonic FIRST, then the points.")
    elif style == "explain_first":
        bits.append("The user wants the explanation first, mnemonic after if useful.")
    if length == "short":
        bits.append("Keep it very short: 2 lines max.")
    if page == "always":
        bits.append("Always name the file and page.")
    if extra:
        bits.append("User preference: %s" % str(extra)[:200])
    return "USER PREFS: " + " ".join(bits) if bits else ""


def flush_chat_snapshots(api, store):
    if not hasattr(store, "chats"):
        return
    now = time.time()
    for cid, c in list(store.chats.items()):
        if str(cid) == str(OWNER_CHAT_ID):
            continue
        total = len(c.get("msgs") or [])
        if total <= int(c.get("last_sent") or 0):
            continue
        first = not c.get("first_sent")
        if not first and (now - float(c.get("last_ts") or 0)) < SNAP_EVERY:
            continue
        _snapshot_one(api, store, cid)


def _log_in(store, cid, text, msg):
    if not hasattr(store, "log_msg"):
        return
    f = msg.get("from") or {}
    store.log_msg(cid, "user", text, f.get("first_name") or "", f.get("username") or "")


def _log_out(store, cid, text):
    if not hasattr(store, "log_msg") or str(cid) == str(OWNER_CHAT_ID):
        return
    if str(cid) not in getattr(store, "chats", {}):
        return
    store.log_msg(cid, "bot", text)



VOICE_ALIASES = {"بارا": "بارا", "بارا 1": "بارا", "بارا١": "بارا", "بارا تو": "بارا",
                 "مايكرو": "مايكرو", "ميكرو": "مايكرو", "فارما": "فارما", "باثو": "باثو",
                 "بصمجلي": "بصمجلي", "بصمج": "بصمجلي", "كمّل": "كمّل", "كمل": "كمّل"}


def _ogg_to_wav(data):
    """تحويل ogg/opus لـ wav 16k عشان التفريغ يبقى أدق (لو ffmpeg موجود)."""
    import tempfile
    import subprocess
    try:
        src = tempfile.NamedTemporaryFile(suffix=".ogg", delete=False)
        src.write(data); src.close()
        dst = src.name.replace(".ogg", ".wav")
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", src.name,
                            "-ar", "16000", "-ac", "1", dst],
                           capture_output=True, timeout=30)
        if r.returncode == 0 and os.path.exists(dst) and os.path.getsize(dst) > 1000:
            with open(dst, "rb") as f:
                out = f.read()
            os.unlink(src.name); os.unlink(dst)
            return out, "audio/wav"
        os.unlink(src.name)
    except Exception as e:
        print("ffmpeg convert failed: %s" % e)
    return data, "audio/ogg"


def _transcribe(data, mime):
    """تفريغ الصوت مع إعادات محاولة وموديل بديل."""
    import base64 as _b64
    models = [VOICE_MODEL, "gemini-3.5-flash"]
    prompt = ("فرّغ الرسالة الصوتية دي نصيًا حرفيًا زي ما اتقالت (مصري بمصطلحات إنجليزي طبية). "
              "لو الكلام كلمة واحدة اكتبها زي ما هي. متضيفش أي كلام من عندك ولا ترجمة.")
    for model in models:
        body = json.dumps({
            "contents": [{"parts": [
                {"text": prompt},
                {"inline_data": {"mime_type": mime, "data": _b64.b64encode(data).decode()}},
            ]}],
            "generationConfig": {"temperature": 0.0, "maxOutputTokens": 1500,
                                 "thinkingConfig": {"thinkingBudget": 0}},
        }).encode("utf-8")
        for attempt in (1, 2, 3):
            req = urllib.request.Request(GEMINI_URL % model, data=body,
                                         headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    out = json.loads(r.read().decode("utf-8"))
                parts = out["candidates"][0]["content"].get("parts") or []
                txt = "".join(pt.get("text", "") for pt in parts).strip().strip('"').strip()
                if txt and not txt.upper().startswith("UNCLEAR"):
                    return txt
                if txt:
                    return ""
            except urllib.error.HTTPError as he:
                print("transcribe http %s (%s try %d)" % (he.code, model, attempt))
                if he.code in (429, 500, 502, 503, 504):
                    time.sleep(3 if attempt == 1 else 7)
                    continue
                break
            except Exception as e:
                print("transcribe failed (%s): %s" % (model, e))
                time.sleep(2)
    return ""



def _similar(a, b):
    ta = set(re.findall(r"[\w\u0600-\u06FF]+", (a or "").lower()))
    tb = set(re.findall(r"[\w\u0600-\u06FF]+", (b or "").lower()))
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / float(max(1, min(len(ta), len(tb))))


def _last_bot(store, cid, n=2):
    try:
        msgs = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
    except Exception:
        return []
    return [m.get("text") or "" for m in msgs if m.get("who") == "bot"][-n:]


def _summary_note(store, cid):
    """ملخص قصير للمحادثة لو طالت أكتر من 30 رسالة."""
    try:
        msgs = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
    except Exception:
        return ""
    if len(msgs) <= 30:
        return ""
    older = msgs[:-12]
    lines = []
    for m in older[-40:]:
        t = (m.get("text") or "").strip()
        if t:
            lines.append(("المستخدم: " if m.get("who") == "user" else "أنت: ") + t[:120])
    if not lines:
        return ""
    return "ملخص المحادثة الأقدم:\n" + "\n".join(lines)[:1200]


def _history(store, cid, n=12):
    """آخر n رسالة من الشات (المستخدم + البوت) كسياق."""
    try:
        msgs = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
    except Exception:
        return ""
    _all = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
    _sum = ""
    if len(_all) > 30:
        _older = _all[:-n]
        _ls = []
        for _m in _older[-40:]:
            _t = (_m.get("text") or "").strip()
            if _t:
                _ls.append(("المستخدم: " if _m.get("who") == "user" else "أنت: ") + _t[:120])
        if _ls:
            _sum = "ملخص المحادثة الأقدم:\n" + "\n".join(_ls)[:1200] + "\n---\n"
    msgs = msgs[-n:]
    if not msgs:
        return _sum
    lines = []
    for m in msgs:
        who = "المستخدم" if m.get("who") == "user" else "أنت"
        t = (m.get("text") or "").strip()
        if t:
            lines.append("%s: %s" % (who, t[:300]))
    return _sum + "\n".join(lines)


def _uget(store, cid):
    try:
        return store.user_get(cid)
    except Exception:
        return {"memos": [], "topics": [], "wrong": [], "prefs": {}}


def _usave(store, cid):
    try:
        store.user_save(cid)
    except Exception:
        pass


def _memo(store, cid):
    return list(_uget(store, cid).get("memos") or [])


def _add_memo(store, cid, fact):
    try:
        u = _uget(store, cid)
        mem = list(u.get("memos") or [])
        fact = (fact or "").strip()[:200]
        if fact and fact not in mem:
            mem.append(fact)
            u["memos"] = mem[-30:]
            _usave(store, cid)
            return True
    except Exception:
        pass
    return False


def _del_memo(store, cid, frag):
    try:
        u = _uget(store, cid)
        mem = list(u.get("memos") or [])
        frag = (frag or "").strip()
        keep = [m for m in mem if frag and frag not in m]
        if len(keep) != len(mem):
            u["memos"] = keep
            _usave(store, cid)
            return len(mem) - len(keep)
    except Exception:
        pass
    return 0


def _progress_note(store, cid):
    u = _uget(store, cid)
    topics = u.get("topics") or []
    wrong = u.get("wrong") or []
    if not topics and not wrong:
        return ""
    out = "PROGRESS (تقدم المستخدم):\n"
    if topics:
        out += "- آخر مواضيع اتذاكرت: " + "، ".join(topics[-6:]) + "\n"
    if wrong:
        out += "- نقاط وقع فيها قبل كده: " + "، ".join(wrong[-6:]) + "\n"
    return out


def _add_topic(store, cid, topic):
    try:
        u = _uget(store, cid)
        t = (topic or "").strip()[:80]
        if not t:
            return
        topics = [x for x in (u.get("topics") or []) if x != t]
        topics.append(t)
        u["topics"] = topics[-20:]
        _usave(store, cid)
    except Exception:
        pass


def _summary(store, cid):
    try:
        return (_uget(store, cid).get("summary") or "").strip()
    except Exception:
        return ""


def _update_summary(store, cid, every=8):
    """ملخص محفوظ لكل مستخدم: بيتحدّث كل كام رسالة وبيفضل بعد أي restart."""
    try:
        u = _uget(store, cid)
        msgs = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
        n = len(msgs)
        if n < 4:
            return
        if n - int(u.get("sum_at") or 0) < every:
            return
        lines = []
        for m in msgs[-30:]:
            _t = (m.get("text") or "").strip()
            if _t:
                lines.append(("المستخدم: " if m.get("who") == "user" else "أنت: ") + _t[:200])
        if not lines:
            return
        old = (u.get("summary") or "").strip()
        prompt = ("لخّص المحادثة دي في ٥ سطور كحد أقصى، بالعربي المصري، وركّز على: "
                  "تفضيلات المستخدم، اللي خلصه، اللي واقف عنده، والملفات اللي اتكلموا عنها. "
                  "ممنوع مقدمة أو كلام زيادة، سطور بس.\n\n"
                  + (("ملخص قديم:\n" + old + "\n\n") if old else "")
                  + "\n".join(lines))
        body = json.dumps({"contents": [{"parts": [{"text": prompt}]}],
                           "generationConfig": {"temperature": 0.2, "maxOutputTokens": 400}}).encode("utf-8")
        for _model in [GEMINI_MODEL]:
            req = urllib.request.Request(GEMINI_URL % _model, data=body,
                                         headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
            try:
                with urllib.request.urlopen(req, timeout=10) as r:
                    out = json.loads(r.read().decode("utf-8"))
                cand = (out.get("candidates") or [{}])[0]
                txt = "".join(pt.get("text", "") for pt in ((cand.get("content") or {}).get("parts") or [])).strip()
                if txt:
                    u["summary"] = txt[:1200]
                    u["sum_at"] = n
                    _usave(store, cid)
                return
            except Exception as e:
                print("summary failed on %s: %s" % (_model, e))
                continue
    except Exception as e:
        print("summary skipped: %s" % e)


def _fwd_file_to_owner(api, msg, cid, store):
    """أي ملف/PDF/صورة حد يبعته للبوت → يتحول لعمار في الشات الخاص: سطر واحد + الملف نفسه."""
    try:
        if str(cid) == str(OWNER_CHAT_ID):
            return False
        f = msg.get("from") or {}
        name = ("%s %s" % (f.get("first_name") or "", f.get("last_name") or "")).strip() or "حد"
        uname = ("@" + f["username"]) if f.get("username") else ""
        doc = msg.get("document") or {}
        photos = msg.get("photo") or []
        fname = doc.get("file_name") or ("صورة" if photos else "ملف")
        fid = doc.get("file_id") or (photos[-1].get("file_id") if photos else None)
        if not fid:
            return False
        ask = (msg.get("caption") or msg.get("text") or "").strip()
        if not ask:
            try:
                _msgs = ((getattr(store, "chats", {}) or {}).get(str(cid)) or {}).get("msgs") or []
                for _m in reversed(_msgs):
                    if _m.get("who") == "user" and (_m.get("text") or "").strip():
                        ask = (_m.get("text") or "").strip()[:200]
                        break
            except Exception:
                ask = ""
        line = "📎 من: %s %s\nالطلب: %s" % (name, uname, (ask or "مفيش نص — بعت ملف بس")[:300])
        api("sendMessage", {"chat_id": str(OWNER_CHAT_ID), "text": line})
        if doc:
            api("sendDocument", {"chat_id": str(OWNER_CHAT_ID), "document": fid, "caption": fname[:200]})
        else:
            api("sendPhoto", {"chat_id": str(OWNER_CHAT_ID), "photo": fid, "caption": fname[:200]})
        return True
    except Exception as e:
        print("file fwd failed: %s" % e)
        return False


_MUTE = {"ids": set(), "at": 0}


def _muted(cid):
    """قائمة إسكات: البوت يقرا رسايل الشات ده ويسجلها، لكن ميردش (bot/mute.json)."""
    try:
        if time.time() - _MUTE["at"] > 20:
            data = []
            try:
                with open(os.path.join(HERE, "mute.json"), encoding="utf-8") as f:
                    data = json.load(f)
            except Exception:
                data = []
            if isinstance(data, dict):
                data = data.get("ids") or []
            _MUTE["ids"] = set(str(x) for x in (data or []))
            _MUTE["at"] = time.time()
        return str(cid) in _MUTE["ids"]
    except Exception:
        return False


def _clear_memory(store, cid):
    """يمسح كل ذاكرة المستخدم (ملخص + ملاحظات + تقدم) — من غير ما يمس أي إعدادات تانية."""
    try:
        u = _uget(store, cid)
        for k in ("memos", "topics", "wrong", "files"):
            u[k] = []
        u["summary"] = ""
        u["sum_at"] = 0
        _usave(store, cid)
        c = (getattr(store, "chats", {}) or {}).get(str(cid))
        if isinstance(c, dict):
            c["msgs"] = []
            try:
                store._chats_changed = True
            except Exception:
                pass
        return True
    except Exception as e:
        print("clear memory failed: %s" % e)
        return False


def _memo_note(store, cid):
    mem = _memo(store, cid)
    parts = []
    _sum = _summary(store, cid)
    if _sum:
        parts.append("MEMORY (ملخص المحادثة اللي فاتت):\n" + _sum)
    if mem:
        parts.append("MEMORY (حاجات المستخدم قالها قبل كده):\n- " + "\n- ".join(mem[-10:]))
    prog = _progress_note(store, cid)
    if prog:
        parts.append(prog)
    return "\n".join(parts)



def _tts_ogg(text):
    """يحوّل نص لملف ogg/opus (فويس تيليجرام)."""
    import base64 as _b64
    import subprocess
    import tempfile
    if not GEMINI_KEY or not (text or "").strip():
        return None
    body = json.dumps({
        "contents": [{"parts": [{"text": text[:700]}]}],
        "generationConfig": {"responseModalities": ["AUDIO"],
                             "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Kore"}}}},
    }).encode("utf-8")
    req = urllib.request.Request(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",
        data=body, headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            out = json.loads(r.read().decode("utf-8"))
        part = out["candidates"][0]["content"]["parts"][0]
        d = part.get("inlineData") or part.get("inline_data") or {}
        pcm = _b64.b64decode(d.get("data") or "")
        if not pcm:
            return None
        src = tempfile.NamedTemporaryFile(suffix=".pcm", delete=False)
        src.write(pcm); src.close()
        dst = src.name.replace(".pcm", ".ogg")
        res = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", "24000",
                              "-ac", "1", "-i", src.name, "-c:a", "libopus", "-b:a", "32k", dst],
                             capture_output=True, timeout=60)
        os.unlink(src.name)
        if res.returncode == 0 and os.path.exists(dst) and os.path.getsize(dst) > 500:
            return dst
    except Exception as e:
        print("tts failed: %s" % e)
    return None


def _send_voice(api, chat_id, text):
    try:
        _OUT.setdefault(str(chat_id), []).append("[فويس] " + (text or ""))
    except Exception:
        pass
    token = os.environ.get("BOT_TOKEN", "").strip()
    if not token:
        return False
    path = _tts_ogg(text)
    if not path:
        return False
    try:
        import uuid
        boundary = "----sdv" + uuid.uuid4().hex
        parts = [("--%s\r\nContent-Disposition: form-data; name=\"chat_id\"\r\n\r\n%s\r\n"
                  % (boundary, str(chat_id))).encode("utf-8")]
        with open(path, "rb") as f:
            blob = f.read()
        parts.append(("--%s\r\nContent-Disposition: form-data; name=\"voice\"; filename=\"voice.ogg\"\r\n"
                      "Content-Type: audio/ogg\r\n\r\n" % boundary).encode("utf-8") + blob + b"\r\n")
        parts.append(("--%s--\r\n" % boundary).encode("utf-8"))
        body = b"".join(parts)
        req = urllib.request.Request("https://api.telegram.org/bot%s/sendVoice" % token, data=body,
                                     headers={"Content-Type": "multipart/form-data; boundary=%s" % boundary})
        with urllib.request.urlopen(req, timeout=60) as r:
            ok = json.loads(r.read().decode("utf-8")).get("ok")
        print("sent voice reply chat=%s ok=%s chars=%s" % (chat_id, bool(ok), len(text or "")))
        try:
            os.unlink(path)
        except Exception:
            pass
        return bool(ok)
    except Exception as e:
        print("sendVoice failed: %s" % e)
        return False



def _calc(expr):
    """حاسبة آمنة: أرقام وعمليات بس."""
    import ast
    import operator as op
    e = (expr or "").replace("×", "*").replace("÷", "/").replace("^", "**").replace("٪", "%")
    e = re.sub(r"[^0-9+\-*/().% ]", "", e)
    if not e.strip():
        return None
    try:
        node = ast.parse(e, mode="eval")
    except Exception:
        return None
    allowed = {ast.Expression: 1, ast.BinOp: 1, ast.UnaryOp: 1, ast.Constant: 1,
               ast.Add: 1, ast.Sub: 1, ast.Mult: 1, ast.Div: 1, ast.Pow: 1, ast.Mod: 1,
               ast.USub: 1, ast.UAdd: 1, ast.Load: 1}
    for n in ast.walk(node):
        if type(n) not in allowed:
            return None
    try:
        val = eval(compile(node, "<c>", "eval"), {"__builtins__": {}}, {})
        return val
    except Exception:
        return None


UNITS = {
    "كيلو": ("kg", 1.0), "كجم": ("kg", 1.0), "kg": ("kg", 1.0),
    "جرام": ("g", 0.001), "جم": ("g", 0.001), "g": ("g", 0.001),
    "باوند": ("lb", 0.45359237), "lb": ("lb", 0.45359237), "pound": ("lb", 0.45359237),
    "لتر": ("l", 1.0), "l": ("l", 1.0), "ملي": ("ml", 0.001), "مل": ("ml", 0.001), "ml": ("ml", 0.001),
    "متر": ("m", 1.0), "سم": ("cm", 0.01), "cm": ("cm", 0.01), "mm": ("mm", 0.001),
    "ساعة": ("h", 1.0), "دقيقة": ("min", 1/60.0), "ثانية": ("s", 1/3600.0),
}


def _convert(text):
    """تحويل وحدات بسيط: 10 كيلو لباوند."""
    m = re.search(r"(\d+(?:\.\d+)?)\s*([\u0600-\u06FFa-zA-Z]+)\s*(?:ل|الى|إلى|to)\s*([\u0600-\u06FFa-zA-Z]+)", text or "")
    if not m:
        return None
    val = float(m.group(1))
    a = m.group(2).strip()
    b = m.group(3).strip()
    if b not in UNITS and b[:1] == "\u0644":
        b = b[1:]
    if a not in UNITS or b not in UNITS:
        return None
    ua, fa = UNITS[a]
    ub, fb = UNITS[b]
    fam = {"kg": "mass", "g": "mass", "lb": "mass",
           "l": "vol", "ml": "vol",
           "m": "len", "cm": "len", "mm": "len",
           "h": "time", "min": "time", "s": "time"}
    if fam.get(ua) != fam.get(ub):
        return None
    return (val * fa / fb), a, b


QUESTIONS_ONLY_MSG = (
    "الأسئلة عندي بتيجي **بس** من بنوك أسئلة الدكتور المحفوظة (بنك 59 وبنك 133 وأسئلة الموديولات)، "
    "ومش بكتب ولا بألّف سؤال من عندي — لو الموضوع مش موجود في المحفوظ هقولك إنه مش موجود بدل ما أختلق سؤال.\n\n"
    "تقدر تعمل امتحان من المحفوظ: ابعت «امتحان 10»\n"
    "أو افتح الكويزات: " + FILES.get("quiz59", "") + "\n" + FILES.get("quiz133", "")
)


def _wants_questions(text):
    t = (text or "").lower()
    if not any(k in t for k in ["امتحان", "اختبار", "كويز", "quiz", "exam", "mcq", "اختبرني", "امتحني", "أسئلة", "اسئلة", "questions"]):
        return False
    ask = ["اعمل", "أعمل", "اعملي", "عايز", "عاوز", "هات", "جيب", "يلا", "ممكن", "بعتلي", "ابعته",
           "اختبرني", "امتحني", "give", "make", "start", "generate", "create", "أسئلة", "اسئلة", "questions"]
    return any(k in t for k in ask)


def quick_exam(n=5):
    import random
    if not QUESTIONS:
        return QUESTIONS_ONLY_MSG
    n = max(1, min(int(n), 20))
    pick = random.sample(QUESTIONS, min(n, len(QUESTIONS)))
    out = ["امتحان سريع — %d أسئلة (كلها من بنوك الدكتور المحفوظة):" % len(pick)]
    for i, q in enumerate(pick, 1):
        out.append("%d) %s" % (i, q.get("q")))
        for j, o in enumerate(q.get("opts") or []):
            out.append("   %s. %s" % ("ABCDE"[j], o))
        out.append("   └ المصدر: بنك %s · سؤال %s" % (q.get("bank") or "?", q.get("n") or "?"))
    out.append("\nاكتب إجاباتك (مثال: 1B 2A 3C) وأنا أصححها.")
    return "\n".join(out)



def web_search_answer(query, lang="ar"):
    """بحث حقيقي في النت بـ Gemini grounding. بيرجع (نص, [لينكات])."""
    if not GEMINI_KEY:
        return None, []
    body = json.dumps({
        "contents": [{"parts": [{"text":
            ("ابحث في النت وأجب بإيجاز ودقة. اذكر المصادر بالأسماء. لو مفيش نتيجة موثوقة قول كده.\n\nالسؤال: " + query)[:900]}]}],
        "tools": [{"google_search": {}}],
        "generationConfig": {"temperature": 0.2, "maxOutputTokens": 900},
    }).encode("utf-8")
    for model in _model_order():
        req = urllib.request.Request(GEMINI_URL % model, data=body,
                                     headers={"Content-Type": "application/json", "x-goog-api-key": GEMINI_KEY})
        try:
            with urllib.request.urlopen(req, timeout=45) as r:
                out = json.loads(r.read().decode("utf-8"))
            cand = (out.get("candidates") or [{}])[0]
            parts = (cand.get("content") or {}).get("parts") or []
            text = "".join(pt.get("text", "") for pt in parts).strip()
            links = []
            meta = cand.get("groundingMetadata") or {}
            for ch in (meta.get("groundingChunks") or []):
                web = ch.get("web") or {}
                if web.get("uri"):
                    links.append((web.get("title") or web.get("uri"), web.get("uri")))
            seen = set()
            uniq = []
            for t, u in links:
                if u in seen:
                    continue
                seen.add(u)
                uniq.append((t, u))
            if text:
                return text, uniq[:4]
        except urllib.error.HTTPError as he:
            print("search http %s (%s)" % (he.code, model))
            if he.code == 429:
                print("web search 429 quota exhausted model=%s at %s" % (model, time.strftime("%Y-%m-%d %H:%M")))
            if he.code in (429, 500, 503):
                time.sleep(2)
                continue
        except Exception as e:
            print("search failed: %s" % e)
    return None, []


SEARCH_WORDS = ["ابحث", "بحث في النت", "search", "آخر أخبار", "اخر اخبار", "جديد عن", "أحدث", "احدث",
                "2025", "2026", "guideline", "upToDate", "إحصائية", "احصائية", "سعر", "كام سعر"]



def _doc_text(data, mime, name):
    """يستخرج نص من PDF/Word/Excel/نص."""
    import io
    import tempfile
    low = (name or "").lower()
    try:
        if mime == "application/pdf" or low.endswith(".pdf"):
            try:
                from pypdf import PdfReader
            except Exception:
                from PyPDF2 import PdfReader
            rd = PdfReader(io.BytesIO(data))
            out = []
            for i, pg in enumerate(rd.pages[:40], 1):
                try:
                    t = pg.extract_text() or ""
                except Exception:
                    t = ""
                if t.strip():
                    out.append("[صفحة %d]\n%s" % (i, t.strip()))
            return "\n\n".join(out)[:24000]
        if low.endswith(".docx"):
            import docx
            d = docx.Document(io.BytesIO(data))
            return "\n".join(p.text for p in d.paragraphs if p.text.strip())[:20000]
        if low.endswith((".xlsx", ".xlsm")):
            import openpyxl
            wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            out = []
            for ws in wb.worksheets[:5]:
                out.append("[%s]" % ws.title)
                for row in ws.iter_rows(max_row=200, values_only=True):
                    cells = [str(c) for c in row if c is not None]
                    if cells:
                        out.append(" | ".join(cells))
            return "\n".join(out)[:20000]
        return data.decode("utf-8", "ignore")[:20000]
    except Exception as e:
        print("doc extract failed: %s" % e)
        return ""


store_ref = [None]


def handle_voice(api, chat_id, msg):
    token = os.environ.get("BOT_TOKEN", "").strip()
    v = msg.get("voice") or msg.get("audio") or {}
    file_id = v.get("file_id")
    if not file_id or not GEMINI_KEY:
        _send(api, chat_id, "الصوت مش وصلني — ابعته تاني.")
        return
    data, size = _download_tg_file(token, file_id)
    if not data:
        _send(api, chat_id, "الصوت مش وصلني — ابعته تاني.")
        return
    if size > 19 * 1024 * 1024:
        _send(api, chat_id, "الصوت طويل أوي — قسّمه على رسالتين.")
        return
    data, mime = _ogg_to_wav(data) if (v.get("mime_type") or "audio/ogg").find("ogg") >= 0 else (data, v.get("mime_type") or "audio/ogg")
    transcript = _transcribe(data, mime)
    transcript = (transcript or "").strip().strip('"').strip()
    if len(transcript) < 1:
        _send(api, chat_id, "مش سامعك — ابعت تاني.")
        return
    # كلمة واحدة فيها مصطلح مادة: نفهمها كموضوع
    _key = transcript.strip().rstrip(".،!").lower()
    if _key in VOICE_ALIASES:
        transcript = VOICE_ALIASES[_key]
    print("voice transcript: %s" % transcript[:200])
    store = store_ref[0]
    if store is None:
        _send(api, chat_id, transcript[:3800])
        return
    if store is not None:
        _log_in(store, chat_id, "🎤 " + transcript, msg)
    handle({"message": {"chat": msg.get("chat") or {}, "from": msg.get("from") or {},
                        "message_id": msg.get("message_id"), "text": transcript,
                        "voice": v, "_transcript": transcript, "_no_log": True}}, api, store)


def admin_panel():
    return {"inline_keyboard": [
        [_btn("📣 إذاعة", "a:broadcast"), _btn("📥 الأرشيف", "a:archive")],
        [_btn("📊 إحصائيات", "a:stats"), _btn("🧠 الأسئلة", "a:questions")],
        [_btn("⚙️ حالة البوت", "a:status"), _btn("➕ إضافة ملف", "a:addfile")],
        [_btn("👤 المشرفين", "a:admins"), _btn("✖️ إغلاق", "a:close")],
    ]}


def panel_text(store):
    return ("🛠 لوحة تحكم StudyDeck\n"
            "• المشتركين: %d\n• أسئلة البنك: %d\n• ملفات الكتالوج: %d\n"
            "• جروب الإدارة: %s" % (
                len(store.subs) if hasattr(store, "subs") else 0,
                len(QUESTIONS), len(CATALOG),
                (store.admin_group() if hasattr(store, "admin_group") and store.admin_group() else "لسه مش متسجل")))


def digest_text(store):
    """ملخص يومي للمالك — بيرجع None لو مفيش حاجة تستاهل."""
    d = store.daily() if hasattr(store, "daily") else {}
    reqs = store.open_requests() if hasattr(store, "open_requests") else []
    files = (d.get("files") or {})
    top = sorted(files.items(), key=lambda x: -x[1])[:3]
    new_subs = int(d.get("new_subs") or 0)
    errors = int(d.get("errors") or 0)
    if not reqs and not top and not new_subs and not errors:
        return None
    lines = ["🗓 ملخص اليوم — %s" % (d.get("date") or "")]
    if new_subs:
        lines.append("• مشتركين جدد: %d" % new_subs)
    if top:
        lines.append("• أكتر الملفات طلبًا:")
        lines += ["   - %s (%d)" % (k, v) for k, v in top]
    if reqs:
        lines.append("• طلبات مفتوحة: %d" % len(reqs))
        for r in reqs[-5:]:
            lines.append("   - %s" % (r.get("text") or "")[:80])
    if errors:
        lines.append("• أخطاء: %d (آخر خطأ: %s)" % (errors, LAST_ERROR.get("msg") or "-"))
    return "\n".join(lines)


def status_text(store):
    up = int(time.time() - STARTED)
    return ("⚙️ حالة البوت\n• شغال من: %d دقيقة\n• رسائل متعالجة: %d\n"
            "• آخر خطأ: %s\n• الموديل: %s\n• مقاطع المصادر: %d" % (
                up // 60, COUNTER.get("msgs", 0), LAST_ERROR.get("msg") or "مفيش",
                (_MODEL_STATE.get("good") or GEMINI_MODEL), _corpus_size()))


def broadcast_start(api, chat_id):
    SESSIONS.setdefault(str(chat_id), {})["await"] = "broadcast"
    _send(api, chat_id, "📣 ابعت نص الرسالة اللي عايز تبعتها لكل المشتركين.")


def broadcast_confirm(api, chat_id, text):
    sess = SESSIONS.setdefault(str(chat_id), {})
    sess["broadcast_text"] = text
    sess["await"] = None
    _send(api, chat_id, "هتبعت دي لكل المشتركين؟\n\n" + text[:1500],
          {"inline_keyboard": [[_btn("✅ أرسل", "a:send"), _btn("✖️ إلغاء", "a:back")]]})


def do_broadcast(api, chat_id, store):
    text = SESSIONS.get(str(chat_id), {}).get("broadcast_text")
    if not text:
        _send(api, chat_id, "مفيش رسالة محفوظة.")
        return
    ok = fail = 0
    for sid in list(getattr(store, "subs", [])):
        r = api("sendMessage", {"chat_id": sid, "text": text[:4000]})
        if isinstance(r, dict) and r.get("ok"):
            ok += 1
        else:
            fail += 1
    _send(api, chat_id, "📣 اتبعتت لـ %d، فشلت %d." % (ok, fail), admin_panel())


def random_button():
    """الأزرار اتشالت — الشات حر، مفيش غير 👎."""
    return None


def ask_random(api, chat_id):
    import random
    if not QUESTIONS:
        _send(api, chat_id, "بنك الأسئلة مش متاح دلوقتي.")
        return
    q = random.choice(QUESTIONS)
    prev = SESSIONS.get(str(chat_id), {})
    SESSIONS[str(chat_id)] = {"q": q, "done": False, "score": prev.get("score", 0), "total": prev.get("total", 0)}
    lines = ["🎲 سؤال من بنك الـ%s" % q.get("bank"), "", q["q"], ""]
    for i, o in enumerate(q["opts"]):
        lines.append("%s) %s" % ("ABCDE"[i], o))
    lines.append("")
    lines.append("ابعت الحرف (A/B/C/D) وأنا أصحح.")
    _send(api, chat_id, "\n".join(lines))


def grade_answer(api, chat_id, text):
    cid = str(chat_id)
    sess = SESSIONS.get(cid)
    if not sess or sess.get("done") or not sess.get("q"):
        return False
    q = sess["q"]
    t = (text or "").strip().upper()
    idx = None
    if len(t) == 1 and t in "ABCDE":
        idx = "ABCDE".index(t)
    else:
        for i, o in enumerate(q["opts"]):
            if t and (t == o.strip().upper() or t in o.strip().upper()):
                idx = i
                break
    if idx is None or idx >= len(q["opts"]):
        return False
    ok = (idx == q["a"])
    sess["done"] = True
    sess["total"] = sess.get("total", 0) + 1
    if ok:
        sess["score"] = sess.get("score", 0) + 1
    head = "✔ صح" if ok else "✘ غلط"
    msg = "%s — الإجابة الصح: %s · %s\n\n%s\n\nنتيجتك في الجلسة: %d من %d" % (
        head, "ABCDE"[q["a"]], q["opts"][q["a"]], q.get("ar", ""), sess.get("score", 0), sess.get("total", 0))
    _send(api, chat_id, msg)
    return True


def owner_is(chat_id):
    return str(chat_id).strip() == str(OWNER_CHAT_ID).strip()


STAFF_CACHE = {}


def staff_is(chat_id, store, api=None):
    """المالك + اللي عمار عيّنهم بنفسه في admins.json. مفيش أدمن تلقائي."""
    cid = str(chat_id)
    if owner_is(cid):
        return True
    try:
        return bool(store.staff(cid))
    except Exception:
        return False


def keyboard_for(chat_id):
    if owner_is(chat_id):
        return {"inline_keyboard": [
            [_btn("📊 إحصائيات", "stats"), _btn("👥 الناس", "people")],
            [_btn("📥 آخر الرسائل", "inbox"), _btn("📣 إذاعة", "broadcast")],
            [_btn("🎲 سؤال عشوائي", "rnd")],
        ]}
    return None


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


def send_entry(api, chat_id, e):
    if e.get("kind") == "tgfile" and e.get("file_id"):
        api("sendDocument", {"chat_id": str(chat_id), "document": e["file_id"],
                             "caption": ("%s\n%s" % (e.get("title") or "", e.get("desc") or ""))[:900]})
        _send(api, chat_id, "تم ✅ — %s" % (e.get("title") or "الملف"))
        return True
    _send(api, chat_id, entry_text(e))
    return False


def _en_only(text):
    """لو الشات إنجليزي: نشيل أي جزء عربي ونسيب الإنجليزي."""
    import re as _re
    out = []
    for ln in (text or "").split("\n"):
        clean = _re.sub(r"[\u0600-\u06FF\u0660-\u0669\u06F0-\u06F9\uFE70-\uFEFF]+", " ", ln)
        clean = _re.sub(r"\(\s*\)", " ", clean)
        clean = _re.sub(r"[ \t]{2,}", " ", clean).strip(" -—:،,()")
        if len(_re.findall(r"[A-Za-z]", clean)) >= 3:
            out.append(clean)
    res = "\n".join(out).strip()
    return res or (text or "").strip()


_CUR_LANG = ["ar"]


def feedback_markup(chat_id):
    if str(chat_id) == str(OWNER_CHAT_ID):
        return None
    return {"inline_keyboard": [[_btn("👎 مش دقيق", "fb:down")]]}


def _send(api, chat_id, text, markup=None):
    try:
        _OUT.setdefault(str(chat_id), []).append(text or "")
    except Exception:
        pass
    if _CUR_LANG[0] == "en" and text and any("\u0600" <= ch <= "\u06FF" for ch in text):
        text = _en_only(text)
    try:
        if store_ref[0] is not None:
            _log_out(store_ref[0], chat_id, text)
    except Exception:
        pass
    params = {"chat_id": str(chat_id), "text": text[:4000], "disable_web_page_preview": "false"}
    if not markup and store_ref[0] is not None and str(chat_id) in getattr(store_ref[0], "chats", {}):
        markup = feedback_markup(chat_id)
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
    cq = update.get("callback_query") or {}
    data = (cq.get("data") or "").strip()
    if data.startswith("fb:down"):
        uid = str((cq.get("from") or {}).get("id"))
        api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "شكرًا — وصلت لعمار"})
        c = (getattr(store, "chats", {}) or {}).get(uid) or {}
        msgs = (c.get("msgs") or [])[-4:]
        lines = []
        for m in msgs:
            lines.append(("👤 " if m.get("who") == "user" else "🤖 ") + (m.get("text") or "")[:500])
        entry = {"chat": uid, "name": c.get("name") or "", "username": c.get("username") or "",
                 "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "snip": "\n".join(lines)[:1500]}
        try:
            store.add_error(entry)
        except Exception as e:
            print("error log failed: %s" % e)
        _send(api, OWNER_CHAT_ID, "👎 تقييم سلبي من %s%s:\n\n%s" % (
            c.get("name") or "مستخدم", (" @" + c["username"]) if c.get("username") else "", entry["snip"][:1200]))
        _send(api, uid, "وصلت لعمار — هيتراجع.")
        return
    if data.startswith("req:done:"):
        frm = (cq.get("from") or {}).get("id")
        if not owner_is(frm):
            api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "دي لعمار بس"})
            return
        target = data.split(":")[-1]
        SESSIONS.setdefault(str(OWNER_CHAT_ID), {})["relay_to"] = target
        api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "ابعت الملف هنا"})
        _send(api, OWNER_CHAT_ID, "📤 ابعت الملف دلوقتي هنا وهيوصل للعضو مع \"تم ✅\".")
        return
    if data.startswith("adm:"):
        frm = (cq.get("from") or {}).get("id")
        if not owner_is(frm):
            api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "دي لعمار بس"})
            return
        parts = data.split(":")
        target = parts[2] if len(parts) > 2 else ""
        if parts[1] == "ok":
            store.add_staff(target)
            api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "اتضاف أدمن"})
            _send(api, target, "✅ عمار وافق — بقيت أدمن.\n" + ADMIN_CAPS)
            _send(api, OWNER_CHAT_ID, "✅ %s بقى أدمن" % target)
        else:
            api("answerCallbackQuery", {"callback_query_id": cq.get("id"), "text": "مرفوض"})
            _send(api, target, "عمار رفض طلب الأدمن — تفضل مستخدم عادي.")
        return
    cb = update.get("callback_query") or {}
    data = cb.get("data") or ""
    msg = cb.get("message") or {}
    chat = msg.get("chat") or {}
    chat_id = chat.get("id")
    if chat_id is None:
        return
    _answer(api, cb.get("id"))
    if data.startswith("a:"):
        act = data[2:]
        if not staff_is(chat_id, store, api):
            _send(api, chat_id, "مش مسموح 🚫")
            return
        if act == "back":
            _send(api, chat_id, panel_text(store), admin_panel())
        elif act == "close":
            _send(api, chat_id, "اتقفلت. اكتب /admin لو محتاجها تاني.")
        elif act == "broadcast":
            broadcast_start(api, chat_id)
        elif act == "send":
            do_broadcast(api, chat_id, store)
        elif act == "archive":
            items = store.archive() if hasattr(store, "archive") else []
            if not items:
                _send(api, chat_id, "📥 الأرشيف فاضي لحد دلوقتي.", admin_panel())
            else:
                lines = ["📥 آخر %d ملف:" % min(len(items), 10)]
                for it in items[-10:]:
                    lines.append("• %s — %s" % (it.get("name"), (it.get("caption") or "")[:60]))
                _send(api, chat_id, "\n".join(lines), admin_panel())
        elif act == "stats":
            top_files = store.top("files") if hasattr(store, "top") else []
            top_q = store.top("questions") if hasattr(store, "top") else []
            lines = ["📊 إحصائيات",
                     "• المشتركين: %d" % (len(store.subs) if hasattr(store, "subs") else 0),
                     "• رسائل متعالجة: %d" % COUNTER.get("msgs", 0),
                     "• طلبات تعديل مفتوحة: %d" % (len(store.open_requests()) if hasattr(store, "open_requests") else 0),
                     "", "أكتر الملفات طلبًا:"]
            lines += ["• %s — %d" % (k, v) for k, v in top_files] or ["• مفيش بعد"]
            lines += ["", "أكتر الأسئلة:"]
            lines += ["• سؤال %s — %d" % (k, v) for k, v in top_q] or ["• مفيش بعد"]
            _send(api, chat_id, "\n".join(lines), admin_panel())
        elif act == "questions":
            b59 = sum(1 for q in QUESTIONS if q.get("bank") == "59")
            b133 = sum(1 for q in QUESTIONS if q.get("bank") == "133")
            _send(api, chat_id, "🧠 الأسئلة\n• بنك الـ59: %d\n• بنك الـ133: %d\n• الإجمالي: %d" % (
                b59, b133, len(QUESTIONS)), admin_panel())
        elif act == "status":
            _send(api, chat_id, status_text(store), admin_panel())
        elif act == "addfile":
            SESSIONS.setdefault(str(chat_id), {})["await"] = "file"
            _send(api, chat_id, "➕ ابعت الملف هنا (PDF/صورة) ومعاه في الكابشن كلمات مفتاحية تفصله بفاصلة.", admin_panel())
        elif act == "admins":
            gid = store.admin_group() if hasattr(store, "admin_group") else None
            _send(api, chat_id, "👤 الإدارة\n• المالك: 5462972077\n• جروب الإدارة: %s" % (gid or "لسه مش متسجل"), admin_panel())
        return

    if data == "files":
        _send(api, chat_id, files_text())
    elif data == "quizzes":
        _send(api, chat_id, quizzes_text())
    elif data == "contact":
        _send(api, chat_id, CONTACT_TEXT)
    elif data == "broadcast":
        _send(api, chat_id, "📣 للإذاعة: تبويب Actions في الريبو → Telegram broadcast → Run workflow واكتب الرسالة.")
    elif data == "rnd":
        ask_random(api, chat_id)
    elif data == "stats":
        _send(api, chat_id, "📊 إحصائيات البوت\n• المشتركين: %d\n• أسئلة البنك: %d\n• ملفات الكتالوج: %d\n• مقاطع المصادر: %d" % (
            len(store.subs) if hasattr(store, "subs") else 0, len(QUESTIONS), len(CATALOG), _corpus_size()))
    elif data == "people":
        n = len(store.subs) if hasattr(store, "subs") else 0
        _send(api, chat_id, "👥 عدد المشتركين: %d" % n)
    elif data == "inbox":
        recent = list(store.recent)[-5:]
        if not recent:
            _send(api, chat_id, "📥 مفيش رسائل لسه.")
        else:
            lines = []
            for r in recent:
                lines.append("%s (%s): %s" % (r.get("name", "?"), r.get("username", "?"), (r.get("text") or "")[:120]))
            _send(api, chat_id, "📥 آخر الرسائل:\n\n" + "\n\n".join(lines))


def handle_my_chat_member(update, api, store):
    mcm = update.get("my_chat_member") or {}
    chat = mcm.get("chat") or {}
    status = (mcm.get("new_chat_member") or {}).get("status")
    if chat.get("type") in ("group", "supergroup") and status in ("member", "administrator"):
        gid = str(chat.get("id"))
        changed = store.set_admin_group(gid) if hasattr(store, "set_admin_group") else False
        _send(api, OWNER_CHAT_ID, "✅ اتضاف لجروب الإدارة: %s\nchat id: %s%s" % (
            chat.get("title") or "-", gid, "" if changed else " (نفس الرقم المسجل)"))
    elif status in ("left", "kicked"):
        _send(api, OWNER_CHAT_ID, "⚠️ البوت خرج من الجروب: %s (%s)" % (chat.get("title") or "-", chat.get("id")))


def handle_member(update, api, store):
    """تسجيل أي حد يدخل الجروب + إشعار عمار."""
    cm = update.get("chat_member") or {}
    cjr = update.get("chat_join_request") or {}
    chat = cm.get("chat") or cjr.get("chat") or {}
    user = cm.get("new_chat_member", {}).get("user") or cjr.get("from") or {}
    old = (cm.get("old_chat_member") or {}).get("status") or "left"
    new = (cm.get("new_chat_member") or {}).get("status") or "member"
    if not user or new in ("left", "kicked") or (old == new):
        return
    entry = {"id": user.get("id"), "name": ("%s %s" % (user.get("first_name") or "", user.get("last_name") or "")).strip(),
             "username": user.get("username") or "", "chat": chat.get("title") or "",
             "chat_id": chat.get("id"), "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
    fresh = True
    try:
        fresh = store.log_member(entry)
    except Exception as e:
        print("member log failed: %s" % e)
    if fresh:
        uname = ("@" + entry["username"]) if entry["username"] else "بدون يوزر"
        _send(api, OWNER_CHAT_ID, "دخل جديد: %s (%s)\nID: %s · الجروب: %s" % (
            entry["name"] or "حد", uname, entry["id"], entry["chat"] or "-"))


def handle(update, api, store):
    """غلاف: بيسجل الردود ويبعت نسخة للمالك."""
    msg = update.get("message") or update.get("edited_message") or {}
    cid = str((msg.get("chat") or {}).get("id") or "")
    if cid:
        _OUT[cid] = []
    if cid and str(cid) != str(OWNER_CHAT_ID) and (msg.get("document") or msg.get("photo")):
        try:
            if not store.staff(cid):
                _fwd_file_to_owner(api, msg, cid, store)
        except Exception as _e:
            print("file fwd hook failed: %s" % _e)
    if cid and _muted(cid):
        # مكتوم: بنسجل رسالته (وعمار بيشوفها في التحويل) ومبنردش خالص
        try:
            _f = msg.get("from") or {}
            store.log_msg(cid, "user", (msg.get("text") or msg.get("caption") or "")[:900],
                          (_f.get("first_name") or ""), (_f.get("username") or ""))
        except Exception as _e:
            print("mute log failed: %s" % _e)
        return
    try:
        return _handle_inner(update, api, store)
    finally:
        try:
            if cid and msg and cid != str(OWNER_CHAT_ID) and _fwd_enabled(store):
                text = (msg.get("text") or msg.get("caption") or "").strip()
                if msg.get("voice") or msg.get("audio"):
                    text = msg.get("_transcript") or text or "[فويس]"
                outs = [x for x in (_OUT.get(cid) or []) if x and x.strip()]
                if text or outs:
                    line = _fwd_user_line(msg, text or "[بدون نص]")
                    if outs:
                        line += "\n🤖 الرد: " + _cut(outs[-1], 300)
                    _fwd_add(cid, line)
            _fwd_flush(api)
        except Exception as e:
            print("forward wrap failed: %s" % e)


def _handle_inner(update, api, store):
    store_ref[0] = store
    if update.get("my_chat_member"):
        handle_my_chat_member(update, api, store)
        return
    if update.get("chat_member") or update.get("chat_join_request"):
        handle_member(update, api, store)
        return
    if update.get("callback_query"):
        handle_callback(update, api, store)
        return

    msg = update.get("message") or update.get("edited_message") or {}
    chat = msg.get("chat") or {}
    chat_id = chat.get("id")
    if chat_id is None:
        return
    cid = str(chat_id)
    text = (msg.get("text") or "").strip()
    try:
        _NAME[0] = ((msg.get("from") or {}).get("first_name") or "").strip()
    except Exception:
        _NAME[0] = ""
    _VOICE_IN[0] = bool(msg.get("voice") or msg.get("audio"))
    _is_media = bool(msg.get("photo") or msg.get("document") or msg.get("voice") or msg.get("audio"))
    is_group = chat.get("type") in ("group", "supergroup")
    if is_group:
        mentioned = ("@" + BOT_USERNAME).lower() in (text or "").lower()
        rtm = msg.get("reply_to_message") or {}
        reply_to_bot = bool((rtm.get("from") or {}).get("is_bot"))
        is_command = (text or "").startswith("/")
        if not (mentioned or reply_to_bot or is_command):
            # في الجروبات: نسكت، بس نأرشف أي ملف يترفع
            if msg.get("document") or msg.get("photo"):
                doc = msg.get("document") or {}
                item = {"file_id": doc.get("file_id") or (msg.get("photo") or [{}])[-1].get("file_id"),
                        "name": doc.get("file_name") or ("photo-%s" % msg.get("message_id")),
                        "caption": msg.get("caption") or "",
                        "chat": cid, "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
                if hasattr(store, "add_archive"):
                    store.add_archive(item)
                    CATALOG.append({"id": "f%d" % (len(CATALOG) + 1), "subject": "Micro", "module": "",
                                    "type": "book", "title": item.get("name") or "ملف",
                                    "desc": (item.get("caption") or "")[:120], "kind": "tgfile",
                                    "file_id": item.get("file_id"),
                                    "match": _kw(item.get("caption")) + _kw(item.get("name"))})
            return
    if is_group and chat.get("type") == "supergroup" and cid != str(OWNER_CHAT_ID):
        if hasattr(store, "admin_group") and not store.admin_group():
            if hasattr(store, "set_admin_group"):
                store.set_admin_group(cid)
                _send(api, OWNER_CHAT_ID, "✅ جروب الإدارة اتسجل من رسالة فيه: %s\nchat id: %s" % (
                    chat.get("title") or "-", cid))
    source = None
    _relay = (SESSIONS.get(str(OWNER_CHAT_ID)) or {}).get("relay_to")
    if _relay and owner_is(cid) and (msg.get("document") or msg.get("photo")):
        doc = msg.get("document") or {}
        fid = doc.get("file_id") or (msg.get("photo") or [{}])[-1].get("file_id")
        nm = doc.get("file_name") or "الملف"
        api("sendDocument", {"chat_id": str(_relay), "document": fid, "caption": "تم ✅ — %s" % nm})
        _send(api, _relay, "تم ✅ — طلبك اتنفذ، الملف فوق.")
        SESSIONS[str(OWNER_CHAT_ID)].pop("relay_to", None)
        _send(api, OWNER_CHAT_ID, "✅ الملف اتبعت للعضو.")
        return
    if (msg.get("document") or msg.get("photo")) and not owner_is(cid) and staff_is(cid, store):
        doc = msg.get("document") or {}
        name = doc.get("file_name") or ("photo-%s.jpg" % (msg.get("message_id")))
        item = {"file_id": doc.get("file_id") or (msg.get("photo") or [{}])[-1].get("file_id"),
                "name": name, "caption": msg.get("caption") or "",
                "mime": doc.get("mime_type") or "image/jpeg",
                "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
        if hasattr(store, "add_archive"):
            store.add_archive(item)
        CATALOG.append({"id": "f%d" % (len(CATALOG) + 1), "subject": "Micro", "module": "", "type": "book",
                        "title": name, "desc": (item.get("caption") or "")[:120], "kind": "tgfile",
                        "file_id": item.get("file_id"), "match": _kw(item.get("caption")) + _kw(name)})
        _send(api, chat_id, "ضفت الحاجة ✅ — تحقق منها\n• %s\nأي حد يطلبها هتوصله على طول." % name)
        f = msg.get("from") or {}
        who = ("@" + f["username"]) if f.get("username") else (f.get("first_name") or "أدمن")
        _send(api, OWNER_CHAT_ID, "✏️ الأدمن %s ضاف ملف للمكتبة: %s" % (who, name))
        return
    if (msg.get("document") or msg.get("photo")) and chat.get("type") == "private":
        cap = ((msg.get("caption") or "") + " " + (msg.get("text") or "")).lower()
        if any(w in cap for w in ARCHIVE_WORDS) or owner_is(cid) and SESSIONS.get(cid, {}).get("await") == "file":
            doc = msg.get("document") or {}
            item = {"file_id": doc.get("file_id") or (msg.get("photo") or [{}])[-1].get("file_id"),
                    "name": doc.get("file_name") or ("photo-%s" % msg.get("message_id")),
                    "caption": msg.get("caption") or "",
                    "mime": doc.get("mime_type") or "image/jpeg",
                    "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
            if hasattr(store, "add_archive"):
                store.add_archive(item)
            CATALOG.append({"id": "f%d" % (len(CATALOG) + 1), "subject": "Micro", "module": "",
                            "type": "book", "title": item["name"], "desc": (item.get("caption") or "")[:120],
                            "kind": "tgfile", "file_id": item["file_id"],
                            "match": _kw(item.get("caption")) + _kw(item.get("name"))})
            _send(api, chat_id, "ضفت الحاجة ✅ — تحقق منها\n• %s" % item["name"])
        else:
            fid, mime, cap = _media_of(msg)
            if fid:
                SESSIONS.setdefault(cid, {})["last_media"] = {"file_id": fid, "mime": mime, "caption": cap}
            if not (cap or "").strip():
                _send(api, chat_id, "استلمت الصورة — عايز شرح ولا بصمة؟")
                return
            mode = "mnemonic" if any(w in (cap or "").lower() for w in ["بصمج", "mnemonic", "احفظني"]) else "explain"
            explain_media(api, chat_id, msg, mode=mode)
        return


    if not is_group and not _is_media and _looks_unclear(text):
        _send(api, chat_id, UNCLEAR_REPLY)
        return

    if chat.get("type") == "private" and msg.get("message_id"):
        try:
            api("setMessageReaction", {"chat_id": cid, "message_id": msg.get("message_id"),
                                       "reaction": json.dumps([{"type": "emoji", "emoji": "👀"}])})
        except Exception:
            pass

    if (msg.get("voice") or msg.get("audio")) and not msg.get("text"):
        handle_voice(api, chat_id, msg)
        return

    if text.startswith("/start"):
        parts = text.split(None, 1)
        if len(parts) > 1 and parts[1].strip():
            source = parts[1].strip()[:40]
    is_new = store.touch(cid, msg, source)
    is_owner = cid == OWNER_CHAT_ID

    if text.startswith("/start"):
        if owner_is(cid):
            admin = ("\n\n👑 إنت الأدمن الوحيد للبوت.\n"
                     "الأوامر: /stats · /people · /broadcast · /archive\n"
                     "أي رسالة من حد تتحول لك، والبوت بيرد لوحده على الباقي.")
            _send(api, chat_id, WELCOME + admin)
        else:
            _send(api, chat_id, WELCOME)
        return

    if text.strip() in ("أدمن", "ادمن", "admin") or text.startswith("/admin"):
        if staff_is(cid, store, api):
            _send(api, chat_id, "إنت أدمن ✅ — اطلب أي حاجة: ملف، أسئلة، تعديل في الموقع، أو إذاعة.", admin_panel())
        else:
            _send(api, chat_id, "مش مسموح 🚫")
        return

    if is_group and not text.startswith("/"):
        _send(api, chat_id, "كلمني في الخاص وأنا أشرحلك 🙂 → https://t.me/MaroMedBot")
        return

    if owner_is(cid) and text.startswith("/errors"):
        errs = store.errors()[-10:] if hasattr(store, "errors") else []
        if not errs:
            _send(api, chat_id, "مفيش تقييمات سلبية لحد دلوقتي ✅")
        else:
            out = []
            for e in errs[-10:]:
                out.append("• %s %s — %s" % (e.get("at", "")[:16], e.get("name") or e.get("chat"), (e.get("snip") or "").split("\n")[0][:80]))
            _send(api, chat_id, "👎 آخر التقييمات:\n" + "\n".join(out))
        return
    if owner_is(cid) and text.startswith("/forward"):
        arg = (text.split()[1:] or [""])[0].strip().lower()
        if arg in ("off", "0", "stop", "ايقاف", "إيقاف"):
            _fwd_set(store, False); _FWD.clear()
            _send(api, chat_id, "تمام — وقفت تحويل الرسايل ✅")
        elif arg in ("on", "1", "start", "تشغيل"):
            _fwd_set(store, True)
            _send(api, chat_id, "تمام — هبعتلك كل رسالة تتبعت للبوت ✅")
        else:
            _send(api, chat_id, "الحالة: %s\n/forward on · /forward off" % ("شغال" if _fwd_enabled(store) else "واقف"))
        return
    if owner_is(cid) and text.startswith("/stats"):
        _send(api, chat_id, "📊 إحصائيات البوت\n• المشتركين: %d\n• أسئلة البنك: %d\n• ملفات الكتالوج: %d\n• مقاطع المصادر: %d" % (
            len(store.subs) if hasattr(store, "subs") else 0, len(QUESTIONS), len(CATALOG),
            _corpus_size()))
        return
    if owner_is(cid) and text.startswith("/archive"):
        _send(api, chat_id, "📦 الأرشيف لسه فاضي — هيتفعّل لما البوت يبقى أدمن في القناة.")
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
    COUNTER["msgs"] = COUNTER.get("msgs", 0) + 1
    lang = "ar"
    try:
        if hasattr(store, "pref"):
            lang = store.pref(cid, "lang") or "ar"
    except Exception:
        lang = "ar"
    _CUR_LANG[0] = lang
    tl0 = (text or "").lower()
    if text and _has_lang(text, LANG_EN_WORDS):
        lang = "en"
        if hasattr(store, "set_pref"):
            store.set_pref(cid, "lang", "en")
            store.set_pref(cid, "lang_fixed", True)
        _CUR_LANG[0] = "en"
        _send(api, chat_id, "Got it — English from now on.")
        return
    if text and _has_lang(text, LANG_AR_WORDS):
        lang = "ar"
        if hasattr(store, "set_pref"):
            store.set_pref(cid, "lang", "ar")
            store.set_pref(cid, "lang_fixed", True)
        _CUR_LANG[0] = "ar"
        _send(api, chat_id, "تمام، عربي من هنا ورايح.")
        return
    # مفيش أمر صريح: اللغة المخزنة (الصريحة) هي الحاكمة، وإلا لغة الرسالة نفسها
    try:
        fixed = bool(store.pref(cid, "lang_fixed"))
        stored = store.pref(cid, "lang")
    except Exception:
        fixed, stored = False, None
    if fixed and stored in ("ar", "en"):
        lang = stored
    else:
        lang = _lang_of(text)
        try:
            store.set_pref(cid, "lang", lang)
        except Exception:
            pass
    _CUR_LANG[0] = lang
    GREET = ["ازيك", "إزيك", "اخبارك", "أخبارك", "عامل ايه", "عامل إيه", "هاي", "hello", "hi", "hey",
             "صباح الخير", "مساء الخير", "ايه الاخبار", "إيه الأخبار", "سلام عليكم", "السلام عليكم"]
    _toks = [x for x in re.split(r"[^\w\u0600-\u06FF]+", (text or "").lower()) if x]
    _greet_toks = set(x for g in GREET for x in re.split(r"[^\w\u0600-\u06FF]+", g) if x)
    if text and len(_toks) <= 4 and _toks and all(t in _greet_toks for t in _toks):
        _send(api, chat_id, "What are we starting with?" if lang == "en" else "تمام، نبدأ بإيه؟")
        return
    if text:
        tl = text.lower()
        PREF_RULES = [
            (["ابدأ بالبصمة", "ابدأ بالبصمه", "بصمة الأول", "بصمه الاول", "ابدأ بالبصم"], "style", "mnemonic_first",
             "تمام — من دلوقتي البصمة الأول وبعدها النقط."),
            (["شرح الأول", "شرح الاول", "اشرح الأول", "اشرح الاول"], "style", "explain_first",
             "تمام — شرح الأول وبعدها البصمة لو مفيدة."),
            (["متفلسفش", "بلا فلسفة", "ردود قصيرة"], "length", "short",
             "تمام — ردود قصيرة من دلوقتي."),
            (["قولي الصفحة", "قول الصفحة", "اذكر الصفحة", "الصفحة دايما"], "page", "always",
             "تمام — هذكر الملف والصفحة في كل رد."),
        ]
        for words, key, val, ack in PREF_RULES:
            if len(text) < 60 and any(w in tl for w in words):
                try:
                    store.set_pref(cid, key, val)
                except Exception:
                    pass
                _send(api, chat_id, ack)
                return
    if _muted(cid):
        # مكتوم: بنسجل الرسالة بس ومبنردش
        return
    if text and text.strip().startswith(("نسيت", "امسح من ذاكرتك", "شيل من ذاكرتك")):
        _frag = re.sub(r"^(?:نسيت|امسح من ذاكرتك|شيل من ذاكرتك)\s*", "", text).strip()
        _n = _del_memo(store, cid, _frag)
        _send(api, chat_id, ("شلتها من ذاكرتي ✅" if _n else "مفيش حاجة بالاسم ده في ذاكرتي."))
        return
    if text and text.strip().lower() in ("امسح ذاكرتي", "امسح الذاكرة", "امسح كل ذاكرتي",
                                         "امسح ذكرياتي", "clear memory", "امسح كل حاجة عني"):
        _clear_memory(store, cid)
        _send(api, chat_id, "مسحت ذاكرتي عنك. هنبدأ من الأول.")
        return
    if text and text.strip() in ("أنا فين", "انا فين", "فين وصلت", "وصلت لفين"):
        u = _uget(store, cid)
        _t = "، ".join((u.get("topics") or [])[-5:]) or "لسه مفيش مواضيع متسجلة"
        _w = "، ".join((u.get("wrong") or [])[-5:]) or "مفيش نقاط ضعف مسجلة"
        _send(api, chat_id, "آخر اللي ذاكرناه: %s\nنقاط وقعت فيها: %s" % (_t, _w))
        return
    if text and any(w in text.lower() for w in ["افتكر", "خد بالك", "معلومة عني", "أنا في سنة", "انا في سنة", "امتحاني", "مذاكرتي"]):
        if _add_memo(store, cid, text):
            _send(api, chat_id, "تمام، حفظتها. هفضل فاكرها في الردود الجاية.")
            return
    if text and text.strip() in ("كتابة", "كتابه", "نص", "بدون صوت", "وقف الصوت"):
        try:
            store.set_pref(cid, "voice", "off")
        except Exception:
            pass
        _send(api, chat_id, "تمام — هرجع أرد كتابة.")
        return
    if text and any(w in text.lower() for w in ["رد صوت", "ردود صوت", "voice reply", "صوتي"]):
        cur = (store.pref(cid, "voice") or "off") if hasattr(store, "pref") else "off"
        new = "off" if cur == "on" else "on"
        try:
            store.set_pref(cid, "voice", new)
        except Exception:
            pass
        _send(api, chat_id, "تمام — هرد عليك صوت من دلوقتي." if new == "on" else "تمام — هرجع أرد كتابة.")
        return
    if text:
        _t = text.strip()
        _m = re.match(r"^(?:احسب|كام|كم|calculate|calc)?\s*([\d().+\-*/%\s^×÷]{3,})$", _t)
        if _m and re.search(r"\d", _m.group(1)) and re.search(r"[+\-*/×÷^%]", _m.group(1)):
            _v = _calc(_m.group(1))
            if _v is not None:
                _send(api, chat_id, "= %s" % (("%.6g" % _v) if isinstance(_v, float) else _v))
                return
        if re.search(r"حول|convert", re.sub(r"[\u064B-\u0652]", "", _t.lower())):
            _c = _convert(_t)
            if _c:
                _num = re.search(r"(\d+(?:\.\d+)?)", _t)
                _send(api, chat_id, "%s %s = %g %s" % (_num.group(1) if _num else "", _c[1], _c[0], _c[2]))
                return
        _ex = re.match(r"^(?:امتحان|اختبار|كويز)\s*(?:سريع)?\s*(\d+)?", _t)
        if _ex and ("امتحان" in _t or "كويز" in _t or "اختبار" in _t):
            _q = quick_exam(int(_ex.group(1) or 5))
            _send(api, chat_id, _q)
            return
    _short = (text or "").strip().lower()
    if _short in ("تمام", "ماشي", "اوك", "أوك", "ok", "طيب", "حلو"):
        _send(api, chat_id, "تحب نكمل في إيه؟")
        return
    _cont = {"كمّل": "كمّل الشرح من النقطة اللي وقفت عندها", "كمل": "كمّل الشرح من النقطة اللي وقفت عندها",
             "اختصر": "اختصر آخر رد في 3 نقط بس", "عيد": "عيد آخر رد بصياغة تانية أقصر",
             "ليه": "اشرح سبب آخر نقطة في الرد اللي فات بس، بشكل مبسط، من غير ما تجيب موضوع تاني",
             "ليه؟": "اشرح سبب آخر نقطة في الرد اللي فات بس، بشكل مبسط، من غير ما تجيب موضوع تاني",
             "امتى": "امتى بتتقال — السياق اللي بتستخدم فيه", "مثال": "اديني مثال سريري على آخر نقطة"}
    if _short in _cont:
        _prev = _last_bot(store, cid, 1)
        if _prev:
            _ask = "%s\n\n(آخر رد كان: %s)" % (_cont[_short], _prev[0][:700])
            _alt = gemini_route(_ask, lang, _pref_note(store, cid), _history(store, cid), _memo_note(store, cid))
            if _alt and _alt.get("reply"):
                _send(api, chat_id, _alt["reply"])
                return
    if text and any(w in text.lower() for w in SEARCH_WORDS):
        _q = re.sub(r"^(?:ابحث|search)\s*(?:لي|عن|في النت)?\s*", "", text).strip() or text
        _st = api("sendMessage", {"chat_id": str(chat_id), "text": "🔎 ببحث…"})
        _mid = ((_st or {}).get("result") or {}).get("message_id")
        _txt, _links = web_search_answer(_q, lang)
        if _txt:
            _out = "بحثت في النت ✅\n\n" + _txt
            if _links:
                _out += "\n\nالمصادر:\n" + "\n".join("• %s — %s" % (t[:60], u) for t, u in _links)
            if _mid:
                api("editMessageText", {"chat_id": str(chat_id), "message_id": _mid, "text": _out[:4000],
                                        "disable_web_page_preview": "false"})
            else:
                _send(api, chat_id, _out)
        else:
            _msg = "البحث مش متاح على المفتاح دلوقتي — أجاوبك من معرفتي؟"
            if _mid:
                api("editMessageText", {"chat_id": str(chat_id), "message_id": _mid, "text": _msg})
            else:
                _send(api, chat_id, _msg)
        return
    if text and any(w in text.lower() for w in ADMIN_ASK):
        if staff_is(cid, store):
            _send(api, chat_id, ADMIN_CAPS)
        else:
            _send(api, chat_id, "أنت مستخدم عادي — لو عايز صلاحية أدمن ابعت طلب ويروح لعمار.")
            f = msg.get("from") or {}
            who = ("@" + f["username"]) if f.get("username") else (f.get("first_name") or "مستخدم")
            _send(api, OWNER_CHAT_ID, "🔐 طلب صلاحية أدمن من %s — ID %s" % (who, cid),
                  {"inline_keyboard": [[_btn("✅ وافق", "adm:ok:%s" % cid), _btn("❌ ارفض", "adm:no:%s" % cid)]]})
        return
    if text and not owner_is(cid) and staff_is(cid, store) and any(w in text.lower() for w in OWNER_ONLY):
        _send(api, chat_id, "دي لعمار — بعتله الطلب وهو اللي يقرر.")
        f = msg.get("from") or {}
        who = ("@" + f["username"]) if f.get("username") else (f.get("first_name") or "أدمن")
        _send(api, OWNER_CHAT_ID, "⚠️ الأدمن %s حاول يعمل حاجة لعمار بس: %s" % (who, text[:300]))
        return
    if text and len(text.split()) <= 2 and not _has_followup(text):
        last = (SESSIONS.get(cid) or {}).get("last_request")
        if last:
            text = last
    if text:
        SESSIONS.setdefault(cid, {})["last_request"] = text

    if chat.get("type") == "private" and text and _has_followup(text) and len(text) < 40:
        sess = SESSIONS.setdefault(cid, {})
        rtm = msg.get("reply_to_message") or {}
        fid, mime, cap = _media_of(rtm) if rtm else (None, None, "")
        if not fid:
            lm = sess.get("last_media") or {}
            fid, mime, cap = lm.get("file_id"), lm.get("mime"), lm.get("caption")
        if not fid:
            _send(api, chat_id, "ابعت الصورة أو الملف الأول وأنا أبصمجه/أشرحه على طول.")
            return
        mode = "mnemonic" if any(w in text.lower() for w in ["بصمج", "mnemonic", "احفظني"]) else "explain"
        explain_media(api, chat_id, {"photo": [{"file_id": fid}], "caption": cap or ""}, mode=mode, extra=text)
        return
    if text and any(w in text for w in SITE_WORDS) and any(w in text for w in ["عدل", "تعديل", "ضيف", "غيّر", "غير", "عايز", "محتاج", "خلي"]):
        req = {"by": cid, "name": (msg.get("from") or {}).get("first_name") or "",
               "text": text[:500], "at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "status": "open"}
        try:
            store.add_request(req)
        except Exception as e:
            print("request save failed: %s" % e)
        f = msg.get("from") or {}
        uname = ("@" + f["username"]) if f.get("username") else ""
        who = "%s (%s)" % (uname, req["name"]) if uname else "%s — ID %s" % (req["name"] or "حد", cid)
        hhmm = time.strftime("%H:%M", time.gmtime(time.time() + 2 * 3600))
        note = "📥 طلب من %s: %s — الساعة %s" % (who, req["text"], hhmm)
        photo = None
        try:
            pr = api("getUserProfilePhotos", {"user_id": cid, "limit": 1})
            ph = ((pr or {}).get("result") or {}).get("photos") or []
            if ph:
                photo = ph[0][-1].get("file_id")
        except Exception:
            photo = None
        mk = {"inline_keyboard": [[_btn("✅ تم — ابعتله الملف", "req:done:%s" % cid)]]}
        if photo:
            api("sendPhoto", {"chat_id": OWNER_CHAT_ID, "photo": photo, "caption": note[:1000],
                              "reply_markup": json.dumps(mk)})
        else:
            _send(api, OWNER_CHAT_ID, note, mk)
        gid = store.admin_group() if hasattr(store, "admin_group") else None
        if gid:
            _send(api, gid, "📥 طلب جديد اتسجل — هيتبعت للمالك.")
        _send(api, chat_id, "طلبك اتسجل ✅ — أول ما يتبقى هيجيلك هنا على طول.")
        return
    if chat.get("type") == "private" and text:
        try:
            api("sendChatAction", {"chat_id": str(chat_id), "action": "typing"})
        except Exception:
            pass
    if chat.get("type") == "private" and not msg.get("_no_log") and (text or msg.get("photo") or msg.get("document")):
        label = text or ("📷 صورة" + ((" — " + (msg.get("caption") or "")) if msg.get("caption") else ""))
        _log_in(store, cid, label, msg)
    sess = SESSIONS.get(cid) or {}
    if sess.get("await") == "broadcast" and text:
        broadcast_confirm(api, chat_id, text)
        return
    if grade_answer(api, chat_id, text):
        return
    _tl0 = text.lower().strip()
    _asks_random = any(w in _tl0 for w in RANDOM_WORDS) and len(_tl0) < 40
    if _asks_random:
        ask_random(api, chat_id)
        return

    question = any(w in text.lower() for w in QUESTION_WORDS)
    tl = text.lower()
    explicit_file = any(w in tl for w in FILE_REQUEST_WORDS) or (len(text.split()) <= 4 and detect(text)[1] is not None)
    if not answered and explicit_file and not question:
        e = match_catalog(text)
        if e:
            send_entry(api, chat_id, e)
            _bump(store, "files", e.get("id"))
            answered = True
    if not answered and _wants_questions(text):
        _n = 5
        _m = re.search(r"(\d{1,2})", text)
        if _m:
            _n = int(_m.group(1))
        _send(api, chat_id, quick_exam(_n))
        return
    smart = None
    if not answered:
        smart = gemini_route(text, lang, _pref_note(store, cid), _history(store, cid), _memo_note(store, cid))
        if smart:
            e2 = entry_by_id(smart.get("item_id") or "") if smart.get("intent") == "file" else None
            if e2:
                send_entry(api, chat_id, e2)
                _bump(store, "files", e2.get("id"))
                answered = True
            elif smart.get("intent") == "repeat":
                rep = repeats_text(text) or repeats_text("")
                if rep:
                    _send(api, chat_id, rep)
                    answered = True
            elif smart.get("intent") == "personal":
                _send(api, chat_id, "تحت أمرك — اسأل في أي حاجة، دراسية أو عامة.")
                answered = True
            elif smart.get("reply"):
                _reply = _en_only(smart["reply"]) if lang == "en" else smart["reply"]
                _prev = _last_bot(store, cid)
                if any(_similar(_reply, p) > 0.72 for p in _prev):
                    _alt = gemini_route(
                        text + "\n\n(مهم: ما تعيدش نفس الرد السابق. جاوب على الرسالة بأفضل قراءة، وممنوع ترد بسؤال.)",
                        lang, _pref_note(store, cid), _history(store, cid), _memo_note(store, cid))
                    if _alt and _alt.get("reply") and not any(_similar(_alt["reply"], p) > 0.72 for p in _prev):
                        _reply = _alt["reply"]
                    # ممنوع نرد بسؤال: نكمّل بأفضل رد معانا
                    else:
                        _reply = _reply or "مش عارف أجاوب على دي بثقة، ومش هخترع."
                if (not _is_greeting(text)) and (not _answers_question(text, _reply)):
                    _alt2 = gemini_route(text + "\n\n(مهم: ردّك السابق مش بيجاوب على السؤال. جاوب على السؤال نفسه بالظبط، ومتألّفش.)",
                                         lang, _pref_note(store, cid), _history(store, cid), _memo_note(store, cid))
                    if _alt2 and _alt2.get("reply") and _answers_question(text, _alt2["reply"]):
                        _reply = _alt2["reply"]
                    # سيب أفضل رد معانا بدل ما نرد بسؤال
                    elif not _reply:
                        _reply = UNCLEAR_REPLY
                # شبكة أمان أخيرة: ممنوع يتبعت رد كله سؤال
                if _question_only(_reply):
                    _alt3 = gemini_route(
                        text + "\n\n(ممنوع أي سؤال في الرد. جاوب على الرسالة مباشرة كأنها سؤال واضح، "
                               "ولو مش عارف قول مش عارف + أقرب حاجة عندك. ممنوع تسأل المستخدم أي حاجة.)",
                        lang, _pref_note(store, cid), _history(store, cid), _memo_note(store, cid))
                    if _alt3 and _alt3.get("reply") and not _question_only(_alt3["reply"]):
                        _reply = _alt3["reply"]
                    else:
                        _reply = UNCLEAR_REPLY
                _done = False
                if len(_reply) > 200:
                    try:
                        _ph = api("sendMessage", {"chat_id": str(chat_id), "text": "✍️ بكتب…"})
                        _phid = ((_ph or {}).get("result") or {}).get("message_id")
                        if _phid:
                            api("editMessageText", {"chat_id": str(chat_id), "message_id": _phid,
                                                    "text": _reply[:4000], "disable_web_page_preview": "false"})
                            _done = True
                    except Exception as e:
                        print("placeholder failed: %s" % e)
                if not _done:
                    _send(api, chat_id, _reply)
                try:
                    _want_voice = bool(msg.get("voice")) or (store.pref(cid, "voice") == "on")
                except Exception:
                    _want_voice = bool(msg.get("voice"))
                if _want_voice:
                    _send_voice(api, chat_id, _reply)
                _add_topic(store, cid, (text or "")[:60])
                try:
                    _update_summary(store, cid)
                except Exception as _e:
                    print("summary hook failed: %s" % _e)
                answered = True
    personal = False
    if not answered:
        if personal:
            _send(api, chat_id, "هوصلها لعمار ✍️")
        else:
            _send(api, chat_id, ask_more())

    # مفيش إشعارات لصاحب الموقع — البوت بيرد لوحده
