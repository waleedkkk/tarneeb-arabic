# Spec: طبقة التغذية الراجعة الصوتية واللمسية (Audio + Haptics Feedback)

تاريخ: 2026-09-26 · المشروع: tarneeb-arabic · النوع: معماري (جلسة عصف → تصميم)

## 1. السياق والهدف

بعد إكمال نظام حزم الثيم، يريد المستخدم محور «حركات وأصوات»: **كل لحظة لعب مهمة يجب أن يكون لها إحساس فوري** — بأسلوب **نظيف وسينمائي** (أصوات قصيرة دقيقة، بلا ازدحام صوتي).

الوضع الحالي: 5 ملفات صوتية (`card-shuffle`, `card-play`, `card-place`, `trick-win`, `timer-alert`) يُشغّلها `useGameSounds` مباشرة من `game-context`; الاهتزاز عبر `lib/haptics.ts` بأنماط light/success/error فقط ولا يُستدعى من أحداث اللعب.

الفجوة: لا تغذية راجعة للطلب، اختيار الطرنيب، جمع الطّرق بالمعنى (فوز/خسارة ضجيج)، نهاية الجولة/المباراة، الأزرار، الرمي غير القانوني، والدور.

## 2. داخل النطاق

1. خريطة أحداث تصريحية واحدة `lib/tarneeb/game-feedback.ts`.
2. مشغّل مركزي `lib/tarneeb/use-game-feedback.ts` — يحل منطقيًا محل `use-game-sounds.ts` (الملف القديم يُغلّف الجديد مؤقتًا ثم يُحذف ضمن الخطة).
3. توليد 10 أصوات جديدة بالذكاء الاصطناعي (polli_gen_music) + قصّها بـ ffmpeg إلى 0.3–0.8 ث + توحيد شدتها الصوتية، وتوثيقها في `ASSET_ATTRIBUTION.md`.
4. ربط الأحداث من `game-context.tsx` وشاشات اللعب (index/الأزرار الرئيسية) + الرمي غير القانوني في `card-fan`.
5. احترام الإعدادات الحالية (`soundEnabled`، `soundProfile`، `hapticsEnabled`).
6. الاختبارات التعاقدية + توسيع `tests/game-sounds-assets.test.ts`.

## 3. خارج النطاق

- حركات بصرية جديدة (الحركات القائمة لا تُعدل في هذا المشروع).
- موسيقى خلفية داخل المباراة.
- chat صوتي أو TTS أو تعليق AI — ليس الآن.
- ربط الصوت بالثيمات (variant صوتي لكل pack) — مرحلة لاحقة.

## 4. البنية

### 4.1 خريطة الأحداث

`lib/tarneeb/game-feedback.ts`:

```ts
export type FeedbackEventId =
  | "cardPlayed" | "cardDealt" | "trickWon" | "trickLost"
  | "bidPlaced" | "trumpSelected" | "roundWon" | "roundLost"
  | "matchWon" | "matchLost" | "timerWarning" | "illegalMove"
  | "buttonPress" | "opponentPlayed";

export interface FeedbackEventDef {
  sound: string;              // اسم ملف mp3 داخل assets/sounds (بدون مسار)
  haptic?: "light" | "success" | "error" | "heavy";
  volume: number;             // 0–1 تسبق مضاعف soundProfile
  cooldownMs: number;         // منع التكرار الصوتي العنيف
}

export const FEEDBACK_EVENTS: Record<FeedbackEventId, FeedbackEventDef>;
```

الجدول المعتمد مبدئيًا (الاسم/الوصف):

| id | haptic | volume | cooldownMs | ملاحظه |
|---|---|---|---|---|
| id | haptic | volume | cooldownMs | ملاحظة |
|---|---|---|---|---|
| cardPlayed | light | 0.8 | 90 | نقرة بطاقة دقيقة (رميك الخاص) |
| opponentPlayed | — | 0.45 | 90 | أخفت لتفادي الازدحام |
| cardDealt | — | 0.5 | 300 | مروحة صفحات خفيفة (الخلط الحالي) |
| trickWon | success | 0.85 | 400 | جمع طُرقة لصالحك |
| trickLost | heavy | 0.6 | 400 | جمع طُرقة سلبية جانبية قصيرة |
| bidPlaced | light | 0.55 | 250 | رقاقة chip زجاجية |
| trumpSelected | light | 0.7 | 300 | نغمة اختيار مميزة |
| roundWon | success | 0.9 | 1000 | نهاية جولة (~1-2 ث) |
| roundLost | error | 0.55 | 1000 | نهاية جولة خاسرة (منخفض، ~1 ث) |
| matchWon | success | 1 | 3000 | نشاط نصر طويل (~3-4 ث) |
| matchLost | error | 0.65 | 3000 | خسارة مباراة هادئة (~2 ث) |
| timerWarning | — | 0.9 | 4000 | يبقى timer-alert الحالي |
| illegalMove | error | 0.4 | 150 | رتقاء رفض سريعة |
| buttonPress | light | 0.35 | 80 | نقرة UI عامة |

### 4.2 المشغل الموحد

`lib/tarneeb/use-game-feedback.ts`:

- `export function useGameFeedback(settings: GameSettings): (event: FeedbackEventId) => void`.
- يحمّل كل الأصوات أول مرة (`useAudioPlayer` لكل مصدر — عدد محدود).
- الفحص: إذا `!settings.soundEnabled` → صامت؛ الاهتزاز فقط إذا `settings.hapticsEnabled` و`Platform.OS !== "web"`.
- الحجم النهائي: `event.volume * SOUND_VOLUME[soundProfile]`.
- `cooldownMs` لكل حدث يُعانى من آخر تشغيل (آخر تشغيل وقت فقط).
- أي فشل في تهيئة الصوت (AudioContext مرفوض ويب) يُبتلع ولا يمنع اللعب.
- **حذف/استغناء:** `use-game-sounds.ts` يبقى بنفس الأسماء العامة كواجهة رقيقة فوق المشغل الجديد تامتوافق `game-context`، ثم يحذف في مهمة لاحقة بعد نقل الاستدعاءات كاملة (يبسط المراجعة).

### 4.3 ربط الأحداث

| مكان الاستدعاء | الحدث |
|---|---|
| `game-context` (رامي/خلط/لعب/مؤقت — الأسطر القائمة) | cardPlayed/cardDealt/trickWon/timerWarning |
| `game-context` (انتقالات الطور) | roundWon/roundLost/matchWon/matchLost عند دور النتائج |
| `Bidding` شاشة (submitBid button) | bidPlaced |
| `TrumpSelection` (اختيار الطرنيب) | trumpSelected |
| `card-fan.tsx` (رمي غير قانوني) — مرور دالة feedback prop | illegalMove |
| trick result للخصم | trickLost/opponentPlayed |
| بداية المباراة/الخلط (الموجود) | cardDealt (تستعمل card-shuffle الحالية) |
| زراءات رئيسة (بدء لعبة، local join) | buttonPress |

## 5. خط إنتاج الأصوات (AI)

1. محفز polli_gen_music لكل حدث (مثل: «single crisp card snap, isolated, no music, quiet tail») بـ duration 3-5s.
2. ffmpeg: قص الجزء الحاد (`-ss`-T) إلى 300–800ms، loudnorm خفيفة، مستويات -16 LUFS تقريبية، MP3 128kbps.
3. مراجعة سمعية/مرئية قبل الضم (peak/pie-fast-decay); الأصوات الضعيفة تُعاد توليدها بمحفز مختلف (حد أقصى محاولتان).
4. الأسماء: `assets/sounds/<event>.mp3`، و`ASSET_ATTRIBUTION.md` يُحدث بسطر: «AI-generated via Pollinations (عينة)».
5. `ffmpeg` يُثبَّت عبر `apk add ffmpeg` إن لزم.

### تحجم الملفات

- الحرجة (cardPlayed, opponentPlayed, buttonPress, illegalMove, bidPlaced, trumpSelected): ≤ 40KB.
- الوسط (trickWon/trickLost/roundWon/roundLost): ≤ 60KB.
- الستinغرات (matchWon/matchLost): ≤ 200KB.

## 6. الاختبارات (vitest)

تُحدثّه/تُضاف ضمن `tests/game-sounds-assets.test.ts` (نمطها الحالي: فحص ملفات ومصدر):

1. كل `sound` في FEEDBACK_EVENTS يشير لملف كلها في `assets/sounds/` وأحجامه حدود §5.
2. كل حدث له `haptic` صالحة و`volume ∈ (0,1]` و`cooldownMs ≥ 80`.
3. خريطة الأحداث غنية: عدد الأحداث ≥ 12 （تغطي كل لحظة المتفق عليها).
4. نص شاشات Index/الطاولة يشاور `useGameFeedback` (نمط مصدري معروف بالمشروع بدل استيراد مكونات RN).
5. الإعدادات تحتوي settings التي تمرر—soundEnabled/hapticsEnabled—إلى الـ hook (فحص مصدري).

## 7. المخاطر

- **جودة AI للنقرات الفائقة القصر:** قد تولّد است sustainات؛ الحماية: مرحلة قص، ثم إعادة توليد； عند استمرار الضعف: during تجربة أفلي برية أodge سلوك awkward — توثق كقرار في ledger مع استعراض للمستخدم.
- **تسرب الأصوات في APK:** يفحص بـeas build لاحقًا (لا يُبنى الآن، الويب فقط في هذه المرحلة).
- **التداخل الصوتي في حركات متتالية** (رمي سريع للـ4 لاعبين): cooldownMs + انخفاض opponentPlayed.

## 8. معايير النجاح

1. 12+ حدثًا مسجلًا بالخريطة، وكل صوت مستدعى موجود على القرص وحجمه ضمن الحدود.
2. تفعيل أحد الإعدادين (`soundEnabled=false` أو `hapticsEnabled=false`) يمنع قناته دون مساس بالأخرى.
3. `tsc` نظيف، lint نظيف، كل الاختبارات خضراء (بما فيها الجديدة).
4. التحقق السمعي البشري أثناء اللعب: الأصوات لحظية ولا تزدحم.

## 9. اعتماديات المستخدم

- الواجهة عربية بالكامل؛ جودة الأصوات الجديدة لا تقل عن الملفات الحالية المقبولة.
- لا يُبنى APK في هذه المرحلة (نشر ويب فقط).
- الأصول تولَّد بالذكاء الاصطناعي؛ الإسناد يُوثَّق في ASSET_ATTRIBUTION.md.
