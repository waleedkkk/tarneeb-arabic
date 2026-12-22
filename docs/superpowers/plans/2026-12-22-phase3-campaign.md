# خطة المرحلة 3 — طور الحملة «رحلة المجلس» (10 مراحل)

> **الهدف:** إضافة طور حملة فردي متدرج من 10 مراحل (الشخصيات السبع الفريدة + 3 طاولات زعماء نهائية) مع هدف نقاط متدرج (31 ثم 41)، وتقييم 3 نجوم، ومكافآت XP فورية مرتبطة بنظام التقدّم، ولقب حصري «بطل المجلس» عند الختم — دون أي تعديل على `engine.ts` أو `table.tsx` أو مخطط قاعدة البيانات.

## البنية المعمارية

1. **تعريفات الحملة والمنطق الخالص (`lib/tarneeb/campaign/`):**
   - `stages.ts`: تعريف 10 مراحل متدرجة (`stage-1`..`stage-10`) من `مبتدئ` (31) ← `متوازن` (31) ← `خبير` (31 ثم 41 للزعماء 8–10)، مع نصيحة تكتيكية لكل شخصية وXP عند أول فوز ومكافأة نجوم جديدة.
   - `state.ts`: حالة الحملة `CampaignState`، دالة حساب النجوم `computeCampaignStars(score0, score1, targetScore)` (1 نجمة للفوز، 2 نجمتان لفارق ≥10، 3 نجوم لفارق ≥18 أو خصم ≤ نصف الهدف)، التحقق من الفتح التسلسلي `isStageUnlocked`، وتطبيق نتيجة المباراة بحماية تكرار `countedMatchIds` (`applyCampaignMatchResult`).
   - `storage.ts`: حفظ/تحميل آمن من `AsyncStorage` تحت المفتاح `@tarneeb/campaign:v1`.
   - `campaign-context.tsx`: `CampaignProvider` و`useCampaign` لحمل الحالة، تسجيل نتائج المراحل، منح XP عبر `useProgression().grantBonusXp`، وإعادة الضبط.
2. **الربط مع التقدّم والألقاب والمباراة:**
   - `lib/tarneeb/progression/state.ts` + `controller.ts` + `progression-context.tsx`: إضافة `applyBonusXp` و`grantBonusXp(xp, label, at)` التي تضيف XP دون تغيير مخطط Zod (`schema.ts`) وتُطلق احتفالية المستوى والمزامنة السحابية تلقائيًا.
   - `lib/tarneeb/player-titles.ts`: إضافة لقب `council-champion` («بطل المجلس») ومساعد `withCampaignTitle(titles, completed)` لفتحه في شاشة الحساب دون كسر العقود القائمة.
   - `lib/tarneeb/game-context.tsx`: إضافة `activeCampaignStageId` و`lastCampaignOutcome` و`startCampaignMatch(stageId)`، وتطبيق مستوى/نمط الذكاء الخاص بالمرحلة أثناء مباراة الحملة، وتسجيل النتيجة تلقائيًا عند اكتمال المباراة.
3. **الواجهات العربية (RTL + 360×800):**
   - `components/tarneeb/campaign-sheet.tsx`: نافذة خريطة «رحلة المجلس» بعرض المراحل الـ 10 وصور الشخصيات والنجوم والمكافآت وحالة القفل والفتح.
   - `app/(tabs)/index.tsx`: زر «رحلة المجلس» بجانب «لعب محلي عبر الشبكة» في صف ثنائي مضغوط (0 زيادة في الارتفاع على 360×800) + شارة المرحلة والنجوم وزر «المرحلة التالية» في `RoundResult`.
   - `app/(tabs)/account.tsx`: ربط `withCampaignTitle` لإتاحة اختيار لقب «بطل المجلس» بعد ختم الحملة.
   - `app/_layout.tsx`: تركيب `CampaignProvider` بين `ProgressionProvider` و`GameProvider`.

## خطة الاختبارات (TDD)
- `tests/campaign-state.test.ts`: اختبار المراحل الـ 10، النجوم (0/1/2/3)، الفتح التسلسلي، عدم تكرار XP، مكافآت النجوم الجديدة، ختم المرحلة 10، واللقب الحصري «بطل المجلس».
- `tests/campaign-ui-wiring.test.ts`: اختبار عقد RTL في `CampaignSheet`، وجود زر «رحلة المجلس» في `index.tsx`، ربط `grantBonusXp` و`withCampaignTitle`، وعدم المساس بـ `engine.ts`.
