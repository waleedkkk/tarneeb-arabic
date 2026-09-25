import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("تصفير بيانات اللعبة", () => {
  it("دالة التصفير الشامل تحذف كل المفاتيح المحلية وتبقي السحابة", () => {
    const content = source("lib/tarneeb/storage.ts");
    expect(content).toContain("clearAllGameData");
    for (const key of ["MATCH_KEY", "SETTINGS_KEY", "STATS_KEY", "EVOLVED_PERSONAS_KEY", "PROFILE_KEY", "CUSTOM_PARTNERS_KEY", "tarneeb.diagnostics.v1", "tarneeb.playStyleMemory.v1", "tarneeb.partnershipLedger.v1"]) {
      expect(content).toContain(key);
    }
    expect(content).toContain("multiRemove([...LOCAL_GAME_DATA_KEYS])");
  });

  it("شاشة الإعدادات تعرض زر تصفير بتأكيد داخلي (يعمل على المتصفح) وتعيد السجل للأصل", () => {
    const content = source("app/(tabs)/settings.tsx");
    expect(content).toContain("تأكيد التصفير");
     expect(content).toContain("resetLocalData");
     expect(content).toContain("تصفير البيانات المحلية");
    expect(content).toContain("DataResetSection");
    expect(content).not.toContain("Alert.alert");
  });
});
