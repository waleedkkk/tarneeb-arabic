# تقرير تحديثات مستودع GitHub — 2026-10-12

## النطاق

يغطي هذا التقرير جميع commits الموجودة على فرع `main` في GitHub بتاريخ **12 أكتوبر 2026** وفق سجل Git، إضافة إلى نتائج التحقق الأخيرة في بيئة التطوير.

## الحالة الحالية

| العنصر | الحالة |
|---|---|
| الفرع | `main` |
| آخر Commit | `550cba6` |
| تطابق المحلي مع GitHub | نعم، `main...origin/main` |
| تغييرات محلية غير مرفوعة | لا توجد |
| آخر تحديث | `feat: add contract haptic strength setting` |

## ملخص تنفيذي

تم خلال اليوم تنفيذ أربعة تحديثات رئيسية:

1. رفع إصدار Android إلى `1.0.43` ورقم البناء `10043`.
2. مزامنة Workflow الخاص ببناء APK مع الإصدار الجديد.
3. إضافة Haptic Feedback عند حسم عقد الجولة.
4. إضافة خيار مستقل لتفعيل اهتزاز بطاقة الحسم والتحكم في قوته.

---

## 1. تحديث إصدار Android

### Commit

```text
2ef54ef chore: bump android to 1.0.43 (10043) for release APK
```

### التغيير

تم تحديث إعدادات التطبيق في:

```text
app.config.ts
```

ليشمل الإصدار:

```text
1.0.43
```

ورقم البناء:

```text
10043
```

### الملفات

- `app.config.ts`
- سطران معدلان.

---

## 2. مزامنة Workflow بناء APK

### Commit

```text
9eae48f chore: sync build-apk workflow default version to 1.0.43
```

### التغيير

تم تحديث الإعداد الافتراضي في Workflow البناء حتى يستخدم الإصدار `1.0.43` بدلًا من الإصدار السابق.

### الملف

```text
.github/workflows/build-apk.yml
```

### الهدف

ضمان أن عمليات بناء APK اليدوية أو الآلية تستخدم نفس الإصدار المعلن في إعدادات التطبيق.

---

## 3. إضافة Haptic Feedback لحسم العقد

### Commit

```text
54b50f2 feat: add haptic feedback for contract resolution
```

### السلوك الجديد

عند اكتمال اللمّة التي تحسم العقد:

- يتم تشغيل Haptic نجاح عند تأمين عقد فريق اللاعب أو كسر عقد الخصم.
- يتم تشغيل Haptic خطأ عند كسر عقد اللاعب أو تأمين الخصم لعقده.
- لا يتم تشغيله مع كل ورقة عادية.
- لا يتكرر عند إعادة تصيير الواجهة أو وصول تحديث شبكي مطابق.

### احترام إعداد المستخدم

تم ربط التشغيل بخيار:

```ts
settings.hapticsEnabled
```

كما أن الغلاف الموجود في `lib/haptics.ts` يمنع التشغيل تلقائيًا على الويب من خلال فحص `Platform.OS`.

### الملفات المعدلة

- `lib/tarneeb/game-context.tsx`
- `tests/contract-feedback-haptics.test.ts`
- `docs/contract-feedback-integration.md`

---

## 4. إضافة التحكم في تفعيل وقوة اهتزاز بطاقة الحسم

### Commit

```text
550cba6 feat: add contract haptic strength setting
```

### 4.1 خيار التفعيل المستقل

تم فصل اهتزاز بطاقة الحسم عن الاهتزازات العامة من خلال الإعداد:

```ts
contractHapticsEnabled: boolean
```

وبذلك أصبح لدينا:

| الإعداد | الوظيفة |
|---|---|
| `hapticsEnabled` | الاهتزازات العامة مثل بدء الجولة ولعب الورق والنتائج |
| `contractHapticsEnabled` | اهتزاز بطاقة حسم العقد فقط |

القيمة الافتراضية للإعداد الجديد هي:

```ts
true
```

### 4.2 مستويات قوة الاهتزاز

تمت إضافة الإعداد:

```ts
contractHapticsStrength: ContractHapticsStrength
```

والخيارات المتاحة:

| الخيار العربي | Expo Haptics |
|---|---|
| `هادئة` | `ImpactFeedbackStyle.Light` |
| `متوازنة` | `ImpactFeedbackStyle.Medium` |
| `بارزة` | `ImpactFeedbackStyle.Heavy` |

القيمة الافتراضية:

```ts
"متوازنة"
```

### 4.3 واجهة الإعدادات

تمت إضافة الخيارين في تبويب **الصوت والحركة**:

- **اهتزاز بطاقة حسم العقد**.
- **قوة اهتزاز بطاقة الحسم**:
  - هادئة.
  - متوازنة.
  - بارزة.

### 4.4 التخزين والترحيل

تم تحديث تحميل الإعدادات بحيث:

- يقبل القيم الصحيحة فقط.
- يستخدم `true` تلقائيًا عند غياب `contractHapticsEnabled` من إعدادات المستخدم القديمة.
- يستخدم `متوازنة` تلقائيًا عند غياب `contractHapticsStrength`.
- يضمن عدم تعطل المستخدمين الحاليين بعد التحديث.
- ينسجم مع زر إعادة إعدادات اللعبة.

### 4.5 طبقة Haptic

تمت إضافة API موحدة:

```ts
haptic.contract(strength)
```

وتحوّل المستوى العربي إلى نمط Expo المقابل:

```ts
هادئة    → Light
متوازنة  → Medium
بارزة    → Heavy
```

### 4.6 الملفات المعدلة

- `app/(tabs)/settings.tsx`
- `lib/haptics.ts`
- `lib/tarneeb/engine.ts`
- `lib/tarneeb/game-context.tsx`
- `lib/tarneeb/storage.ts`
- `lib/tarneeb/types.ts`
- `tests/contract-feedback-haptics.test.ts`
- `tests/haptics-platform.test.ts`
- `docs/contract-feedback-integration.md`

---

## الاختبارات والتحقق

### الاختبارات المستهدفة

تم التحقق من:

- حسم العقد.
- خيار تفعيل Haptic المستقل.
- تخزين الإعدادات وترحيلها.
- محاكاة Android.
- محاكاة iOS.
- منع Haptic على Web.
- ربط درجات القوة `Light` و`Medium` و`Heavy`.

النتيجة الأخيرة للاختبارات المستهدفة:

```text
32 اختبارًا ناجحًا
```

### الاختبارات الكاملة

```text
128 ملف اختبار
807 اختبارًا ناجحًا
0 أخطاء
```

### TypeScript

```text
pnpm check: ناجح
```

### Web Export

تم التحقق من:

- إنشاء `web-dist/index.html`.
- إنشاء `web-dist/precache-manifest.json`.
- بناء Web Training Worker.
- عدم تحميل Haptic فعليًا على الويب.

النتيجة:

```text
web export verified
```

### ESLint

لا توجد أخطاء ESLint جديدة مرتبطة بهذه التحديثات.

ما زالت توجد خمسة تحذيرات سابقة في ملفات أخرى، تتعلق بـ:

- dependency ناقصة في `useCallback`.
- متغير غير مستخدم.
- استيراد مكرر.

---

## ملاحظة حول اختبار الأجهزة

لا تحتوي بيئة التنفيذ الحالية على هاتف Android أو iPhone فعلي أو محاكي أصلي. لذلك تم اختبار:

- مسار Android عبر محاكاة `Platform.OS`.
- مسار iOS عبر محاكاة `Platform.OS`.
- مسار Web مع التأكد من عدم استدعاء Expo Haptics.

يبقى اختبار الإحساس الفعلي بدرجة الاهتزاز على هاتف حقيقي خطوة تحقق يدوية عند تشغيل APK أو تطبيق iOS على الجهاز.

---

## الملفات التوثيقية المضافة أو المحدثة

[دليل ربط أصوات وتأثيرات حسم العقد](./contract-feedback-integration.md)

يوثق الدليل:

- اكتشاف اللمّة الحاسمة.
- تشغيل أصوات Glass.
- ربط التأثيرات البصرية.
- تشغيل Haptic Feedback.
- خيار التفعيل المستقل.
- مستويات قوة الاهتزاز.
- منع التشغيل على الويب.

## الخلاصة

انتهى يوم التطوير بفرع `main` مستقر ومتزامن مع GitHub، مع توحيد إصدار Android الجديد، وإضافة تجربة Haptic كاملة لحظة حسم العقد، وإتاحة تحكم يدوي مستقل في تشغيل الاهتزاز وقوته، مع تغطية اختبارية كاملة ونجاح تصدير الويب.
