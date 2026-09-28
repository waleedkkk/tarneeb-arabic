# طرنيب — سجل التنفيذ والتشغيل

## حالة النشر الحالية

- الموقع الحي: `https://tarneb.duckdns.org`
- آخر حزمة ويب منشورة: `entry-d2646a2d63ce0a742879d90ab047f4df.js` (MD5 `157f40b13cdba770d65158234bfbf97b` — متطابق محلي↔VPS↔حي عبر `wget`). تتضمن كل السابق + تسريع أدوار البوتات وتجميع كتابات الذاكرة وتأجيل التدريب لما بعد الجولة الأولى.
- ⚠️ طبقة التغذية الصوتية الموحّدة مُلغاة (merge `a3ed65c` → revert `1f70fdb`): تعطّلت على أجهزة حقيقية — العودة فقط بعد اختبار device.
- تلميع الشاشة الرئيسية (🎨): توزيع space-between بثلاث مناطق، بطاقات ميزات بقيم بارزة، هالة خلفية ناعمة بدل الدائرة المقطوعة، تدرّج أوضح للنصوص. (نُشر عبر `dc997e0`.)
- تلميع شاشة الإعدادات (🎨): هالة ذهبية خلف رأس الشاشة، شريط ذهبي بجانب عنوان مساحة التحكم، قيم بطاقات الملخص أكبر (20px)، عناوين التبويبات أوضح. (`e270342` — حي عبر `832bf3c1`.)
- آخر commit على GitHub `main`: `e270342643999bb4fc0930322815dd1da0ca5e2c`؛ لا فروع معلقة — `fix/ui-cleanup` حُذف (كان مدمجًا أصلاً).
- **مسار النشر الحي:** يقدّم Nginx الجذر `dist/`؛ أي نشر ويب = تصدير إلى `web-dist/` ثم نسخه إلى `dist/` (مجلدان مستبعدان من git).
- WSS/WebRTC signaling: `/ws/rtc/v2`
- WSS LAN gateway: `/ws/lan/v2`
- API registers LAN rooms: `POST /api/lan/rooms` ويتطلب تسجيل دخول.
- Nginx يوجّه `/api/` و`/ws/` إلى حاوية `tarneeb-app` على المنفذ `3100`.

## آخر التحقق (2026-09-28 — تحديث)

- HEAD المحلي = `origin/main` = `e270342` — نظيف، لا شيء غير مدفوع.
- `web-dist` أُعيد بناؤه: `entry-832bf3c1cdb5a31807fc4f2f8e99a7f5.js` + `precache-manifest` (`60d4ef02…`).
- MD5 الباندل المحلي = MD5 الباندل على الـ VPS (`dist/`): `efbbcc053bc5bbab50ca7851904a0390` — تحقق مباشر عبر SSH، لا حاجة لإعادة نشر.
- SSH أُصلح: فك حظر `172.25.0.3` من fail2ban + مفتاح `tarneeb-vps-deploy` مسجل + whitelist دائم `172.16.0.0/12` في `jail.local`.
- `dist/` المحلي متزامن مع `web-dist`.
- `tsc --noEmit` نظيف، `vitest`: 87 ملفًا / 581 اختبارًا خضراء.
- `https://tarneb.duckdns.org/api/health` → `{"ok":true}`.

### التحقق السابق (2026-09-26) — ثلاثي كامل حينها

- HEAD حينها `bfc41b8…` = آخر commit مدفوع على `main`.
- MD5 حينها `3355f7ae6c4c5d22ca1e069d400137b8` (متطابق بايت-لبايت).
- الاختبارات حينها: 82 ملفًا / 550 اختبارًا ناجحًا — الآن نحن على إصدار أحدث.

## التعديلات المنفذة

- redesigned شاشة «حسابي» والإعدادات.
- دعم خطوط IBM Plex/Cairo وPWA icon جديدة.
- PWA Offline مع Service Worker وprecache manifest.
- WebRTC DataChannel بين PWA.
- WSS bridge بين Native وPWA عند توفر الإنترنت.
- إضافة `/ws/lan/v2` مع مصادقة الغرفة والسر ومعدل الرسائل.
- إصلاح توجيه WebSocket المتعدد المسارات باستخدام `noServer` وupgrade dispatcher.
- استبدال الشعار في الشاشة الرئيسية واستخدام `assets/images/tarneeb-home-logo.png` بحجم 235×235.
- إزالة كلمة «لمم» من شارة عدد اللطوش، مع إبقاء الرقم.
- تحديث نصوص نتيجة الجولة واستخدام «لطوش» بدل «لمم» في نصوص العقود.
- نظام حزم الثيم الموحّد (`lib/tarneeb/themes.ts`): أربع حزم (الزمرّد الكلاسيكي، مجلس الكافيه، سرب الليل، صوالين الفخامة) تحكم سطح الطاولة ووجه البطاقة وظهرها معًا.
- هجرة تلقائية لإعدادات الثيم القديمة: emerald→classic، midnight→midnight، sand→cafe، وأي قيمة مجهولة→classic.
- دمج أقسام «سطح الطاولة» و«نقش ظهر البطاقات» و«وجه البطاقات» في قسم واحد «الثيم» بمعاينات مصغّرة حيّة.
- ظهورا بطاقتان جديدان: walnut (بني خشبي) وmajesty (فحمي بذهب).

## قاعدة النشر السريع

### تعديل ويب بسيط

لا يتم بناء APK أو الخادم. выполня تصدير الويب فقط ثم رفع `web-dist`:

```bash
CI=1 ./node_modules/.bin/expo export --platform web --output-dir web-dist
node scripts/generate-precache-manifest.mjs web-dist
NEW_PASS='<set-locally>' node /tmp/opencode/sshwork/deploy.cjs
```

ملاحظة: ملف `.tsx` أو `.ts` لا يعمل مباشرة على الموقع الحي؛ الموقع يستهلك حزمة JavaScript مولّدة من Expo.

### تعديل سيرفر فقط

- رفع ملف/ملفات الخادم المعدلة فقط إلى `/root/opencode-docker/workspace/tarneeb-arabic`.
- تنفيذ `docker compose restart tarneeb-app`.
- لا يتم تصدير الويب أو بناء APK.

### تعديل كبير

- تصدير الويب الكامل.
- `tsc --noEmit` و`expo lint` و`vitest run`.
- `esbuild` للـ server bundle عند الحاجة.
- بناء APK فقط إذا طُلب تعديل Native فعلي.

## الخطة المؤجلة

الخطة الكاملة للّعب بين PWA وNative بدون إنترنت موجودة في `implementation_plan.md` تحت:

`Manual WebRTC بدون إنترنت (PWA ↔ Native)`

الوضع الحالي:

- Native ↔ Native: TCP محلي ويعمل بدون إنترنت.
- PWA ↔ PWA: يحتاج WSS مع الإنترنت حاليًا.
- Native ↔ PWA: WSS مع الإنترنت حاليًا.
- Manual QR WebRTC: مؤجل، ولم يُنفذ بعد.

## ملاحظات أمنية

- لا تُخزن كلمات المرور أو مفاتيح النشر في المستودع.
- كلمة مرور SSH يجب أن تُضبط في بيئة محلية ولا تُرسل إلى الملفات أو Git.
- بعد استخدام كلمة مرور مشتركة، يُفضّل تدويرها.
- كل التطويرات مكرّطة ومدفوعة إلى GitHub `main` عند `bfc41b8` (تحقق 2026-09-26).
