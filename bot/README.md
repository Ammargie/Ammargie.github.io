# بوت تليجرام — StudyDeck

بوت بيستقبل رسائل من أي حد على تليجرام ويحوّلها لصاحب الموقع، وبيقدر يبعت إذاعة لكل اللي كلّموا البوت.

- البوت: `@MaroMedBot`
- كل الرسائل بتتحوّل لـ chat id `5462972077`.
- اللي بيكلّم البوت بيتسجل الـ chat id بتاعه في `bot/subscribers.json` (من غير أسماء).
- `bot/state.json` فيه آخر `offset` اتقرأ، عشان مفيش رسالة تتكرر.

## 1) التوكن (مرة واحدة)

التوكن **مش** موجود في الريبو ومينفعش يتكتب فيه — الريبو عام، فأي توكن جواه يبقى مكشوف.

1. افتح الريبو → **Settings** → **Secrets and variables** → **Actions**.
2. **New repository secret**.
3. الاسم: `BOT_TOKEN` — القيمة: التوكن اللي أخدته من `@BotFather`.
4. Save.

بعد كده الـ workflows بيقروا التوكن من `secrets.BOT_TOKEN` وخلاص.

## 2) التشغيل التلقائي

`.github/workflows/bot.yml` بيشتغل كل 5 دقايق (وكمان يدوي من تبويب **Actions** → **Telegram bot poll** → **Run workflow**).
كل تشغيل بيقرأ الرسائل الجديدة، يحوّلها ليك، وبعدين يعمل commit لـ `bot/state.json` و`bot/subscribers.json`.

ملاحظة: GitHub بيوقف الـ cron لو الريبو قعد فترة من غير أي نشاط — أول ما تعمل أي commit أو تشغّل الـ workflow يدوي بيرجع تاني.

## 3) إذاعة لكل المشتركين

تبويب **Actions** → **Telegram broadcast** → **Run workflow** → اكتب الرسالة في خانة `message` → Run.

السكربت بيقرا `bot/subscribers.json` ويبعت لكل واحد فيهم، واللوج بيقول كام واحد نجح وكام فشل.


## هيكل الملفات

- `bot/logic.py` — **كل منطق البوت**: رسالة الترحيب، الأزرار (inline keyboard)، ردود الأزرار، الرد التلقائي على الكلمات (ملفات/مايكرو/كويز/امتحان/بارا/فارما/محاضرة)، وتحويل الرسائل لصاحب الموقع. الملف ده مستقل تمامًا: بياخد الـ update ودالة إرسال ومخزن، ومش بيتكلم مع تيليجرام ولا بيقرا ملفات.
- `bot/poll.py` — طريقة التشغيل على GitHub Actions: بيقرا `getUpdates`، بينادي `logic.handle`، ويحفظ `state.json` و`subscribers.json` و`recent.json`.
- `bot/broadcast.py` — الإذاعة لكل المشتركين (workflow منفصل).
- `bot/state.json` / `bot/subscribers.json` / `bot/recent.json` — الحالة.

عشان تشغّل نفس البوت على Cloudflare Worker (webhook) بدل GitHub Actions: خد الـ update من الـ webhook ونادي `logic.handle(update, api, store)` — نفس الملف من غير أي تعديل، بس اعمل `api` و`store` بتوعك.

## أوامر صاحب الموقع

- `/people` — عدد المشتركين وقائمة الـ chat ids.
- `/inbox` — آخر 5 رسائل وصلت للبوت.
- الأزرار الإضافية في `/start`: 📣 إذاعة · 👥 الناس · 📥 آخر الرسائل.

## تشغيل محلي (اختياري)

```bash
export BOT_TOKEN="..."
python bot/poll.py        # قراءة الرسائل الجديدة وتحويلها
export MESSAGE="نص الرسالة"
python bot/broadcast.py   # إذاعة
```

مفيش مكتبات خارجية — `urllib` بس من الستاندرد لايبراري.
