# Audio Feedback Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans; plan task-by-task. Steps use `- [ ]` syntax.

**Goal:** طبقة أحداث مركزية للصوت واللمس (14 حدثًا) تمنح كل لحظة لعب مهمة إحساسًا فوريًا بأسلوب نظيف وسينمائي.

**Architecture:** خريطة `FEEDBACK_EVENTS` النقية في `lib/tarneeb/game-feedback.ts` هي المصدر الوحيد؛ مشغّل RN hook باسم `lib/tarneeb/use-game-feedback.ts` يغلّفها. الملف القديم `use-game-sounds.ts` يبقى غلاف توافق مؤقت. الأصوات تولَّد بـ`polli_gen_music` وتُقص بـffmpeg إلى `assets/sounds/<event>.mp3`.

**Tech Stack:** TypeScript، expo-audio، expo-haptics (Native فقط)، vitest.

**Spec:** `docs/superpowers/specs/2026-09-26-audio-feedback-design.md` — جدول §4.1 (تعريفات الأحداث) و§4.3 (ربط الاستدعاءات) و§5 (حدود الأحجام) يُتّبع حرفيًا.

## Global Constraints

- 14 حدثًا بالأسماء والترتيب من Spec §4.1: cardPlayed, opponentPlayed, cardDealt, trickWon, trickLost, bidPlaced, trumpSelected, roundWon, roundLost, matchWon, matchLost, timerWarning, illegalMove, buttonPress.
- أسماء ملفات الأصوات = اسم الحدث + `.mp3` في `assets/sounds/`؛ الاستثناءان: `timerWarning` يعيد `timer-alert.mp3` الحالي، و`cardDealt` يعيد `card-shuffle.mp3` الحالي — لا يولّدان.
- `hapticsEnabled` و`soundEnabled` تحجبان قناتيهما منفصلتين؛ لا haptics على الويب (حارس `Platform.OS` نفسه في `lib/haptics.ts`).
- أي فشل في تشغيل الصوت يُبتلع دومًا — لا كراش ولا توقف عن اللعب.
- لا تعديل في المحرك أو منطق الشبكات؛ ولا يُبنى APK الآن (نشر ويب فقط).
- أوامر الفحص على هذا الـhost بلا pnpm: `./node_modules/.bin/tsc --noEmit`، `./node_modules/.bin/vitest run <file>`، `./node_modules/.bin/expo lint`.

## Review Focus

1. تداخل الأصوات عند رمي اللاعبين الآليين متتاليًا — يغطيه `cooldownMs` وانخفاض حجم `opponentPlayed` (اختبارا Task 1).
2. فشل أو ضعف إخرج `polli_gen_music` لمؤثر قصير — إعادة توليد مرة واحدة بمحفز آخر، وإن استمر الضعف يؤجل الصوت ويسجَّل كـRuling بإعلان للمستخدم (Task 2).
3. `soundEnabled=false` مع `hapticsEnabled=true` — العزل القناتي بين القناتين (فحص مصدري Task 3 + فحص سلوك منطقي pure).
4. الرمي المتكرر السريع للمستخدم — `cooldownMs=90` لـcardPlayed (اختبار `shouldTriggerEvent` في Task 1).
5. عدد المشغلات المسبقة (`useAudioPlayer` ×14) وذاكرتها — يظل مقبولًا لأن حجم الملفات الكلي محدود بسقوف §5 (اختبار الأحجام في Task 2 يمنع النمو).

---

### Task 1: خريطة الأحداث النقية `lib/tarneeb/game-feedback.ts`

**Files:**
- Create: `lib/tarneeb/game-feedback.ts`
- Test: `tests/game-feedback.test.ts`

**Interfaces:**
- Produces: `FeedbackEventId`, `FeedbackEventDef`, `FEEDBACK_EVENTS`, ودالة `shouldTriggerEvent(id: string, now: number, lastFiredAt: ReadonlyMap<string, number>): boolean` تستخدم التعريف نفسه (true إذا `now - (lastFiredAt.get(id) ?? -Infinity) >= def.cooldownMs`).

- [ ] **Step 1: Failing test** — `tests/game-feedback.test.ts`:
  - `Object.keys(FEEDBACK_EVENTS)` تطابق الأسماء الـ14 بالضبط.
  - كل تعريف: `volume ∈ (0,1]`، `cooldownMs ≥ 80`، و`haptic ∈ {light,success,error,heavy}` أو غير موجود.
  - كل `def.sound` ينتهي بـ`.mp3` ولا يتكرر اسمان لفعّالين مختلفين بلا سبب.
  - `shouldTriggerEvent`: التشغيل الأول يمر، والتشغيل الثاني بعد 10ms يُحجب عند 90ms cooldown، وبعد 200ms يمر.
- [ ] **Step 2:** `./node_modules/.bin/vitest run tests/game-feedback.test.ts` → FAIL (الوحدة مفقودة).
- [ ] **Step 3:** نفّذ التعريفات والقيم من جدول Spec §4.1 حرفيًا + الدالة.
- [ ] **Step 4:** شغّل الاختبار → PASS.
- [ ] **Step 5:** Commit `feat: audio feedback event map`.

### Task 2: توليد الأصوات وقصّها

**Files:**
- Create: `assets/sounds/cardPlayed.mp3`, `opponentPlayed.mp3`, `bidPlaced.mp3`, `trumpSelected.mp3`, `trickWon.mp3`, `trickLost.mp3`, `roundWon.mp3`, `roundLost.mp3`, `matchWon.mp3`, `matchLost.mp3`, `illegalMove.mp3`, `buttonPress.mp3`
- Create: `scripts/trim-sfx.sh` (قص موحد: ffmpeg -ss/-t + loudnorm + MP3 128k)
- Modify: `ASSET_ATTRIBUTION.md`
- Modify: `tests/game-sounds-assets.test.ts` (توسيع)

**Interfaces:** لا يصدّر كودًا؛ يعتمد عليه Task 3 بالملفات في `assets/sounds/` بأسماء الأحداث.

- [ ] **Step 1: Failing test** — مدّ الاختبار الحالي: كل `def.sound` من `FEEDBACK_EVENTS` له ملف موجود في `assets/sounds/`، وأحجامه ضمن حدود Spec §5 (الحرجة ≤40KB، الوسط ≤60KB، الستينغرات ≤200KB، وهما الملفان المعادان الحاليان مستثنيان من كل الاختبارات حيث هما الآن مستخدمان بالفعل).
- [ ] **Step 2:** شغّل → FAIL (الملفات الـ12 غير موجودة).
- [ ] **Step 3:** `apk add ffmpeg` إن لزم؛ لكل حدث: `polli_gen_music` بمدة 3-5 ثوانٍ (الستينغرات 4-6)، ثم قصّه إلى 300-800ms (الستينغرات تُترك أطول)، وطبّق loadnorm خفيفة بصياغة مهذبة — `scripts/trim-sfx.sh <in> <out> <dur>`.
- [ ] **Step 4:** قيّم سمعيًا بالإعادة (تشغيل عبر audio تجميعة؛ أي ضعف يُعاد توليده بمحفز مختلف مرة واحدة)؛ ووثّق في `ASSET_ATTRIBUTION.md` (سطر: مولّدة بالذكاء الاصطناعي من عائلة Pollinations).
- [ ] **Step 5:** اختبار → PASS؛ Commit `feat: add AI-generated SFX for game feedback`.

### Task 3: المشغّل الموحد `use-game-feedback.ts`

**Files:**
- Create: `lib/tarneeb/use-game-feedback.ts`
- Modify: `lib/tarneeb/use-game-sounds.ts` (يتحوّل إلى façade فوق الجديد)
- Modify: `tests/game-feedback.test.ts` (توسيع — نمط فحص مصدري بالمشروع حيث لا يُصدر RN مباشرة)

**Interfaces:**
- Consumes: `FEEDBACK_EVENTS` من Task 1؛ ملفات Task 2؛ `GameSettings`.
- Produces: `useGameFeedback(settings: GameSettings): { fire(id: FeedbackEventId): void }`. نفس أسماء facade القديم في `use-game-sounds.ts` (playShuffle/playCard/playTrick/playTimerAlert) عميلة على fire.

- [ ] **Step 1: Failing test** — مدّ `tests/game-feedback.test.ts` بفحص مصدري على `lib/tarneeb/use-game-feedback.ts`: يحتوي `settings.soundEnabled` و`settings.hapticsEnabled` و`Platform.OS` حارس الويب، يستخدم `shouldTriggerEvent`، وخريطة من مشغلات لكل حدث 14.
- [ ] **Step 2:** شغّل → FAIL.
- [ ] **Step 3:** نفّذ: عبر `useAudioPlayer` mapping لكل حدث؛ `fire`: cooldown عبر `shouldTriggerEvent` + خريطة `lastFiredAt` من `useRef`؛ جهة الصوت `event.volume * SOUND_VOLUME[soundProfile]` ولا تُشغّل إلا عند `soundEnabled`؛ الـhaptic فقط عند `hapticsEnabled && Platform.OS !== "web"` وتوزع على `haptic.light/success/error` من `lib/haptics.ts` (مع إضافة heavy إن احتجت). الـfaçade القديم يبقى وردة واجهة.
- [ ] **Step 4:** شغّل → PASS؛ `tsc --noEmit` نظيف.
- [ ] **Step 5:** Commit `feat: unified game feedback player`.

### Task 4: ربط الأحداث في سير اللعبة

**Files:**
- Modify: `lib/tarneeb/game-context.tsx` — استبدال استدعاءات `sounds.*` الحالية بـ`feedback.fire(...)` للأحداث المتطابقة، وإضافة أحداث الطور الجديدة (roundWon/roundLost عند بداية roundResult للّاعب البشري/الفريق، matchWon/matchLost عند completed، trickLost/opponentPlayed عند لعب الخصوم/الآلي).
- Modify: `app/(tabs)/index.tsx` — `bidPlaced` على زر الطلب، `trumpSelected` على اختيار الطرنيب، `buttonPress` على زر البدء/الانضمام الرئيسي في Home.
- Modify: `components/tarneeb/card-fan.tsx` — `illegalMove` عند الرمي/السحب المرفوض (حدود cardIds المقتلية).
- Test: `tests/game-feedback-wiring.test.ts` (جديد)

**Interfaces:**
- Consumes: `useGameFeedback` من Task 3.
- Produces: لا نصدّر API — فقط نقاط الربط.

- [ ] **Step 1: Failing test** — `tests/game-feedback-wiring.test.ts` (نمط فحص مصدري): game-context لا يحتوي على السلاسل القديمة (`sounds.playCard(`... بل الاستدعاءات الجديدة بالأحداث الأربعة الأصلية + أحداث الطور، وindex.tsx يحتوي `bidPlaced`/`trumpSelected`/`buttonPress`، وcard-fan.tsx يحتوي `illegalMove`.
- [ ] **Step 2:** شغّل → FAIL.
- [ ] **Step 3:** نفّذ الربط بدقة (توجه دون ملامسة منطق اللعب).
- [ ] **Step 4:** شغّل → PASS؛ `tsc` نظيف.
- [ ] **Step 5:** Commit `feat: wire feedback events across game flow`.

### Task 5: الفحص الكامل + التأكيد والنشر

**Files:** لا كود؛ توثيق فقط في الخطوة 4.

- [ ] **Step 1:** `./node_modules/.bin/tsc --noEmit` و`./node_modules/.bin/expo lint` و`./node_modules/.bin/vitest run` كاملة خضراء.
- [ ] **Step 2:** تجربة يدوية سمعية على الموقع الحي بعد التصدير/النسخ: `CI=1 ./node_modules/.bin/expo export --platform web --output-dir web-dist && node scripts/generate-precache-manifest.mjs web-dist` ثم `rm -rf dist && cp -r web-dist dist` وتحقق من الحزمة على HTTPS.
- [ ] **Step 3:** تقييم سمعي يدوي أخير: أي صوت دون المستوى يوثَّق في دفتر العمل كـRuling مع القرار المتبنّى.
- [ ] **Step 4:** حدّث `CHANGELOG.md` بفقرة طبقة الأصوات الجديدة.
- [ ] **Step 5:** Commit `chore: deploy web audio feedback` ثم push (workflow اليدوي لا ينطلق).
