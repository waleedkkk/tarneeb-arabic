# دليل ربط أصوات وتأثيرات حسم العقد

يوضح هذا الدليل طريقة ربط **صوت Glass** والتأثير البصري ببطاقة اللمّة التي تحسم العقد فقط.

## الملفات الأساسية

| المسؤولية | الملف |
|---|---|
| تحديد انتقال العقد إلى حالة الحسم | `lib/tarneeb/contract-milestone.ts` |
| تشغيل أصوات اللعبة | `lib/tarneeb/use-game-sounds.ts` |
| إطلاق الصوت مرة واحدة عند اكتمال اللمّة | `lib/tarneeb/game-context.tsx` |
| وميض واهتزاز بطاقة الفائز | `components/tarneeb/table.tsx` |
| ملفات الصوت | `assets/sounds/contract-success-glass.mp3` و`assets/sounds/contract-failure-glass.mp3` |

## 1. تحديد اللمّة الحاسمة

لا تربط التأثير بتغير كل ورقة. استخدم الدالة:

```ts
import { isContractDecisiveTrick } from "@/lib/tarneeb/contract-milestone";

const decisive = isContractDecisiveTrick({
  bidderTeam,
  bid: state.bidding.highestBid,
  tricksWon: state.tricksWon,
  trick: state.lastTrick,
});
```

تُرجع الدالة `true` فقط عندما تنتقل الحالة من **العقد غير المحسوم** إلى **العقد المحسوم**:

- فريق صاحب الطلب يصل إلى قيمة الطلب.
- أو الفريق المدافع يصل إلى حد كسر الطلب.

## 2. تشغيل الصوت

يعرّف `useGameSounds` مصدرَي الصوت ويوفر واجهتين:

```ts
const sounds = useGameSounds(settings.soundEnabled, settings.soundProfile);

sounds.playContractSuccess();
sounds.playContractFailure();
```

- `playContractSuccess`: عند نجاح فريق المستخدم أو كسر عقد الخصم.
- `playContractFailure`: عند كسر عقد المستخدم أو تأمين الخصم لعقده.

يتم احترام `soundEnabled` و`soundProfile` تلقائيًا من خلال دالة التشغيل المشتركة.

## 3. ربط الصوت بالحدث مرة واحدة

شغّل الصوت داخل تأثير يراقب اكتمال اللمّة، مع مفتاح يمنع التكرار:

```ts
const previousTrick = useRef<string | null>(null);

useEffect(() => {
  const trick = state.lastTrick;
  const signature = trick
    ? `${trick.winnerId}-${trick.plays.map((play) => play.card.id).join("-")}`
    : null;

  if (state.phase === "trickResult" && signature && signature !== previousTrick.current) {
    const decisive = isContractDecisiveTrick({
      bidderTeam,
      bid: state.bidding.highestBid,
      tricksWon: state.tricksWon,
      trick,
    });

    if (decisive) {
      const milestone = getContractMilestone({
        bidderTeam,
        bid: state.bidding.highestBid,
        tricksWon: state.tricksWon,
      });

      if (milestone?.isGood) sounds.playContractSuccess();
      else if (milestone) sounds.playContractFailure();
    }
  }

  previousTrick.current = signature;
}, [state, sounds]);
```

عمليًا، يفضل استخدام dependencies دقيقة بدل `[state, sounds]` كما هو مطبق في `game-context.tsx`، حتى لا يعاد تشغيل التأثير بسبب تحديثات غير مرتبطة.

## 4. ربط التأثير البصري بالبطاقة الفائزة

مرر علمًا إلى بطاقة اللمّة الفائزة فقط:

```tsx
<TrickCard
  card={card}
  seat={seat}
  collectingWinner={winnerId}
  contractDecisive={decisive && winnerId === seat}
/>
```

عند `contractDecisive = true` تنفذ البطاقة:

- وميضًا ذهبيًا خفيفًا.
- اهتزازًا أفقيًا قصيرًا.
- تكبيرًا بسيطًا أثناء الوميض.

لا يُستخدم هذا العلم أثناء لعب الأوراق العادية.

## 5. Haptic Feedback اختياري

تم ربط الاهتزاز اللمسي فعليًا في نفس حدث الحسم داخل `game-context.tsx`، مع إبقاء الصوت والتأثير البصري مستقلين:

```ts
if (decisive && settings.hapticsEnabled) {
  haptic[milestone?.isGood ? "success" : "error"]();
}
```

القواعد المطبقة:

- نجاح: نبضة نجاح خفيفة.
- فشل: نبضة تحذير أو خطأ متوسطة.
- لا تعتمد على Haptic وحده لتمييز الحالة؛ يجب أن يبقى الوميض والصوت واضحين.
- يبقى التأثير البصري والصوتي فعالين حتى عند تعطيل `contractHapticsEnabled`.
- يمنع `lib/haptics.ts` التشغيل تلقائيًا على الويب عبر فحص `Platform.OS`.

يظهر الخيار في إعدادات اللعبة باسم **«اهتزاز بطاقة حسم العقد»**، وهو مستقل عن **«الاهتزاز للمسات المهمة»** (`hapticsEnabled`). كما يمكن ضبط قوته من خلال `contractHapticsStrength`:

| القيمة | نمط Expo Haptics |
|---|---|
| `هادئة` | `ImpactFeedbackStyle.Light` |
| `متوازنة` | `ImpactFeedbackStyle.Medium` |
| `بارزة` | `ImpactFeedbackStyle.Heavy` |

يتم تمرير المستوى إلى:

```ts
if (settings.contractHapticsEnabled) {
  haptic.contract(settings.contractHapticsStrength);
}
```

تُخفّض `lib/haptics.ts` القوة تلقائيًا عبر `expo-battery` لتقليل استهلاك الطاقة:

- أقل من 15% أو وضع توفير الطاقة: `هادئة`.
- بين 15% و30%: خفض مستوى واحد.
- فوق 30%: استخدام اختيار اللاعب.
- تُخزّن قراءة البطارية لمدة 30 ثانية لتجنب الاستعلام المتكرر.
- عند تعذر قراءة البطارية، يبقى اختيار اللاعب هو المستخدم.

## 6. إضافة صوت جديد

1. ضع الملف داخل `assets/sounds/`.
2. استخدم اسمًا يوضح الحدث، مثل:

```text
contract-success-organic.mp3
contract-failure-organic.mp3
```

3. أضف مصدرَي الصوت في `use-game-sounds.ts`.
4. أنشئ player لكل مصدر باستخدام `useAudioPlayer`.
5. أضف callback في القيمة المعادة من hook.
6. أضف اختبارًا يتأكد من وجود الملف وربطه الصحيح.

## قائمة تحقق سريعة

- [ ] التأثير يعمل بعد اكتمال اللمّة، لا بعد كل ورقة.
- [ ] بطاقة الفائز وحدها تحمل تأثير الحسم.
- [ ] الصوت لا يتكرر عند إعادة التصيير أو تحديث الشبكة.
- [ ] `soundEnabled` يعطل الصوت فقط.
- [ ] `hapticsEnabled` يعطل الاهتزاز اللمسي فقط.
- [ ] الصوت والتأثير البصري لا يمنعان استمرار اللعب.
- [ ] TypeScript والاختبارات وتصدير الويب ناجحة.
