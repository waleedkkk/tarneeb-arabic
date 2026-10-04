import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * إطار معاينة اليد (المزايدة/الطرنيب) يجب أن يتسع للمروحة كاملة على أي عرض:
 * fanWidth = W − inset ، وعرض الإطار الداخلي = W − 2N − 2 (حدّ 1px لكل جهة)،
 * فالملاءمة لأي W تستلزم: inset ≥ ‏2N + 2.
 * (كانت الحشوة 20 فتفيض المروحة 9px من كل جهة خارج الحد.)
 */
const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("إطار المزايدة يتسع للمروحة", () => {
  it("حشوة التمرير تفي بمتباينة الملاءمة مع inset المروحة", () => {
    const index = read("app/(tabs)/index.tsx");
    const layout = read("lib/tarneeb/card-fan-layout.ts");
    const padding = Number(index.match(/^\s*scrollContent: \{[^}]*padding: (\d+)/m)?.[1]);
    const inset = Number(layout.match(/const horizontalInset = compact \? (\d+) : \d+;/)?.[1]);
    expect(Number.isFinite(padding)).toBe(true);
    expect(Number.isFinite(inset)).toBe(true);
    expect(inset).toBeGreaterThanOrEqual(2 * padding + 2);
  });

  it("إطارا المزايدة والطرنيب يشتركان نفس النمط والحشوة", () => {
    const index = read("app/(tabs)/index.tsx");
    const frames = index.match(/style=\{styles\.biddingHand\}/g) ?? [];
    expect(frames.length).toBeGreaterThanOrEqual(2);
  });
});
