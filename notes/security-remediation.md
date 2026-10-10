# سجل معالجة تدقيق Tarneeb Arabic

**التاريخ:** 9 أكتوبر 2026
**النطاق:** إصلاح الاعتماديات الحرجة، CORS والثقة بالوكيل، السجلات الحساسة، وتدريب الشريك المخصص بالخلفية.

## ملخص التنفيذ

### الاعتماديات الحرجة

أُضيفت overrides في `package.json` وحُدّث `pnpm-lock.yaml` إلى:

- `proxy-addr@2.0.8`
- `shell-quote@1.12.0`
- `tar@7.5.22`

نتيجة `pnpm audit --prod` بعد التحديث: **لا توجد تنبيهات حرجة**؛ بقيت 155 تنبيهًا (91 عاليًا، 56 متوسطًا، 8 منخفضة)، لذا يظل أمر التدقيق ذا رمز خروج غير صفري. هذه البقايا تتطلب مراجعة وترقيات توافقية منفصلة، ولا تُعدّ ثغرات قابلة للاستغلال تلقائيًا في التطبيق.

### CORS والثقة بالوكيل والعناوين العامة

- استُبدل انعكاس أي `Origin` بقائمة سماح دقيقة؛ الأصول غير المصرح بها تُرفض قبل الوصول للمسارات، وتُرسل بيانات الاعتماد فقط للأصل المسموح، مع `Vary: Origin`.
- الأصل `null` لا يُقبل. يسمح الخادم بطلبات same-origin، وبالطلبات التي لا تحمل `Origin` (مثل عملاء الخادم/التطبيق الأصلي).
- أُزيل `trust proxy: true`. الثقة معطلة افتراضيًا ولا تُفعّل إلا لعناوين/شبكات الوكيل التي يحددها المشغل.
- أصبح ضبط `Secure` للكوكي تابعًا إلى `req.secure` من Express بدل قراءة `X-Forwarded-Proto` مباشرة.
- لم تعد عناوين WSS لغرف LAN/RTC تُبنى من `Host` أو `X-Forwarded-Host` أو `X-Forwarded-Proto` الواردة. تُبنى من `PUBLIC_SERVER_URL` ثابت ومتحقق منه؛ إذا غاب الإعداد تفشل نقاط إنشاء الغرف مغلقةً برد `503`.

إعدادات البيئة المطلوبة في الإنتاج:

```dotenv
# عنوان واجهة الويب الدقيق كما يراه المتصفح؛ أضف أكثر من أصل مفصولًا بفواصل عند الحاجة.
CORS_ALLOWED_ORIGINS=https://game.example.com

# عنوان الخادم العام HTTPS؛ تُحوّل مسارات WS منه إلى WSS.
PUBLIC_SERVER_URL=https://api.example.com

# اختياري: عناوين/CIDR لأقران الوكيل العكسي الذين يتصلون مباشرةً بـ Node.
# استخدم العناوين التي يراها التطبيق داخل الحاوية، لا عناوين العملاء.
TRUST_PROXY_CIDRS=10.0.0.12/32,172.20.0.1/32
```

لا تستخدم wildcard في CORS. إذا كانت الواجهة والخادم على الأصل نفسه فلا يلزم CORS للطلبات العادية؛ أما عند فصل الأصلين فيجب ضبط `CORS_ALLOWED_ORIGINS` بالأصل الكامل (scheme + host + port). لا تضف `TRUST_PROXY_CIDRS` إلا بعد ضبط الوكيل لحذف قيم forwarded التي يرسلها العميل واستبدالها بالقيم الصحيحة.

### إعداد القيم مع Docker Compose على VPS

يمرر `docker-compose.yml` الآن متغيرات الخادم وOAuth وقاعدة البيانات، إضافةً إلى `CORS_ALLOWED_ORIGINS` و`PUBLIC_SERVER_URL` و`TRUST_PROXY_CIDRS`، إلى خدمة `tarneeb-app` عبر قيم Compose. أنشئ ملف `.env` في مجلد ملف Compose (وهو مستثنى من Git)، وأكمل القيم الفعلية محليًا فقط:

```dotenv
VITE_APP_ID=<معرّف التطبيق>
JWT_SECRET=<سر عشوائي قوي>
DATABASE_URL=mysql://<user>:<password>@<host>:3306/<database>
OAUTH_SERVER_URL=https://<oauth-server>
VITE_OAUTH_PORTAL_URL=https://<oauth-portal>
OWNER_OPEN_ID=<معرّف حساب المالك لدى OAuth>
OWNER_NAME=<اسم المالك المعروض اختياريًا>
BUILT_IN_FORGE_API_URL=https://<api-endpoint>
BUILT_IN_FORGE_API_KEY=<مفتاح API>

CORS_ALLOWED_ORIGINS=https://game.example.com
PUBLIC_SERVER_URL=https://api.example.com
# ضعها فقط إذا كان أصل API مختلفًا عن أصل الويب؛ تُضمّن وقت بناء web-dist.
EXPO_PUBLIC_API_BASE_URL=https://api.example.com
# اختياري فقط إذا كان التطبيق خلف reverse proxy موثوق:
TRUST_PROXY_CIDRS=172.20.0.1/32
```

استبدل النطاقات بعنوان الموقع وAPI الفعليين. إذا كانت الواجهة والـAPI تحت النطاق نفسه، استخدم ذلك العنوان لـ`PUBLIC_SERVER_URL` واجعل الوكيل يمرر `/api/` و`/ws/` إلى خادم API. إذا كان لهما نطاقان منفصلان، تكون `CORS_ALLOWED_ORIGINS` هي **أصل الواجهة** فقط ويكون `PUBLIC_SERVER_URL` أصل الـAPI. لا تضع مسارًا في أي منهما.

لا تستبدل أقواس المثال وتضع أسرارًا في المستودع أو GitHub Actions. ينبغي أن تكون قاعدة MySQL منشأة، وأن يمتلك مستخدمها صلاحيات الهجرة. قبل أول نشر لميزات لوحة الإدارة، خذ نسخة احتياطية معتادة؛ workflow النشر يطبق ملفات Drizzle الملتزم بها قبل إعادة إنشاء التطبيق.

بعد حفظ `.env`، افحص تعريف الإنتاج وصيغة الإعداد. لا تستخدم Compose التطوير المحلي لتطبيق تغييرات الإنتاج:

```bash
chmod 600 .env
docker compose -f docker-compose.production.yml config -q
```

فحص الإعداد فقط لا يطبق التغييرات على الحاوية. عند نشر إصدار يتضمن مخطط قاعدة بيانات، استخدم GitHub Actions بعد النسخة الاحتياطية؛ يطبق workflow الهجرات قبل إعادة إنشاء الخدمة. لا تتجاوز هذه الخطوة بإعادة إنشاء التطبيق يدويًا.

اختبر أن الأصل المسموح يحصل على ترويسة CORS، وأن الأصل غير المسموح يُرفض:

```bash
curl -i -H 'Origin: https://game.example.com' https://api.example.com/api/health
curl -i -H 'Origin: https://untrusted.example' https://api.example.com/api/health
```

المتوقع هو `Access-Control-Allow-Origin: https://game.example.com` للأول، ورد `403` للثاني. إذا كان API على نطاق منفصل، اضبط `EXPO_PUBLIC_API_BASE_URL=https://api.example.com` **وقت بناء صورة الإنتاج**؛ تغيير متغير الخادم بعد البناء لا يحدّث ملفات JavaScript. يستخدم النشر الآلي `docker-compose.production.yml`، بينما يبقى `docker-compose.yml` للتطوير المحلي.

### إزالة البيانات الحساسة من السجلات

حُذفت سجلات العميل التي كانت تطبع ترويسات الاستجابة و`Set-Cookie`، وأجزاء رموز الجلسة/OAuth، والأجسام الشخصية للمستخدم. أخطاء API غير الناجحة لا تضع أجسام الرد الخام في السجلات أو رسائل الاستثناء.

## تدريب الشريك المخصص بالخلفية

- بقي `training-simulation-core.ts` نقيًا عن React والتخزين. أضيف entry worker برسائل محددة، وexecutor افتراضي للاختبارات، وexecutor خاص بالويب وآخر للأجهزة الأصلية.
- على الويب، يبني `pnpm export:web` الملف `web-dist/workers/tarneeb-training.worker.js` بعد Expo export. يجب نشر مجلد `web-dist` كاملًا، بما فيه `workers/`.
- على iOS/Android يستخدم التنفيذ `@ammarahmed/react-native-workers` وHermes Worker. يلزم بناء Dev Client/تطبيق أصلي جديد لتضمين الوحدة الأصلية؛ Expo Go لا يضمّنها، لذلك يتوقف التدريب ويحفظ checkpoint بدل تنفيذ المحاكاة على خيط الواجهة.
- أضيف `@react-native-community/cli-config@20.2.0` كاعتماد تطوير لأن CLI الخاص بالمكتبة يحتاجه لحل إعداد Metro أثناء تجميع Workers. نجح `rn-workers-bundle` في إنتاج Hermes bytecode مستقل على Android وiOS؛ كما نجح Expo prebuild في تسجيل مراحل التجميع الأصلية للمنصتين.
- تُرسل كل يد منفردة إلى العامل. يحتفظ الخيط الرئيسي بنقطة الاستئناف، ولا يعتمد نتيجة إلا بعد عودة المحاكاة؛ ويُلغي العامل عند دخول التطبيق للخلفية أو بدء جولة، ثم يستأنف وفق checkpoint المحفوظ.
- عند تعذر العامل أو فشل تحميل ملفه، يرفض executor الطلب؛ يحفظ التطبيق checkpoint ويؤجل إعادة المحاولة مع تسجيل سبب غير حساس، ولا ينفذ المحاكاة على خيط الواجهة. ينبغي التأكد من وجود الملف/الوحدة الأصلية في الإصدار المنشور.
- التعلّم من أسلوب اللاعب يظل مرتبطًا بسجل اللعب المحلي وبصمة قراراته؛ ويعمل للشريك المستخدم في اللعب الفردي والغرفة الشبكية بحسب شرط استخدام الشريك في الجولة.

لم يُنتج ملف APK أو IPA ولم يُنشر التطبيق في هذه المهمة؛ التحقق شمل تصدير JavaScript، وتجميع Workers، وExpo prebuild فقط. يلزم تشغيل build الأصلي في بيئة Android/iOS المناسبة ثم إصدار التحديث للمستخدمين.

## اختبارات التحقق

أضيفت اختبارات لقائمة CORS، وبناء WSS ثابت، ورفض تزوير `X-Forwarded-Proto`، وتمرير simulation callback للعامل، إضافة إلى اختبارات الاستئناف الموجودة. راجع نتائج الفحوص النهائية في تسليم المهمة.

لإعداد النشر التلقائي بعد نجاح CI إلى حاوية VPS عبر SSH، راجع [`notes/vps-deployment-workflow.md`](vps-deployment-workflow.md). لا يرفع workflow ملف `.env`، ويحتاج إعداد GitHub Environment باسم `production` قبل أن ينفذ الاتصال.

لتشغيل لوحة الإدارة، إعداد صلاحيات المسؤولين، والهجرة الجديدة لقاعدة البيانات، راجع [`notes/admin-dashboard.md`](admin-dashboard.md). مرّر `DATABASE_URL` و`OWNER_OPEN_ID` وبيانات OAuth المطلوبة إلى الحاوية عبر `.env` المحلي على VPS؛ لا ترفعها إلى Git.
