import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");

describe("player card readability", () => {
  it("uses larger face-card dimensions and suit symbols for the player's hand", () => {
    expect(cardSource).toContain('cardStage: { width: 68, height: 102 }');
    expect(cardSource).toContain('compactCardStage: { width: 54, height: 78 }');
    expect(cardSource).toContain('rank: { fontSize: 17');
    expect(cardSource).toContain('suit: { fontSize: 15');
    expect(cardSource).toContain('centerSuit: { alignSelf: "center", fontSize: 44');
    expect(cardSource).toContain('compactSuit: { fontSize: 13');
  });

  it("يحذف فهرس الزاوية اليمنى السفلى (المقلوب) وياترك الفهرس العلوي فقط", () => {
    expect(cardSource).not.toContain("bottomRightCorner");
    // فهرس واحد فقط داخل وجه البطاقة
    expect([...cardSource.matchAll(/<View style=\{styles\.cornerIndex\}/g)]).toHaveLength(1);
  });

  it("يوسّط الرمز الأوسط رأسيًا بالكامل ويزيحه 3px لليمين", () => {
    expect(cardSource).toContain(
      "centerEmblem: { ...StyleSheet.absoluteFillObject, alignItems: \"center\", justifyContent: \"center\", transform: [{ translateX: 3 }] }",
    );
    expect(cardSource).not.toContain("paddingTop: 18");
  });
});