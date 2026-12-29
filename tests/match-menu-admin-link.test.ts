import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const INDEX_SRC = readFileSync(path.resolve(__dirname, "../app/(tabs)/index.tsx"), "utf8");
const NAV_SRC = readFileSync(path.resolve(__dirname, "../lib/admin-navigation.ts"), "utf8");

describe("match options menu admin-only internal link", () => {
  it("gates the لوحة التحكم row inside خيارات المباراة strictly behind isSuperAdmin and opens internally via openAdminRoute", () => {
    const start = INDEX_SRC.indexOf("خيارات المباراة");
    const end = INDEX_SRC.indexOf("متابعة اللعب", start);
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const menuSection = INDEX_SRC.slice(start, end);

    expect(menuSection).toMatch(/\{isSuperAdmin\s*&&\s*\(/);
    expect(menuSection).toContain("لوحة التحكم");
    expect(menuSection).toContain("openAdminRoute(router)");
    expect(menuSection).not.toContain("openAdminExternalLink()");
    expect(menuSection).toContain('accessibilityRole="button"');
  });

  it("navigates internally to /admin via openAdminRoute", () => {
    expect(NAV_SRC).toContain("export function openAdminRoute");
    expect(NAV_SRC).toContain('window.location.assign("/admin")');
    expect(NAV_SRC).toContain('router.push("/admin")');
  });
});
