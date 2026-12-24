# خطة التصميم المعماري والتنفيذ — لوحة التحكم الإدارية (LiveOps V3)

> **وثيقة مرجعية جاهزة للتنفيذ بواسطة وكيل ذكاء اصطناعي آخر.**
> بُنيت هذه الخطة على حالة المستودع الفعلية بعد دمج **لوحة التحكم الإدارية V2** (`PR #54`, `b8876db`) وإصدار **Android APK v1.0.46** (`PR #56`, `2d15b2f`).

---

## 1. الهدف والملخص التنفيذي ونطاق التنفيذ

### الهدف
تحويل لوحة التحكم الإدارية `/admin` من لوحة لإدارة الحسابات والإعدادات الخلفية فقط إلى **مركز تحكم حيّ متكامل (LiveOps)** يتيح لمالك اللعبة إدارة الأوضاع، الصيانة، الإعلانات، الإعدادات الافتراضية، الفعاليات والمواسم، ومراقبة الغرف النشطة ومحتوى دردشة الأصدقاء لحظياً لكلٍ من الويب (`https://tarneb.duckdns.org`) ونسخة Android APK.

### الجرد الحالي (Baseline Inventory)
| المكوّن | المسار | الدور الحالي |
|---|---|---|
| عقد الإعدادات المشترك | `shared/game-admin-config.ts` | `gameAdminConfigSchema` + `DEFAULT_GAME_ADMIN_CONFIG` (3 مفاتيح ميزات + `targetScore` + `turnTimerSeconds`) |
| سكيمة قاعدة البيانات | `drizzle/schema.ts` | جدول `admin_game_config` (صف واحد `id = 1`) وجدول `admin_audit_logs` وأعمدة إيقاف المستخدمين في `users` |
| آخر ترحيل منشور | `drizzle/0006_admin_dashboard.sql` | ترحيل إضافي مطبّق على MySQL 8 في الإنتاج |
| خدمات الإدارة | `server/admin-db.ts` | مؤشرات الأداء، قائمة المستخدمين، حرّاس الأمان، تغيير الدور/الإيقاف/كلمة المرور/الحذف، تحديث الإعدادات، سجل التدقيق |
| موجّه tRPC | `server/routers.ts` | `tarneeb.getPublicConfig` + بوابة `customPartnerSyncEnabled` + كامل `admin.*` المحمي بـ `adminProcedure` |
| بوابات الغرف HTTP | `server/_core/index.ts` | بوابة `networkRoomsEnabled` على `POST /api/lan/rooms` و`POST /api/rtc/rooms` |
| عميل الإدارة | `lib/admin-client.ts` | `getAppApi()` (عميل tRPC مستقل بـ `Bearer` على الأصلي و`credentials: "include"` على الويب) |
| واجهة الإدارة | `app/admin.tsx` | شاشة المجلس الملكي بثلاثة تبويبات: `users` / `config` / `audit` |
| بوابة الدخول من التطبيق | `app/(tabs)/account.tsx` | زر ذهبي مشروط بـ `user.role === "admin"` داخل `MembershipCard` |
| اختبارات الإدارة الحالية | `tests/admin-dashboard.test.ts` | 7 اختبارات تغطي الصلاحيات، حجب `passwordHash`، حرّاس الأمان، `configSchema`، وإيقاف الدخول `403` |

### الفجوة الحرجة التي يجب إغلاقها أولاً
- المسار `tarneeb.getPublicConfig` موجود بالفعل على السيرفر، وقفل `networkRoomsEnabled` و`customPartnerSyncEnabled` يعمل على السيرفر، **لكن واجهة العميل لا تجلب `getPublicConfig` ولا تطبّقه إطلاقاً حتى الآن**.
- لذلك تبدأ الخطة بـ **الدفعة 1** لإغلاق فجوة الربط الحي كـ `RemoteGameConfigProvider` وتوسيع الإعدادات التشغيلية، ثم **الدفعة 2** للفعاليات والمواسم، ثم **الدفعة 3** لمراقبة الغرف وتنقية الدردشة.

### طريقة التسليم
نفّذ الخطة في **3 طلبات دمج مستقلة (PR لكل دفعة)** بالترتيب:
1. `feat/admin-liveops-batch-1` — الربط الحي، الصيانة، الإعلانات، مفاتيح الأوضاع، والإعدادات الافتراضية.
2. `feat/admin-liveops-batch-2` — الفعاليات (`xpMultiplier`)، إدارة المواسم ولوحة المتصدرين، وتعديل تقدم المشترك.
3. `feat/admin-liveops-batch-3` — مراقبة الغرف المباشرة وحدودها وفلتر دردشة الأصدقاء.

---

## 2. قواعد غير قابلة للكسر للوكيل المنفّذ (Project Invariants)

اقرأ `AGENTS.md` أولاً، والتزم بجميع العقود التالية دون استثناء:

1. **مدير الحزم:** `pnpm` فقط (`packageManager: pnpm@9.12.0`). لا تستخدم `npm` أو `yarn` ولا تنشئ lockfile ثانٍ.
2. **ألوان ونظام التصميم (`tests/design-tokens.test.ts`):** يُمنع كتابة أي قيمة لونية حرفية محظورة من لوحة المشروع خارج `lib/tarneeb/theme-tokens.ts`؛ استخدم `APP_COLORS.*` و`APP_FONTS.*` و`SPACING.*` و`TOUCH_SLOP` دائماً.
3. **عقد الاتجاه العربي RTL (`tests/rtl-direction-contract.test.ts`):**
   - جذور الشاشات تثبّت `direction: "ltr"`.
   - استخدم `arabicRow()` و`rtlTextAlign()` من `lib/rtl-style.ts`.
   - داخل `app/(tabs)/account.tsx`: يُمنع `alignItems: "flex-start"` و`textAlign: "left"`.
   - تبقى `components/tarneeb/table.tsx` جزيرة `ltr` مقصودة.
4. **بوابة تركيب الويب SSR (`tests/web-mount.test.ts`):**
   - في `app/_layout.tsx`، أبقِ التعبير `!resolveWebMountGate(Platform.OS, webMounted)` **قبل** `<GestureHandlerRootView`.
   - لا تكسر `<ReducedMotionConfig mode={reduceMotionSetting ? ReduceMotion.Always : ReduceMotion.Never} />` ولا `MotionSettingsBridge` (أُضيفت في `PR #56` لإصلاح توقف الحركات على أندرويد عند إيقاف `TRANSITION_ANIMATION_SCALE`).
5. **الأمان والخصوصية:**
   - لا تُعد `passwordHash` أو `reconnectToken` أو عناوين IP في أي استجابة API أو سجل تدقيق.
   - كل إجراءات القراءة/الكتابة الإدارية تُحمى بـ `adminProcedure`.
   - كل عملية تعديل إدارية تسجّل صفاً في `admin_audit_logs` بـ `actorUserId` و`targetUserId` (إن وجد) و`action` و`details` منقّحة (JSON).
   - جميع المدخلات تُتحقّق بـ Zod (`.strict()`).
   - لا تطبع ولا تلتزم أي أسرار أو مفاتيح أو `.env`.
6. **ترحيلات Drizzle إضافية فقط (Additive Only):**
   - ولّد الترحيلات محلياً بلا قاعدة بيانات عبر:
     ```bash
     DATABASE_URL=mysql://user:pass@localhost:3306/db pnpm exec drizzle-kit generate --name <migration_name>
     ```
   - راجع ملف `.sql` المولّد وتأكد أنه لا يحتوي `DROP TABLE` أو `DROP COLUMN` أو تعديل هدّام.
7. **التوافق الخلفي (`Backward Compatibility`):**
   - أبقِ المفتاحين `features` و`defaults` في المستوى الأعلى لاستجابة `tarneeb.getPublicConfig` وحقولهما القائمة حتى لا ينكسر أي عميل APK قديم (`1.0.45`/`1.0.46`) أو اختبارات `tests/admin-dashboard.test.ts`.
8. **سلوك النشر التلقائي (`CI/CD`):**
   - تعديل أي ملف ضمن `server/*` أو `shared/*` أو `drizzle/*` يفعّل مهمة `Deploy to VPS container` عند الدمج في `main` (إعادة بناء الحاوية + `pnpm db:migrate` تلقائياً).

---

## 3. الدفعة 1 — الربط الحي، الصيانة، الإعلانات، مفاتيح الأوضاع، والإعدادات الافتراضية

**اسم الفرع:** `feat/admin-liveops-batch-1`

### 3.1 ترحيل قاعدة البيانات (`drizzle/0007_admin_liveops_config.sql`)
أضف عمودين إلى جدول `admin_game_config` في `drizzle/schema.ts` لتفادي إنشاء أعمدة جديدة مع كل إعداد مستقبلي:

```ts
export const adminGameConfig = mysqlTable("admin_game_config", {
  id: int("id").primaryKey(),
  // الأعمدة الخمسة السابقة تبقى متزامنة كنسخة مرآة للتوافق الخلفي:
  networkRoomsEnabled: int("networkRoomsEnabled").default(1).notNull(),
  customPartnerSyncEnabled: int("customPartnerSyncEnabled").default(1).notNull(),
  customPartnerTrainingEnabled: int("customPartnerTrainingEnabled").default(1).notNull(),
  defaultTargetScore: int("defaultTargetScore").default(31).notNull(),
  defaultTurnTimerSeconds: int("defaultTurnTimerSeconds").default(0).notNull(),
  // جديد في الدفعة 1:
  configVersion: int("configVersion").default(1).notNull(),
  configJson: text("configJson"),
  updatedBy: int("updatedBy"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
```

- **قاعدة المزامنة في `server/admin-db.ts`:**
  - عند القراءة: إن كان `configJson` فارغاً أو غير صالح، ابنِ الإعدادات من الأعمدة الخمسة القديمة ثم مرّرها عبر `normalizeGameAdminConfig`.
  - عند الكتابة (`updateGameAdminConfig`): اكتب `configJson` كاملاً + حدّث الأعمدة الخمسة القديمة كمرآة + ارفع `configVersion = sql`${adminGameConfig.configVersion} + 1`` داخل معاملة واحدة مع تسجيل `game.config_updated` في `admin_audit_logs`.

### 3.2 عقد Zod المشترك (`shared/game-admin-config.ts`)
وسّع العقد مع إبقاء `features` و`defaults` متوافقين خلفياً:

```ts
import { z } from "zod";

export const maintenanceConfigSchema = z
  .object({
    enabled: z.boolean(),
    message: z.string().trim().min(1).max(300),
  })
  .strict();

export const announcementConfigSchema = z
  .object({
    enabled: z.boolean(),
    id: z.string().trim().min(1).max(48),
    title: z.string().trim().max(80),
    message: z.string().trim().max(280),
    tone: z.enum(["gold", "emerald", "warning"]),
    dismissible: z.boolean(),
  })
  .strict();

export const gameAdminFeaturesSchema = z
  .object({
    networkRoomsEnabled: z.boolean(),
    customPartnerSyncEnabled: z.boolean(),
    customPartnerTrainingEnabled: z.boolean(),
    campaignEnabled: z.boolean(),
    dailyPuzzlesEnabled: z.boolean(),
    leaderboardEnabled: z.boolean(),
    roomChatEnabled: z.boolean(),
    registrationEnabled: z.boolean(),
    guestPlayEnabled: z.boolean(),
    welcomeGateEnabled: z.boolean(),
  })
  .strict();

export const gameAdminDefaultsSchema = z
  .object({
    targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]),
    turnTimerSeconds: z.union([z.literal(0), z.literal(30), z.literal(45), z.literal(60)]),
    aiLevel: z.enum(["مبتدئ", "متوازن", "خبير"]),
    aiStyle: z.enum(["حذر", "متوازن", "مبادر"]),
    themePack: z.enum(["classic", "cafe", "midnight", "majesty"]),
    cardFaceColor: z.enum(["ivory", "white"]),
    animationSpeed: z.enum(["هادئة", "متوازنة", "سريعة"]),
    reduceMotion: z.boolean(),
    musicEnabled: z.boolean(),
    musicTrack: z.enum(["cafe-nights", "tarab-evening", "oud-taqasim"]),
    musicVolume: z.number().int().min(0).max(100),
    musicPlacement: z.enum(["always", "home", "gameplay"]),
    chatDensity: z.enum(["هادئ", "متوازن", "حيوي"]),
    dynamicBubblePlacement: z.boolean(),
  })
  .strict();

export const gameAdminConfigSchema = z
  .object({
    maintenance: maintenanceConfigSchema,
    announcement: announcementConfigSchema,
    features: gameAdminFeaturesSchema,
    defaults: gameAdminDefaultsSchema,
  })
  .strict();

export type GameAdminConfig = z.infer<typeof gameAdminConfigSchema>;

export const DEFAULT_GAME_ADMIN_CONFIG: GameAdminConfig = {
  maintenance: {
    enabled: false,
    message: "نجري صيانة سريعة لتحسين تجربة اللعب. نعود إليكم خلال دقائق قليلة.",
  },
  announcement: {
    enabled: false,
    id: "welcome-banner",
    title: "",
    message: "",
    tone: "gold",
    dismissible: true,
  },
  features: {
    networkRoomsEnabled: true,
    customPartnerSyncEnabled: true,
    customPartnerTrainingEnabled: true,
    campaignEnabled: true,
    dailyPuzzlesEnabled: true,
    leaderboardEnabled: true,
    roomChatEnabled: true,
    registrationEnabled: true,
    guestPlayEnabled: true,
    welcomeGateEnabled: true,
  },
  defaults: {
    targetScore: 31,
    turnTimerSeconds: 0,
    aiLevel: "متوازن",
    aiStyle: "متوازن",
    themePack: "classic",
    cardFaceColor: "ivory",
    animationSpeed: "متوازنة",
    reduceMotion: false,
    musicEnabled: true,
    musicTrack: "cafe-nights",
    musicVolume: 45,
    musicPlacement: "always",
    chatDensity: "متوازن",
    dynamicBubblePlacement: false,
  },
};
```

- صدّر أيضاً دالة نقية `normalizeGameAdminConfig(raw: unknown): GameAdminConfig` تدمج أي كائن جزئي/قديم مع `DEFAULT_GAME_ADMIN_CONFIG` بأمان دون رمي استثناءات.
- **توافق الاختبارات القديمة:** راجع `tests/admin-dashboard.test.ts` إن كان يفحص `extra: true` أو `defaults` جزئية (لا تُفشل الاختبارات، حدّثها بما يتوافق مع العقد الجديد).
- يمكن في `admin.updateGameConfig` قبول `gameAdminConfigSchema` الكامل (للوحة الإدارة) مع إبقاء `tarneeb.getPublicConfig` يعيد `{ ...config, version }`.

### 3.3 تعديلات السيرفر للدفعة 1
1. **`server/admin-db.ts`:**
   - أضف كاش خفيف في الذاكرة (TTL مثلاً 5 ثوانٍ) لـ `getGameAdminConfig()` يُصفَّر فوراً عند `updateGameAdminConfig()` لتفادي ضغط MySQL على `/api/auth/register` وطلبات الغرف.
   - صدّر `invalidateGameAdminConfigCache()` للاستخدام في الاختبارات.
2. **`server/routers.ts`:**
   - `tarneeb.getPublicConfig`: يعيد `GameAdminConfig & { version: number }`.
   - `tarneeb.getLeaderboard`: إن كان `!config.features.leaderboardEnabled` أعد `{ available: false, entries: [], myEntry: null, disabledReason: "تم إيقاف لوحة المتصدرين مؤقتًا من الإدارة." }` (تحقّق أن هذا الحقل الاختياري لا يكسر `GlobalLeaderboardResponse`).
3. **`server/_core/local-auth.ts`:**
   - في `POST /api/auth/register`: قبل إنشاء الحساب، افحص `getGameAdminConfig().features.registrationEnabled`. إن كان `false` أعد HTTP `403` مع `{ error: "تم إيقاف تسجيل الحسابات الجديدة مؤقتًا من الإدارة." }`.
   - أضف خيار `getConfig?: () => Promise<GameAdminConfig>` داخل `LocalAuthDeps` بقيمة افتراضية حتى تبقى اختبارات `tests/local-membership-auth.test.ts` نقية وسريعة.
4. **`server/_core/index.ts`:**
   - `POST /api/lan/rooms` و`POST /api/rtc/rooms` محميّان بالفعل بـ `networkRoomsEnabled`؛ أبقِ الحراسة كما هي.

### 3.4 طبقة الإعدادات البعيدة على العميل (`lib/tarneeb/remote-config.tsx` + `lib/tarneeb/remote-config-store.ts`)
- افصل المنطق النقي في `lib/tarneeb/remote-config-store.ts` (بلا React Native لسهولة اختباره في Vitest):
  - `REMOTE_CONFIG_STORAGE_KEY = "tarneeb.remote_config.v1"`
  - `REMOTE_ANNOUNCEMENT_DISMISSED_KEY = "tarneeb.announcement_dismissed.v1"`
  - `REMOTE_CONFIG_REFRESH_MS = 60_000`
  - `mergeRemoteDefaultsIntoSettings(base: GameSettings, defaults: GameAdminConfig["defaults"], hasStoredSettings: boolean): GameSettings`
    - **مهم جداً:** إن كان `hasStoredSettings === true` أعد `base` كما هو (لا تُلغِ تفضيلات لاعب سبق أن عدّل إعداداته يدوياً).
    - طبّق `defaults` فقط عند أول فتح بلا إعدادات مخزّنة في `tarneeb.settings.v1`.
  - `shouldRefreshRemoteConfig(lastFetchedAt: number, now: number): boolean`
- أنشئ `RemoteGameConfigProvider` و`useRemoteGameConfig()` في `lib/tarneeb/remote-config.tsx`:
  - يقرأ الكاش المحلي أولاً (`AsyncStorage`) للعمل السريع دون إنترنت (Offline-first).
  - يجلب `getAppApi().tarneeb.getPublicConfig.query()` في الخلفية عند الإقلاع وعند عودة التطبيق للواجهة (`AppState === "active"`) مع تهدئة `60s`.
  - يعيد `{ config, version, loadedFromRemote, refreshRemoteConfig }`.
  - ضعه في `app/_layout.tsx` **خارج** `GameProvider` و**داخل** `<SafeAreaProvider>` مع الحفاظ على بوابة `resolveWebMountGate` و`<ReducedMotionConfig>`.

### 3.5 ربط الواجهة في التطبيق للدفعة 1
1. **`components/tarneeb/maintenance-gate.tsx` (جديد):**
   - إذا كان `config.maintenance.enabled === true` والمستخدم ليس `admin` والمسار الحالي ليس `/admin`: اعرض شاشة صيانة ملكية كاملة بالرسالة `config.maintenance.message` مع زر «إعادة المحاولة» (يستدعي `refreshRemoteConfig()`).
   - إذا كان المستخدم `admin` (أو داخل `/admin`): اسمح بالمرور واعرض شريطاً رفيعاً أعلى الشاشة: `وضع الصيانة مفعّل للمشتركين — أنت تتصفح بصلاحية المشرف`.
2. **`components/tarneeb/announcement-banner.tsx` (جديد):**
   - يُعرض في `app/(tabs)/index.tsx` أسفل صف الأدوات العلوي عندما `announcement.enabled && (announcement.title || announcement.message)`.
   - الألوان من `APP_COLORS.*` حسب `tone` (`gold` / `emerald` / `warning`).
   - زر إغلاق (`×`) يحفظ `announcement.id` في `AsyncStorage` عند `dismissible: true`؛ تغيير `id` من لوحة الإدارة يُعيد إظهار الإعلان للجميع.
3. **تطبيق مفاتيح الأوضاع في الشاشات القائمة:**
   - `app/(tabs)/index.tsx`:
     - `campaignEnabled === false`: عطّل/أخفِ دخول **رحلة المجلس** مع رسالة عربية أنيقة.
     - `dailyPuzzlesEnabled === false`: أخفِ بطاقة **لغز اليوم** أو اعرض شارة «موقوف مؤقتاً».
     - `leaderboardEnabled === false`: عطّل زر لوحة المتصدرين.
     - `networkRoomsEnabled === false`: عطّل زر **لعب مع الأصدقاء / غرفة محلية** برسالة إيقاف مؤقت.
     - `welcomeGateEnabled === false` أو `guestPlayEnabled === false`: اربطها في منطق `lib/tarneeb/welcome-gate.ts` وشاشة الترحيب (مع الانتباه لعدم كسر اختبارات `tests/welcome-auth-gate.test.ts`).
   - `components/account/membership-auth-sheet.tsx`:
     - `registrationEnabled === false`: أخفِ/عطّل تبويب إنشاء الحساب مع رسالة إيقاف التسجيل مؤقتاً.
     - `guestPlayEnabled === false`: أخفِ خيار الدخول كضيف من بوابة الترحيب (لا تحذف الجلسة الحالية إن وُجدت).
   - `components/tarneeb/table.tsx`:
     - `roomChatEnabled === false`: عطّل إدخال نص الأصدقاء في الغرف الجماعية فقط (اترك تفاعلات البوتات وشخصيات الذكاء الاصطناعي المحلية تعمل كالمعتاد).
   - `lib/tarneeb/game-context.tsx`:
     - `customPartnerTrainingEnabled === false`: ارفض `startQuickTrainPartner` برسالة واضحة ومنضبطة (أو أضف سبب `"disabled"` في `QuickTrainResult`).
     - عند غياب `tarneeb.settings.v1` عند الإقلاع، ادمج `remoteConfig.defaults` عبر `mergeRemoteDefaultsIntoSettings`.
4. **تطوير تبويب `config` في `app/admin.tsx`:**
   قسّمه إلى 4 بطاقات ملكية مرتبة بعقد `arabicRow()` و`APP_COLORS.*`:
   - بطاقة **الصيانة والإعلان العام** (تفعيل، رسالة، عنوان، لون `gold/emerald/warning`، زر توليد `id` جديد لإعادة الإظهار).
   - بطاقة **أوضاع اللعبة وبوابة الدخول** (10 مفاتيح `Switch` واضحة بعناوين ووصف عربي مختصر).
   - بطاقة **الإعدادات الافتراضية للاعبين الجدد** (الهدف، المؤقت، مستوى/أسلوب الذكاء الاصطناعي، الثيم، وجه الورق، سرعة الحركات، `reduceMotion`، إعدادات الموسيقى، كثافة الحوار، تموضع الفقاعات).
   - شريط حفظ ثابت أسفل التبويب يعرض رقم النسخة `v{configVersion}` ووقت آخر تحديث.

### 3.6 اختبارات ومعايير قبول الدفعة 1
أنشئ `tests/admin-liveops-batch1.test.ts` للتحقق من:
- `normalizeGameAdminConfig` تكمّل الكائنات القديمة والجزئية بقيم آمنة وتصمد أمام JSON تالف.
- `gameAdminConfigSchema` يرفض الحقول الزائدة والقيم غير الصالحة (مثل `musicVolume: 150`).
- `mergeRemoteDefaultsIntoSettings` يطبّق الافتراضيات فقط عند عدم وجود إعدادات مخزّنة ولا يمسّ اختيارات المستخدم المحفوظة.
- `POST /api/auth/register` يعيد `403` عند `registrationEnabled: false`.
- `tarneeb.getLeaderboard` يحترم `leaderboardEnabled: false`.
- `tarneeb.getPublicConfig` يحافظ على `features` و`defaults` في المستوى الأعلى.
- **ملاحظة فحص حي:** بعد النشر، عدّل `announcement.enabled` من `/admin` وتأكد من ظهوره في الشاشة الرئيسية على `https://tarneb.duckdns.org` وإمكانية إغلاقه، ثم أعد تعطيله.

---

## 4. الدفعة 2 — الفعاليات ومضاعف الخبرة والمواسم وتعديل تقدم المشترك

**اسم الفرع:** `feat/admin-liveops-batch-2` (يتفرع بعد دمج الدفعة 1)

### 4.1 ترحيل قاعدة البيانات (`drizzle/0008_admin_liveops_seasons.sql`)
1. أضف عمود `leaderboardHidden` إلى `users`:
   ```ts
   leaderboardHidden: int("leaderboardHidden").default(0).notNull(),
   ```
2. أنشئ جدول `admin_leaderboard_seasons`:
   ```ts
   export const adminLeaderboardSeasons = mysqlTable("admin_leaderboard_seasons", {
     id: int("id").autoincrement().primaryKey(),
     name: varchar("name", { length: 80 }).notNull(),
     startedAt: timestamp("startedAt").defaultNow().notNull(),
     endedAt: timestamp("endedAt"),
     topSnapshotJson: text("topSnapshotJson"),
     createdBy: int("createdBy"),
   });
   ```

### 4.2 كتلة الفعاليات (`events`) في `shared/game-admin-config.ts`
```ts
export const gameAdminEventsSchema = z
  .object({
    xpMultiplier: z.union([z.literal(1), z.literal(1.25), z.literal(1.5), z.literal(2)]),
    label: z.string().trim().max(80),
    startsAt: z.string().datetime().nullable(),
    endsAt: z.string().datetime().nullable(),
  })
  .strict();
```
- أضف `resolveActiveXpMultiplier(events, nowMs = Date.now()): { multiplier: number; label: string | null; active: boolean }` كدالة نقية في `shared/game-admin-config.ts`:
  - تعيد `1` خارج النافذة الزمنية (`startsAt <= now <= endsAt`) أو إذا كان `xpMultiplier === 1`.
- **الربط في `lib/tarneeb/progression/xp.ts`:**
  - أضف معاملاً اختيارياً `eventMultiplier = 1` لدالتَي `roundXp(e, eventMultiplier = 1)` و`matchXp(e, eventMultiplier = 1)` مع تثبيت النطاق `[1, 2]` للحماية من التلاعب.
  - مرّر المضاعف الفعّال من `RemoteGameConfigProvider` إلى `progression-context.tsx`.
  - اعرض شارة ذهبية جذابة في `components/tarneeb/progression-card.tsx` (مثل `مضاعف خبرة ×2 — سهرة الجمعة`) عندما `active === true`.

### 4.3 إدارة لوحة المتصدرين والمواسم
- **استبعاد الموقوفين والمخفيين (`server/db.ts` — `getGlobalLeaderboard`):**
  - أضف شرط `and(eq(users.status, "active"), eq(users.leaderboardHidden, 0))` (مع مراعاة `LEFT JOIN` عند وجود صفوف بلا `users` في الاختبارات، أو `sql` آمن يحجب فقط الموقوف/المخفي).
- **تحذير معماري مهم بشأن المواسم:**
  - **لا تمسح** `player_progress.totalXp` أو الإطارات والأوسمة المفتوحة عند بدء موسم جديد!
  - `admin.startNewLeaderboardSeason({ name })` يؤرشف لقطة أعلى 25 متصدراً في `admin_leaderboard_seasons.topSnapshotJson` (أسماء عامة فقط بلا بريد/هاتف)، ويغلق الموسم السابق بـ `endedAt = now()`، ويفتح موسماً جديداً، ويسجّل `leaderboard.season_started` في `admin_audit_logs`.
- **إجراءات tRPC جديدة في `admin` (`server/routers.ts` + `server/admin-db.ts`):**
  1. `admin.setUserLeaderboardHidden({ userId, hidden: boolean })` → يسجّل `user.leaderboard_visibility_changed`.
  2. `admin.adjustUserProgression({ userId, mode: "grant_xp" | "set_xp" | "reset", amount?: number, reason: string })`:
     - حدّد سقف `amount` (`0..100_000`) عبر Zod.
     - اقرأ حالة `player_progress` الحالية، حدّث `totalXp` و`data` بشكل متسق عبر `ProgressionStateSchema`، واحسب الفرق `{ beforeXp, afterXp, reason }` داخل `admin_audit_logs` (`user.progression_adjusted`).
  3. `admin.listLeaderboardSeasons({ limit })`
  4. `admin.startNewLeaderboardSeason({ name })`

### 4.4 واجهة الإدارة للدفعة 2 (`app/admin.tsx`)
- في بطاقة كل مشترك بتبويب `users`:
  - شارة `مخفي من الترتيب` إن كان `leaderboardHidden === 1`.
  - أزرار: **إخفاء/إظهار بالمتصدرين**، و**تعديل التقدم** (مودال أنيق بـ `منح XP` / `تعيين XP` / `تصفير` مع حقل سبب إلزامي).
- في تبويب `config`:
  - قسم **مضاعف الخبرة والفعاليات** (اختيار `1 / 1.25 / 1.5 / 2`، عنوان الفعالية، تاريخ بدء/انتهاء اختياري بصيغة ISO مع أزرار سريعة «24 ساعة» / «نهاية الأسبوع» / «مسح»).
  - قسم **مواسم لوحة المتصدرين** (عرض الموسم الحالي والأرشيف وزر بدء موسم جديد بتأكيد واضح).

### 4.5 اختبارات الدفعة 2 (`tests/admin-liveops-batch2.test.ts`)
- `resolveActiveXpMultiplier` قبل/أثناء/بعد النافذة الزمنية.
- `roundXp` و`matchXp` تحافظ على نتائجها السابقة تماماً عند `eventMultiplier = 1` وتضاعف بدقة عند `2`.
- `getGlobalLeaderboard` يستبعد المستخدمين الموقوفين وذوي `leaderboardHidden = 1`.
- `adjustUserProgression` يرفض القيم السالبة أو المتجاوزة للسقف، ويحفظ `beforeXp`/`afterXp` في سجل التدقيق.
- `startNewLeaderboardSeason` يؤرشف الأعلى 25 دون حذف `player_progress`.

---

## 5. الدفعة 3 — مراقبة الغرف المباشرة وحدودها وضبط دردشة الأصدقاء

**اسم الفرع:** `feat/admin-liveops-batch-3` (يتفرع بعد دمج الدفعة 2)

### 5.1 واجهات الاستعلام والإغلاق الآمن للغرف (بلا بيانات حساسة)
أضف الدالتين التاليتين إلى مخازن الغرف الثلاثة:
1. **`server/game/room-manager.ts` (`RoomManager`):** `listActiveRooms()` و`forceCloseRoom(roomId, reason)`.
2. **`server/game/lan-room-gateway.ts` (`LanRoomStore`):** `listActiveRooms()` و`forceCloseRoom(roomId, reason)`.
3. **`server/game/rtc-signaling-server.ts` (`RtcSignalingStore`):** `listActiveRooms()` و`forceCloseRoom(roomId, reason)`.

- **حقول الاستجابة المسموح بها فقط (`ActiveRoomSummary`):**
  ```ts
  {
    id: string;
    kind: "ws" | "lan" | "rtc";
    playerCount: number;
    phase: string;
    createdAt: number;
    lastActivityAt: number;
    shortCodeHint?: string; // اختياري إن وجد — لا reconnectToken ولا IP ولا مفاتيح جلسة!
  }
  ```
- عند `forceCloseRoom`: أغلق مقابس WebSocket المرتبطة برسالة عربية منظمة (`"تم إغلاق الغرفة من إدارة اللعبة."`) ثم احذف الغرفة من المخزن، وسجّل `room.closed` في `admin_audit_logs`.

### 5.2 كتل الحدود والمحتوى (`limits` + `moderation`) في `shared/game-admin-config.ts`
```ts
export const gameAdminLimitsSchema = z
  .object({
    maxConcurrentRooms: z.number().int().min(1).max(1000),
    shortCodeTtlMinutes: z.number().int().min(5).max(180),
  })
  .strict();

export const gameAdminModerationSchema = z
  .object({
    blockedWords: z.array(z.string().trim().min(1).max(40)).max(200),
    friendChatMinIntervalMs: z.number().int().min(500).max(15_000),
    friendChatMaxPerWindow: z.number().int().min(1).max(20),
  })
  .strict();
```
- طبّق `maxConcurrentRooms` في `server/_core/index.ts` على `POST /api/lan/rooms` و`POST /api/rtc/rooms`: إن بلغ مجموع الغرف النشطة الحد الأقصى أعد HTTP `503` مع `{ error: "بلغت الغرف النشطة الحد الأقصى حاليًا، حاول بعد قليل." }`.
- مرّر `shortCodeTtlMinutes * 60_000` عند إنشاء أدلة الرموز القصيرة للغرف الجديدة.

### 5.3 فلتر الكلمات المحظورة العربي (`lib/tarneeb/room-chat.ts`)
أضف دالة نقية `normalizeArabicForFilter(text: string): string` و`filterBlockedChatWords(text: string, blockedWords: readonly string[]): { allowed: boolean; sanitized: string; matchedWord?: string }`:
- إزالة التشكيل العربي (`[\u064B-\u065F\u0670]`) والتطويل (`\u0640`).
- توحيد الأحرف: `أ/إ/آ -> ا`، `ة -> ه`، `ى -> ي`، مع `toLowerCase()`.
- رفض الرسالة برسالة مهذبة (`"الرسالة تحتوي على عبارة غير مسموحة."`) أو استبدالها بـ `***` (مُوصى: رفض واضح على الإرسال مع إبقاء المرسل في الغرفة).
- طبّق الفلتر ومحدد المعدل (`friendChatMinIntervalMs` / `friendChatMaxPerWindow`) في:
  - العميل: `components/tarneeb/table.tsx` (قبل إرسال رسالة الأصدقاء).
  - المضيف/الشبكة: `lib/tarneeb/local-room-context.tsx` و`lib/tarneeb/rtc-room-context.tsx` و`server/game/ws-transport.ts`.

### 5.4 إجراءات tRPC وتبويب `الغرف المباشرة` في `app/admin.tsx`
- أضف في `server/routers.ts`:
  - `admin.listActiveRooms` (يجمع قوائم `roomManager` و`lanRoomStore` و`rtcSignalingStore` مع إجماليات حسب النوع).
  - `admin.closeActiveRoom({ kind: "ws" | "lan" | "rtc", roomId, reason })`.
- في `app/admin.tsx`:
  - أضف تبويباً رابعاً **`الغرف المباشرة`** يعرض بطاقات عدّاد (`WS` / `LAN` / `RTC` / الإجمالي)، زر تحديث يدوي، وقائمة الغرف مع زر **إغلاق الغرفة** (بتأكيد مودال).
  - في تبويب `config`: أضف بطاقتَي **حدود الغرف** و**إشراف دردشة الأصدقاء** (إدخال الكلمات المحظورة مفصولة بسطر أو فاصلة + معاينة العدد `X / 200`).
  - أضف تسميات التدقيق الجديدة إلى `AUDIT_LABELS`:
    - `user.leaderboard_visibility_changed`: `تغيير ظهور بالمتصدرين`
    - `user.progression_adjusted`: `تعديل تقدم لاعب`
    - `leaderboard.season_started`: `بدء موسم متصدرين جديد`
    - `room.closed`: `إغلاق غرفة نشطة`

### 5.5 اختبارات الدفعة 3 (`tests/admin-liveops-batch3.test.ts`)
- `listActiveRooms()` لا تُسرّب أبداً `reconnectToken` أو `ip` أو مفاتيح الجلسة.
- `forceCloseRoom()` تغلق الغرفة وتمنع بقاءها في القائمة.
- بوابات الغرف ترفض الإنشاء بـ `503` عند تجاوز `maxConcurrentRooms`.
- `filterBlockedChatWords` يلتقط الكلمات مع التشكيل والتطويل وتبديل `أ/إ/آ` و`ة/ه` و`ى/ي` ولا يطلق إنذارات خاطئة على كلمات نظيفة.
- `admin.listActiveRooms` و`admin.closeActiveRoom` يرفضان غير المشرفين بـ `FORBIDDEN`.

---

## 6. معايير القبول النهائية وأمر التحقق (Definition of Done)

قبل فتح أو دمج كل PR من الدفعات الثلاث، يجب اجتياز كل مما يلي بنجاح:

```bash
pnpm check && pnpm lint && pnpm build && pnpm test && pnpm export:web:atomic
```

بالإضافة إلى ذلك:
1. فحص ملف الترحيل المولّد (`0007` للدفعة 1، `0008` للدفعة 2) للتأكد من أنه **إضافي 100%**.
2. بعد دمج PR ومراقبة نجاح `Deploy to VPS container` على `main`:
   - `curl -sS https://tarneb.duckdns.org/api/health` → `200`
   - `curl -sS https://tarneb.duckdns.org/api/trpc/tarneeb.getPublicConfig` → `200` متضمناً `features` و`defaults` والأقسام الجديدة.
   - `curl -sS https://tarneb.duckdns.org/api/trpc/admin.overview` (دون مصادقة) → `403 FORBIDDEN`.
3. فحص متصفح سريع على `390×844` (جوال) و`1280×800` (سطح مكتب) مع **0 أخطاء Console** وعدم قصّ أي نص أو زر في RTL.
4. *(اختياري عند الحاجة لـ APK جديد):* رفع `version` و`android.versionCode` في `app.config.ts` و`build-apk.yml` ثم تشغيل `build-apk.yml`.

---

## 7. موجه جاهز للوكيل المنفّذ (Ready-to-Paste Handoff Prompt)

يمكن نسخ النص التالي وإعطاؤه مباشرة لأي وكيل ذكاء اصطناعي آخر:

```text
اقرأ أولاً AGENTS.md ثم notes/admin-liveops-plan.md بالكامل.
نفّذ **الدفعة 1** فقط أولاً على فرع `feat/admin-liveops-batch-1` متفرّع من `main` (لا تعدّل خارج نطاق الدفعة 1).
التزم بجميع قواعد القسم 2 (pnpm فقط، APP_COLORS.*، عقد RTL، بوابة SSR وReducedMotionConfig في app/_layout.tsx، ترحيل Drizzle إضافي 0007 فقط، وتوافق خلفي لمفاتيح features وdefaults في getPublicConfig).
بعد التنفيذ شغّل:
pnpm check && pnpm lint && pnpm build && pnpm test && pnpm export:web:atomic
ثم افتح PR واضحاً وانتظر نجاح فحوصات CI. بعد دمج الدفعة 1 سننتقل للدفعة 2 ثم الدفعة 3 بنفس الأسلوب (PR مستقل لكل دفعة).
```
