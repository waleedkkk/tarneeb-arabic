# Spec: نظام حزم الثيم الموحّد (Theme Packs)

تاريخ: 2026-09-26 · المشروع: tarneeb-arabic · النوع: معماري (جلسة عصف → تصميم)

## 1. السياق والهدف

لعبة طرنيب عربي، واجهة Expo/React Native (ويب + Native). جلسة العصف اختارت محاور الواجهة الأربعة، وقررنا تجزئتها إلى مشاريع مستقلة؛ هذه الوثيقة تغطي **المحور الأول: الثيمات** فقط.

الموجود اليوم: ثلاث جداول ألوان منفصلة في الكود (`TABLE_THEMES` في `components/tarneeb/table.tsx`، و`CARD_FACE_THEMES`/`CARD_BACK_THEMES` في `components/tarneeb/card.tsx`) مع مفاتيح إعداد منفصلة (`settings.tableTheme`, `settings.cardFaceTheme` من types/storage).

الهدف: نظام «حزمة واحدة = ثيم كامل» متناسق، سهل التوسعة، ومهيأ لإدخال أصول مولّدة بالـAI لاحقًا دون إعادة هيكلة.

## 2. داخل النطاق

1. ملف موحّد `lib/tarneeb/themes.ts` يعرّف حزم الثيمات ويبقى مصدر الحقيقة الوحيد.
2. أربع حزم نهائية (معتمدة من المستخدم): `classic`، `cafe`، `midnight`، `majesty`.
3. استبدال جداول الألوان المنفصلة في `table.tsx` و`card.tsx` وقسم الثيم في `settings.tsx` بالحزم.
4. هجرة تلقائية من مفاتيح الإعداد القديمة (`tableTheme`/`cardFaceTheme`) إلى `themePack`.
5. شاشة إعدادات بمعاينات مصغّرة حية.
6. اختبارات vitest للهجرة واكتمال الحزم وفallback.

## 3. خارج النطاق (لا ينفّذ ضمن هذه الخطة)

- الحركات والأصوات، تلميع الشاشات، إرشاد اللاعب الجديد — مشاريع لاحقة (سبك مستقل لكل محور).
- توليد أصول بصرية بالـAI لظهور البطاقات أو خلفيات الطاولات — مرحلة لاحقة؛ البنية تُهيئ لها لكن لا تركيب الآن.
- أي تغيير في منطق اللعب، محرك `lib/tarneeb/engine.ts`، أو واجهات network.
- ثيمات فاتحة/داكنة للتطبيق كله (الثيمات هنا خاصة بطاولة اللعب فقط كما هي اليوم).

## 4. البنية

### 4.1 العقد (interface)

ملف جديد `lib/tarneeb/themes.ts`:

```ts
export type ThemePackId = "classic" | "cafe" | "midnight" | "majesty";

export interface CardFacePalette {
  bg: string;      // خلفية بطاقة الوجه
  black: string;   // نص/رمز السباتي والبستوني
  red: string;     // نص/رمز الكبة والديناري
  rim?: string;    // حواف اختيارية (تستخدمها majesty)
}

export interface CardBackStyle {
  key: "royal" | "navy" | "emerald" | "walnut" | "majesty";
  // CSS نقي الآن؛ لاحقًا يمكن مدها بحقل art?: string (رسمة مولّدة بالذكاء الاصطناعي)
}

export interface ThemePack {
  id: ThemePackId;
  label: string;       // اسم عربي يُعرض في الإعدادات
  screen: string;      // خلفية الشاشة
  table: string;       // لون لباد الطاولة
  border: string;      // حواف الطاولة
  cardFace: CardFacePalette;
  cardBack: CardBackStyle;
  accent: string;      // لون مميز (أزرار/توهج الدور)
}
```

مع `export const THEME_PACKS: Record<ThemePackId, ThemePack>` و`getThemePack(id)` الذي يعيد `classic` عند أي قيمة غير معروفة.

### 4.2 الحزم الأربع (اللوحات المعتمدة)

| id | label | screen | table | border | face bg / black / red | rim | back |
|---|---|---|---|---|---|---|---|
| classic | الزمرّد الكلاسيكي | `#0E3B2E` | `#0E3F2F` | `#C9A84C` | `#FFFDF6` / `#0E3B2E` / `#A5232B` | — | emerald |
| cafe | مجلس الكافيه | `#3D2413` | `#6B4226` | `#D9B28C` | `#FAF3DF` / `#3D2413` / `#9E2B25` | — | walnut (بني خشبي CSS جديد) |
| midnight | سرب الليل | `#0A1733` | `#16325F` | `rgba(183,214,239,0.55)` | `#F2F6FC` / `#0A1733` / `#B03060` | — | navy |
| majesty | صوالين الفخامة | `#131316` | `#232329` | `#C9A84C` | `#FBF6E6` / `#17171A` / `#8F1D26` | `#C9A84C` | majesty (فحمي بذهب) |

## 5. التغييرات على المكونات

- `components/tarneeb/table.tsx`: تُحذف ثوابت `TABLE_THEMES` المحلية؛ تصفح الحزمة عبر `getThemePack(settings.themePack)` وتستخدم `screen/table/border/accent`.
- `components/tarneeb/card.tsx`: تُحذف `CARD_FACE_THEMES`، وتقرأ الشكل من `cardFace` الحزمة (مع دعم `rim` اختياري). تُبقى `CARD_BACK_THEMES` القائمة وتُضاف variantان جديدان: `majesty` و`walnut`.
- `app/(tabs)/settings.tsx`: قسما «ثيم الطاولة» و«أوجه البطاقات» يندمجان في قسم «الثيم» ببطاقات معاينة مصغّرة أفقية (ترافق النص `theme.label`)، وسطر نص اختياري للقيم الفرعية يُزال.
- `lib/tarneeb/theme-tokens.ts`: تبقى `APP_COLORS` كما هي؛ الحزم تعتمد قيمها المباشرة (لا إعادة تسمية).
- `lib/tarneeb/types.ts`: `TableTheme`/`CardFaceTheme` union types تُحذف وتستبدل `ThemePackId`، و`AppSettings` يضيف `themePack` ويحذف المفتاحين القديمين.

## 6. تدفق البيانات والهجرة

- مصدر القراءة الوحيد يبقى `useSettings()`؛ عند التحميل، `storage.ts`:
  - إن وُجد `themePack` صالح → يُستخدم كما هو.
  - وإلا يُشتق من `tableTheme` القديم: emerald→classic، midnight→midnight، sand→cafe، غير ذلك→classic. (قيمة `cardFaceTheme` القديمة تُتجاهل؛ الوجه جزء من الحزمة.)
- الكتابة عبر `updateSettings({ themePack })` فقط.
- أي id مستقبلي غير معروف لا يكسر الشاشة — `getThemePack` fallback إلى `classic`.

## 7. الاختبارات

- هجرة: 4 حالات قديمة + قيمة غير معروفة + غياب المفتاح.
- الحزم: كل id في `DEFAULT_SETTINGS.themePack`/الاختيارات موجود في `THEME_PACKS` وبحقوله كاملة (جميع حقول اللون المطلوبة).
- fallback: `getThemePack("bogus")` === `THEME_PACKS.classic`.
- تُحدَّث اختبارات `tests/font-theme.test.ts` و`tests/table*` إن اعتمدت أسماء الأنواع القديمة (تحديث أسماء فقط، بلا منطق).
- إن كانت مقارنات لونية قديمة في الاختبارات، توثَّق قيمها الجديدة في الخطة.

## 8. المخاطر وقرارات التخفيض

- **واجهة الإعدادات**: مضمونة — الاختيار راديو مصور بقيمة واحدة.
- **تأثير على لقطات/اختبارات المخطط**: الاختبارات المرتبطة بالألوان ستُحدّث رقميًا، دون تجميد لقطات ثابتة خارج الحزم.
- **नطاق AI-art**: مرحلة لاحقة تضيف `cardBack.art` وتخطيطات؛ لا اقتران في الكود الآن أكثر من اسم مفتاح الظهر.

## 9. معايير النجاح

1. `tsc` نظيف، lint نظيف، جميع الاختبارات خضراء (بما فيها الجديدة).
2. الإعدادات تعرض أربع حزم بمعاينات حية، والاختيار ينعكس فورًا على الطاولة والبطاقات (ويب).
3. مستخدم قديم بأي قيمة محفوظة يتحول تلقائيًا دون فقدان باقي الإعدادات.
4. لا يتغير أي نص/لون آخر غير الثيمات؛ أسماء البدلات والقواعد لا تُمس.

## 10. اعتماديات المستخدم التي بُني عليها

- اتجاه الواجهة/التجربة أولوية؛ الأصول AI-مولّدة مستقبلًا؛ الجدار: النشر السريع للويب فقط لهذه التعديلات.
