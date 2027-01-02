import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/tarneeb/game-context", () => ({
  useOptionalGame: () => null,
}));

vi.mock("../lib/tarneeb/remote-config", () => ({
  useRemoteGameConfig: () => null,
}));

import { APP_THEMES } from "../lib/tarneeb/app-themes";
import { resolveSuitInkColor, THEME_PACKS } from "../lib/tarneeb/themes";

const ROOT = process.cwd();

const LEGACY_ISHRAQA_HEX_RE =
  /#(?:FAF4E8|FFFDF9|FFF8E6|B83E25|842916|9E4A16|E07A35|332922|E9A432|1F2421|2B6B5A|2F6E5D|9E6636|B9804A|7A4C24|8C582B|C84B31|1D5B9B|D6684E|EDF7F1|FEF2F2|FCECE9|FFF4F2|E6F7EF|1F6E43|8C2E19|9E331E|7A2615)\b/i;

function collectSourceFiles(dir: string, exts: readonly string[]): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry);
    const st = statSync(abs);
    if (st.isDirectory()) {
      results.push(...collectSourceFiles(abs, exts));
    } else if (exts.some((ext) => entry.endsWith(ext))) {
      results.push(abs);
    }
  }
  return results;
}

describe("Ishraqa royal luxury palette and design token system", () => {
  it("maps all 9 mandated Ishraqa colors into central semantic tokens", () => {
    const { tokens, colors, surfaces, chrome, style } = APP_THEMES.ishraqa;

    expect(tokens.primary.toUpperCase()).toBe("#176B57");
    expect(tokens.primaryHover.toUpperCase()).toBe("#124B3F");
    expect(tokens.background.toUpperCase()).toBe("#F7F1E4");
    expect(tokens.surface.toUpperCase()).toBe("#FFFCF5");
    expect(tokens.secondary.toUpperCase()).toBe("#D6A33A");
    expect(tokens.disabled.toUpperCase()).toBe("#E8DCC5");
    expect(tokens.textPrimary.toUpperCase()).toBe("#3B3028");
    expect(tokens.textMuted.toUpperCase()).toBe("#827568");
    expect(tokens.danger.toUpperCase()).toBe("#B94A35");

    expect(colors.gold.toUpperCase()).toBe("#176B57");
    expect(colors.goldDeep.toUpperCase()).toBe("#124B3F");
    expect(colors.goldBright.toUpperCase()).toBe("#D6A33A");
    expect(colors.ink.toUpperCase()).toBe("#F7F1E4");
    expect(colors.cream.toUpperCase()).toBe("#3B3028");
    expect(colors.deepGreen.toUpperCase()).toBe("#E8DCC5");
    expect(colors.danger.toUpperCase()).toBe("#B94A35");

    expect(surfaces.cardSurface.toUpperCase()).toBe("#FFFCF5");
    expect(surfaces.segmentedTrack.toUpperCase()).toBe("#E8DCC5");
    expect(chrome.modalSheetBg.toUpperCase()).toBe("#F7F1E4");
    expect(style.tabActivePillBg.toUpperCase()).toBe("#176B57");
    expect(style.tabActiveTint.toUpperCase()).toBe("#FFFCF5");
    expect(style.scheme).toBe("light");
    expect(style.styleFamily).toBe("tactile");
  });

  it("keeps traditional card suit colors intact on the Ishraqa table pack", () => {
    const pack = THEME_PACKS.ishraqa;
    expect(pack.screen.toUpperCase()).toBe("#F7F1E4");
    expect(pack.table.toUpperCase()).toBe("#176B57");
    expect(pack.border.toUpperCase()).toBe("#D6A33A");
    expect(pack.accent.toUpperCase()).toBe("#176B57");
    expect(pack.cardFace.bg.toUpperCase()).toBe("#F2E4C8");
    expect(pack.cardFace.rim?.toUpperCase()).toBe("#8C765C");
    expect(pack.cardFace.black.toUpperCase()).toBe("#000000");
    expect(pack.cardFace.red.toUpperCase()).toBe("#C81E1E");
  });

  it("gives Ishraqa hand cards sharper suit ink, drop shadow, and light-theme backdrop shadow", () => {
    expect(resolveSuitInkColor("spades", THEME_PACKS.ishraqa.cardFace, true).toUpperCase()).toBe("#0F0E0D");
    expect(resolveSuitInkColor("hearts", THEME_PACKS.ishraqa.cardFace, true).toUpperCase()).toBe("#C81E1E");

    const cardSrc = readFileSync(join(ROOT, "components/tarneeb/card.tsx"), "utf8");
    expect(cardSrc).toContain("WEB_CARD_TACTILE_SHADOW");
    expect(cardSrc).toMatch(/cardFaceTactile:[^\n]*shadowOpacity:\s*0\.3[^\n]*elevation:\s*6/);
    expect(cardSrc).toContain('"#8C765C"');

    const cardFanSrc = readFileSync(join(ROOT, "components/tarneeb/card-fan.tsx"), "utf8");
    expect(cardFanSrc).toContain("handBackdropShadow");
    expect(cardFanSrc).toContain('appTheme.style.scheme === "light"');
    expect(cardFanSrc).not.toMatch(/appTheme\.id\s*[!=]==\s*["']ishraqa["']/);
  });

  it("does not alter emerald or sapphire app themes or non-ishraqa table packs", () => {
    expect(APP_THEMES.emerald.style.scheme).toBe("dark");
    expect(APP_THEMES.emerald.style.styleFamily).toBe("royal");
    expect(APP_THEMES.emerald.tokens.primary).toBe(APP_THEMES.emerald.colors.gold);

    expect(APP_THEMES.sapphire.style.scheme).toBe("dark");
    expect(APP_THEMES.sapphire.style.styleFamily).toBe("royal");
    expect(APP_THEMES.sapphire.colors.ink.toUpperCase()).toBe("#0B1B34");
    expect(APP_THEMES.sapphire.tokens.background.toUpperCase()).toBe("#0B1B34");

    expect(THEME_PACKS.classic.screenScheme).toBeUndefined();
    expect(THEME_PACKS.cafe.screenScheme).toBeUndefined();
    expect(THEME_PACKS.midnight.screenScheme).toBeUndefined();
    expect(THEME_PACKS.majesty.screenScheme).toBeUndefined();
    expect(THEME_PACKS.classic.cardFace.bg.toUpperCase()).toBe("#F1E3C4");
    expect(THEME_PACKS.cafe.screen.toUpperCase()).toBe("#3D2413");
    expect(THEME_PACKS.midnight.screen.toUpperCase()).toBe("#0A1733");
    expect(THEME_PACKS.majesty.screen.toUpperCase()).toBe("#131316");
  });

  it("leaves zero legacy discordant Ishraqa hex colors across app, components, themes, and admin web", () => {
    const targets = [
      ...collectSourceFiles(join(ROOT, "app"), [".ts", ".tsx"]),
      ...collectSourceFiles(join(ROOT, "components"), [".ts", ".tsx"]),
      join(ROOT, "lib/tarneeb/app-themes.ts"),
      join(ROOT, "lib/tarneeb/themes.ts"),
      join(ROOT, "admin-web/src/styles/admin.css"),
      join(ROOT, "admin-web/src/lib/admin-theme.ts"),
      join(ROOT, "admin-web/src/tabs/UiBrandingTab.tsx"),
      join(ROOT, "scripts/build-admin-web.mjs"),
    ];

    const hits: string[] = [];
    for (const absPath of targets) {
      const rel = relative(ROOT, absPath).replace(/\\/g, "/");
      const lines = readFileSync(absPath, "utf8").split(/\r?\n/);
      lines.forEach((line, idx) => {
        const match = LEGACY_ISHRAQA_HEX_RE.exec(line);
        if (match) {
          hits.push(`${rel}:${idx + 1}: ${match[0]}`);
        }
      });
    }

    expect(hits, `Legacy Ishraqa hex literals found:\n${hits.join("\n")}`).toEqual([]);
  });
});
