# النشر التلقائي إلى حاوية VPS عبر GitHub Actions

أضيف إلى سير عمل `ci` في `.github/workflows/ci.yml` مهمتا `deploy-vps` (إعادة بناء كاملة) و`fast-deploy-vps` (تصدير الويب فقط دون إعادة تشغيل الحاوية). لا تُنفّذ أي منهما إلا بعد نجاح فحوص `verify`، وعند دفع إلى `main` (أو تشغيل يدوي على `main` لـ`deploy-vps`)؛ بينما تُتخطّى عملية النشر تلقائيًا عند تغييرات التوثيق أو الاختبارات أو ملفات سير العمل فقط. يبقى `.github/workflows/fast-deploy.yml` متاحًا للتشغيل اليدوي (`workflow_dispatch`) فقط مع مشاركة قفل التزامن نفسه `tarneeb-vps-production`. إذا لم تكن إعدادات VPS قد أُضيفت بعد إلى بيئة GitHub، تتخطى المهمة النشر برسالة تنبيه بدل محاولة اتصال غير مهيأة.

ينقل workflow ملفات المستودع إلى مجلد المشروع على VPS عبر SSH مع تثبيت بصمة مفتاح الخادم، ثم يشغّل `pnpm install --frozen-lockfile` و`pnpm export:web` ويعيد إنشاء خدمة `tarneeb-app`. بعد التشغيل يفحص `/api/health` من داخل الحاوية. لا يرفع ملفات `.env`، ولا يزامن مجلدات `node_modules` أو الإصدارات الأصلية المولدة.

## المتطلبات على VPS

- حساب SSH المسجل حاليًا في `VPS_SSH_USER` يستطيع تشغيل `rsync` و`docker compose` على مشروع طرنيب. سيبقى حساب `root` كما هو حسب طلبك.
- تثبيت Docker Engine وملحق Docker Compose و`rsync` على VPS.
- وجود `docker-compose.yml` ومجلد المشروع في المسار الذي ستسجله كـ`VPS_APP_DIR`.
- ضبط ملف `.env` على VPS بالقيم التشغيلية، وعدم حفظه في Git. يحتاج إعداد CORS إلى أصل واجهة الويب الدقيق، ويحتاج `PUBLIC_SERVER_URL` إلى عنوان HTTPS العام لخادم API. راجع قسم «إعداد القيم مع Docker Compose على VPS» في `notes/security-remediation.md`.
- يسبب تحديث الاعتماديات وإعادة إنشاء الحاوية فترة انقطاع قصيرة. هذا workflow لا ينفذ نشرًا صفري الانقطاع.

> استخدام `root` يمنح مفتاح GitHub Actions صلاحيات كاملة على الخادم؛ أي تسرب للمفتاح أو تعديل ضار في workflow قد يتيح تغيير النظام أو حذف البيانات. سنُبقي المستخدم الحالي كما طلبت، لذا احصر المفتاح في بيئة `production`، واحمِ `main`، وفعّل **Required reviewers** على البيئة إن أمكن، ولا تعِد استخدام المفتاح لأغراض أخرى. لا يغيّر هذا العمل حساب VPS أو قيمة `VPS_SSH_USER`.

## 1. إنشاء مفتاح نشر

أنشئ زوج مفاتيح على جهازك، لا داخل المستودع:

```bash
ssh-keygen -t ed25519 -C "github-actions-tarneeb" -f ./tarneeb-deploy -N ""
```

أضف محتوى `tarneeb-deploy.pub` إلى `~/.ssh/authorized_keys` لمستخدم النشر على VPS، مع الأذونات المعتادة (`700` لمجلد `.ssh` و`600` لملف `authorized_keys`). لا ترسل المفتاح الخاص في محادثة أو commit. سيُحفظ `tarneeb-deploy` الخاص كـGitHub Secret في الخطوة التالية.

من جلسة موثوقة على VPS، اعرض بصمة مفتاح SSH العام للخادم:

```bash
ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub -E sha256
```

انسخ قيمة `SHA256:...` وتحقق منها عبر قناة موثوقة؛ لا تعتمد بصمة غير متحققة من `ssh-keyscan` وحده.

## 2. إضافة متغيرات وأسرار GitHub

في مستودع GitHub افتح **Settings → Environments → New environment**، وأنشئ بيئة باسم `production`. ضمن هذه البيئة أضف المتغيرات التالية (Variables):

| الاسم | القيمة |
|---|---|
| `VPS_SSH_HOST` | اسم المضيف أو IPv4 للخادم، دون `ssh://` |
| `VPS_SSH_USER` | اسم مستخدم SSH الحالي كما هو؛ يقبل workflow حساب `root` إذا كان هذا هو الإعداد الحالي |
| `VPS_SSH_PORT` | منفذ SSH، عادةً `22` |
| `VPS_APP_DIR` | مسار مطلق إلى مجلد المشروع الذي يحتوي `docker-compose.yml`، بلا مسافات؛ مثل `/srv/tarneeb-arabic` |
| `VPS_SSH_HOST_KEY_SHA256` | بصمة `SHA256:...` لمفتاح ED25519 العام لخادم SSH |

أضف في البيئة نفسها Secret واحدًا:

| الاسم | القيمة |
|---|---|
| `VPS_SSH_PRIVATE_KEY` | محتوى المفتاح الخاص `tarneeb-deploy` كاملًا، بما فيه سطرا BEGIN وEND |

يمكن تفعيل **Required reviewers** على بيئة `production` إذا رغبت بموافقة بشرية قبل كل نشر. لا تضع `CORS_ALLOWED_ORIGINS` أو `PUBLIC_SERVER_URL` في أسرار GitHub لهذا workflow؛ هما إعداد تشغيل محفوظ في `.env` على VPS، وليس workflow من يقرر قيمهما.

## 3. اختبار اتصال SSH بأمان قبل النشر

بعد دمج ملف `.github/workflows/ssh-preflight.yml` في `main`، افتح **Actions → ssh-preflight → Run workflow** واختر `main`. يستخدم الفحص قيمة `VPS_SSH_USER` الحالية كما هي، بما فيها `root`، ويتحقق من صيغة الإعدادات والمفتاح الخاص غير المشفر، ويطابق بصمة مفتاح ED25519 للخادم قبل تسجيل الدخول، ثم ينفذ أوامر قراءة فقط للتحقق من مطابقة هوية الحساب ومسار المشروع وصحة إعداد Compose ووجود `rsync`.

هذا الفحص **لا يزامن ملفات، ولا يشغّل `pnpm` أو migrations، ولا يبني الحاوية أو يعيد تشغيلها**. وهو لا يغيّر المستخدم أو الإعدادات. بقاء `root` يعني أن مساري النشر سيعملان بصلاحياته الكاملة عند تشغيلهما؛ لذلك شغّل الفحص التمهيدي أولًا وتأكد من تطابق بصمة الخادم.

## 4. تشغيل النشر والتحقق منه

بعد حفظ المتغيرات والسر، ادفع commit إلى `main`؛ ستعمل فحوص CI أولًا ثم يبدأ النشر عند نجاحها. لتشغيله يدويًا من الطرفية بعد إضافة الـworkflow إلى GitHub، نفّذ:

```bash
gh workflow run ci.yml --repo waleedkkk/tarneeb-arabic --ref main
```

أو افتح **Actions → ci → Run workflow** واختر `main`.

راقب job باسم **Deploy to VPS container**. النجاح ينتهي برسالة `VPS container health check passed.`. إذا لم تُضبط متغيرات/سر البيئة إطلاقًا فسيظهر job متخطّى عمدًا. أما الإعداد الجزئي أو عدم تطابق بصمة SSH فيفشل قبل مزامنة الملفات.

يمكنك بعد ذلك التحقق يدويًا على VPS:

```bash
cd /srv/tarneeb-arabic
docker compose ps
docker compose logs --tail=100 tarneeb-app
```

استبدل مسار المثال بمسارك. اختبر الموقع وAPI وغرف WebSocket من نطاقك العام بعد كل تحديث.

## 5. الفشل والتراجع

إذا فشل فحص الصحة، راجع سبب الفشل في سجل المهمة ثم افحص حالة الحاوية والسجلات على VPS. لإرجاع الإصدار، أعد الملفات إلى commit سابق في المستودع ثم ادفع التغيير إلى `main`؛ سيشغّل ذلك CI والنشر على الإصدار المعاد. لا ينفذ workflow تراجعًا آليًا، ولا يغيّر أو ينسخ ملف `.env`، ولا يرسل بياناته إلى GitHub.
