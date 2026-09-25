# طرنيب — سجل التنفيذ والتشغيل

## حالة النشر الحالية

- الموقع الحي: `https://tarneb.duckdns.org`
- آخر حزمة ويب معروفة: `entry-a80591a2e2e2bea1a1f3cf68bc314d6a.js`
- WSS/WebRTC signaling: `/ws/rtc/v2`
- WSS LAN gateway: `/ws/lan/v2`
- API registers LAN rooms: `POST /api/lan/rooms` ويتطلب تسجيل دخول.
- Nginx يوجّه `/api/` و`/ws/` إلى حاوية `tarneeb-app` على المنفذ `3100`.

## آخر التحقق

- TypeScript: `tsc --noEmit` ناجح.
- Expo lint: ناجح.
- الاختبارات الكاملة: 82 ملفًا / 550 اختبارًا ناجحًا.
- تم التحقق من فتح WSS للمسارين عبر `wss://tarneb.duckdns.org`.
- حاوية `tarneeb-app`: `running healthy`.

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
- التطويرات الحالية غير مكرّطة إلى GitHub بعد آخر commit محلي.
