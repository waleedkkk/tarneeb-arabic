import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const contextSource = readFileSync(join(root, "lib/tarneeb/game-context.tsx"), "utf8");
const hapticsSource = readFileSync(join(root, "lib/haptics.ts"), "utf8");

describe("Haptic Feedback لحسم العقد", () => {
  it("يشغل نجاح أو خطأ اللمس داخل مسار حسم العقد فقط", () => {
    expect(contextSource).toContain("if (settings.hapticsEnabled) haptic.success();");
    expect(contextSource).toContain("if (settings.hapticsEnabled) haptic.error();");
    expect(contextSource).toContain("isContractDecisiveTrick");
  });

  it("يمنع haptics على الويب عبر الغلاف المشترك", () => {
    expect(hapticsSource).toContain('if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)');
    expect(hapticsSource).toContain('if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)');
  });
});
