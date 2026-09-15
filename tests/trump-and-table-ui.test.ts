import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("تحسينات واجهة الطرنيب والطاولة", () => {
  it("يعرض أوراق اللاعب داخل شاشة اختيار الطرنيب", () => {
    const content = source("app/(tabs)/index.tsx");
    const trumpSection = content.slice(content.indexOf("function TrumpSelection"));
    expect(trumpSection).toContain("CurvedCardHand");
    expect(trumpSection).toContain("cards={state.players[0].hand}");
    expect(trumpSection).toContain("أوراقك");
  });

  it("يزيل زر سجل المباراة من شريط الطاولة ويبقيه في شاشتي المزايدة والطرنيب", () => {
    const content = source("app/(tabs)/index.tsx");
    const tableAction = content.slice(
      content.indexOf("const tableAction"),
      content.indexOf("const tableAction") + 200,
    );
    expect(tableAction).not.toContain("MatchLogButton");
    expect(tableAction).toContain("MatchActions");
    // زر السجل ما زال متاحًا في شاشتي المزايدة واختيار الطرنيب
    const biddingSection = content.slice(
      content.indexOf("function Bidding"),
      content.indexOf("function TrumpSelection"),
    );
    expect(biddingSection).toContain("MatchLogButton");
    const trumpSection = content.slice(content.indexOf("function TrumpSelection"));
    expect(trumpSection).toContain("MatchLogButton");
  });

  it("يرسم منطقة اللمّة فوق مقاعد الخصوم حتى لا تغطي رزمهم الأوراق الملعوبة", () => {
    const content = source("components/tarneeb/table.tsx");
    const seatZ = Number(content.match(/playerSeat:\s*\{[\s\S]*?zIndex:\s*(\d+)/)?.[1]);
    const trickZ = Number(content.match(/trickArea:\s*\{[\s\S]*?zIndex:\s*(\d+)/)?.[1]);
    expect(Number.isFinite(seatZ)).toBe(true);
    expect(Number.isFinite(trickZ)).toBe(true);
    expect(trickZ).toBeGreaterThan(seatZ);
  });
});
