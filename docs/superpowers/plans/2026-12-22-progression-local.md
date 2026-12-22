# نظام التقدّم المحلي (Plan A) — خطة التنفيذ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** XP ومستويات وتحديات يومية/أسبوعية وسلسلة أيام وكتالوج مكافآت، محفوظة على الجهاز ومعروضة في الرئيسية والإحصائيات.

**Architecture:** وحدات خالصة حتمية تحت `lib/tarneeb/progression/` (بلا React/AsyncStorage) تُختبر بـ vitest؛ طبقة تخزين AsyncStorage؛ `ProgressionProvider` يغلّف `GameProvider` ويستقبل أحداث الجولة/المباراة من `game-context.tsx`؛ مكوّنات واجهة RTL.

**Tech Stack:** Expo SDK 54، React Native 0.81، React 19، TypeScript، AsyncStorage، vitest، pnpm 9.12.

**Spec:** `docs/superpowers/specs/2026-12-22-progression-system-design.md`

**نطاق هذه الخطة:** أقسام المواصفة 4.1–4.4، 4.5 (الكتالوج وعرض المقفل/المفتوح فقط)، 4.6–4.8، 5، 6 (عدا السيرفر).
**خطط لاحقة منفصلة:** Plan B — المكافآت المرئية (`cardBackOverride`، `avatarFrame`، ظهور الورق، الإطارات، حزمة الثيم الجديدة، الألقاب الجديدة في `player-titles.ts`). Plan C — المزامنة (جدول `player_progress`، tRPC، `mergeProgression`، نص تأكيد المسح).

## Global Constraints

- pnpm فقط؛ يجب أن تبقى `pnpm check` و`pnpm test` و`pnpm lint` نظيفة (لا أخطاء جديدة).
- واجهة عربية؛ كل صف عربي جديد عبر `arabicRow()` من `lib/rtl-style.ts`؛ جذور الشاشات `direction: "ltr"`؛ لا مساس بـ `components/tarneeb/table.tsx`.
- لا تغيير في `engine.ts` ولا `hasCompletePlayerSeats` ولا منطق AI.
- مضاعفات الصعوبة: `مبتدئ` ×1، `متوازن` ×1.25، `خبير` ×1.5؛ غرفة فيها بشري غيرك ×1.25؛ التقريب لأسفل؛ XP التحديات والسلسلة بلا مضاعف.
- XP الجولة: إكمال 10؛ تحقيق طلب فريقك `10 + 5 × (bid − 7)`؛ كسر طلب الخصم `10 + 5 × (bid − 7)`؛ الفوز بالمباراة 50.
- المنحنى: من L إلى L+1 = `100 + 25 × (L − 1)`.
- السلسلة: مكافأة `20 + 5 × min(streak − 1, 6)`؛ تجميد واحد لكل أسبوع يبدأ السبت.
- الترحيل: `10 × records + 50 × unlockedBadges`، حد أقصى 2000، مرة واحدة.
- Conventional commits بالإنجليزية؛ فرع `feat/progression-local`؛ PR إلى `main` (لا دفع مباشر).

## Review Focus

1. استئناف التطبيق والمباراة واقفة على `roundResult` → لا يُحسب XP للجولة مرتين (المفتاح محفوظ في الحالة). اختبار في Task 4.
2. ساعة الجهاز للخلف أو عبور منتصف الليل بين الجولة والمباراة → لا خصم ولا تصفير للسلسلة، وتحديات اليوم الجديد تُشتق. اختبار في Task 2 وTask 4.
3. JSON مخزّن تالف/قديم/جزئي → يُطبّع لقيم افتراضية دون انهيار. اختبار في Task 5.
4. حدث جولة وحدث مباراة في نفس اللحظة → يُطبَّقان بالتتابع دون فقد تحديث (طابور كتابة). اختبار في Task 4 (تركيب خالص) وTask 6 (الطابور).
5. منظور الفريق في الغرف: على العميل الحالة مُدوّرة (`stateForViewer`) فالفريق 0 = فريقك؛ على المضيف نفترض المقعد 0 — اختبار في Task 6 لـ `roundEventFromState`.

---

### Task 1: حساب XP والمستويات

**Files:**
- Create: `lib/tarneeb/progression/types.ts`, `lib/tarneeb/progression/xp.ts`
- Test: `tests/progression-xp.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type ProgressionMode = "solo" | "room";
  export interface RoundEvent { key: string; bid: number; bidderTeam: Team; madeContract: boolean; tricksTeam0: number; trump: Suit; mode: ProgressionMode; aiLevel: AiLevel | null; at: number }
  export interface MatchEvent { matchId: string; won: boolean; mode: ProgressionMode; aiLevel: AiLevel | null; at: number }
  export interface LevelInfo { level: number; xpIntoLevel: number; xpForNext: number }
  ```
  (`Team`, `Suit`, `AiLevel` من `lib/tarneeb/types.ts`.)
- Produces (`xp.ts`): `DIFFICULTY_MULTIPLIER: Record<AiLevel, number>`, `ROOM_MULTIPLIER = 1.25`, `multiplierFor(mode, aiLevel): number`, `roundXp(e: RoundEvent): number`, `matchXp(e: MatchEvent): number`, `xpForNextLevel(level: number): number`, `levelFromXp(totalXp: number): LevelInfo`.

- [ ] **Step 1: Write the failing tests**
  - `roundXp` بطلب 7 محقق لفريقك، متوازن → `floor((10+10)×1.25) = 25`.
  - طلب 13 محقق، خبير → `floor((10+40)×1.5) = 75`.
  - كسر طلب 10 للخصم، مبتدئ → `10 + 25 = 35`.
  - خسارة طلبك 9، مبتدئ → `10`.
  - `mode: "room"` و`aiLevel: null` → المضاعف 1.25.
  - `matchXp` فوز خبير → 75؛ خسارة → 0.
  - `levelFromXp(0)` → `{1, 0, 100}`؛ `levelFromXp(100)` → `{2, 0, 125}`؛ `levelFromXp(1799).level` → 9؛ `levelFromXp(1800)` → `{10, 0, 325}`؛ قيمة سالبة/NaN → كالصفر.
- [ ] **Step 2:** `pnpm vitest run tests/progression-xp.test.ts` → FAIL (module not found).
- [ ] **Step 3:** نفّذ `types.ts` و`xp.ts` بالقيم أعلاه (حلقة بسيطة في `levelFromXp`).
- [ ] **Step 4:** نفس الأمر → PASS.
- [ ] **Step 5:** `git commit -m "feat(progression): add xp and level curve"`

### Task 2: السلسلة ومفاتيح الأيام

**Files:**
- Create: `lib/tarneeb/progression/streak.ts`
- Test: `tests/progression-streak.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface StreakState { lastActiveDay: string | null; streak: number; bestStreak: number; freezeWeek: string | null }
  export function dayKey(date: Date): string            // محلي "YYYY-MM-DD"
  export function weekKey(date: Date): string           // "W-" + dayKey لآخر سبت ≤ التاريخ (محلي)
  export function daysBetween(fromKey: string, toKey: string): number
  export function applyActiveDay(s: StreakState, now: Date): { next: StreakState; bonusXp: number; usedFreeze: boolean }
  export function streakBonus(streak: number): number   // 20 + 5 × min(streak − 1, 6)
  ```

- [ ] **Step 1: Write the failing tests**
  - `weekKey(new Date(2026, 11, 26))` (سبت) → `"W-2026-12-26"`؛ `weekKey(new Date(2026, 11, 25))` (جمعة) → `"W-2026-12-19"`.
  - أول يوم (`lastActiveDay: null`) → streak 1، bonus 20.
  - أمس → streak +1؛ streak 7 → bonus 50؛ streak 12 → bonus 50.
  - نفس اليوم → بلا تغيير، bonus 0.
  - فات يوم واحد وتجميد متاح → `usedFreeze: true`، streak +1، `freezeWeek = weekKey(now)`.
  - فات يوم واحد والتجميد مستخدم هذا الأسبوع → streak 1.
  - فات يومان → streak 1 (التجميد لا يغطي أكثر من يوم).
  - `now` أقدم من `lastActiveDay` → بلا تغيير، bonus 0.
  - `bestStreak` = max دائمًا.
- [ ] **Step 2:** `pnpm vitest run tests/progression-streak.test.ts` → FAIL.
- [ ] **Step 3:** نفّذ؛ `daysBetween` عبر `Date.UTC` من مكوّنات المفتاح (تفادي التوقيت الصيفي).
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** `git commit -m "feat(progression): add daily streak with weekly freeze"`

### Task 3: التحديات والمكافآت (كتالوجات)

**Files:**
- Create: `lib/tarneeb/progression/challenges.ts`, `lib/tarneeb/progression/rewards.ts`
- Test: `tests/progression-challenges.test.ts`, `tests/progression-rewards.test.ts`

**Interfaces:**
- Produces (`challenges.ts`):
  ```ts
  export type ChallengeTier = "easy" | "medium" | "weekly";
  export type ChallengeMetric =
    | { type: "rounds" } | { type: "contractsMade" } | { type: "breaks" }
    | { type: "bidMadeAtLeast"; bid: number } | { type: "breakBidAtLeast"; bid: number }
    | { type: "roundTricksAtLeast"; tricks: number } | { type: "contractMadeWithTrump"; suit: Suit }
    | { type: "matchesWon" } | { type: "soloMatchesWonAtLeast"; level: AiLevel };
  export interface ChallengeDef { id: string; tier: ChallengeTier; title: string; target: number; metric: ChallengeMetric; xp: number }
  export interface ChallengeProgress { id: string; progress: number; completed: boolean }
  export const CHALLENGES: ChallengeDef[];
  export function getChallenge(id: string): ChallengeDef | undefined;
  export function pickDaily(dayKey: string): string[];   // [easy, easy, medium] متمايزة
  export function pickWeekly(weekKey: string): string;
  export function progressDelta(metric: ChallengeMetric, e: RoundEvent | MatchEvent): number;
  ```
  البذرة: hash نصي (FNV-1a 32bit) للمفتاح → mulberry32. «فريقك» = الفريق 0.
  `soloMatchesWonAtLeast` يتطلب `mode === "solo"` و`aiLevel` ≥ المطلوب بالترتيب `مبتدئ < متوازن < خبير`.
- Produces (`rewards.ts`):
  ```ts
  export type RewardKind = "title" | "avatarFrame" | "cardBack" | "themePack";
  export interface RewardDef { level: number; kind: RewardKind; id: string; label: string }
  export const REWARDS: RewardDef[];
  export function rewardsUnlockedBetween(fromLevel: number, toLevel: number): RewardDef[]; // (from, to]
  export function isRewardUnlocked(id: string, level: number): boolean;
  ```

**الكتالوج (نص ثابت):**

| id | tier | title | target | metric | xp |
|---|---|---|---|---|---|
| play-3 | easy | العب 3 جولات | 3 | rounds | 30 |
| play-5 | easy | العب 5 جولات | 5 | rounds | 30 |
| make-1 | easy | حقق طلبًا واحدًا | 1 | contractsMade | 30 |
| break-1 | easy | اكسر طلبًا للخصم | 1 | breaks | 30 |
| tricks-7 | easy | اجمع 7 لطوش في جولة | 1 | roundTricksAtLeast 7 | 30 |
| win-1 | easy | اربح مباراة | 1 | matchesWon | 30 |
| spades-1 | easy | حقق طلبًا والطرنيب بستوني | 1 | contractMadeWithTrump spades | 30 |
| hearts-1 | easy | حقق طلبًا والطرنيب كبة | 1 | contractMadeWithTrump hearts | 30 |
| make-3 | medium | حقق 3 طلبات | 3 | contractsMade | 50 |
| break-2 | medium | اكسر طلبين للخصم | 2 | breaks | 50 |
| bid-9 | medium | حقق طلب 9 أو أعلى | 1 | bidMadeAtLeast 9 | 50 |
| bid-10 | medium | حقق طلب 10 أو أعلى | 1 | bidMadeAtLeast 10 | 60 |
| tricks-10 | medium | اجمع 10 لطوش في جولة | 1 | roundTricksAtLeast 10 | 60 |
| break-9 | medium | اكسر طلب 9 أو أعلى | 1 | breakBidAtLeast 9 | 60 |
| win-balanced | medium | اربح مباراة فردية على متوازن أو أعلى | 1 | soloMatchesWonAtLeast متوازن | 60 |
| w-win-3 | weekly | اربح 3 مباريات فردية على متوازن أو أعلى | 3 | soloMatchesWonAtLeast متوازن | 200 |
| w-make-15 | weekly | حقق 15 طلبًا | 15 | contractsMade | 200 |
| w-break-8 | weekly | اكسر 8 طلبات للخصم | 8 | breaks | 200 |
| w-bid-11 | weekly | حقق طلب 11 أو أعلى | 1 | bidMadeAtLeast 11 | 200 |
| w-expert | weekly | اربح مباراة فردية على خبير | 1 | soloMatchesWonAtLeast خبير | 250 |

**المكافآت:** كما في جدول المواصفة §4.5 (levels 2،3،5،7،8،10،12،15×2،20،25،30×2) بمعرّفات: `title-rising`, `frame-bronze`, `back-arabesque`, `title-table-owner`, `frame-silver`, `theme-desert`, `back-second`, `frame-gold`, `title-master`, `theme-second`, `back-third`, `frame-diamond`, `title-sheikh`.

- [ ] **Step 1: Write the failing tests**
  - `pickDaily("2026-12-22")` يساوي نفسه في استدعاءين، طوله 3، الأولان `easy` والثالث `medium`، بلا تكرار.
  - 60 يومًا متتالية: كل نتيجة صالحة، ويظهر ≥ 6 معرّفات easy مختلفة (توزيع غير متحيّز تمامًا).
  - `pickWeekly` حتمي ومن tier `weekly`.
  - `progressDelta`: `contractsMade` على جولة طلب فريقك محقق → 1، وعلى طلب الخصم → 0؛ `breakBidAtLeast 9` على كسر طلب 9 → 1؛ `soloMatchesWonAtLeast متوازن` على فوز `room` → 0، وعلى فوز solo `خبير` → 1، وعلى `مبتدئ` → 0؛ مقاييس الجولة على `MatchEvent` → 0.
  - كل معرّفات `CHALLENGES` فريدة؛ كل `xp > 0`.
  - `rewardsUnlockedBetween(9, 10)` → `[theme-desert]`؛ `(14, 15)` طوله 2؛ `isRewardUnlocked("frame-gold", 14)` → false.
- [ ] **Step 2:** `pnpm vitest run tests/progression-challenges.test.ts tests/progression-rewards.test.ts` → FAIL.
- [ ] **Step 3:** نفّذ الملفين.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** `git commit -m "feat(progression): add challenge and reward catalogs"`

### Task 4: حالة التقدّم وتطبيق الأحداث والترحيل

**Files:**
- Create: `lib/tarneeb/progression/state.ts`
- Test: `tests/progression-state.test.ts`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces:
  ```ts
  export interface PersonalBests { bestBidMade: number; bestRoundWinStreak: number; currentRoundWinStreak: number; mostXpInDay: number }
  export interface ProgressionState extends StreakState {
    schemaVersion: 1; totalXp: number; seededAt: number | null;
    day: { key: string; challenges: ChallengeProgress[]; xp: number } | null;
    week: { key: string; challenge: ChallengeProgress } | null;
    countedRoundKeys: string[];  // آخر 50
    countedMatchIds: string[];   // آخر 20
    bests: PersonalBests;
  }
  export type GainKind = "round" | "match" | "challenge" | "streak";
  export interface Gain { kind: GainKind; xp: number; label: string }
  export interface ProgressionResult { state: ProgressionState; gains: Gain[]; leveledUpTo: number | null; completedChallengeIds: string[]; unlockedRewards: RewardDef[] }
  export function createInitialProgression(): ProgressionState;
  export function ensureDay(s: ProgressionState, now: Date): ProgressionState;
  export function applyRound(s: ProgressionState, e: RoundEvent): ProgressionResult;
  export function applyMatch(s: ProgressionState, e: MatchEvent): ProgressionResult;
  export function seedFromLegacy(s: ProgressionState, roundCount: number, unlockedBadgeCount: number, now: number): ProgressionState;
  ```
  ترتيب `applyRound`: تجاهل إن كان `key` محسوبًا (نتيجة بلا gains) → `ensureDay(new Date(e.at))` → `applyActiveDay` (gain `streak` إن bonus > 0، label «سلسلة N يوم») → `roundXp` (label «جولة») → تحديات اليوم والأسبوع غير المكتملة (`progress = min(target, progress + delta)`؛ عند الاكتمال gain `challenge` بعنوانه) → bests (جولة رابحة = طلب فريقك محقق أو طلب الخصم مكسور) → `day.xp += المجموع`، `mostXpInDay = max` → `leveledUpTo`/`unlockedRewards` بمقارنة `levelFromXp` قبل/بعد. `applyMatch` مماثل بلا سلسلة ولا bests للجولة، مع تجاهل `matchId` المكرر. `ensureDay` يستبدل `day`/`week` عند تغيّر المفتاح ولا يرجع لمفتاح أقدم.

- [ ] **Step 1: Write the failing tests**
  - جولة أولى في يوم جديد، مبتدئ، طلب الخصم 8 لم يُكسر → gains: streak 20 + round 10 + أي تحدي `play-*`/... غير مكتمل؛ `totalXp` = مجموع gains.
  - نفس `RoundEvent.key` مرتين → الثانية `gains: []` و`totalXp` ثابت.
  - تحدي `break-2` يكتمل في الكسر الثاني فقط ويُعطي 50 مرة واحدة؛ كسر ثالث لا يعطي شيئًا.
  - حدث بتاريخ اليوم التالي → `day.key` يتغيّر والتحديات الجديدة `pickDaily(newKey)` بتقدّم 0؛ حدث بتاريخ أقدم من `day.key` → `day` لا يرجع.
  - `applyMatch` بنفس `matchId` مرتين → الثانية بلا gains.
  - `applyRound` ثم `applyMatch` بالتتابع على نفس الحالة → `totalXp` = مجموع الاثنين.
  - العبور من 95 إلى 125 XP → `leveledUpTo: 2` و`unlockedRewards` تحوي `title-rising`.
  - `seedFromLegacy(s, 100, 8, t)` → `totalXp = 1400`؛ `(100, 30)` → 2000 (الحد)؛ استدعاء ثانٍ مع `seededAt` موجود → لا تغيير.
- [ ] **Step 2:** `pnpm vitest run tests/progression-state.test.ts` → FAIL.
- [ ] **Step 3:** نفّذ.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** `git commit -m "feat(progression): add progression state and event application"`

### Task 5: التخزين المحلي والتطبيع والمسح

**Files:**
- Create: `lib/tarneeb/progression/storage.ts`
- Modify: `lib/tarneeb/storage.ts:7-25` (تصدير `PROGRESSION_KEY = "tarneeb.progression.v1"` وإضافته إلى `LOCAL_GAME_DATA_KEYS`)
- Test: `tests/progression-storage.test.ts` (mock AsyncStorage بنمط `tests/theme-migration.test.ts`)

**Interfaces:**
- Produces: `normalizeProgression(raw: unknown): ProgressionState | null`, `loadProgression(): Promise<ProgressionState | null>`, `saveProgression(s: ProgressionState): Promise<void>`.
  التطبيع: غير كائن أو `schemaVersion !== 1` → `null`؛ الأرقام غير المنتهية/السالبة → 0؛ معرّفات تحديات مجهولة → يُسقط `day`/`week` (يُعاد اشتقاقهما)؛ المصفوفات تُقص لحدودها.

- [ ] **Step 1: Write the failing tests**
  - حفظ ثم تحميل → مساوٍ.
  - نص غير JSON → `null` دون رمي؛ `{ schemaVersion: 1, totalXp: -5 }` → `totalXp: 0` وباقي الحقول افتراضية.
  - `day.challenges` بمعرّف مجهول → `day: null`.
  - `LOCAL_GAME_DATA_KEYS` يحتوي `"tarneeb.progression.v1"`.
- [ ] **Step 2:** → FAIL. **Step 3:** نفّذ. **Step 4:** `pnpm vitest run tests/progression-storage.test.ts tests/data-reset.test.ts` → PASS.
- [ ] **Step 5:** `git commit -m "feat(progression): persist progression locally"`

### Task 6: الـ Provider وربط أحداث اللعبة

**Files:**
- Create: `lib/tarneeb/progression/events.ts`, `lib/tarneeb/progression/progression-context.tsx`
- Modify: `app/_layout.tsx:96-106` (يغلّف `ProgressionProvider` `GameProvider` من الخارج)، `lib/tarneeb/game-context.tsx:200-262` (استدعاء الأحداث)، `lib/tarneeb/game-context.tsx:~536` (بعد `clearAllGameData` → `progression.reset()`)
- Test: `tests/progression-events.test.ts`

**Interfaces:**
- Produces (`events.ts`, خالص):
  ```ts
  export function roundEventFromState(state: MatchState, opts: { key: string; aiLevel: AiLevel; at: number }): RoundEvent | null;
  export function matchEventFromState(state: MatchState, opts: { aiLevel: AiLevel; at: number }): MatchEvent | null; // فقط عند status === "completed"
  ```
  `mode = "room"` إذا `matchMode === "localRoom"` وفيه لاعب `isHuman` بمقعد ≠ 0، وإلا `"solo"` (و`aiLevel` = إعداد اللاعب؛ في `room` = `null`). `won = scores[0] > scores[1]`. يُرجع `null` إن نقص `roundSummary`/`trumpSuit`/`highestBidder`.
- Produces (`progression-context.tsx`):
  ```ts
  export interface Celebration { leveledUpTo: number | null; completedChallengeIds: string[]; unlockedRewards: RewardDef[]; gains: Gain[] }
  export function ProgressionProvider({ children }: { children: React.ReactNode }): JSX.Element;
  export function useProgression(): {
    hydrated: boolean; state: ProgressionState; level: LevelInfo;
    daily: Array<ChallengeProgress & { def: ChallengeDef }>; weekly: (ChallengeProgress & { def: ChallengeDef }) | null;
    recordRound(e: RoundEvent): void; recordMatch(e: MatchEvent): void;
    celebration: Celebration | null; dismissCelebration(): void; reset(): Promise<void>;
  };
  ```
  الترطيب: `loadProgression()`؛ إن كان `null` → `seedFromLegacy(createInitialProgression(), records.length, evaluateAchievements(records, partners.length > 0).filter(b => b.unlocked).length, Date.now())` من `loadStoredStats()` و`loadCustomPartners()`، ثم `ensureDay`. الأحداث قبل الترطيب تُخزّن وتُطبّق بعده. كل تطبيق يمر بطابور Promise واحد (تتابع) ثم `saveProgression`. `celebration` يُضبط فقط إن وُجد `leveledUpTo` أو تحدٍ مكتمل.
- Wiring في `game-context.tsx`: داخل تأثير `roundResult` بعد حساب `recordKey`: في مسار الغرفة قبل `return`، وفي المسار الفردي بعد `recordedRoundKey.current = recordKey` → `progression.recordRound(roundEventFromState(...))` (إن لم يكن null). وإن `state.status === "completed"` → `progression.recordMatch(matchEventFromState(...))`. التكرار محميّ داخل الحالة (`countedRoundKeys`/`countedMatchIds`)، فلا يلزم مرجع إضافي. لا تُحسب الجولة في مسار `readyToRecordStats` الأول (استئناف).
- قبل التنفيذ: تأكد من `lib/tarneeb/local-room-context.tsx:122,202,225` أن حالة المضيف المعروضة تضع اللاعب المحلي في المقعد 0؛ إن لم تكن كذلك أضف `viewerTeam` إلى `opts` وحوّل الفرق.

- [ ] **Step 1: Write the failing tests** (`progression-events.test.ts`)
  - حالة solo مكتملة الجولة → `RoundEvent` بـ `mode: "solo"` و`aiLevel` الممرر و`bidderTeam` من `roundSummary`.
  - `localRoom` مع لاعب بشري بمقعد 2 → `mode: "room"`, `aiLevel: null`؛ `localRoom` بلا بشري آخر → `"solo"`.
  - حالة عميل عبر `stateForViewer(source, 1)` حيث فريق المقعد 1 حقق الطلب → `bidderTeam: 0` و`madeContract: true`.
  - `matchEventFromState` على `status: "roundResult"` → `null`؛ على `"completed"` و`scores {0: 31, 1: 20}` → `won: true`.
  - نقص `trumpSuit` → `null`.
- [ ] **Step 2:** → FAIL. **Step 3:** نفّذ `events.ts` ثم الـ Provider ثم الربط.
- [ ] **Step 4:** `pnpm vitest run tests/progression-events.test.ts && pnpm check` → PASS ونظيف.
- [ ] **Step 5:** `git commit -m "feat(progression): wire round and match events into provider"`

### Task 7: بطاقة التقدّم في الرئيسية + ورقة التحديات + احتفال الارتقاء

**Files:**
- Create: `components/tarneeb/progression-card.tsx`, `components/tarneeb/challenges-sheet.tsx`, `components/tarneeb/level-up-modal.tsx`
- Modify: `app/(tabs)/index.tsx` (البطاقة في منطقة الشعار/الميزات دون كسر توزيع `space-between` الثلاثي)، `app/_layout.tsx` أو مكان شاشة اللعب لعرض `LevelUpModal` بعد ملخص الجولة (`phase === "roundResult"`)
- Test: `tests/progression-ui.test.ts` (عقود مصدرية بنمط `tests/home-polish.test.ts`)

**Interfaces:**
- Consumes: `useProgression()` من Task 6.
- Produces: `ProgressionCard({ onOpenChallenges }: { onOpenChallenges(): void })`, `ChallengesSheet({ visible, onClose })`, `LevelUpModal()` (يقرأ `celebration` ويستدعي `dismissCelebration`، مع `haptics-policy` الحالي).

**النصوص الثابتة:** «المستوى {n}»، «{x} / {y} XP»، «🔥 {n} يوم»، «تحديات اليوم»، «تحدي الأسبوع»، «مكتمل ✓»، «ارتقيت إلى المستوى {n}!»، «فتحت: {label}»، «أكملت تحدي: {title}».

- [ ] **Step 1: Write the failing tests**
  - `progression-card.tsx` و`challenges-sheet.tsx` و`level-up-modal.tsx` تحتوي `arabicRow()` ولا تحتوي `flexDirection: "row"` حرفيًا.
  - `index.tsx` يستورد `ProgressionCard` وما زال يحتوي `justifyContent: "space-between"` و`homeFooter` (لا كسر لاختبار التلميع).
  - البطاقة تعرض النصوص «المستوى» و«يوم» و«تحديات اليوم»؛ كل `Pressable` له `accessibilityLabel`.
  - البطاقة لا تتجاوز ارتفاعًا ثابتًا معرّفًا (`PROGRESSION_CARD_HEIGHT ≤ 96`) لتبقى الرئيسية بلا تمرير على 360×800.
- [ ] **Step 2:** → FAIL. **Step 3:** نفّذ المكوّنات (StyleSheet + `APP_COLORS`/`APP_FONTS` من `theme-tokens`).
- [ ] **Step 4:** `pnpm vitest run tests/progression-ui.test.ts tests/home-polish.test.ts tests/rtl-direction-contract.test.ts` → PASS.
- [ ] **Step 5:** فحص بصري على معاينة الويب (`pnpm dev`) بعرض 360×800 و412×915: لا تمرير في الرئيسية ولا قص للنص.
- [ ] **Step 6:** `git commit -m "feat(progression): add home progression card, challenges sheet and level-up modal"`

### Task 8: قسم التقدّم في الإحصائيات

**Files:**
- Create: `components/tarneeb/progression-section.tsx`
- Modify: `app/(tabs)/stats.tsx` (القسم داخل `ListHeaderComponent` قبل `metricGrid`؛ والعنوان الفرعي يصبح «تقدّمك وملخص جولاتك على هذا الجهاز.»)
- Test: `tests/progression-ui.test.ts` (توسيع)

**Interfaces:**
- Consumes: `useProgression()`, `REWARDS`, `isRewardUnlocked`, `levelFromXp`.
- Produces: `ProgressionSection()`.

يعرض: المستوى + XP الكلي + شريط؛ تحديات اليوم والأسبوع بأشرطة تقدّم؛ «أفضل أرقامي»: أفضل سلسلة أيام، أعلى طلب محقق، أطول سلسلة جولات رابحة، أكثر XP بيوم؛ المكافآت: المفتوح بعلامة ✓ والمقفل بـ 🔒 و«يُفتح بالمستوى {n}».

- [ ] **Step 1: Write the failing tests**: المصدر يحتوي «أفضل أرقامي» و«يُفتح بالمستوى» و`arabicRow()`؛ `stats.tsx` يستورد `ProgressionSection`.
- [ ] **Step 2:** → FAIL. **Step 3:** نفّذ.
- [ ] **Step 4:** `pnpm check && pnpm lint && pnpm test` → كلها نظيفة/خضراء.
- [ ] **Step 5:** `git commit -m "feat(progression): add progression section to stats"`
- [ ] **Step 6:** ادفع `feat/progression-local` وافتح PR إلى `main` بعنوان `feat: local progression system (XP, levels, challenges, streaks)`؛ انتظر نجاح CI.
