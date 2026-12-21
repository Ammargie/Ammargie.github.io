/* MARO — interface language (Arabic / English).
   Translates the interface only: card content (questions, answers, the Arabic gloss box) is never touched. */
(function(){
'use strict';

var DICT = {
  /* topbar / footer / brand */
  'ليلي': 'Dark',
  'نهاري': 'Light',
  'كروت مراجعة —': 'Revision cards —',
  '· الكروت اللي بتضيفها وعلامات الصعب والإحصائيات محفوظة على المتصفح ده، ولو سجلت دخول بتتزامن مع حسابك.':
    '· Cards you add, hard flags and stats are saved in this browser, and sync with your account if you sign in.',

  /* home */
  'كروت مراجعة الامتحان': 'Exam revision cards',
  'اختار قسم، واقلب كل كارت تشوف الإجابة. اللي تنساه بيرجع آخر القسم تاني، والقسم مش بيخلص غير لما تعرف كل كروته.':
    'Pick a section and flip each card to see the answer. What you forget comes back at the end of the section, and a section only finishes when you know all of its cards.',
  'الأقسام': 'Sections',
  'التلاتة مع بعض': 'All three together',
  'ذاكر التلاتة مع بعض': 'Study all three together',
  'ورقة الصعب + PDF': 'Hard sheet + PDF',
  'أخطائي': 'My mistakes',
  'جوه كل كارت زرار «تذكار» بيفتح الجزء التاني من نفس الدواء (MOA ↔ Uses).':
    'Inside every card the «reminder» button opens the other part of the same drug (MOA ↔ Uses).',
  'طريقة الأسئلة': 'Question mode',
  'اختار اللي يحصل لما تغلط في سؤال.': 'Choose what happens when you get a question wrong.',
  'كرر لحد ما أعرف': 'Repeat until I know it',
  'السؤال اللي تغلط فيه يرجع آخر الدور ويفضل يرجع لحد ما تعرفه.': 'A question you get wrong goes back to the end of the round and keeps coming back until you know it.',
  'اجمعهم في «أخطائي»': 'Collect them in «My mistakes»',
  'السؤال اللي تغلط فيه يتسجل في قسم «أخطائي»، ويفضل ظاهر في الرئيسية لحد ما تعرفه وتمسحه.': 'A question you get wrong is saved to a «My mistakes» section that stays on the home screen until you know it and clear it.',
  'اللي غلطت فيه — راجعه وامسحه لما تعرفه': 'What you got wrong — review it, clear each one once you know it',
  '↩ السابق': '↩ Previous',
  '↩ رجّع آخر سؤال': '↩ Undo last answer',
  'مفيش سؤال ترجع له.': 'Nothing to go back to.',
  'طريقة العمل': 'Mechanism',
  'الاستخدامات': 'Uses',
  'اشرح': 'Explain',
  'باثولوجي': 'Pathology',
  'باثولوجي — بالفصول': 'Pathology — by chapter',
  'مهم': 'Important',
  'المجموعة:': 'Group:',
  'تواصل مع المطور': 'Contact the developer',
  'واتساب': 'WhatsApp',
  'أضفني': 'Add',
  'ابعتلي طلب صداقة على الموقع': 'Send me a friend request on the site',
  'اسمك اللي الناس تضيفك بيه:': 'The name people add you by:',
  'انسخ الاسم': 'Copy name',
  'سجل دخول الأول عشان تضيفني.': 'Sign in first so you can add me.',
  'إنستجرام': 'Instagram',
  'صفحة الكتاب · اضغط للتكبير': 'Book page · tap to zoom',
  'صفحة الكتاب': 'Book page',
  'كبّر': 'Enlarge',
  'صغّر': 'Fit',
  'الخصوصية': 'Privacy',
  'واحد واحد:': 'One by one:',
  'مش شايف أرقامك': 'cannot see your numbers',
  'شايف أرقامك': 'can see your numbers',
  'اسمح له': 'Allow',
  'اخفي عنه': 'Hide',

  /* stats panel */
  'إحصائياتك': 'Your stats',
  'معروف': 'Known',
  'منسي': 'Missed',
  'باقي': 'left',
  'صعب': 'Hard',
  'صفر الإحصائيات': 'Reset stats',
  '«معروف» آخر نتيجة لكل كارت، و«باقي» الكروت اللي لسه ما اتقفلتش بمعروف. الأرقام محفوظة على الجهاز ده.':
    '“Known” is the latest result for each card, and “left” are the cards not yet closed as known. The numbers are saved on this device.',

  /* add card panel */
  'ضيف كروتك': 'Add your card',
  'اكتب السؤال والإجابة واختار القسم. كروتك بتفضل محفوظة على الجهاز ده.':
    'Write the question and the answer and pick a section. Your cards stay saved on this device.',
  'السؤال / اسم الدواء': 'Question / drug name',
  'الإجابة': 'Answer',
  'القسم': 'Section',
  'السنة — للباثو بس': 'Year — for PATHO only',
  'ضيف الكارت': 'Add card',
  'امسح': 'Delete',

  /* setup screen */
  'اختار طريقة المذاكرة قبل ما تبدأ.': 'Choose how you want to study before you start.',
  'طريقة المذاكرة': 'How to study',
  'كرر لحد ما أحفظ': 'Repeat until I know it',
  'اللي تغلط فيه يرجع آخر الدور، ويفضل يرجع تاني لحد ما تعرفه. القسم ما يخلصش غير لما كل كروته تبقى معروفة.':
    'What you miss goes back to the end of the round and keeps coming back until you know it. A section only finishes when every card is known.',
  'سجّل وراجع بعدين': 'Log and review later',
  'بتعدي على الكروت مرة واحدة. اللي تغلط فيه بيتسجل في «أخطائي» وترجع له وقت ما تحب.':
    'You go through the cards once. What you miss is saved to the «review list» to come back to whenever you like.',
  'الصعب بس': 'Hard only',
  'ابدأ': 'Start',
  'كل الفصول': 'All chapters',
  'كل السنين': 'All years',
  'كيمو': 'Chemo',
  'الفصل': 'Chapter',
  'السنة': 'Year',

  /* study screen */
  'كل الأقسام': 'All sections',
  'دوس على الكارت تشوف الإجابة': 'Tap the card to see the answer',
  'دوس تاني ترجع للسؤال': 'Tap again to go back to the question',
  'عرفتها': 'Known',
  'نسيتها': 'Forgot',
  'أو اسحب الكارت: يمين = عرفتها · يسار = نسيتها': 'Or swipe the card: right = known · left = forgot',
  'علّم صعب': 'Mark hard',
  'معلّم صعب': 'Marked hard',
  'تذكار': 'Reminder',
  'اقفل': 'Close',
  'اتأجل لآخر القسم، هيرجع تاني.': 'Pushed to the end of the section; it will come back.',
  'اتسجل في أخطائي، هتلاقيه فيها.': 'Saved to My mistakes; you will find it there.',
  'اقلب الكارت الأول، وبعدها اختار عرفتها ولا نسيتها.': 'Flip the card first, then choose known or forgot.',
  'إزاي بيشتغل؟': 'How does it work?',
  'بيستخدم في إيه؟': 'What is it used for?',

  /* finish screen */
  'ابدأ من جديد': 'Start over',
  'قسم تاني': 'Another section',
  'من الأول': 'From the start',
  'ذاكر القائمة': 'Study the list',
  'خلصت الدور': 'You finished the round',

  /* review list */
  'كل كارت غلطت فيه في وضع «سجّل وراجع بعدين» بيتسجل هنا. راجعهم وقت ما تحب، ولما تعرف الكارت امسحه.':
    'Every card you missed in «log and review later» mode is saved here. Review them whenever you like, and remove a card once you know it.',
  'القائمة فاضية.': 'The list is empty.',
  'ابدأ قسم باختيار «سجّل وراجع بعدين»، واللي تغلط فيه هيتجمع هنا.':
    'Start a section with «log and review later», and whatever you miss collects here.',
  'امسح من القائمة': 'Remove from list',
  'امسح الكل': 'Clear all',
  'اتمسحت القائمة — تمام.': 'List cleared — done.',

  /* hard sheet */
  'ورقة مراجعة الصعب': 'Hard-cards review sheet',
  'صوّرها أو نزّلها PDF. الصفحة دي بتتجمع من الكروت اللي علّمتها صعب.':
    'Screenshot it or download a PDF. This sheet is built from the cards you marked hard.',
  'مفيش كروت معلّمة صعب لحد دلوقتي.': 'No cards marked hard yet.',
  'وانت بتراجع دوس «علّم صعب» على الكارت، وهتلاقيه هنا.':
    'While reviewing, tap «mark hard» on a card and it will show up here.',
  'نزّل PDF — الصعب': 'Download PDF — hard cards',
  'نزّل PDF — كل الكروت': 'Download PDF — all cards',
  'انسخ الكروت نص': 'Copy cards as text',

  /* account */
  'حسابك': 'Your account',
  'الحساب بيخلي كروتك وإحصائياتك تمشي معاك على أي جهاز، وتقدر تضيف أصحابك. من غير حساب، الموقع شغال زي ما هو بالظبط وكل حاجة محفوظة على الجهاز ده.':
    'An account keeps your cards and stats with you on any device, and lets you add friends. Without an account the site works exactly as it is, with everything saved on this device.',
  'حساب جديد': 'New account',
  'دخول': 'Sign in',
  'الإيميل': 'Email',
  'الباسورد': 'Password',
  'اسمك في الموقع': 'Your name on the site',
  'اختار صورتك': 'Choose your picture',
  'اعمل حساب': 'Create account',
  'بعد ما تعمل الحساب، كروتك اللي على الجهاز ده هتترفع معاك تلقائي.':
    'Once you create the account, the cards on this device are uploaded with you automatically.',
  'لو نسيت الباسورد، قولّي وأنا أعملك لينك تغييره.': 'If you forget the password, tell me and I will make you a reset link.',
  'صورتك': 'Your picture',
  'اسمك': 'Your name',
  'حفظ التغييرات': 'Save changes',
  'أصدقائي': 'My friends',
  'صفحة الأونر': 'Owner page',
  'زامن دلوقتي': 'Sync now',
  'خروج': 'Sign out',
  'بياناتك بتتزامن مع حسابك أول ما تفتح الموقع وعلى طول وأنت بتذاكر. لو سجّلت خروج، الكروت بتفضل على الجهاز زي ما هي.':
    'Your data syncs with your account as soon as you open the site and as you study. If you sign out, the cards stay on the device as they are.',
  'رجوع للرئيسية': 'Back to home',
  'الرئيسية': 'Home',
  'رجوع لحسابك': 'Back to your account',
  'رجوع': 'Back',
  'أونر': 'Owner',
  'مستخدم جديد': 'New user',
  'من غير اسم': 'No name',
  'بيحمّل…': 'Loading…',
  'تمام': 'Done',
  'اتحفظ.': 'Saved.',
  'اتزامن.': 'Synced.',
  'أهلاً بيك تاني.': 'Welcome back.',
  'أهلاً! حسابك جاهز، وبياناتك على الجهاز اترفعت معاك.': 'Welcome! Your account is ready and the data on this device came with you.',
  'الحساب اتعمل، بس محتاج تأكيد من الإيميل قبل ما تدخل.': 'The account was created, but the email needs confirming before you can sign in.',
  'اكتب الإيميل والباسورد.': 'Type the email and password.',
  'الباسورد لازم ٦ حروف على الأقل.': 'The password must be at least 6 characters.',
  'الاسم من ٢ لـ٢٠ حرف، حروف وأرقام و_ ونقطة بس.': 'The name is 2–20 characters: letters, digits, _ and dot only.',
  'بنعمل الحساب…': 'Creating the account…',
  'بندخل…': 'Signing in…',
  'خرجت. كروتك لسه على الجهاز.': 'Signed out. Your cards are still on the device.',
  'الإيميل أو الباسورد غلط.': 'Wrong email or password.',
  'الإيميل ده متسجل قبل كده — جرّب «دخول».': 'That email is already registered — try «sign in».',
  'لازم تأكد إيميلك الأول من اللينك اللي بعتهولك.': 'Confirm your email first from the link sent to you.',
  'الإيميل مش صحيح.': 'That email is not valid.',
  'الاسم ده محجوز، اختار اسم تاني.': 'That name is taken, pick another.',
  'محاولات كتير، استنى شوية وجرّب تاني.': 'Too many attempts, wait a bit and try again.',
  'مفيش نت أو السيرفر مش راد. جرّب تاني.': 'No connection, or the server is not answering. Try again.',
  'حصلت مشكلة، جرّب تاني.': 'Something went wrong, try again.',
  'محتاج تعمل حساب الأول.': 'You need an account first.',
  'محتاج تسجل دخول الأول.': 'Sign in first.',
  'دخول / حساب جديد': 'Sign in / new account',
  'مفيش كروت.': 'No cards.',
  'مفيش كروت في القسم ده': 'No cards in this section',
  'مفيش كروت معلّمة صعب': 'No cards marked hard',
  'تصفر كل الإحصائيات؟': 'Reset all stats?',
  'تم النسخ': 'Copied',
  'مش قادر ينسخ، علّم الكارت يدوي.': 'Cannot copy — mark the card by hand.',
  'حسابي': 'My account',
  'كيمو — الأدوية الستة': 'Chemo — the six drugs',
  'اكتب السؤال والإجابة الأول.': 'Write the question and the answer first.',
  'مفيش كروت معلّمة صعب عندك.': 'You have no cards marked hard.',

  /* english-only pass */
  'عمار / MARO': 'MARO',
  'الأدوية': 'Drugs',
  'كل دواء تحت فصله، ومرتب بالحروف. دوس على الدواء تذاكره لوحده.':
    'Each drug sits under its chapter, in alphabetical order. Tap a drug to study it alone.',
  'علّم خلصت': 'Mark done',
  'بصمة MARO': 'MARO key',
  'لون الجلد': 'Skin',
  'الشعر': 'Hair',
  'لون الشعر': 'Hair colour',
  'طاقية': 'Cap',
  'لبّسها': 'Wear it',
  'أنت اللي تحدد مين يشوف أرقامك: اللي عرفته، إنجازاتك، وتقدمك. الصداقة لوحدها مش معناها إن حد يشوف حاجة.':
    'You decide who sees your numbers: what you know, your achievements and your progress. Being a friend does not mean someone sees them.',
  'الأصحاب يقدروا يشوفوا أرقامك': 'Friends can see your numbers',
  'أرقامك مخفية عن كل الأصحاب': 'Your numbers are hidden from all friends',
  'دوس تخفي كل أرقامك عن الأصحاب بضغطة واحدة.': 'Tap to hide all your numbers from every friend at once.',
  'مفيش صاحب شايف تقدمك دلوقتي. دوس تسمح لهم تاني.': 'No friend sees your progress now. Tap to let them see it again.',
  'لسه مفيش أصحاب. لما تضيف حد هيظهر هنا وتقدر تخفي عنه أرقامك.':
    'No friends yet. When you add someone they show up here and you can hide your numbers from them.',
  'المفتاح فوق مقفول على الكل، فالاختيارات تحت مش شغالة دلوقتي.':
    'The switch above is set to everyone, so the choices below are off right now.',
  'واحد واحد:': 'One by one:',
  'مش شايف أرقامك': 'Cannot see your numbers',
  'شايف أرقامك': 'Can see your numbers',
  'اسمح له': 'Allow',
  'اخفي عنه': 'Hide',
  'مستخدم': 'User',
  'مستخدم جديد': 'New user',
  '@aria-label=لون الجلد': 'Skin colour',
  '@aria-label=لون الشعر': 'Hair colour',
  '@aria-label=أفاتار': 'Avatar',
  /* friends */
  'الترتيب النهاردة': "Today's ranking",
  'مين حلّ أكتر النهاردة، ومعاه كام معروف وكام باقي. أنت وأصحابك بس.':
    'Who solved more today, and how many known and left each has. You and your friends only.',
  'صعب جالك من أصحابك': 'Hard cards from your friends',
  'دوّر على صاحبك': 'Find a friend',
  'اكتب اسمه في الموقع (مش الإيميل).': 'Type their name on the site (not the email).',
  'اسم المستخدم': 'Username',
  'دوّر': 'Search',
  'طلبات جاتلك': 'Requests for you',
  'أصحابك': 'Your friends',
  'مفيش طلبات جديدة.': 'No new requests.',
  'طلبات لسه مستنية:': 'Requests still pending:',
  'لسه مفيش أصحاب. دوّر على اسم صاحبك فوق.': 'No friends yet. Search for your friend above.',
  'مفيش حد بالاسم ده.': 'Nobody with that name.',
  'صاحبك': 'Your friend',
  'مستني': 'Pending',
  'أضيفه': 'Add',
  'إلغاء': 'Cancel',
  'قبول': 'Accept',
  'رفض': 'Decline',
  'شيل': 'Remove',
  'الفصول': 'Chapters',
  'أنت': 'You',
  'ابعتله صعبي': 'Send them my hard cards',
  'ضيفهم للمراجعة': 'Add them to review',
  'اتشال.': 'Removed.',
  'اتشال من أصحابك.': 'Removed from your friends.',
  'اتبعت الطلب.': 'Request sent.',
  'بقيتوا أصحاب.': "You are friends now.",
  'اكتب حرفين على الأقل.': 'Type at least two characters.',
  'حصلت مشكلة في البحث.': 'Something went wrong with the search.',
  'مفيش أرقام لسه.': 'No numbers yet.',
  'مفيش حد بعتلك صعبه لسه. لما صاحبك يدوس «ابعتله صعبي» هتلاقيه هنا.':
    'Nobody has sent you their hard cards yet. When a friend taps «send them my hard cards» you will find it here.',
  'مقارنة الفصول': 'Chapter comparison',
  'الجديد من عمار': 'New from عمار',
  'الجديد': "What's new",
  'مفيش جديد لسه. أي حاجة جديدة تنزل هتلاقيها هنا.': 'Nothing new yet. Anything new shows up here.',
  'جديد': 'New',
  'انشر جديد': 'Publish an update',
  'العنوان': 'Title',
  'التفاصيل (اختياري)': 'Details (optional)',
  'انشر': 'Publish',
  'اكتب عنوان الأول.': 'Write a title first.',
  'اتنشر.': 'Published.',
  '@placeholder=مثال: نزلت فصل جديد': 'e.g. a new chapter is up',
  '@placeholder=اكتب اللي اتغير': 'What changed',
  'الفصل · أنت / هو · من إجمالي كام': 'Chapter · you / them · out of',
  'أخرى': 'Other',

  /* owner */
  'الأرقام': 'The numbers',
  'الحسابات': 'Accounts',
  'حساب مسجل': 'accounts',
  'سجلوا النهاردة': 'signed up today',
  'دخلوا النهاردة': 'signed in today',
  'بدأوا يذاكروا': 'started studying',
  'كارت معروف عند الكل': 'known cards overall',
  'كارت معلّم صعب': 'cards marked hard',
  'كارت مضاف بكلامهم': 'cards they added',
  'في قوائم المراجعة': 'in My mistakes',
  'دي كل الحسابات اللي عملت حساب على الموقع. أنت بتذاكر وتختبر من نفس الصفحة زي أي حد — صفحتك الشخصية هي شاشة «حسابك».':
    'These are all the accounts on the site. You study and test from the same page as everyone else — your own page is the «Your account» screen.',
  'الصفحة دي للأونر بس.': 'This page is for the owner only.',
  'تحديث': 'Refresh',
  'مفيش حسابات لسه.': 'No accounts yet.',
  'لسه ما ذاكرش': 'has not studied yet',
  'النهاردة': 'today',
  'امبارح': 'yesterday',

  /* placeholders / aria */
  '@placeholder=مثال: ammar': 'e.g. ammar',
  '@placeholder=مثال: Metronidazole': 'e.g. Metronidazole',
  '@placeholder=مثال: سنة تانية': 'e.g. second year',
  '@placeholder=اكتب الإجابة بصيغة قصيرة تتكتب في الامتحان': 'Write the answer short, the way it is written in the exam',
  '@placeholder=٦ حروف على الأقل': 'At least 6 characters',
  '@placeholder=اسم المستخدم': 'Username',
  '@aria-label=أفاتار': 'Avatar',
  '@aria-label=تبديل الوضع': 'Toggle theme'
};

/* strings that carry numbers or names */
var RULES = [
  [/^باقي (.+) من (.+)$/, 'left $1 of $2'],
  [/^(.+) كارت معلّم صعب$/, '$1 cards marked hard'],
  [/^(.+) كارت صعب · (.+)$/, '$1 hard cards · $2'],
  [/^(.+) كارت · (.+) صعب$/, '$1 cards · $2 hard'],
  [/^(.+) كارت · (.+) أدوية$/, '$1 cards · $2 drugs'],
  [/^(.+) كارت$/, '$1 cards'],
  [/^(.+) صعب$/, '$1 hard'],
  [/^أخطائي \((.+)\)$/, 'My mistakes ($1)'],
  [/^(.+) — طريقة العمل$/, '$1 — Mechanism'],
  [/^(.+) — الاستخدامات$/, '$1 — Uses'],
  [/^اشرح · Dr\. Moussa \/ VIP Academy$/, 'Explain · Dr. Moussa / VIP Academy'],
  [/^(.+) · Dr\. Moussa \/ VIP Academy$/, '$1 · Dr. Moussa / VIP Academy'],
  [/^(.+) — اشرح$/, '$1 — Explain'],
  [/^(.+) — باثولوجي$/, '$1 — Pathology'],
  [/^تذكار — (.+)$/, 'Reminder — $1'],
  [/^خلصت قسم (.+)$/, 'Finished $1'],
  [/^اتضاف كارت في قسم (.+)\.$/, 'Card added to $1.'],
  [/^عديت على (.+) كارت\. اللي غلطت فيه اتسجل في أخطائي \((.+) كارت\)\.$/,
    'You went through $1 cards. What you missed was saved to the review list ($2 cards).'],
  [/^عرفت (.+) كارت من (.+)\. كلهم من أول مرة\.$/, 'You knew $1 cards out of $2, all on the first try.'],
  [/^عرفت (.+) كارت من (.+)\. ورجعت (.+) كارت تاني\.$/, 'You knew $1 cards out of $2, and $3 came back.'],
  [/^عرفت (.+) كارت من (.+)\.$/, 'You knew $1 cards out of $2.'],
  [/^عرفت (.+) كارت من (.+)\.$/, 'You knew $1 cards out of $2.'],
  [/^النهاردة (.+) · معروف (.+) · باقي (.+)$/, 'Today $1 · known $2 · left $3'],
  [/^معروف (.+) · منسي (.+) · صعب (.+) · كروته (.+)$/, 'known $1 · missed $2 · hard $3 · own $4'],
  [/^آخر مذاكرة (.+) · سجل (.+)$/, 'last studied $1 · joined $2'],
  [/^من (.+) يوم$/, '$1 days ago'],
  [/^من (.+) شهر$/, '$1 months ago'],
  [/^من (.+)$/, 'of $1'],
  [/^مش قادر أجيب الأرقام: (.+)$/, 'Cannot load the numbers: $1'],
  [/^حصلت مشكلة: (.+)$/, 'Something went wrong: $1'],
  [/^اتضاف (.+) كارت لأخطائي\.$/, '$1 cards added to My mistakes.'],
  [/^اتبعت (.+) كارت صعب(?: لـ(.+))?\.$/, '$1 hard cards sent$2.'],
  [/^مقارنة الفصول — (.+)$/, 'Chapter comparison — $1'],
  [/^(\d+) فصول$/, '$1 chapters'],
  [/^(\d+) دواء$/, '$1 drugs'],
  [/^(\d+) أدوية$/, '$1 drugs'],
  [/^(\d+) فصل$/, '$1 chapters']
];

var ARABIC = /[\u0600-\u06FF]/;
var KEYS_BY_LEN = Object.keys(DICT).sort(function(a, b){ return b.length - a.length; });

var SKIP = '.gloss, .en, .en-block, .drug, .answer, .sm-name, .lb-noi18n, script, style, noscript';

function translateText(t){
  var trimmed = t.trim();
  if(!trimmed) return t;
  if(DICT[trimmed] !== undefined) return t.replace(trimmed, DICT[trimmed]);
  for(var i = 0; i < RULES.length; i++){
    if(RULES[i][0].test(trimmed)){
      return t.replace(trimmed, trimmed.replace(RULES[i][0], RULES[i][1]));
    }
  }
  if(!ARABIC.test(trimmed)) return t;
  var out = trimmed;
  for(var j = 0; j < KEYS_BY_LEN.length; j++){
    var k = KEYS_BY_LEN[j];
    if(k.charAt(0) === '@') continue;
    if(out.indexOf(k) > -1) out = out.split(k).join(DICT[k]);
  }
  return ARABIC.test(out) ? t : t.replace(trimmed, out);
}

function walk(root){
  if(!root || !root.ownerDocument) return;
  var doc = root.ownerDocument || document;
  var walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: function(node){
      var p = node.parentNode;
      if(!p) return NodeFilter.FILTER_REJECT;
      if(p.closest && p.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  var n, nodes = [];
  while((n = walker.nextNode())) nodes.push(n);
  nodes.forEach(function(node){
    var next = translateText(node.nodeValue);
    if(next !== node.nodeValue) node.nodeValue = next;
  });
  var els = root.querySelectorAll ? root.querySelectorAll('[placeholder],[aria-label],[title]') : [];
  for(var i = 0; i < els.length; i++){
    ['placeholder', 'aria-label', 'title'].forEach(function(attr){
      var v = els[i].getAttribute(attr);
      if(!v) return;
      var key = '@' + attr + '=' + v;
      if(DICT[key] !== undefined) els[i].setAttribute(attr, DICT[key]);
    });
  }
}

window.MARO_I18N = function(root){
  if(document.documentElement.getAttribute('data-lang') !== 'en') return;
  walk(root || document.body);
};

/* keep async panels (friends, owner, ranking) translated as they fill in */
(function(){
  if(!window.MutationObserver || !document.body) return;
  var obs = null, queued = false, busy = false;
  function enabled(){ return document.documentElement.getAttribute('data-lang') === 'en'; }
  function run(){
    if(busy || !enabled()) return;
    busy = true;
    try{ if(obs) obs.disconnect(); }catch(e){}
    try{ window.MARO_I18N(document.body); }catch(e){}
    try{ if(obs) obs.observe(document.body, { childList: true, subtree: true, characterData: true }); }catch(e){}
    busy = false;
  }
  function queue(){ if(queued || busy) return; queued = true; setTimeout(function(){ queued = false; run(); }, 40); }
  obs = new MutationObserver(function(){ if(enabled()) queue(); });
  obs.observe(document.body, { childList: true, subtree: true, characterData: true });
})();
})();
