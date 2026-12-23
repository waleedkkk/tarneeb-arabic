import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("تحسينات واجهة الطرنيب والطاولة", () => {
  it("يعرض أوراق اللاعب داخل شاشة اختيار الطرنيب", () => {
    const content = source("app/(tabs)/index.tsx");
    const stage = source("components/tarneeb/bidding-table-stage.tsx");
    const trumpSection = content.slice(content.indexOf("function TrumpSelection"), content.indexOf("function RoundResult"));
    expect(trumpSection).toContain("<BiddingTableStage");
    expect(trumpSection).toContain("showHand={humanIsBidder}");
    expect(trumpSection).toContain("أوراقك");
    expect(stage).toContain("CurvedCardHand");
    expect(stage).toContain("state.players[0]?.hand");
    expect(stage).toContain("cards={humanHand}");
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

  it("يرسم منطقة اللمّة فوق مقاعد الخصوم حتى لا تغطي رزمهم الأوراق الملعوبة", () => {    const content = source("components/tarneeb/table.tsx");
    const seatZ = Number(content.match(/playerSeat:\s*\{[\s\S]*?zIndex:\s*(\d+)/)?.[1]);
    const trickZ = Number(content.match(/trickArea:\s*\{[\s\S]*?zIndex:\s*(\d+)/)?.[1]);
    expect(Number.isFinite(seatZ)).toBe(true);
    expect(Number.isFinite(trickZ)).toBe(true);
    expect(trickZ).toBeGreaterThan(seatZ);
  });

  it("يباعد مقاعد الخصوم عن الوسط ويقرّب أوراق اللمّة من بعضها", () => {
    const content = source("components/tarneeb/table.tsx");
    // المقعد العلوي ملاصق للحافة العليا والجانبيان مدفوعان للخارج
    expect(content).toContain("top: { top: 0,");
    expect(content).toContain("left: { left: -8,");
    expect(content).toContain("right: { right: -8,");
    // أوراق اللمّة الأربع مشدودة نحو الوسط (أبعد عن الحواف من القيم السابقة 26/6/10)
    const playTop = Number(content.match(/playTop:\s*\{\s*top:\s*(\d+)/)?.[1]);
    const playBottom = Number(content.match(/playBottom:\s*\{\s*bottom:\s*(\d+)/)?.[1]);
    const playLeft = Number(content.match(/playLeft:\s*\{\s*left:\s*(\d+)/)?.[1]);
    const playRight = Number(content.match(/playRight:\s*\{\s*right:\s*(\d+)/)?.[1]);
    expect(playTop).toBeGreaterThan(26);
    expect(playBottom).toBeGreaterThan(6);
    expect(playLeft).toBeGreaterThan(10);
    expect(playRight).toBeGreaterThan(10);
  });

  it("يكبّر اسم صاحب الطلب وعدادات اللمم بلا إيموجي", () => {
    const content = source("components/tarneeb/table.tsx");
    expect(content).toContain('crestBidderText: { color: APP_COLORS.mint, fontSize: 10,');
    expect(content).not.toContain("🏆");
    expect(content).toContain('cardCountText: { color: APP_COLORS.moss, fontSize: 12,');
  });
});
