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

    const tableContent = source("components/tarneeb/table.tsx");
    expect(tableContent).toContain("TrickHistoryModal");
    expect(tableContent).toContain("trickHistoryBtn");
    expect(tableContent).toContain("سجل لطوش الجولة");
    expect(tableContent).not.toContain("useVoiceLines");
  });
});
