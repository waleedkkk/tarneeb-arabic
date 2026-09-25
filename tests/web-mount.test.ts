import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { resolveWebMountGate } from "../lib/web-mount";

describe("بوابة تركيب الويب (منع hydration #419)", () => {
  it("الأصلي (ios/android/native) مسموح دائمًا — بلا بوابة", () => {
    expect(resolveWebMountGate("ios", false)).toBe(true);
    expect(resolveWebMountGate("android", false)).toBe(true);
    expect(resolveWebMountGate("native", false)).toBe(true);
    expect(resolveWebMountGate("ios", true)).toBe(true);
  });

  it("الويب محجوب قبل التركيب ومسموح بعده", () => {
    expect(resolveWebMountGate("web", false)).toBe(false);
    expect(resolveWebMountGate("web", true)).toBe(true);
  });

  it("التخطيط الجذري يستخدم البوابة قبل رسم الشجرة", () => {
    const src = readFileSync(join(process.cwd(), "app/_layout.tsx"), "utf8");
    expect(src).toContain("resolveWebMountGate");
    // الحالة الأولية: مسموح فورًا على الأصلي، محجوب على الويب.
    expect(src).toContain("useState(Platform.OS !== \"web\")");
    // التركيب يفتح البوابة.
    expect(src).toContain("setWebMounted(true)");
    // البوابة قبل أي مزوّد/شجرة.
    const gateIndex = src.indexOf("if (!resolveWebMountGate(Platform.OS, webMounted)) return null;");
    expect(gateIndex).toBeGreaterThan(-1);
    expect(gateIndex).toBeLessThan(src.indexOf("<GestureHandlerRootView"));
    const html = readFileSync(join(process.cwd(), "app/+html.tsx"), "utf8");
    expect(html).toContain("Object.defineProperty(globalThis,\"__EXPO_ROUTER_HYDRATE__\"");
  });
});
