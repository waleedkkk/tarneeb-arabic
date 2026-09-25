import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("استعراض اللطوش (Trick History)", () => {
  it("يتحقق من وجود مكون استعراض اللطوش وتكامله مع طاولة اللعب", () => {
    const modalContent = source("components/tarneeb/trick-history-modal.tsx");
    expect(modalContent).toContain("export function TrickHistoryModal");
    expect(modalContent).toContain("سجل لطوش الجولة");
    expect(modalContent).toContain("MiniCard");
    expect(modalContent).toContain('spades: "بستوني"');
    expect(modalContent).toContain('hearts: "كبة"');
    expect(modalContent).toContain('diamonds: "ديناري"');
    expect(modalContent).toContain('clubs: "سباتي"');
    expect(modalContent).toContain("rankLabel(card.rank)");
    expect(modalContent).toContain("isTrumpCut");
    expect(modalContent).toContain("ورقة الحسم");
    expect(modalContent).toContain("قطع طرنيب");
    expect(modalContent).toContain("الافتتاح");
    expect(modalContent).toContain("الملاحق");
    expect(modalContent).toContain("اليمين (شرق)");

    const tableContent = source("components/tarneeb/table.tsx");
    expect(tableContent).toContain("TrickHistoryModal");
    expect(tableContent).toContain("trickHistoryBtn");
    expect(tableContent).toContain("فتح سجل اللطوش المكتملة");
    expect(tableContent).toContain("نقاط فريقك");
    expect(tableContent).toContain("نقاط الخصم");
    expect(tableContent).toContain("{tricksBySeat[0]}");
    expect(tableContent).toContain("{tricksWon}");
    expect(tableContent).not.toContain("useVoiceLines");
  });
});
