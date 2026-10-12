import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const contextSource = readFileSync(join(root, "lib/tarneeb/game-context.tsx"), "utf8");
const hapticsSource = readFileSync(join(root, "lib/haptics.ts"), "utf8");
const settingsSource = readFileSync(join(root, "app/(tabs)/settings.tsx"), "utf8");
const typesSource = readFileSync(join(root, "lib/tarneeb/types.ts"), "utf8");
const storageSource = readFileSync(join(root, "lib/tarneeb/storage.ts"), "utf8");

describe("Haptic Feedback لحسم العقد", () => {
  it("يشغل نجاح أو خطأ اللمس داخل مسار حسم العقد فقط", () => {
    expect(contextSource).toContain("if (settings.contractHapticsEnabled) void haptic.contract(settings.contractHapticsStrength);");
    expect(contextSource).toContain("isContractDecisiveTrick");
  });

  it("يعرض خيارًا مستقلًا ويهاجر الإعداد القديم بقيمة افتراضية آمنة", () => {
    expect(typesSource).toContain("contractHapticsEnabled: boolean;");
    expect(typesSource).toContain("contractHapticsStrength: ContractHapticsStrength;");
    expect(settingsSource).toContain("label=\"اهتزاز بطاقة حسم العقد\"");
    expect(settingsSource).toContain("قوة اهتزاز بطاقة الحسم");
    expect(settingsSource).toContain("settings.contractHapticsStrength");
    expect(settingsSource).toContain("value={settings.contractHapticsEnabled}");
    expect(storageSource).toContain("const contractHapticsEnabled = typeof parsed.contractHapticsEnabled === \"boolean\" ? parsed.contractHapticsEnabled : true;");
    expect(storageSource).toContain("contractHapticsStrength");
    expect(storageSource).toContain("contractHapticsEnabled,");
  });

  it("يمنع haptics على الويب عبر الغلاف المشترك", () => {
    expect(hapticsSource).toContain('if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)');
    expect(hapticsSource).toContain('if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)');
  });
});
