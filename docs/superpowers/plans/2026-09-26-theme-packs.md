# Theme Packs Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** استبدال ثلاثة جداول ألوان منفصلة (طاولة/وجه/ظهر) بنظام «حزمة ثيم» موحّد مع أربع حزم معتمدة، وهجرة تلقائية للإعدادات القديمة.

**Architecture:** ملف واحد `lib/tarneeb/themes.ts` هو مصدر الحقيقة لكل الثيمات (`THEME_PACKS` + `getThemePack` مع fallback). المحرك يحمل `DEFAULT_SETTINGS.themePack`، والتخزين (`storage.ts`) يهاجر المفاتيح القديمة تلقائيًا، والمكونات (`table.tsx`/`card.tsx`/`settings.tsx`) تقرأ من الحزمة.

**Tech Stack:** TypeScript، React Native/Expo، vitest.

**Spec:** `docs/superpowers/specs/2026-09-26-theme-packs-design.md` (المعايير والألوان الدقيقة للحزم الأربع في §4.2 — انسخ قيمها حرفيًا).

## Global Constraints

- لا تغيير في منطق اللعب أو `lib/tarneeb/engine.ts` خارج `DEFAULT_SETTINGS`؛ لا مسّ بأسماء البدلات ولا ترتيبها.
- **قرار تصميمي مثبّت:** المفاتيح الثلاثة القديمة تُزال من الواجهة العامة `GameSettings`: `tableTheme`، `cardFaceTheme`، **`cardBackPattern`** (الحزمة تتضمن الظهر؛ قسم «نقش ظهر البطاقات» من الإعدادات يُحذف ويصبح جزءًا من الحزمة).
- الهجرة من `tableTheme` القديمة: emerald→classic، midnight→midnight، sand→cafe، غير ذلك→classic؛ `cardFaceTheme` القديمة تُتجاهل.
- Fallback الدائم لأي id غير معروف: `classic`.
- أوامر الفحص على هذا الـhost بلا pnpm: `./node_modules/.bin/tsc --noEmit`، `./node_modules/.bin/vitest run <file>`، `./node_modules/.bin/expo lint`.
- النشر في النهاية: تصدير ويب فقط (`export:web` + deploy سكربت) — بلا APK/bاود سيرفر.

## Review Focus

1. إعداد قديم يحمل `tableTheme` غير صالحة مع `themePack` غائب → نظام يختار classic بدل crash (Task 2).
2. `themePack` محفوظ بقيمة مستقبلية مجهولة → `getThemePack` fallback (Task 1).
3. الحزم كلها كاملة الحقول — ناقص حقل يظهر بحد فارغ على الطاولة (Task 1).
4. مفاتيح ظهور بطاقات الحزم الأربعة موجودة فعلًا في `CARD_BACK_THEMES` (Task 3).
5. إزالة `cardBackPattern` تكسر اختبار المحرك عند `tests/tarneeb-engine.test.ts:97` — يُحدَّث ضمن Task 2.

---

### Task 1: نظام الحزم `lib/tarneeb/themes.ts`

**Files:**
- Create: `lib/tarneeb/themes.ts`
- Test: `tests/theme-packs.test.ts`

**Interfaces:**
- Produces: النوع `ThemePackId = "classic" | "cafe" | "midnight" | "majesty"`؛ السجل `THEME_PACKS: Record<ThemePackId, ThemePack>`؛ الدالة `getThemePack(id: string | null | undefined): ThemePack`؛ الأنواع `ThemePack`/`CardFacePalette`/`CardBackStyle` كما في Spec §4.1.

- [ ] **Step 1: Failing test** — في `tests/theme-packs.test.ts` اكتب:
  - تكرار على `Object.values(THEME_PACKS)` يؤكد وجود الحقول غير الفارغة: `id`, `label`, `screen`, `table`, `border`, `accent`, `cardFace.bg`, `cardFace.black`, `cardFace.red`, `cardBack.key`.
  - `getThemePack("bogus") === THEME_PACKS.classic` و`getThemePack(undefined) === THEME_PACKS.classic`.
  - `Object.keys(THEME_PACKS)` يساوي `["classic","cafe","midnight","majesty"]`.
- [ ] **Step 2:** `./node_modules/.bin/vitest run tests/theme-packs.test.ts` → FAIL (file missing).
- [ ] **Step 3:** أنشئ `lib/tarneeb/themes.ts` بالتعريفات ثم `THEME_PACKS` بالقيم الحرفية من Spec §4.2 (انسخها كما هي في الجدول).
- [ ] **Step 4:** شغّل الاختبار → PASS.
- [ ] **Step 5:** Commit `feat: add unified theme packs registry`.

### Task 2: نموذج الإعدادات والهجرة

**Files:**
- Modify: `lib/tarneeb/types.ts` — في `GameSettings`: احذف `tableTheme`/`cardFaceTheme`/`cardBackPattern` وأضف `themePack: ThemePackId` (import من `./themes`). احذف union types القديمة `TableTheme`/`CardFaceTheme` إن لم يستعملها مستهلك آخر.
- Modify: `lib/tarneeb/engine.ts` — في `DEFAULT_SETTINGS`: استبدل الثلاثة المحذوفة بـ`themePack: "classic"`.
- Modify: `lib/tarneeb/storage.ts` — وسّع النوع الخام المُقروء بـ`& { tableTheme?: unknown; cardFaceTheme?: unknown; cardBackPattern?: unknown }`، وأضف اشتقاق `themePack` (قواعد Global Constraints)، وأنهِ تصدير المفاتيح الثلاثة القديمة من ناتج الإرجاع.
- Modify: `tests/tarneeb-engine.test.ts:97` — بدّل تأكيد `DEFAULT_SETTINGS.cardBackPattern === "royal"` بـ`DEFAULT_SETTINGS.themePack === "classic"`.
- Test: `tests/theme-migration.test.ts`

**Interfaces:**
- Consumes: `getThemePack`, `THEME_PACKS` من Task 1.
- Produces: `GameSettings.themePack`؛ `loadStoredSettings()` يعيد `Partial<GameSettings>` يتضمن دائمًا `themePack` صالحًا.

- [ ] **Step 1: Failing test** — `tests/theme-migration.test.ts` ضد `AsyncStorage` (محاكاة مثل باقي اختبارات التخزين): لكل `tableTheme` قديمة (`emerald`,`midnight`,`sand`,`junk`) تحقق من النتيجة (`classic`,`midnight`,`cafe`,`classic`)؛ وحالة `themePack:"cafe"` محفوظ مباشرة تبقى `cafe`؛ وغياب الكل → `classic`؛ وتجاهل `cardFaceTheme`.
- [ ] **Step 2:** شغّل → FAIL.
- [ ] **Step 3:** نفّذ تعديلات types/engine/storage.
- [ ] **Step 4:** `./node_modules/.bin/vitest run tests/theme-migration.test.ts tests/tarneeb-engine.test.ts tests/font-theme.test.ts` → PASS.
- [ ] **Step 5:** `./node_modules/.bin/tsc --noEmit` → نظيف.
- [ ] **Step 6:** Commit `feat: migrate settings to unified themePack`.

### Task 3: مكون البطاقة `components/tarneeb/card.tsx`

**Files:**
- Modify: `components/tarneeb/card.tsx` — احذف `CARD_FACE_THEMES`; أضف في `CARD_BACK_THEMES` variantان: `walnut` (بني خشبي CSS) و`majesty` (فحمي بذهب `#C9A84C`)؛ عدّل placezes القراءة من theme إلى حقول الحزمة.
- Test: `tests/theme-packs.test.ts` (مدها)

**Interfaces:**
- consumes: pack يأتي من prop موضعي (انظر أعلى `card.tsx` عند حوالي 27 أين يُقرأ `CARD_FACE_THEMES[cardFaceTheme]`); المُمرَّر الجديد هو `face: CardFacePalette` + `backKey: ThemePack["cardBack"]["key"]` بدل اسمَي السمة.
- Produces: variant keys جديدة يطابقها `cardBack.key` للحزم (classic→emerald، cafe→walnut، midnight→navy، majesty→majesty).

- [ ] **Step 1: Failing test** — مدّ `tests/theme-packs.test.ts`: import لـ`CARD_BACK_THEMES` (صدّرها من card.tsx if needed) وتأكيد أن كل `pack.cardBack.key` مفتاح موجود.
- [ ] **Step 2:** شغّل → FAIL في `walnut`/`majesty`.
- [ ] **Step 3:** نفّذ التعديل (styles جديدين في StyleSheet بنفس نمط الحالي، بألوان بنية/فحمية-ذهبية).
- [ ] **Step 4:** الشغّل → PASS؛ ثم `tsc` نظيف.
- [ ] **Step 5:** Commit `feat: card component reads unified palettes + new backs`.

### Task 4: مكون الطاولة `components/tarneeb/table.tsx`

**Files:**
- Modify: `components/tarneeb/table.tsx:512-516` — احذف `TABLE_THEMES` المحلية؛ عند سطر ~54 استبدل `TABLE_THEMES[tableTheme]` بـ`getThemePack(themePack)` واستعمل `screen/table/border/accent`.

**Interfaces:**
- Consumes: `getThemePack` من Task 1؛ prop يدخل باسم `themePack`.
- Produces: نفس الرسم، ألوان من الحزمة.

- [ ] **Step 1:** نفّذ الاستبدال (لا test جديد؛ تغطية اختبارات table الحالية).
- [ ] **Step 2:** `./node_modules/.bin/tsc --noEmit` + `./node_modules/.bin/vitest run tests/` سلسلة اختبارات table/rtl/layout الخضراء الحالية تبقى خضراء (إن فشلت مقارنة لونية قديمة، حدّث القيم وفق Spec §4.2 فقط).
- [ ] **Step 3:** Commit `feat: table reads pack colors`.

### Task 5: شاشة الإعدادات `app/(tabs)/settings.tsx`

**Files:**
- Modify: `app/(tabs)/settings.tsx` — احذف ثوابت `TABLE_THEMES`/`CARD_FACE_THEMES`/`CARD_BACK_PATTERNS` والأقسام الثلاثة («سطح الطاولة»/«نقش ظهر البطاقات»/«وجه البطاقات») وأضف قسم «الثيم»: بطاقات معاينة أفقية (scroll أفقي) لكل حزمة — مربع طاولة بألوان `pack.screen/pack.table/pack.border` + ثلاث بطاقات مصغّرة (CardBack compact بطبيعة الحزمة + وجهين بألوان `pack.cardFace`) + `theme.label`؛ الاختيار `updateSettings({ themePack: id })`. حدّث `AppearancePreview tableTheme={...}` → `themePack`.

**Interfaces:**
- Consumes: `THEME_PACKS`/`getThemePack`، `updateSettings` من game-context (موجود).
- Produces: اختيار فوري محفوظ.

- [ ] **Step 1: Failing test** — `tests/settings-theme-picker.test.ts`: render لشاشة الإعدادات والتحقق من وجود نصوص الأربع حزم (`THEME_PACKS.*.label`) وعدم وجود «وجه البطاقات» القسم القديم. (إن لم توجد آلية render مماثلة في الاختبارات القائمة («tests/account-layout.test.ts» مثال)، استعمل نمطها نفسه.)
- [ ] **Step 2:** شغّل → FAIL.
- [ ] **Step 3:** نفّذ التعديل.
- [ ] **Step 4:** شغّل → PASS؛ ثم `tsc` نظيف.
- [ ] **Step 5:** Commit `feat: settings theme picker with live previews`.

### Task 6: الفحص الكامل والنشر

**Files:** لا كود.

- [ ] **Step 1:** `tsc --noEmit` و`expo lint` و`vitest run` كاملة (`./node_modules/.bin/...`) → 0 أخطاء، كل الاختبارات خضراء.
- [ ] **Step 2:** `CI=1 ./node_modules/.bin/expo export --platform web --output-dir web-dist && node scripts/generate-precache-manifest.mjs web-dist`.
- [ ] **Step 3:** رفع `web-dist` عبر سكربت النشر الموجود (`/tmp/opencode/sshwork/deploy.cjs` بنمط CHANGELOG §قاعدة النشر السريع).
- [ ] **Step 4:** حدّث `CHANGELOG.md` (سطر الحزم الجديدة + سطر واحد على دمج قسمَي النقش/الوجه في «الثيم») و`AGENTS.md` (سطر قصير: `lib/tarneeb/themes.ts` مصدر الحقيقة للثيمات).
- [ ] **Step 5:** Commit `chore: deploy web theme packs` ثم push (ولن يعمل أي build تلقائي — workflow الآن `workflow_dispatch` فقط).
