> تم الحل — محفوظ للأرشيف فقط.
# استقرار حاوية التطوير: السبب الحقيقي ENOSPC (ومشكلة ثانوية بالأنابيب)

## السبب الجذري: نفاد مراقبي الملفات (inotify)
حد النظام المشترك `fs.inotify.max_user_watches = 61656` (لا يمكن رفعه —
نظام ملفات للقراءة فقط)، وMetro (عبر `metro-file-map/FallbackWatcher`،
إذ لا watchman بالحاوية) يراقب كل مجلد تحت `/app` بشكل متكرر. مخلفات بناء
APK محلي قديم (~450MB) كانت تستهلك آلاف المراقبات:
- `node_modules/*/android/.cxx` (ست حزم: reanimated/screens/worklets/…)
- `android/app/.cxx` (مخرجات prebuild محلية، مجلد غير متتبع بالgit)

عند تجاوز الحد أثناء الزحف: `Error: ENOSPC ... watch '.../.cxx/...'` ثم
`@expo/cli errors.js:130 throw` → خروج 7 → `concurrently -k` يقتل سيرفر
اللعبة → إعادة تشغيل → زحف بارد مجددًا → حلقة موت (أحيانًا 237+ إعادة).

## الإصلاح المطبق
1. **حذف المخلفات**: كل مجلدات `.cxx` و`android/build` من `node_modules`
   (~900MB مع `android/` المشروع) — مولّدة محليًا من بناء APK سابق.
2. **`metro.config.js`**: `resolver.blockList` يستبعد `.cxx` و`.git`،
   و`watchFolders` مقيدة بمجلدات المصدر فقط (تحديث الاعتماديات أو
   `global.css` يتطلب إعادة تشغيل — موثق بالملف).
3. **رقعة ثانوية حقيقية** في `node_modules/expo-server` (خارج المستودع):
   `respond()` بلا التقاط لرفض `pipeline` عند إغلاق العميل + حارس `error`
   خام — كانت تسقط العملية أحيانًا عند تحديث الصفحة أثناء الإرسال.
   تُمسح بأي `pnpm install` — أعد التطبيق من هذا الوصف عند الحاجة.
4. **`Dockerfile`: Node 24 ← 22** (سطر Expo SDK 54 المدعوم رسميًا).
5. **`docker-compose.yml`**: مصدر الربط `${TARNEEB_SRC:-.}` لأن مسار الـdaemon
   (`/root/opencode-docker/...`) يختلف عن مسار الشل (`/workspace/...`) —
   شغّل بـ`TARNEEB_SRC=/root/opencode-docker/workspace/tarneeb-arabic`.

## التحقق
استقرار 9+ دقائق بلا إعادة تشغيل + صفحة كاملة (91KB) تُخدم بنجاح.
