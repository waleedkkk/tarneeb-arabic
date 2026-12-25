import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** يحمي سحب/نقر البطاقة من خلط Pressable مع GestureDetector على Android. */
const cardFanPath = join(process.cwd(), "components/tarneeb/card-fan.tsx");
const src = readFileSync(cardFanPath, "utf8");

const playingCardCalls = [...src.matchAll(/<PlayingCard[^]*?\/>/g)].map((match) => match[0]);

describe("card-fan.tsx: لا تعارض بين Pressable وGestureDetector", () => {
  it("لا يُمرَّر onPress إلى PlayingCard داخل المروحة", () => {
    expect(playingCardCalls.length).toBeGreaterThan(0);
    for (const call of playingCardCalls) expect(call).not.toMatch(/onPress=/);
  });

  it("يركّب النقر والسحب عبر Gesture.Race في GestureDetector واحد", () => {
    expect(src).toMatch(/Gesture\.Race\(drag,\s*tap,\s*disabledTap,\s*disabledDrag\)/);
    expect(src).toMatch(/<GestureDetector gesture=\{composedGesture\}>/);
    // نقرة الورقة المعطلة إيماءة بديلة حصرية: مفعّلة فقط عند disabled،
    // فالنقر على ورقة غير قانونية يصل للأب (تلميح السبب) بدل ابتلاعه.
    expect(src).toMatch(/\.enabled\(disabled && Boolean\(onDisabledTap\)\)/);
  });

  it("سحب الورقة المعطلة إيماءة بديلة تعرض سبب الرفض بدل ابتلاعه بصمت", () => {
    // السحب العادي معطل عند disabled، والنقرة البديلة تشترط maxDistance(12)
    // — فسحب ورقة غير قانونية كان صامتاً. disabledDrag إيماءة Pan بديلة
    // مفعّلة عند disabled فقط، تنتهي بتلميح السبب نفسه.
    expect(src).toContain("const disabledDrag = Gesture.Pan()");
    expect(src).toMatch(/disabledDrag = Gesture\.Pan\(\)[\s\S]*?\.enabled\(disabled && Boolean\(onDisabledTap\)\)/);
    expect(src).toMatch(/disabledDrag = Gesture\.Pan\(\)[\s\S]*?\.minDistance\(6\)/);
    expect(src).toMatch(/disabledDrag = Gesture\.Pan\(\)[\s\S]*?runOnJS\(handleDisabledTap\)\(\)/);
  });

  it("السحب القصير المتعمَّد للأعلى يرمي، والقصير غير البالغ يحدّد بدل الصمت", () => {
    // المنطقة الميتة بين minDistance(6) وعتبة الإفلات (8/12) كانت تبتلع
    // السحب القصير: يلغي النقرة ثم يرتد بلا أي أثر. الآن سحب قصير واضح
    // (إزاحة ≥6px وسرعة ≤ −150) يرمي، وسحب علوي قصير دونه يقع على
    // النقر (تحديد/رمي) بدل الصمت؛ والسحب للأسفل يرتد بصمت كالسابق.
    expect(src).toContain("const isShortUpwardDrag = event.translationY <= -6 && event.velocityY <= -150;");
    expect(src).toContain("event.translationY <= -dropThreshold || isUpwardFlick || isShortUpwardDrag");
    expect(src).toContain("if (success && event.translationY < 0) runOnJS(handleTap)();");
  });

  it("يمرر pressSignal للوميض البصري بدل Pressable الداخلية", () => {
    // المسار التفاعلي (داخل FanCardSlot) وحده يحتاج pressSignal؛ مسار العرض الثابت بلا نقر.
    expect(playingCardCalls.some((call) => /pressSignal=/.test(call))).toBe(true);
  });

  it("لا يستدعي دالة JavaScript مساعدة من داخل Worklet onEnd", () => {
    expect(src).not.toMatch(/isCardDragDrop\(/);
    expect(src).toMatch(/event\.translationY\s*<=\s*-dropThreshold/);
  });

  it("النقر يُوجَّه للإبراز-أو-الرمي لا للرمي المباشر", () => {
    // Tap success ينادي onTapCard (يقرر CurvedCardHand: إبراز أم رمي)،
    // والرمي المباشر من النقر ممنوع — الرمي الفوري للسحب-إفلات فقط.
    expect(src).toContain("onTapCard");
    expect(src).toContain("resolveTapAction");
    expect(src).not.toMatch(/\.onEnd\(\(_event, success\) => \{\s*if \(success\) runOnJS\(playCard\)\(\);\s*\}\)/);
  });

  it("اليد تحمل معرف الورقة المبرزة وتمرره وتُصفّره", () => {
    expect(src).toContain("selectedCardId");
    expect(src).toContain("setSelectedCardId(null)");
    expect(playingCardCalls.some((call) => /selected=/.test(call))).toBe(true);
  });

  it("يثبّت touchAction: none على هدف الإيماءة في الويب فلا تُلغيه disabledTap عند تبدّل الدور", () => {
    expect(src).toContain("WEB_CARD_GESTURE_STYLE");
    expect(src).toContain('touchAction: "none"');
    expect(src).toMatch(/<View collapsable=\{false\} style=\{WEB_CARD_GESTURE_STYLE\}>/);
  });

  it("يميز السحب القطري والسريع عن النقر ويعيد الورقة لمكانها عند الإلغاء بلا إعادة تصيير وسط الإيماءة", () => {
    expect(src).toMatch(/const composedGesture = useMemo\(/);
    expect(src).toMatch(/\.minDistance\(6\)/);
    expect(src).toMatch(/\.hitSlop\(hitSlop\)/);
    expect(src).toMatch(/\.maxDistance\(12\)/);
    expect(src).toContain("event.velocityY <= -350");
    expect(src).toMatch(/\.onFinalize\(\(\) => \{\s*if \(!playedInGesture\.value\)/);
    // لا نُطلق setPressTick داخل tap.onBegin حتى لا يُعاد تصيير البطاقة أثناء السحب.
    expect(src).not.toMatch(/onBegin\(\(\) => \{\s*runOnJS\(bumpPressSignal\)\(\)/);
    // دوال مستقرة للمروحة بدل closures جديدة لكل ورقة في كل تصيير.
    expect(src).toContain("onPlay={onCardPress ? handleConfirmedPlay : undefined}");
    expect(src).toContain("onDisabledTap={onIllegalCardPress}");
  });

  it("يمنع ارتداد وتحديث متصفح الجوال (pull-to-refresh) أثناء سحب الورقة في app/+html.tsx", () => {
    const htmlSrc = readFileSync(join(process.cwd(), "app/+html.tsx"), "utf8");
    expect(htmlSrc).toContain("overscroll-behavior:none");
  });
});
