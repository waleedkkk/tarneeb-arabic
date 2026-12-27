import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");

describe("player card readability", () => {
  it("uses larger face-card dimensions and suit symbols for the player's hand", () => {
    expect(cardSource).toContain('cardStage: { width: 68, height: 102 }');
    expect(cardSource).toContain('compactCardStage: { width: 54, height: 78 }');
    // نسب البطاقة المرجعية Q♣: الرقم عريض، والرمز الصغير بعرض قريب منه،
    // والرمز الأوسط ~0.48 من عرض البطاقة (68 → 33) بلون صلب بلا شفافية.
    expect(cardSource).toContain('rank: { fontSize: 20');
    expect(cardSource).toContain('suit: { fontSize: 18');
    expect(cardSource).toContain('centerSuit: { alignSelf: "center", fontSize: 33');
    expect(cardSource).toContain('compactSuit: { fontSize: 14');
    expect(cardSource).not.toContain("opacity: 0.86");
  });

  it("يحذف فهرس الزاوية اليمنى السفلى (المقلوب) وياترك الفهرس العلوي فقط", () => {
    expect(cardSource).not.toContain("bottomRightCorner");
    // فهرس واحد فقط داخل وجه البطاقة
    expect([...cardSource.matchAll(/<View style=\{styles\.cornerIndex\}/g)]).toHaveLength(1);
  });

  it("يوائم فهرس الزاوية إلى اليسار بحافة البطاقة", () => {
    expect(cardSource).toContain(
      "cornerIndex: { position: \"absolute\", top: 1, left: 3, alignItems: \"flex-start\", minWidth: 14 }",
    );
  });

  it("يوسّط الرمز الأوسط ثم يزيحه 3px لليمين و4px لأسفل", () => {
    expect(cardSource).toContain(
      "centerEmblem: { ...StyleSheet.absoluteFillObject, alignItems: \"center\", justifyContent: \"center\", transform: [{ translateX: 3 }, { translateY: 4 }] }",
    );
    expect(cardSource).not.toContain("paddingTop: 18");
  });

  it("المصغّر (54×78 — ما يظهر فعليًا على هاتف 360px) يطابق نسب المرجع", () => {
    // ratio ≈ 26/54 = 0.48 (الكرت المرجعي Q♣ ~0.48 من العرض)
    expect(cardSource).toContain("compactCenterSuit: { fontSize: 26");
    expect(cardSource).toContain("compactRank: { fontSize: 16");
    expect(cardSource).toContain("compactSuit: { fontSize: 14");
    // ممنوع رجوع الأحجام السابقة في أي من النسختين
    expect(cardSource).not.toContain("compactCenterSuit: { fontSize: 19");
    expect(cardSource).not.toContain("compactCenterSuit: { fontSize: 22");
    expect(cardSource).not.toContain('centerSuit: { alignSelf: "center", fontSize: 28');
    expect(cardSource).not.toContain("centerSuit: { alignSelf: \"center\", fontSize: 44");
  });

  it("الرمز الصغير بوزن 400 موحّد على كل الثيمات والرقم يبقى 900", () => {
    expect(cardSource).toContain('suit: { fontSize: 18, fontWeight: "400"');
    expect(cardSource).toContain('compactSuit: { fontSize: 14, fontWeight: "400"');
    expect(cardSource).toContain('centerSuit: { alignSelf: "center", fontSize: 33, fontWeight: "400"');
    expect(cardSource).toContain('rank: { fontSize: 20, fontWeight: "900"');
  });
});