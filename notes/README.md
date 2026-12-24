# ملاحظات المشروع

## ملفات مؤرشفة (مشاكل محلولة — للقراءة التاريخية فقط)

| الملف | المشكلة | الحل |
|---|---|---|
| [android-apk-identity-audit.md](archive/android-apk-identity-audit.md) | كانت إصلاحات التخطيط تبدو بلا أثر لاحتمال قِدم نسخة APK المثبتة. | تدقيق هوية أثبت تطابق الحزمة مع توحيد الإصدار اللاحق (1.0.24). |
| [android-bidding-layout-root-cause.md](archive/android-bidding-layout-root-cause.md) | شبكة المزايدة ومروحة الورق مقصوصة على شاشات أندرويد القصيرة. | رُفضت نظرية CSS؛ السبب هامش سفلي مزدوج و`ScrollView` غير مربوط — أُصلح بـ`flex:1` وحشوة واحدة. |
| [android-layout-comprehensive-audit.md](archive/android-layout-comprehensive-audit.md) | فروقات منهجية بين معاينة الويب وAPK عبر الشاشات. | تشخيص فقط بلا كود؛ غطته الإصلاحات اللاحقة وعقد `native-screen-layout`. |
| [android-version-and-layout-fix.md](archive/android-version-and-layout-fix.md) | إصدارات أندرويد غير مميزة وتعريفات حشوة سفلية مبعثرة. | رفع الإصدار وإنشاء عقد `TAB_SCREEN_SAFE_EDGES` الموحد. |
| [apk-layout-investigation.md](archive/apk-layout-investigation.md) | ازدحام مروحة الشريك وضغط يد اللاعب من لقطتي شاشة. | فرضية أولية تجاوزتها الإصلاحات اللاحقة. |
| [bidding-fix-plan.md](archive/bidding-fix-plan.md) | اختفاء أزرار المزايدة 7-13 على أندرويد. | خطة سطور دقيقة نُفذت: إسقاط الحافة السفلية وحشوة `insets.bottom+34`. |
| [bidding-numbers-missing-investigation.md](archive/bidding-numbers-missing-investigation.md) | نفس اختفاء أزرار المزايدة (تحقيق نهائي). | السبب هامش `SafeAreaView` مزدوج؛ الإصلاح بـ`useSafeAreaInsets` وارتفاع شريط التبويب. |
| [card-fan-worklet-crash-fix.md](archive/card-fan-worklet-crash-fix.md) | انهيار APK عند إفلات البطاقة (`Object is not a function` داخل Worklet). | حُسبت العتبة في خيط JS مع `runOnJS`، مع اختبار انحدار. |
| [dev-container-pipe-fix.md](archive/dev-container-pipe-fix.md) | حلقة موت الحاوية (ENOSPC من مراقبة inotify). | حذف `.cxx` وتقييد `watchFolders`/`blockList` وتثبيت Node 22. |
| [diagnostic-log.md](archive/diagnostic-log.md) | الحاجة لربط أخطاء APK المرئية بالإصدار دون تسريب بيانات. | شاشة تشخيص محلية (آخر 30 سجلًا منقحًا) مع نسخ/مشاركة. |
| [imported-android-gesture-rtl-fixes.md](archive/imported-android-gesture-rtl-fixes.md) | تعارض النقر/السحب على أندرويد الحقيقي و`forceRTL` يحتاج إعادة إنشاء النشاط. | `Gesture.Race` واحد مع `pressSignal` وإعادة تشغيل أصلية. |
| [layout-diagnosis-before-change.md](archive/layout-diagnosis-before-change.md) | تشخيص تمهيدي لفروقات الويب/APK قبل أي تعديل. | نُفذت إصلاحاته (`flex:1/flexGrow:1` + اختبار انحدار). |
| [local-room-connection-investigation.md](archive/local-room-connection-investigation.md) | انضمام رمز الغرفة صامت حتى المهلة بسبب `require` لوحدة ESM. | استيراد ديناميكي `await import()` مع حراس `socketRef/finishOnce`. |
| [low-end-device-performance.md](archive/low-end-device-performance.md) | تقطيع على الأجهزة الضعيفة من إعادة رسم المؤقت والسحب. | سياق مؤقت منفصل وقيم Reanimated مشتركة و`memo`، مع اختبار عزل أداء. |
| [rtl-native-fix.md](archive/rtl-native-fix.md) | المعاينة تستخدم `dir=rtl` بينما APK يحتاج `I18nManager` مع إعادة تشغيل. | `lib/rtl.ts` و`lib/rtl-style.ts` مع جزيرة `ltr` مقصودة للطاولة. |
| [rn-window-launch-crash.md](archive/rn-window-launch-crash.md) | APK 1.0.25 يتعطل عند الإقلاع: فحص `typeof window` يمرّ على RN (يُعرّف `window` عالميًا) فيستدعي `addEventListener` غير الموجودة. | تصليب `isBrowser()` (استبعاد RN + فحص الواجهات) مع اختبار انحدار؛ الإصدار 1.0.26. |
| [dialogue-stance-review.md](archive/dialogue-stance-review.md) | سجل حقيقي كشف: احتفال بعقد ميت، ضمير خاطئ (طلبك/طلبهم)، ومديح بعد فوز الخصم — لتوجيه فئة أعمى الفريق. | وسم `stance` للسطور + توجيه العقد المكسور حسب الفريق + بوابة المديح + إصلاح أداة السجل (اللمّة 13). |
| [round-result-mood.md](archive/round-result-mood.md) | شاشة النتيجة محايدة دائمًا: لا فرق بصري بين كسر طلب الخصم وفشل طلبك. | دالة `determineRoundOutcome` النقية + شارة وعنوان وإطار بلون الحالة (ذهبي/أحمر خافت). |
| [fix-html-lang-arabic.md](archive/fix-html-lang-arabic.md) | وسم `<html lang="en">` يجعل المتصفح يعرض فقاعة ترجمة Google رغم أن اللعبة عربية كاملاً. | `lang="ar" dir="rtl"` + `<meta name="google" content="notranslate">`. |
| [account-screen-growth.md](archive/account-screen-growth.md) | شاشة حسابي فقيرة: لا أوسمة ولا سجل مهني ولا ألقاب، وبطاقتان ضيقتان. | 8 أوسمة + 9 مؤشرات مسيرة + 5 ألقاب تُفتح بالإنجاز + بطاقة عريضة وشريط شريك. |
| [fix-modal-bubbles-root-causes.md](archive/fix-modal-bubbles-root-causes.md) | سجل اللطوش فارغ، وفقاعات الخصوم خارج الشاشة، وفقاعة الشريك تغطي وجهه. | ارتفاعات محددة للمودال + فقاعات تفتح نحو الوسط + فقاعة الشريك أسفل البطاقات بذيل علوي. |
| [bubble-tight-fit.md](archive/bubble-tight-fit.md) | الفقاعة القصيرة منفوخة: صندوق ثابت 126px ونص 70px فالهامش المرئي ~25px. | عرض يتناسب مع طول النص (7.2px/حرف، أرضية 68px) — التصاق ~7px بسطر واحد مضمون. |
| [table-lower-zone-indicators.md](archive/table-lower-zone-indicators.md) | مؤشر الدور والبانر أعلى الطاولة يحجبان اللعب، و«دورك للعب» مكررة فوق البطاقات. | فقاعة الشريك بجانب الصورة + مؤشر الدور والبانر في المنطقة السفلى + حذف التكرار. |
| [transcript-button-setting.md](archive/transcript-button-setting.md) | زر نسخ السجل يظهر عبر آلية خفية بلا خيار واضح. | `showTranscriptButton` في الإعدادات (متوقف افتراضيًا) + إبقاء آلية التطوير. |
| [cache-storage-audit.md](archive/cache-storage-audit.md) | حفظ المباراة مع كل ورقة يحجب الخيط، والحزم بلا immutable، وGradle بلا كاش. | debounce 2s + ترويسة سنة للحزم + `setup-gradle` في CI. |
| [fix-result-freeze-evolution.md](archive/fix-result-freeze-evolution.md) | شاشة النتيجة متجمدة دائمًا على الهاتف بعد الجولة. | قياس: 2.5s/شخصية → التطور مؤجل 20s ويُلغى عند التقدم. |
| [slow-evolution-gating.md](archive/slow-evolution-gating.md) | التطور سريع ومكلف: جيل كامل كل جولة بتكلفة تجميد عالية. | تنصيف الأيدي (30/15) + بوابة 45 دقيقة بين الأجيال. |
| [evolution-never-cancelled.md](archive/evolution-never-cancelled.md) | طلب صريح: لا إلغاء ولا تأجيل للتطور بأي شكل (نُسخ التأجيل لاحقًا للفورية). | اكتمال حتمي فوري + تقطيع كل 5 أيدٍ. |
| [realistic-evolution-fingerprint.md](archive/realistic-evolution-fingerprint.md) | التطور بمعزل عن الإنسان: بوت-ضد-بوت في غرفة مغلقة. | بصمة أسلوبك + ظل يُدرَّب الخصوم ضده والشريك معه + سطر شرح لكل جيل. |
| [final-trick-pause-and-diagnostics.md](archive/final-trick-pause-and-diagnostics.md) | اللطشة 13 تُحسم فورًا فلا يُرى كرت الحسم، ومهام نهاية الجولة بلا قياس على الجهاز. | الـ13 تمر `trickResult` بمهلة 2000ms + توقيت ذاتي في سجل التشخيص القائم. |
| [founding-round-robin.md](archive/founding-round-robin.md) | تجميد ما بعد الجولة 1 فقط: التأسيس الكامل (7 شخصيات) دفعة واحدة. | حل بديل موثق في [evolution-idle-queue.md](archive/evolution-idle-queue.md). |
| [evolution-idle-queue.md](archive/evolution-idle-queue.md) | السجلات المتقادمة والخصوم والشريك الذين هم على الطاولة ينفذون جيلًا كاملًا في نافذة واحدة. | طابور على الطاولة فقط، شخصية واحدة لكل نافذة خمول، وحفظ تدريجي؛ لا إلغاء ولا معدل نصف للغائبين. |
| [partner-signals-and-chemistry.md](archive/partner-signals-and-chemistry.md) | الشريك لا يفهم أسباب تفويت اللطش أو فتح نوع معين ولا توجد كيمياء شراكة. | رصد إشارات التفويت وإرجاع النوع المفضل + كيمياء الشراكة وسجل الفوز مع كل شريك. |
| [partner-advanced-tactics.md](archive/partner-advanced-tactics.md) | الشريك يسحب طرنيبك على الفراغ، ويحرق الشايب بوجه الآص، ويتجاهل إشارة التخلص. | كبح السحب عند فراغ الخصمين (حتى فوق Endgame) + استدراج الآص + أولوية تسليم +5.5. |
| [partner-coordination-and-roster-stability.md](archive/partner-coordination-and-roster-stability.md) | الشريك قد يتفوق على بطاقة زميله، والتشكيل العشوائي يعود إلى الافتراضي في الجولة الثانية. | تفويت قانوني موحد للمقعد 2 + وضع random/custom + تثبيت التشكيل من MatchState بين الجولات. |
| [web-production-serving.md](archive/web-production-serving.md) | المنفذ 8081 كان Metro التطويري فيبتلع حزمة 9.3MB غير مضغوطة ويبدو كعطل عند الفتح. | خادم static للإنتاج من dist مع fallback وCache-Control immutable وإبقاء API على 3100. |
| [trick-history-labels.md](archive/trick-history-labels.md) | أسماء أنواع ووجهات البطاقات والقطع وآخر ورقة لا تطابق حقيقة اللطش. | تسميات رسمية + تمييز القطع + الافتتاح/الملاحق/الحسم/اللطش الأخيرة. |
| [settings-hardening.md](archive/settings-hardening.md) | هدف المباراة غير موصول، التصفير ناقص، والشركاء السحابيون لا يسجلون قبل بدء اللعب. | تثبيت الهدف + تصفير محلي شامل + hydration ومزامنة + استعادة الافتراضي + الوصولية. |

## وثائق حية

وثائق تصميم مرجعية ما زالت سارية (لا تؤرشف):

- [TARNEEB_BUILD_SPEC.md](TARNEEB_BUILD_SPEC.md) — وثيقة البناء الشاملة للمشروع.
- [architecture-network-ai.md](architecture-network-ai.md) — بنية الشبكة المحلية والذكاء الاصطناعي (مع فجوات مرشحة للتطوير).
- [account-sync.md](account-sync.md) — الحساب والمزامنة السحابية الاختيارية (المرحلة 2 مؤجلة موثقًا).
- [persona-evolution.md](persona-evolution.md) — نظام التطور الذاتي للشخصيات.
- [flexible-local-room.md](flexible-local-room.md) — عقد سلوك الغرفة المحلية المرنة.
- [ai30-design-notes.md](ai30-design-notes.md) — ملاحظات AI 3.0 (فيها بنود متبقية).
- [doc-build-notes.md](doc-build-notes.md) — حصاد ثوابت الوثيقة الشاملة (قائمة فحص غير مكتملة).
- [admin-liveops-plan.md](admin-liveops-plan.md) — خطة وتصميم تطوير لوحة التحكم الإدارية (LiveOps V3: 3 دفعات جاهزة للتنفيذ).
