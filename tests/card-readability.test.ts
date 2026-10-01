import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");

describe("player card readability", () => {
  it("uses larger face-card dimensions and suit symbols for the player's hand", () => {
    expect(cardSource).toContain('cardStage: { width: 68, height: 102 }');
    expect(cardSource).toContain('compactCardStage: { width: 54, height: 78 }');
    expect(cardSource).toContain('rank: { fontSize: 18');
    expect(cardSource).toContain('suit: { fontSize: 16');
    expect(cardSource).toContain('centerSuit: { alignSelf: "center", fontSize: 28');
    expect(cardSource).toContain('compactSuit: { fontSize: 14');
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

  it("المصغّر (54×78 — ما يظهر فعليًا على هاتف 360px) يبقى أرشق بنحو ثلث عرضه", () => {
    // ratio ≈ 19/54 = 0.35 (الكرت المرجعي ~0.37)
    expect(cardSource).toContain("compactCenterSuit: { fontSize: 19");
    expect(cardSource).toContain("compactRank: { fontSize: 16");
    expect(cardSource).toContain("compactSuit: { fontSize: 14");
    // ممنوع رجوع الرمز الأوسط إلى الحجم الطاغي في أي من النسختين
    expect(cardSource).not.toContain("compactCenterSuit: { fontSize: 22");
    expect(cardSource).not.toContain("centerSuit: { alignSelf: \"center\", fontSize: 44");
  });
});