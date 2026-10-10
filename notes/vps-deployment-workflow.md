# النشر الإنتاجي إلى حاوية VPS عبر GitHub Actions

يشغّل workflow `ci` مهمة `deploy-vps` بعد نجاح التحقق، عند دفع إلى `main` أو تشغيله يدويًا على `main`. إذا كانت إعدادات VPS مفقودة أو ناقصة في GitHub Environment باسم `production`، يفشل النشر بوضوح قبل فتح اتصال SSH، ولا يعلن نجاحًا زائفًا.

ينقل workflow ملفات المستودع عبر SSH مع تثبيت بصمة مفتاح الخادم. ثم يتحقق من `docker-compose.production.yml` و`Dockerfile.production`، ويبني هدفي التطبيق والهجرة، ويشغّل الهجرات من خدمة `tarneeb-migrate`، ثم يعيد إنشاء التطبيق بوضع الإنتاج ويفحص API والويب. لا يرفع `.env` ولا يزامن `node_modules` أو `web-dist` أو `dist`؛ تُبنى الأصول داخل صورة الإنتاج.

يظل `docker-compose.yml` و`Dockerfile` مخصصين للتطوير. يستخدم تعريف الإنتاج المنفذين نفسيهما كما في تعريف التطوير: `3100` للـAPI و`8081` للويب. إعادة إنشاء التطبيق تسبب انقطاعًا قصيرًا محتملًا؛ لا يحقق workflow نشرًا صفري الانقطاع.

## المتطلبات على VPS

- Docker Engine وملحق Docker Compose و`rsync`.
- مستخدم نشر مخصص يستطيع تشغيل Docker Compose داخل مجلد المشروع.
- مجلد `VPS_APP_DIR` يحتوي ملفات الإنتاج والمستودع، مع ملف `.env` محلي بصلاحية `600`. لا تحفظ `.env` في Git.
- قاعدة MySQL موجودة، وإصدارها ومحرك الجدولين `users` و`custom_partners` متحقق منهما؛ اتبع [خطة ترحيل MySQL الإنتاجية](production-migration-plan.md) قبل أول نشر يطبق الهجرات.
- راجع أسماء متغيرات تشغيل الحاوية في `notes/security-remediation.md`. `VITE_OAUTH_PORTAL_URL` مطلوب لبناء تسجيل الدخول عبر الويب. إذا اختلف أصل API عن أصل الويب، اضبط `EXPO_PUBLIC_API_BASE_URL` قبل بناء الصورة. لا تضع أسرار قاعدة البيانات أو JWT ضمن build args.

> عضوية مستخدم النشر في مجموعة `docker` تمنحه عمليًا صلاحيات root. استخدم مستخدمًا ومفتاحًا مخصصين لهذا الغرض، وقيّد الوصول قدر الإمكان.

## 1. إنشاء مفتاح نشر

أنشئ زوج المفاتيح على جهازك، لا داخل المستودع:

```bash
ssh-keygen -t ed25519 -C "github-actions-tarneeb" -f ./tarneeb-deploy -N ""
```

أضف `tarneeb-deploy.pub` إلى `~/.ssh/authorized_keys` لمستخدم النشر على VPS. اجعل صلاحيات مجلد `.ssh` مساوية لـ`700` وملف `authorized_keys` مساوية لـ`600`. لا ترسل المفتاح الخاص في المحادثة أو تضفه إلى Git.

من جلسة موثوقة على VPS، اعرض بصمة مفتاح ED25519 العام للخادم:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub -E sha256
```

تحقق من البصمة عبر قناة موثوقة قبل إضافتها إلى GitHub؛ لا تعتمد بصمة `ssh-keyscan` وحدها.

## 2. إضافة GitHub Environment

في المستودع افتح **Settings → Environments → production**. ضمن **Variables** أضف:

| الاسم | القيمة |
|---|---|
| `VPS_SSH_HOST` | اسم المضيف أو IPv4، دون `ssh://` |
| `VPS_SSH_USER` | مستخدم النشر على VPS |
| `VPS_SSH_PORT` | منفذ SSH، عادةً `22` |
| `VPS_APP_DIR` | المسار المطلق لمجلد المشروع، مثل `/srv/tarneeb-arabic` |
| `VPS_SSH_HOST_KEY_SHA256` | بصمة `SHA256:...` لمفتاح ED25519 للخادم |

ضمن **Secrets** أضف:

| الاسم | القيمة |
|---|---|
| `VPS_SSH_PRIVATE_KEY` | محتوى المفتاح الخاص كاملًا، بما فيه سطرا BEGIN وEND |

لا ترسل المفتاح أو كلمة مرور MySQL في المحادثة. لا تضع `CORS_ALLOWED_ORIGINS` أو `PUBLIC_SERVER_URL` في GitHub Actions؛ قيم التشغيل لهذه الحقول مكانها ملف `.env` المحلي على VPS. يُنصح بتفعيل **Required reviewers** على بيئة `production` قبل تشغيل النشر.

## 3. تجهيز ملف `.env` على VPS

انسخ نسخة احتياطية من الإعداد الحالي ثم حرره على الخادم، واستبدل أمثلة النطاقات بقيمك الحقيقية:

```dotenv
VITE_APP_ID=<معرّف التطبيق>
JWT_SECRET=<سر عشوائي قوي>
DATABASE_URL=mysql://<user>:<password>@<host>:3306/<database>
OAUTH_SERVER_URL=https://<oauth-server>
VITE_OAUTH_PORTAL_URL=https://<oauth-portal>
OWNER_OPEN_ID=<معرّف المالك لدى OAuth>
OWNER_NAME=<اختياري>
BUILT_IN_FORGE_API_URL=https://<api-endpoint>
BUILT_IN_FORGE_API_KEY=<مفتاح API>
CORS_ALLOWED_ORIGINS=https://game.example.com
PUBLIC_SERVER_URL=https://api.example.com
# اختياري: فقط عنوان الوكيل الداخلي الذي يراه التطبيق
TRUST_PROXY_CIDRS=172.20.0.1/32
# اتركه فارغًا/غير مضبوط إذا كان الويب وAPI من الأصل نفسه
EXPO_PUBLIC_API_BASE_URL=https://api.example.com
```

`CORS_ALLOWED_ORIGINS` هو أصل الواجهة الدقيق، و`PUBLIC_SERVER_URL` أصل API العام؛ كلاهما دون مسار. إذا احتوت كلمة مرور قاعدة البيانات رموزًا خاصة، فشفّرها وفق صيغة URL. إذا كانت الواجهة وAPI على نطاق واحد، يمكن استخدام الأصل نفسه لـ`PUBLIC_SERVER_URL` وترك `EXPO_PUBLIC_API_BASE_URL` غير مضبوط. إذا كانا على نطاقين منفصلين، اجعل `EXPO_PUBLIC_API_BASE_URL` مساويًا لأصل API لأنه يُضمّن في bundle الويب وقت البناء.

بعد الحفظ:

```bash
chmod 600 .env
docker compose -f docker-compose.production.yml config -q
```

فحص `config -q` لا يطبع محتوى الأسرار. لا تشغّل الهجرة يدويًا بالتوازي مع GitHub Actions.

## 4. تشغيل النشر والتحقق منه

بعد ضبط القيم أعلاه ونجاح اختبار قاعدة اختبار مماثلة، ادفع التغيير إلى `main` أو شغّل يدويًا:

```bash
gh workflow run ci.yml --repo waleedkkk/tarneeb-arabic --ref main
```

راقب **Actions → ci → Deploy to VPS container**. النجاح الفعلي يُسجل الرسالة `VPS production API and web health checks passed.`. إذا كانت متغيرات/أسرار GitHub غائبة أو ناقصة، يفشل workflow قبل الاتصال؛ نجاح وظيفة `verify` وحدها **لا يعني تحديث الموقع الحي**.

بعد النشر افحص على VPS:

```bash
cd /srv/tarneeb-arabic
docker compose -f docker-compose.production.yml ps
docker compose -f docker-compose.production.yml logs --tail=100 tarneeb-app
```

استبدل المسار بمسار مشروعك. اختبر الموقع وتسجيل الدخول و`/api/health` وغرف WebSocket من نطاقك العام. كما تتطلب بعض تغييرات المزامنة تحديث تطبيق Android ليرسل `baseVersion` عند تعديل شريك موجود.

## 5. الفشل والرجوع

إذا فشل النشر، افحص سجل المهمة والحاوية قبل إعادة أي خطوة. إذا تعثرت الهجرة، لا تعد تشغيلها قبل فحص الجداول وسجل `__drizzle_migrations` وفق [خطة الهجرة](production-migration-plan.md)؛ بعض أوامر DDL قد تكون اكتملت حتى لو فشل بيان لاحق. إذا فشل التطبيق بعد اكتمال الهجرة، يمكن الرجوع إلى إصدار التطبيق السابق مع إبقاء الأعمدة والجداول الإضافية. لا تستعد قاعدة البيانات ولا تحذف الأعمدة إلا بعد إثبات الحاجة، لأن ذلك قد يمحو كتابات صحيحة لاحقة.
