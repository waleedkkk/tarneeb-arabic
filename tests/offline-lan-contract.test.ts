import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/**
 * عقد الغرف المحلية دون إنترنت: مسار TCP (إنشاء/انضمام/اكتشاف) لا يلمس
 * الخادم أبدًا — اللمسات الوحيدة المشروعة لمساري WSS/RTC (أونلاين بالتعريف).
 * أي fetch جديد هنا يعني انحدارًا يستلزم مراجعة.
 */
const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

describe("مسار TCP يعمل دون إنترنت", () => {
  it("النقل والأدوات بلا أي نداء شبكة خارجية", () => {
    for (const file of [
      "lib/tarneeb/local-room-transport.ts",
      "lib/tarneeb/local-room-utils.ts",
      "lib/tarneeb/local-room-plan.ts",
    ]) {
      const src = read(file);
      expect(src, file).not.toContain("fetch(");
      expect(src, file).not.toContain("getApiBaseUrl");
      expect(src, file).not.toContain("/api/");
    }
  });

  it("السياق لا يلمس الخادم إلا من مسار WSS (إنشاء/حل الرمز)", () => {
    const src = read("lib/tarneeb/local-room-context.tsx");
    const fetches = src.match(/fetch\(/g) ?? [];
    // الوحيد المشروع: createWssRoom (POST /api/lan/rooms) — أي زيادة انحدار.
    expect(fetches.length).toBe(1);
  });

  it("ورقة الغرفة فيها إدخال يدوي وتلميح دون-إنترنت للرمز القصير", () => {
    const src = read("components/tarneeb/local-room-sheet.tsx");
    // بديل الإدخال اليدوي (IP + منفذ + رمز + مفتاح) للضيف
    expect(src).toContain("onJoinManual");
    expect(src).toContain("يدويًا");
    // المضيف يعرض التفاصيل اليدوية بجانب QR
    expect(src).toContain("manualDetails");
    // الرمز القصير يحتاج إنترنت: تلميح بدل النداء الفاشل
    expect(src).toContain("isInternetReachable");
    expect(src).toContain("يحتاج إنترنت");
  });
});
