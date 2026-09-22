# تعطل الإقلاع على APK بسبب `window` في React Native

## المشكلة

APK 1.0.25 يتعطل حتميًا عند الإقلاع على أندرويد (تثبيت جديد): الشعار ثم شاشة
«تم حفظ تقرير تشخيص آمن» في كل مرة، بلا وصول لأي شاشة. الويب يعمل طبيعيًا.

## الأدلة

- شاشة التشخيص أكدت اصطياد `DiagnosticErrorBoundary` لخطأ render/effect حتمي.
- نسخة تشخيصية عرضت النص: `TypeError: undefined is not a function`
  داخل `commitHookEffectListMount` (effect لحظة التركيب).
- نسخة ثانية عرضت مكدس المكونات المختصر فسمّت الجاني:
  `at PwaInstallBanner → … → at Home → at GameScreen`.

## السبب الجذري

فحص `typeof window !== "undefined"` في `isBrowser()` (lib/pwa/install-policy.ts)
كان يُفترض أنه لا يوجد `window` إلا في المتصفح. لكن **React Native يُعرّف
`window` عالميًا عند الإقلاع** (`global.window = global` في
`react-native/Libraries/Core/setUpGlobals.js` — تم التحقق حرفيًا).

النتيجة على الهاتف: الحارس يمرّ خطأً ← `usePwaInstall` ينفذ كود ويب ←
`window.addEventListener` غير موجودة على الأصلي ← رمي متزامن داخل effect ←
الحدود (boundary) في كل إقلاع. على الويب window حقيقي فلا يظهر العطل أبدًا.

## الإصلاح (1.0.26)

- `isBrowser()` أصبح يستبعد React Native صراحةً (`navigator.product` +
  وجود `addEventListener` + وجود `localStorage`) — بلا اعتماد على RN
  (يبقى قابلًا للاختبار في Node).
- effect البانر يستخدم `isBrowser()` الموحدة بدل الفحص اليدوي.
- اختبار انحدار يحاكي بيئة RN (`window` بلا واجهات متصفح) ويفشل قبل الإصلاح.
- `tests/pwa-install-policy.test.ts` — قسم «isBrowser يميز المتصفح الحقيقي
  عن React Native».
- Commits: `6045d6e` (الإصلاح) + `7f1331f` (رفع 1.0.26/10026).

## مناطق فُحصت وثبتت سلامتها

- `isTranscriptEnabled` (match-transcript.ts): آمن — `try/catch` يبتلع الفشل
  ويعيد `false` على الأصلي.
- فحوص `typeof document` (theme-provider/rtl-style): آمنة — `document` غير
  معرّف فعلًا على RN.

## قاعدة دائمة

**ممنوع فحص `typeof window` وحده في أي كود مشترك** — استخدم دائمًا
`isBrowser()` من `lib/pwa/install-policy` (أو `Platform.OS === "web"` عند
الحاجة لمنطق واجهة).
