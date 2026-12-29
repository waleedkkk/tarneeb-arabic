import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const INDEX_SRC = readFileSync(path.resolve(__dirname, "../app/(tabs)/index.tsx"), "utf8");
const NAV_SRC = readFileSync(path.resolve(__dirname, "../lib/admin-navigation.ts"), "utf8");

describe("match options menu admin-only external link", () => {
  it("gates the لوحة التحكم row inside خيارات المباراة strictly behind isSuperAdmin and opens via openAdminExternalLink", () => {
    const start = INDEX_SRC.indexOf("خيارات المباراة");
    const end = INDEX_SRC.indexOf("متابعة اللعب", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const menuSection = INDEX_SRC.slice(start, end);

    expect(menuSection).toMatch(/\{isSuperAdmin\s*&&\s*\(/);
    expect(menuSection).toContain("لوحة التحكم");
    expect(menuSection).toContain("openAdminExternalLink()");
    expect(menuSection).toContain('accessibilityRole="link"');
  });

  it("opens admin in a new tab on web with noopener,noreferrer and uses Linking.openURL on native", () => {
    expect(NAV_SRC).toContain("export async function openAdminExternalLink");
    expect(NAV_SRC).toContain('window.open(targetUrl, "_blank", "noopener,noreferrer")');
    expect(NAV_SRC).toContain("await Linking.openURL(url)");
  });
});
