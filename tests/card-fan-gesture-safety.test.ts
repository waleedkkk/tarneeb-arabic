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
    expect(src).toMatch(/Gesture\.Race\(drag,\s*tap\)/);
    expect(src).toMatch(/<GestureDetector gesture=\{composedGesture\}>/);
  });

  it("يمرر pressSignal للوميض البصري بدل Pressable الداخلية", () => {
    // المسار التفاعلي (داخل FanCardSlot) وحده يحتاج pressSignal؛ مسار العرض الثابت بلا نقر.
    expect(playingCardCalls.some((call) => /pressSignal=/.test(call))).toBe(true);
  });

  it("لا يستدعي دالة JavaScript مساعدة من داخل Worklet onEnd", () => {
    expect(src).not.toMatch(/isCardDragDrop\(/);
    expect(src).toMatch(/event\.translationY\s*<=\s*-dropThreshold/);
  });
});
