# وثيقة تصميم هوية «إشراقة» (`ishraqa`) — هوية بصرية عصرية ملموسة لطرنيب

- **التاريخ:** 2026-12-26
- **المعرّف التقني:** `ishraqa`
- **الاسم العربي:** إشراقة (`shortLabel: "إشراقة"`)
- **الوصف:** دفء مشمس وبطاقات ملموسة بروح عصرية مرحة
- **الحالة:** مسودة مكتملة بانتظار اعتماد المستخدم قبل الانتقال إلى خطة التنفيذ (`writing-plans`)
- **الفرع:** `feat/ishraqa-theme`

---

## 1. الهدف والروح البصرية (Intent & Why)

الثيمان الحاليان في التطبيق (`emerald` و`sapphire`) يتشاركان نفس القالب البصري الداكن («المجلس الملكي»: خلفية مخملية داكنة، ذرات ذهب عائمة، هالة دوّارة، بطاقات داكنة شبه شفافة بلمعة ذهبية، أزرار معدنية، وشريط تبويب داكن مدمج)، ويقتصر الاختلاف بينهما على لوحة الألوان وصورتين.

الهدف من **«إشراقة»** هو تقديم **عالم بصري ثالث كامل بروح وبنية مختلفتين جذرياً**:
- أجواء **الجمعة الدافئة والمرح المعاصر وخفة الظل** (إحساس ضيافة مشمسة قريبة من القلب)، عبر مزيج بصري يجمع بين:
  - **صفاء وهدوء الإشراقة المشمسة** (خلفية حجرية كريمية دافئة بنقشة هندسية عصرية خفيفة، بطاقات خزفية بيضاء نظيفة، ومساحات تنفس مريحة).
  - **الروح المرحة والأزرار الملموسة** (إطار إسبريسو دافئ ناعم + حافة سفلية ثلاثية الأبعاد تنضغط فعلياً عند اللمس مثل أوراق وقطع ألعاب الطاولة الحقيقية).
- **قاعدة صارمة لا استثناء فيها (Anti-Goal):** **صفر إشارة أو تلميح مباشر أو غير مباشر لبلاد الشام** — لا أسماء مناطق، لا أعلام، لا معالم عمرانية، لا نقوش تراثية فلكلورية، في أي نص أو شعار أو صورة أو نص بديل (`accessibilityLabel` / `alt`).

---

## 2. الأهداف، غير الأهداف، وموانع الفشل

### الأهداف (Goals)
1. ترقية محرك الهويات في `lib/tarneeb/app-themes.ts` من «مبدّل ألوان» إلى **محرك عائلات تصميم (`styleFamily: "royal" | "tactile"` + `scheme: "dark" | "light"`)** يغيّر الخامات والحدود والأزرار والشعار وشريط التبويب دون أي شروط ثنائية على معرّف الثيم.
2. تطبيق «إشراقة» على **التطبيق بالكامل**: الشاشة الرئيسية، شريط التبويب السفلي الكبسولي، الشاشات الداخلية الأربعة (`stats`, `settings`, `rules`, `account`)، جميع النوافذ المنبثقة والصفحات الفرعية (تنظيف شامل لـ ~45 ملف واجهة)، طاولة اللعب + حزمة طاولة `ishraqa` + ظهر ورق هندسي رماني مخصص، ولوحة الإدارة المستقلة (`/admin`) مع إقلاع فوري بلا وميض.
3. توسيع حارس الاختبارات الدائم (`tests/theme-leak-guard.test.ts`) بـ **Guard 6** يمنع مستقبلاً تسرب أي نص فاتح ثابت (`APP_COLORS.cream` / `goldPale` / `mint` / `#FFF8E7`) على الهويات الفاتحة.
4. إتاحة «إشراقة» تلقائياً على السيرفرات الحية القائمة بجانب الزمردي والكحلي دون تغيير الهوية الافتراضية الحالية للخادم حتى يختار المشرف تفعيلها كافتراضي من `/admin`.

### غير الأهداف (Non-Goals)
- عدم استبدال أو تغيير الشكل البصري للزمردي (`emerald`) أو الكحلي (`sapphire`).
- عدم تعديل قواعد اللعبة (`engine.ts`) أو ذكاء الشريك/الخصوم (`ai*.ts`) أو عقد الاتجاه العربي (`tests/rtl-direction-contract.test.ts`).
- عدم إضافة جداول جديدة في قاعدة البيانات أو بناء ملف APK ضمن هذا التصميم.

### موانع الفشل (Anti-Goals)
- أي نص أبيض أو باهت غير مقروء فوق خلفية كريمية أو بطاقة بيضاء في أي شاشة أو نافذة منبثقة.
- أي وميض داكن أو زمردي عند تحميل أو تحديث اللعبة أو `/admin` أثناء تفعيل «إشراقة».
- كسر خيار اللاعب في تبديل لون وجه الورق بين **«عاجي» و«أبيض»**، أو تعذّر القراءة عند الدمج المتبادل بين هوية داكنة وطاولة «إشراقة» (أو العكس).
- قصّ نصوص التبويب العربية أو إفساد احتواء الشاشة الرئيسية على مقاسَي `360×800` و`412×915`.
- تجاوز ميزانية حزمة لوحة الإدارة الأولية (`< 140 KB` مضغوطة `gzip`).

---

## 3. النُهج المعمارية المدروسة والنهج المختار (Approaches)

| النهج | الوصف | المقايضة | القرار |
|---|---|---|---|
| **النهج ١: محرك عائلات تصميم موحّد + تنظيف شامل لكل الشاشات والنوافذ** | توسيع `AppThemeDefinition` بحقل بنية التصميم (`style`) + حزمة طاولة وظهر ورق `ishraqa` + تنظيف جميع الـ 45 ملفاً لتستهلك `appTheme.colors.*` + Guard 6 + لوحة التحكم والإقلاع بلا وميض على 5 دفعات متتالية | حجم تنفيذ أكبر، يُقسَّم بوضوح إلى 5 دفعات/PRs متتالية ومنظمة | **مُختار (معتمد من المستخدم)** |
| النهج ٢: تطبيق مرحلي (الشاشات الأساسية أولاً ثم النوافذ لاحقاً) | بناء المحرك والشاشات الأساسية والطاولة أولاً وإبقاء ~25 نافذة فرعية بسطح داكن مؤقتاً | تباين بصري مؤقت بين الشاشات المشمسة والنوافذ الداكنة حتى دفعة متابعة | مستبعد |
| النهج ٣: شجرة مكوّنات وشاشات منفصلة لـ «إشراقة» | إنشاء نسخ مستقلة (`IshraqaHome`, `IshraqaTabBar`...) بدل تعميم المكوّنات المشتركة | ازدواجية صيانة عالية ومخاطرة بكسر LiveOps أو عقد RTL | مستبعد |

---

## 4. لوحة الألوان ورموز «إشراقة» المدقّقة لـ WCAG AA (`APP_THEMES.ishraqa`)

تعتمد «إشراقة» على نفس المفاتيح الدلالية في `AppThemeColors` / `AppThemeSurfaces` / `AppThemeChrome` لضمان التوافق التام مع `useAppTheme()` و`Guard 2`، مع قلب القطب الضوئي (`scheme: "light"`):

### 4.1 الألوان الأساسية (`colors`) ونِسب التباين المحسوبة

| الرمز | القيمة | الدور البصري في «إشراقة» | التباين المحسوب (WCAG AA ≥ 4.5:1) |
|---|---|---|---|
| `ink` | `#FAF4E8` | الخلفية الكريمية الحجرية المشمسة الأساسية | — |
| `deepGreen` | `#F2E7D3` | الخلفية الرملية الدافئة للجذر وحواف الشاشة | — |
| `pine` | `#EFE5D3` | خلفية المسارات الثانوية والشرائح (Segmented Track) | — |
| `moss` | `#FFFDF9` | سطح البطاقات الخزفية البيضاء الدافئة | — |
| `cardTable` | `#2B6B5A` | لباد طاولة «إشراقة» الزيتوني-النعناعي المشمس | — |
| `cream` | `#1F2421` | **لون النص الأساسي** (إسبريسو فحمي عميق) | `14.39:1` على `ink`، و`12.87:1` على `deepGreen` |
| `parchment` | `#2D2620` | نص العناوين والتأكيدات العالية | `12.6+:1` على `moss` و`ink` |
| `mint` | `#4B463F` | النص الثانوي والتلميحات | `8.53:1` على `ink` |
| `mintPale` | `#3A352F` | النص التفسيري والسطور الفرعية | `11.08:1` على `ink` |
| `gold` | `#B83E25` | **اللون المميز والزر الأساسي** (رمان/تيراكوتا دافئ) | `5.11:1` على `ink` |
| `goldDeep` | `#842916` | الحافة السفلية الملموسة لزر الرمان الأساسي | — |
| `goldPale` | `#9E4A16` | السطر التمهيدي الدافئ والتمييزات (عنبر متبّل) | `5.56:1` على `ink` |
| `goldBright` | `#E9A432` | خلفية شارات المكافآت (`+40 XP` / نجمة المستوى) | `7.37:1` مع نص `#1F2421` |
| `night` | `#FFFDF9` | **لون النص فوق الزر الأساسي والشارة النشطة (`gold`)** | `5.51:1` على `#B83E25` |
| `slate` | `#2B6B5A` | أخضر زيتوني لشريط التقدم والمؤشرات الإيجابية | `6.16:1` على `#FFFDF9` |
| `danger` | `#B91C1C` | حالات الخطأ والتحذير الحرج | `6.37:1` على `#FFFDF9` |
| `dangerSoft` | `#991B1B` | نصوص التحذير الثانوية على الأسطح الفاتحة | `> 7.0:1` على `#FAF4E8` |
| `info` | `#1D5B9B` | أزرق بحري متوسطي للتلميحات المعلوماتية | `6.34:1` على `#FAF4E8` |

### 4.2 الأسطح والكروم (`surfaces` و`chrome`)
- `surfaces.screenVeil`: `"rgba(250, 244, 232, 0.22)"` (شفافية مشمسة خفيفة بدلاً من التعتيم الداكن).
- `surfaces.headerSurface`: `"rgba(255, 253, 249, 0.92)"`.
- `surfaces.cardSurface`: `"#FFFDF9"`، `cardSurfaceElevated`: `"#FFFDF9"`، `cardSurfaceSubtle`: `"#F5EDE0"`.
- `surfaces.cardBorder`: `"#332922"` (إسبريسو دافئ ناعم)، `cardBorderStrong`: `"#B83E25"`.
- `surfaces.cardInnerRim`: `"transparent"`، `cardTopSheen`: `"transparent"` (إلغاء اللمعة المعدنية الذهبية بالكامل).
- `surfaces.cardShadow`: `"#332922"`.
- `surfaces.segmentedTrack`: `"#EFE6D6"`، `pillSurface`: `"#FFFDF9"`، `pillBorder`: `"#332922"`.
- `surfaces.accentSoft`: `"rgba(184, 62, 37, 0.12)"`، `accentBorder`: `"rgba(184, 62, 37, 0.42)"`، `divider`: `"rgba(51, 41, 34, 0.14)"`.
- `chrome`:
  - `tabBarTop`: `"#FFFDF9"`, `tabBarBottom`: `"#FFFDF9"`, `desktopBackdrop`: `"#EADEC9"`, `finialFill`: `"#FFFDF9"`.
  - `homeCardBg`: `"#FFFDF9"`, `homeCardSolvedBg`: `"#EDF7F1"`, `homeCampaignBg`: `"#FFFDF9"`, `homeUtilityBg`: `"#FFFDF9"`, `homeRankBg`: `"#FFFDF9"`.
  - `modalBackdrop`: `"rgba(31, 36, 33, 0.48)"`, `modalSheetBg`: `"#FAF4E8"`, `disabledCardOverlay`: `"rgba(242, 231, 211, 0.56)"`.
  - `homeContrastVeil`: `"rgba(250, 244, 232, 0.04)"`.
  - `hudPodBg`: `"#FFFDF9"`, `hudPillBg`: `"#FFFDF9"`, `hudStrongBg`: `"#FFFDF9"`, `barTrackBg`: `"#E6DDD0"`, `quickBtnBg`: `"#FFFDF9"`, `switchTrackOff`: `"#D8CCB8"`, `memberActiveBorder`: `"#2B6B5A"`.

---

## 5. محرك «عائلات التصميم» البنيوي (`AppThemeStyleGrammar`)

نضيف حقلاً بنيوياً `style: AppThemeStyleGrammar` على كل عنصر في `APP_THEMES` (`emerald` و`sapphire` يحصلان على عائلة `"royal"` بسلوكها الحالي حرفياً دون تغيير؛ و`ishraqa` تحصل على عائلة `"tactile"`):

```ts
export interface AppThemeStyleGrammar {
  scheme: "dark" | "light";
  styleFamily: "royal" | "tactile";
  cardRadius: number;               // royal: 20, tactile: 18
  cardBorderWidth: number;          // royal: 1, tactile: 1.5
  cardBottomLedgeWidth: number;     // royal: 1, tactile: 4 (حافة سفلية ملموسة)
  cardBorderColor: string;          // royal: surfaces.cardBorder, tactile: "#332922"
  cardLedgeColor: string;           // royal: surfaces.cardBorder, tactile: "#332922"
  dailyPuzzleBg: string;            // royal: chrome.homeCardBg, tactile: "#FFF8E6" (كريمي زبدي دافئ)
  showTopSheen: boolean;            // royal: true, tactile: false
  showInnerRim: boolean;            // royal: true, tactile: false
  showAmbientMotes: boolean;        // royal: true, tactile: false
  showCardCrestFinial: boolean;     // royal: true, tactile: false
  tabBarVariant: "docked" | "floating-capsule";
  tabActivePillBg: string;          // tactile: "#B83E25"
  tabActiveTint: string;            // royal: TAB_BAR_ACTIVE_TINT, tactile: "#FFFDF9"
  tabInactiveTint: string;          // royal: TAB_BAR_INACTIVE_TINT, tactile: "#5C554D"
  ctaVariant: "royal-metallic" | "tactile-press";
  logoStageVariant: "royal-halo" | "tactile-cards";
  headerOrnament: "royal-diamond" | "tactile-pill";
}
```

> **قاعدة عقد الهويات (`Guard 3`):** يُحظر تماماً كتابة شروط `appTheme.id === "ishraqa"` أو `!== "ishraqa"` داخل شاشات أو مكوّنات `app/` و`components/`. كل التبديلات البنيوية تقرأ خصائص `appTheme.style.*` الدلالية فقط.

### 5.1 الشاشة الرئيسية (`home-majlis-stage.tsx`, `app/(tabs)/index.tsx`, `progression-card.tsx`)
- **الخلفية (`HomeMajlisBackdrop`):** في عائلة `tactile` تعرض صورة `home-majlis-bg-ishraqa.jpg` المشمسة دون ذرات ذهب عائمة (`showAmbientMotes: false`) وبحجاب تباين شبه شفاف.
- **منصة الشعار (`HomeRoyalLogoStage`):** في وضع `tactile-cards` تعرض شعار `tarneeb-home-logo-ishraqa.png` النظيف (ورقتا لعب مائلتان داخل قرص مشمشي-كريمي ناعم مع بريق هندسي بسيط) مع دخول نابض خفيف بدون هالة ذهبية دوّارة (`haloSource` مخفية في `tactile-cards`).
- **بطاقة التقدم (`ProgressionCard`) ولغز اليوم:** بطاقات خزفية بيضاء `#FFFDF9` (و`#FFF8E6` للغز اليوم) بحد `1.5px` `#332922` وحافة سفلية ملموسة `borderBottomWidth: 4`، شريط تقدم أخضر زيتوني `#2B6B5A`، شارة `+40 XP` بلون عنبر شمسي `#E9A432` مع نص `#1F2421`، وبدون `HomeCardCrestFinial`.
- **زر البدء الأساسي (`HomeRoyalCtaButton` في وضع `tactile-press`):** زر رماني `#B83E25` بحد `#332922` وحافة سفلية داكنة `#842916` (`borderBottomWidth: 5`)، نص أبيض بارز `#FFFDF9` محاط برموز أوراق متجهية بسيطة بدل الزخارف الملكية، وعند الضغط ينضغط فعلياً للأسفل (`translateY: +2.5px` وتقليص الحافة السفلية عبر Reanimated ضمن 80–150ms، مع احترام `reduceMotion`).
- **أزرار الإجراءات الثانوية («رحلة المجلس» + «العب مع أصدقائك»):** بطاقتان ملموستان بيضاوان متجاورتان بشارات أيقونة خفيفة (عنبر/زيتوني) وحافة سفلية ملموسة.

### 5.2 شريط التبويب السفلي الكبسولي (`royal-tab-bar.tsx`, `lib/tarneeb/tab-bar.ts`, `app/(tabs)/_layout.tsx`, `components/ui/tab-icons.tsx`)
- **قرار تصميم (Designer Call #2 — التموضع داخل التدفق `in-flow` بدل `position: absolute`):**
  في وضع `floating-capsule` يبقى شريط التبويب ضمن التدفق المرن الطبيعي (لا يُغطّي آخر عناصر الشاشة ولا يكسر حسابات `360×800` أو `412×915` أو `TAB_SCREEN_SAFE_EDGES` أو اختبارات `tests/bidding-layout-android.test.ts`)، لكنه يُرسم كـ **شريط خارجي بلون الخلفية الكريمية (`#FAF4E8`) مع هوامش جانبية `14px` وهامش سفلي فوق الـ safe area** يحتضن **كبسولة خزفية بيضاء عائمة (`#FFFDF9`، نصف قطر `28px`، إطار `1.5px` `#332922`، حافة سفلية `3px` وظل نهاري ناعم)**.
- التبويب النشط يحصل على **كبسولة رمانية ممتلئة (`#B83E25`)** بأيقونة ونص أبيض ناصع (`#FFFDF9`)، والتبويبات غير النشطة بلون إسبريسو دافئ هادئ (`#5C554D`، تباين `> 6.5:1` على `#FFFDF9`).
- تبقى قاعدة الإخفاء الكامل (`display: "none"`) أثناء أطوار اللعب وبوابة الترحيب، وتحديث `tabBarVisibleStyle` في `index.tsx` يحافظ على لون الخلفية والألوان الديناميكية من `appTheme.style`.

### 5.3 الشاشات الداخلية (`royal-screen-shell.tsx`, `section-card.tsx`, `stats.tsx`, `settings.tsx`, `rules.tsx`, `account.tsx`)
- **`RoyalScreenHeader` في وضع `tactile-pill`:** السطر التمهيدي (`eyebrow`) يُعرض كشارة ناعمة (`backgroundColor: appTheme.surfaces.accentSoft` مع نقطة رمانية صغيرة ونص `#B83E25`)، العنوان العريض بلون `#1F2421`، وبدون فاصل `HomeEyebrowOrnament` الذهبي.
- **`SectionCard`:** سطح خزفي `#FFFDF9` بحد `1.5px` `#332922` وحافة سفلية ملموسة `4px` (وبدون `topSheen` الذهبي)، العنوان يستهلك `appTheme.colors.cream` (`#1F2421`) والتلميح يستهلك `appTheme.colors.mint` (`#4B463F`).
- أشرطة التبديل (Segmented Controls) على خلفية رملية `#EFE6D6` مع كبسولة بيضاء ملموسة للعنصر النشط.

---

## 6. الأصول البصرية المدمجة وميزانية الحجم

- **قرار تصميم (Designer Call #1 — أصول نقطية محسّنة ومضمّنة داخل المستودع + شعار نظيف بدون نص مخبوز):**
  نولّد ونحفظ الأصول الثلاثة كملفات نقطية محسّنة مطابقة لمعمارية `emerald`/`sapphire` حتى تبقى `lib/tarneeb/ui-art.ts` و`lib/tarneeb/card-art.ts` و`WelcomeAuthGate` و`DynamicSplashOverlay` و`Guard 4` و`tests/royal-art-assets.test.ts` و`tests/image-assets.test.ts` موحّدة بلا كسر:
  1. `assets/images/home-majlis-bg-ishraqa.jpg`: مقاس `720×1280`، حجم `< 120 KB` — خلفية حجرية كريمية مشمسة (`#FAF4E8` → `#F2E7D3`) بخطوط هندسية معاصرة خفيفة جداً.
  2. `assets/images/tarneeb-home-logo-ishraqa.png`: مقاس `400×400` PNG بشفافية، حجم `< 120 KB` — **رسمة ورقتَي اللعب المائلتين فوق الدائرة المشمشية مع بريق هندسي ناعم فقط (بدون نص عربي مخبوز داخل الصورة)**، بحيث يظهر العنوان الحي (`homeUi.welcomeTitle` أو `boot-brand`) تحته بوضوح ويستجيب لتعديلات لوحة الإدارة تماماً كالتصور المعتمد.
  3. `assets/images/cards/back-ishraqa.jpg`: مقاس `140×204` JPEG، حجم `≤ 22 KB` — نقشة بلاط هندسي معاصر بالرماني الدافئ (`#B83E25`) والكريمي (`#FAF4E8`)؛ يبقي إجمالي `assets/images/cards/` (`103 KB + ≤ 22 KB ≤ 125 KB`) أقل بكثير من الحد الأقصى `160 KB` في `tests/image-assets.test.ts`.

---

## 7. طاولة اللعب، حزمة الطاولة، وظهر الورق والتوافق المتبادل

### 7.1 حزمة طاولة `ishraqa` في `lib/tarneeb/themes.ts`
- إضافة `ThemePackId: "ishraqa"` (حزمة مجانية مفتوحة افتراضياً، مع ربط `APP_THEMES.ishraqa.recommendedTablePack = "ishraqa"` لمزامنتها تلقائياً عبر `buildAppThemePatch`):
  - `label`: `"إشراقة المشمسة"`
  - `screen`: `"#EFE4D1"` (إطار رملي مشمس دافئ)
  - `screenScheme`: `"light"` (حقل جديد اختياري على `ThemePack` قيمته الافتراضية `"dark"`)
  - `table`: `"#2B6B5A"` (لباد زيتوني-نعناعي مشمس)
  - `border`: `"#A87643"` (إطار خشب جوزي دافئ)
  - `accent`: `"#B83E25"` (رمان/تيراكوتا)
  - `cardBack`: `{ key: "ishraqa" }` (تُضاف `"ishraqa"` إلى `CARD_BACK_KEYS` و`CARD_BACK_THEMES` في `components/tarneeb/card.tsx` و`CARD_BACK_ART` في `lib/tarneeb/card-art.ts`).
- **قرار تصميم (Designer Call #3 — الحفاظ على تباين «عاجي مقابل أبيض» في وجه الورق):**
  تعتمد الحزمة `cardFace: { bg: "#F2E4C8", black: "#000000", red: "#C81E1E" }`:
  - لون العاجي `#F2E4C8` يبتعد مسافة إقليدية `62.6` عن `#FFFFFF` (`≥ 55`)، مما يضمن بقاء خيار اللاعب في الإعدادات (**عاجي مقابل أبيض ناصع `#FFFFFF`**) واضح الفرق وملموساً، ويحافظ على 100% من قواعد الوضوح في `tests/theme-packs.test.ts` بدون إرخاء أي اختبار.
- **`TableFeltSurface`:** على الحزم ذات `screenScheme === "light"` يُرسم توهج نهاري مركزي أدفأ وإضاءة حافة أخف (بدلاً من التعتيم الداكن القوي في الحزم الليلية).

### 7.2 التوافق الرباعي الكامل (`appTheme × themePack`)
- **قرار تصميم (Designer Call #4 — ضمان قراءة التباين في الحالات الأربع كلها):**
  1. عند تفعيل `appTheme: "ishraqa"` (سواء مع طاولة `ishraqa` الفاتحة أو أي طاولة داكنة يختارها اللاعب): تكون شارات الـ HUD وأسماء اللاعبين وفقاعات الدردشة وأزرار المزايدة عبارة عن **بطاقات خزفية بيضاء مكتفية بذاتها (`#FFFDF9` + إطار `#332922` + نص `#1F2421`)** مع شارة الطرنيب/العقد الرمانية (`#B83E25` + نص `#FFFDF9`)، فتبقى واضحة بنسبة `> 12:1` فوق أي طاولة.
  2. في الحالة العكسية — لاعب على `emerald` أو `sapphire` ويختار حزمة الطاولة المجانية `ishraqa` ذات الإطار الخارجي الفاتح (`pack.screenScheme === "light"`): تتكيّف العناصر التي تلامس `pack.screen` مباشرةً (`ThemePackCard` في `settings.tsx`، `roundBadge`/`phasePill`/`biddingHand` في `bidding-table-stage.tsx`، `emoteButton`/`timerBadge` في `table.tsx`، `matchActionsButton` في `index.tsx`، و`<StatusBar />`) لتستخدم خلفية كبسولية واضحة أو نصاً داكناً `#1F2421` بتباين `≥ 4.5:1`، دون أي تغيير بصري على الحزم الداكنة (`screenScheme === "dark"`).

---

## 8. تنظيف الـ 45 ملف واجهة وتوسيع حارس الـ CI

1. **تنظيف شامل لرموز النصوص والحدود:** تحويل جميع الاستخدامات الثابتة لـ `APP_COLORS.cream` و`APP_COLORS.gold` و`APP_COLORS.goldPale` و`APP_COLORS.mint` و`APP_COLORS.mintPale` و`APP_COLORS.night` عبر ~45 ملفاً في `app/` و`components/` (بما فيها النوافذ المنبثقة: `challenges-sheet`, `campaign-sheet`, `daily-puzzle-sheet`, `leaderboard-sheet`, `local-room-sheet`, `chat-drawer`, `trick-history-modal`, `player-inbox-sheet`, `membership-auth-sheet`, `welcome-auth-gate`, `profile-editor-sheet`, `dynamic-splash-overlay`, `maintenance-gate`, `app-version-gate`, `pwa-status-banner`, `pwa-install-banner`, `announcement-banner`) لتقرأ ديناميكياً من `useAppTheme()`.
2. **توسيع `tests/theme-leak-guard.test.ts`:**
   - تحديث **Guard 2**: فحص تطابق مفاتيح `colors`/`surfaces`/`chrome`/`style` وتباين WCAG AA (`≥ 4.5:1`) لكل هوية في `APP_THEME_IDS`، مع إضافة فحوصات الأسطح الفاتحة (`cream` على `moss`, `tabInactiveTint` على `tabBarTop`, `tabActiveTint` على `tabActivePillBg`).
   - تحديث **Guard 3**: منع الشروط الثنائية أو الصريحة على أي معرّف ثيم بما فيها `"ishraqa"` داخل الشاشات والمكوّنات المشتركة.
   - إضافة **Guard 6 (حارس منع تسرب النصوص الفاتحة على الثيمات الفاتحة):** يفحص جميع خصائص `color` في `StyleSheet.create` بملفات `app/` و`components/` ويرفض أي استخدام ثابت لـ `APP_COLORS.cream` / `goldPale` / `mint` / `mintPale` / `#FFF8E7` / `#FFFDF6` غير مغطّى ديناميكياً بـ `appTheme` في الـ JSX (مع قائمة استثناء صريحة ومحدودة جداً للعناصر ذات الخلفية الداكنة الثابتة مثل ظهور الورق ونبرات البانر الداكنة الثابتة).

---

## 9. لوحة التحكم، سياسة الإطلاق الحي، والإقلاع بلا وميض

### 9.1 العقود المشتركة وسياسة الإطلاق (`shared/game-admin-config.ts`)
- `APP_THEME_IDS = ["emerald", "sapphire", "ishraqa"] as const`.
- `uiAppThemePolicySchema.enabledThemes`: `z.array(z.enum(APP_THEME_IDS)).min(1).max(APP_THEME_IDS.length)` مع التحقق العام عبر `APP_THEME_IDS` في `normalizeEnabledThemesList` و`resolveEffectiveAppThemeId`.
- إضافة `ishraqa: uiHomeThemeAssetOverrideSchema` داخل `ui.home.themeAssets`.
- **قرار الإطلاق على السيرفر الحي (معتمد من المستخدم — الخيار ١):**
  - يبقى `DEFAULT_GAME_ADMIN_CONFIG.defaults.appTheme = "emerald"` للتركيبات الجديدة، و`enabledThemes = ["emerald", "sapphire", "ishraqa"]`.
  - على السيرفرات الحية القائمة (مثل `tarneb.duckdns.org` التي تحفظ `defaults.appTheme: "sapphire"` و`enabledThemes: ["emerald", "sapphire"]`): في `normalizeGameAdminConfig` عند غياب مفتاح `ishraqa` داخل `ui.home.themeAssets` الخام المحفوظ (دليل حتمي أن الإعداد حُفظ قبل وجود «إشراقة») **و**كون `enabledThemes` المحفوظ يضم كل الهويات السابقة `["emerald", "sapphire"]` مع `allowPlayerSwitch !== false`، تُضاف `"ishraqa"` تلقائياً إلى `enabledThemes` مع إبقاء `defaults.appTheme` كما هو دون مساس. بمجرد الحفظ التالي يصبح `themeAssets.ishraqa` موجوداً في الإعدادات المحفوظة، فإذا عطّل المشرف «إشراقة» لاحقاً يُحترم قراره بالكامل ولا تُعاد إضافتها أبداً.
- **قرار تصميم (Designer Call #5 — تكافؤ نبرات الإعلانات `BANNER_TONE_IDS`):**
  إضافة `"ishraqa"` إلى `BANNER_TONE_IDS` (`["gold", "theme", "emerald", "sapphire", "ishraqa", "warning"]`) في `shared/game-admin-config.ts` و`announcement-banner.tsx` و`app/(tabs)/index.tsx` و`GameConfigTab.tsx` و`UiBrandingTab.tsx` و`tests/app-themes.test.ts`، بنمط بطاقة مشمسة مكتفية بذاتها (`#FFF8E6` + إطار `#B83E25` + نص `#1F2421`) فتظهر واضحة وجميلة فوق الهويات الفاتحة والداكنة على السواء.

### 9.2 لوحة الإدارة المستقلة (`admin-web/`) والإقلاع بلا وميض
- `admin-web/src/lib/admin-theme.ts`: توسيع `ResolvedAdminTheme` ليشمل `"ishraqa"`، مع `ADMIN_THEME_COLOR_META.ishraqa = "#FAF4E8"` ومحلّل عام يقبل أي قيمة في `["emerald", "sapphire", "ishraqa"]`.
- `admin-web/src/styles/admin.css`: إضافة متغيرات `[data-admin-theme="ishraqa"]` الكاملة (خلفية كريمية `#FAF4E8`، بطاقات `#FFFDF9` بحدود إسبريسو دافئة، أزرار رمانية `#B83E25` بنص أبيض، نصوص `#1F2421`، وتوافق حقول الإدخال والجداول والتنبيه الطافي بتباين `≥ 4.5:1`) + معاينة `.adm-preview-box--ishraqa`، مع الحفاظ الصارم على حجم الحزمة الأولية `< 140 KB` gzip.
- `admin-web/src/tabs/UiBrandingTab.tsx`: إضافة `ishraqa` إلى `APP_THEME_META`.
- `scripts/build-admin-web.mjs`: إضافة `ishraqa: "#FAF4E8"` إلى خريطة الإقلاع وقواعد CSS `html[data-admin-theme="ishraqa"]` (خلفية `#FAF4E8` وحلقة تحميل رمانية `#B83E25`) لمنع أي وميض داكن/زمردي في `/admin`.
- `app/+html.tsx`: إضافة `ishraqa: "#FAF4E8"` إلى خريطة الإقلاع وقواعد CSS الكاملة لـ `html[data-app-theme="ishraqa"] #boot-loader` (خلفية مشمسة `#FAF4E8` → `#F2E7D3`، شعار نصي `#1F2421`، صندوق حالة `#FFFDF9` بحد `#332922`، ومؤشر دوران `#B83E25` — بدون أي وميض داكن أو زمردي).
- `server/_core/index.ts`: يواصل `/api/boot-theme.js` (`Cache-Control: no-store, max-age=0`) حقن `defaultAppTheme` و`enabledThemes` ديناميكياً شاملاً `"ishraqa"`.

---

## 10. تقسيم التنفيذ المقترح (5 دفعات متتالية منظّمة)

1. **الدفعة ١ — المحرك، الأصول، العقد المشترك، والإقلاع بلا وميض:** `app-themes.ts` (`AppThemeStyleGrammar` + `ishraqa`)، توليد وحفظ الأصول النقطية الثلاثة + `ui-art.ts` + `card-art.ts`، تحديث `shared/game-admin-config.ts` (شاملاً ترقية `enabledThemes` التلقائية و`BANNER_TONE_IDS`)، و`app/+html.tsx` + `remote-config.tsx`.
2. **الدفعة ٢ — الشاشة الرئيسية وشريط التبويب الكبسولي العائم:** `home-majlis-stage.tsx`، `royal-tab-bar.tsx`، `lib/tarneeb/tab-bar.ts`، `components/ui/tab-icons.tsx`، `app/(tabs)/_layout.tsx`، `app/(tabs)/index.tsx`، `progression-card.tsx`، `pwa-install-banner.tsx`، `announcement-banner.tsx`.
3. **الدفعة ٣ — طاولة اللعب، حزمة `ishraqa`، ظهر الورق، والتوافق الرباعي:** `lib/tarneeb/themes.ts`، `components/tarneeb/card.tsx`، `table-felt-surface.tsx`، `table.tsx`، `bidding-table-stage.tsx`، `speech-bubble.tsx`، `chat-drawer.tsx`، `trick-history-modal.tsx`.
4. **الدفعة ٤ — الشاشات الداخلية والنوافذ الفرعية + حارس Guard 6:** `royal-screen-shell.tsx`، `section-card.tsx`، `stats.tsx`، `settings.tsx`، `rules.tsx`، `account.tsx`، وبقية النوافذ/البوابات في `components/`، مع تفعيل `Guard 6` وتحديث `tests/app-themes.test.ts` و`tests/theme-packs.test.ts` و`tests/theme-leak-guard.test.ts`.
5. **الدفعة ٥ — لوحة الإدارة المستقلة (`admin-web/`) والتحقق البصري الحي:** `admin.css`، `admin-theme.ts`، `UiBrandingTab.tsx`، `GameConfigTab.tsx`، `build-admin-web.mjs`، وفحص الحزمة والاختبارات والتحقق المرئي على `360×800` و`412×915` وسطح المكتب.

---

## 11. ما يُترك للمُنفِّذ ومعايير التحقق

### ما يُترك لتقدير المُنفِّذ (Left to the Builder)
- المسارات والتفاصيل الهندسية الدقيقة للزخارف البسيطة (رموز الأوراق الجانبية في زر البدء، ونقشة الخلفية الهندسية وظهر الورق).
- الضبط الدقيق لقيم `damping`/`stiffness` لحركة الضغط النابضية في Reanimated ضمن نافذة `80–150ms`.
- تنظيم الملفات المساعدة الداخلية (مثل استخراج مكوّن `tactile-surface.tsx` أو دمجه في المكوّنات الحالية).

### معايير القبول والتحقق (Verification)
- نجاح `pnpm check` و`pnpm lint` و`pnpm test` بالكامل (شاملاً Guards 1–6، `tests/app-themes.test.ts`، `tests/theme-packs.test.ts`، `tests/image-assets.test.ts`، `tests/rtl-direction-contract.test.ts`، و`tests/bidding-layout-android.test.ts`).
- نجاح `pnpm build:admin` (بحجم أولي `< 140 KB` gzip) و`pnpm build`.
- تحقق بصري فعلي على كل من `emerald` و`sapphire` و`ishraqa` (وعند الدمج المتبادل مع الطاولات) في الشاشة الرئيسية، الطاولة، الإحصاءات، الإعدادات، النوافذ المنبثقة، ولوحة التحكم `/admin` — مع التحقق من انعدام أي وميض داكن/زمردي عند التحديث البارد.
