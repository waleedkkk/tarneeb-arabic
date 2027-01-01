import { readFileSync } from "node:fs";
import { join } from "node:path";
import express from "express";
import { createServer } from "node:http";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async () => null),
    setItem: vi.fn(async () => undefined),
    removeItem: vi.fn(async () => undefined),
  },
}));

import { getOnboardingHintTopOffset } from "../lib/tarneeb/onboarding-hints";
import { formatCompactSeatName } from "../lib/tarneeb/table-display";
import { registerOAuthRoutes } from "../server/_core/oauth";

describe("تحسينات الفحص الحي: أسماء المقاعد الجانبية، تموضع تلميح المبتدئ، و/api/auth/me", () => {
  it("formatCompactSeatName يختصر الأسماء الثنائية للاسم الأول ويحافظ على الكنى والأسماء المركّبة العربية", () => {
    expect(formatCompactSeatName("سارة")).toBe("سارة");
    expect(formatCompactSeatName("وليد")).toBe("وليد");
    expect(formatCompactSeatName("نواف العتيبي")).toBe("نواف");
    expect(formatCompactSeatName("كريم الشامي")).toBe("كريم");
    expect(formatCompactSeatName("طارق الشمري")).toBe("طارق");
    expect(formatCompactSeatName("أبو طارق")).toBe("أبو طارق");
    expect(formatCompactSeatName("عبد السلام")).toBe("عبد السلام");
    expect(formatCompactSeatName("أم سارة")).toBe("أم سارة");
    expect(formatCompactSeatName("  عمر   القحطاني  ")).toBe("عمر");
    expect(formatCompactSeatName("   ")).toBe("");
  });

  it("يربط formatCompactSeatName بالمقاعد الجانبية في المزايدة والطاولة مع الحفاظ على عرض 66px", () => {
    const biddingSrc = readFileSync(join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(biddingSrc).toContain("formatCompactSeatName(name)");
    expect(tableSrc).toContain("isSideSeat ? formatCompactSeatName(name) : name");
    expect(tableSrc).toMatch(/nameRowSide:\s*\{[^}]*maxWidth:\s*66/);
  });

  it("getOnboardingHintTopOffset يضع التلميح أسفل شريط العقد وصورة الشريك على 412x915 و360x800", () => {
    // 412x915 web (topInset=0): clears partner seat + HUD (~146px bidding) and Wave 1.3 title badge + speech bubble (~214px playing)
    expect(getOnboardingHintTopOffset({ placement: "bidding", topInset: 0, viewportHeight: 915 })).toBe(146);
    expect(getOnboardingHintTopOffset({ placement: "playing", topInset: 0, viewportHeight: 915 })).toBe(214);

    // Compact height (<720) and Android/iOS safe-area top inset
    expect(getOnboardingHintTopOffset({ placement: "bidding", topInset: 24, viewportHeight: 680 })).toBe(156);
    expect(getOnboardingHintTopOffset({ placement: "playing", topInset: 24, viewportHeight: 680 })).toBe(220);
    expect(getOnboardingHintTopOffset({ placement: "playing", topInset: -10, viewportHeight: 800 })).toBe(214);

    const indexSrc = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(indexSrc).toContain('placement="bidding"');
    expect(indexSrc).toContain('placement="playing"');
  });

  it("يعيد GET /api/auth/me الحالة 200 مع { authenticated: false, user: null } وCache-Control: no-store للزوار دون خطأ 401", async () => {
    const app = express();
    registerOAuthRoutes(app);
    const server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw new Error("Expected TCP address");
      const res = await fetch(`http://127.0.0.1:${address.port}/api/auth/me`);
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
      const body = (await res.json()) as { authenticated: boolean; user: unknown };
      expect(body).toEqual({ authenticated: false, user: null });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
