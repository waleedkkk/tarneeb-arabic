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
    expect(src).toMatch(/Gesture\.Race\(drag,\s*tap,\s*disabledTap\)/);
    expect(src).toMatch(/<GestureDetector gesture=\{composedGesture\}>/);
    // نقرة الورقة المعطلة إيماءة بديلة حصرية: مفعّلة فقط عند disabled،
    // فالنقر على ورقة غير قانونية يصل للأب (تلميح السبب) بدل ابتلاعه.
    expect(src).toMatch(/\.enabled\(disabled && Boolean\(onDisabledTap\)\)/);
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
});
