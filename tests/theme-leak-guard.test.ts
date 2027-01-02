import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/tarneeb/game-context", () => ({
  useOptionalGame: () => null,
}));

vi.mock("../lib/tarneeb/remote-config", () => ({
  useRemoteGameConfig: () => null,
}));

import { APP_THEME_IDS, APP_THEMES } from "../lib/tarneeb/app-themes";

const ROOT = process.cwd();
const EXCLUDED_FILES = new Set([
  "app/+html.tsx",
  "app/admin.tsx",
  "components/diagnostic-error-boundary.tsx",
]);

const ALLOWLIST: Record<string, (styleKey: string) => boolean> = {
  // خلفيات ظهر الأوراق الفنية الثابتة وطبقة تعطيل الأوراق غير القابلة للعب
  "components/tarneeb/card.tsx": (key) => /^back/.test(key) || key === "disabledOverlay",
  // نبرة زمردية صريحة يختارها المشرف من لوحة التحكم
  "components/tarneeb/announcement-banner.tsx": (key) => key === "toneEmerald",
  // بطاقة ترويجية بنبرة زمردية صريحة يختارها المشرف
  "app/(tabs)/index.tsx": (key) => key === "promoCardEmerald",
  // حالة دلالية خضراء لتأكيد ضمان الطلب أثناء اللعب
  "components/tarneeb/table.tsx": (key) => key === "contractMeterSecured",
};

const LIGHT_TEXT_ALLOWLIST: Record<string, (styleKey: string) => boolean> = {
  // شرائط داكنة شبه شفافة ثابتة فوق بساط الطاولة داخل المعاينة الحية
  "components/tarneeb/settings-live-preview.tsx": (key) => key === "playerPillText" || key === "packLabel",
  // نصوص تراكب مسح QR فوق طبقة الكاميرا المعتمة rgba(0,0,0,0.4)
  "components/tarneeb/local-room-sheet.tsx": (key) =>
    key === "scannerEyebrow" || key === "scannerTitle" || key === "scannerHint" || key === "scannerHelp",
};

const EMERALD_HEX_RE = /#(?:0D2F24|0C3126|134939|2A4D3F|16624A|165943|0E3B2E|09221B|061813|114435|104233|04140E)\b/i;
const EMERALD_TOKEN_RE =
  /\b(?:APP_COLORS\.(?:ink|pine|moss|deepGreen)|APP_SURFACES\.(?:cardSurface|cardSurfaceElevated|cardSurfaceSubtle|segmentedTrack|screenVeil|headerSurface))\b/;
const LIGHT_TEXT_HEX_RE = /#(?:FFF8E7|FFFDF6|D9EEE4|B4D6C7|F5D889)\b/i;
const LIGHT_TEXT_TOKEN_RE = /\bAPP_COLORS\.(?:cream|goldPale|mint|mintPale)\b/;
const RGBA_RE = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*[\d.]+)?\s*\)/gi;
const OVERRIDE_HINT_RE =
  /\b(?:appTheme|resolvedTheme|theme|pack)\.|backgroundColor\s*:|border(?:Top|Bottom|Left|Right)?Color\s*:/;
const LIGHT_TEXT_OVERRIDE_HINT_RE = /\bcolor\s*:/;

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry);
    const st = statSync(abs);
    if (st.isDirectory()) {
      results.push(...collectTsxFiles(abs));
    } else if (entry.endsWith(".tsx")) {
      results.push(abs);
    }
  }
  return results;
}

function isEmeraldRgba(value: string): boolean {
  RGBA_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = RGBA_RE.exec(value)) !== null) {
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    if (g > b + 6 && g > r + 6 && g <= 115 && r <= 45) {
      return true;
    }
  }
  return false;
}

function findMatchingBrace(src: string, openIndex: number): number {
  let depth = 0;
  let inString: string | null = null;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = openIndex; i < src.length; i += 1) {
    const ch = src[i];
    const next = src[i + 1];

    if (inLineComment) {
      if (ch === "\n") inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (inString) {
      if (ch === "\\") {
        i += 1;
        continue;
      }
      if (ch === inString) inString = null;
      continue;
    }

    if (ch === "/" && next === "/") {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      inString = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function extractFlaggedEmeraldStyleKeys(src: string): Set<string> {
  const flagged = new Set<string>();
  const createRe = /StyleSheet\.create\s*\(\s*\{/g;
  let createMatch: RegExpExecArray | null;

  while ((createMatch = createRe.exec(src)) !== null) {
    const openBrace = src.indexOf("{", createMatch.index);
    const closeBrace = findMatchingBrace(src, openBrace);
    if (closeBrace < 0) continue;

    const body = src.slice(openBrace + 1, closeBrace);
    let idx = 0;
    while (idx < body.length) {
      const keyMatch = /\b([A-Za-z_]\w*)\s*:\s*\{/g;
      keyMatch.lastIndex = idx;
      const m = keyMatch.exec(body);
      if (!m) break;

      const styleKey = m[1];
      const entryOpen = m.index + m[0].length - 1;
      const entryClose = findMatchingBrace(body, entryOpen);
      if (entryClose < 0) break;

      const entryText = body.slice(entryOpen + 1, entryClose);
      idx = entryClose + 1;

      if (/backgroundColor\s*:\s*["']transparent["']/.test(entryText)) {
        continue;
      }

      const propRe = /\b(backgroundColor|border(?:Top|Bottom|Left|Right)?Color)\s*:\s*("[^"]*"|'[^']*'|[^,\n}]+)/g;
      let propMatch: RegExpExecArray | null;
      while ((propMatch = propRe.exec(entryText)) !== null) {
        const value = propMatch[2];
        if (EMERALD_TOKEN_RE.test(value) || EMERALD_HEX_RE.test(value) || isEmeraldRgba(value)) {
          flagged.add(styleKey);
          break;
        }
      }
    }
  }
  return flagged;
}

function extractFlaggedLightTextStyleKeys(src: string): Set<string> {
  const flagged = new Set<string>();
  const createRe = /StyleSheet\.create\s*\(\s*\{/g;
  let createMatch: RegExpExecArray | null;

  while ((createMatch = createRe.exec(src)) !== null) {
    const openBrace = src.indexOf("{", createMatch.index);
    const closeBrace = findMatchingBrace(src, openBrace);
    if (closeBrace < 0) continue;

    const body = src.slice(openBrace + 1, closeBrace);
    let idx = 0;
    while (idx < body.length) {
      const keyMatch = /\b([A-Za-z_]\w*)\s*:\s*\{/g;
      keyMatch.lastIndex = idx;
      const m = keyMatch.exec(body);
      if (!m) break;

      const styleKey = m[1];
      const entryOpen = m.index + m[0].length - 1;
      const entryClose = findMatchingBrace(body, entryOpen);
      if (entryClose < 0) break;

      const entryText = body.slice(entryOpen + 1, entryClose);
      idx = entryClose + 1;

      const propRe = /\bcolor\s*:\s*("[^"]*"|'[^']*'|[^,\n}]+)/g;
      let propMatch: RegExpExecArray | null;
      while ((propMatch = propRe.exec(entryText)) !== null) {
        const value = propMatch[1];
        if (LIGHT_TEXT_TOKEN_RE.test(value) || LIGHT_TEXT_HEX_RE.test(value)) {
          flagged.add(styleKey);
          break;
        }
      }
    }
  }
  return flagged;
}

function lineNumberAt(src: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (src.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractObjectBlock(src: string, constName: string): string {
  const idx = src.indexOf(constName);
  if (idx < 0) return "";
  const eqIdx = src.indexOf("=", idx);
  if (eqIdx < 0) return "";
  const openIdx = src.indexOf("{", eqIdx);
  if (openIdx < 0) return "";
  const closeIdx = findMatchingBrace(src, openIdx);
  if (closeIdx < 0) return "";
  return src.slice(openIdx, closeIdx + 1);
}

function findEmeraldLeaksInSource(relPath: string, src: string): string[] {
  const leaks: string[] = [];
  const flaggedKeys = extractFlaggedEmeraldStyleKeys(src);
  if (flaggedKeys.size === 0) return leaks;

  const allowFn = ALLOWLIST[relPath];
  const styleAttrRe = /\bstyle\s*=\s*\{/g;
  let attrMatch: RegExpExecArray | null;

  while ((attrMatch = styleAttrRe.exec(src)) !== null) {
    const openBrace = attrMatch.index + attrMatch[0].length - 1;
    const closeBrace = findMatchingBrace(src, openBrace);
    if (closeBrace < 0) continue;

    const expr = src.slice(openBrace + 1, closeBrace);
    const keyUseRe = /\bstyles\.([A-Za-z_]\w*)\b/g;
    let keyMatch: RegExpExecArray | null;

    while ((keyMatch = keyUseRe.exec(expr)) !== null) {
      const usedKey = keyMatch[1];
      if (!flaggedKeys.has(usedKey)) continue;
      if (allowFn?.(usedKey)) continue;

      const after = expr.slice(keyMatch.index + keyMatch[0].length);
      if (!OVERRIDE_HINT_RE.test(after)) {
        const line = lineNumberAt(src, attrMatch.index + keyMatch.index);
        leaks.push(`${relPath}:${line} [${usedKey}]`);
      }
    }
  }

  return leaks;
}

function findLightTextLeaksInSource(relPath: string, src: string): string[] {
  const leaks: string[] = [];
  const flaggedKeys = extractFlaggedLightTextStyleKeys(src);
  if (flaggedKeys.size === 0) return leaks;

  const allowFn = LIGHT_TEXT_ALLOWLIST[relPath];
  const styleAttrRe = /\b(?:style|[A-Za-z_]\w*Style)\s*=\s*\{/g;
  let attrMatch: RegExpExecArray | null;

  while ((attrMatch = styleAttrRe.exec(src)) !== null) {
    const openBrace = attrMatch.index + attrMatch[0].length - 1;
    const closeBrace = findMatchingBrace(src, openBrace);
    if (closeBrace < 0) continue;

    const expr = src.slice(openBrace + 1, closeBrace);
    const keyUseRe = /\bstyles\.([A-Za-z_]\w*)\b/g;
    let keyMatch: RegExpExecArray | null;

    while ((keyMatch = keyUseRe.exec(expr)) !== null) {
      const usedKey = keyMatch[1];
      if (!flaggedKeys.has(usedKey)) continue;
      if (allowFn?.(usedKey)) continue;

      const after = expr.slice(keyMatch.index + keyMatch[0].length);
      if (!LIGHT_TEXT_OVERRIDE_HINT_RE.test(after)) {
        const line = lineNumberAt(src, attrMatch.index + keyMatch.index);
        leaks.push(`${relPath}:${line} [${usedKey}]`);
      }
    }
  }

  return leaks;
}

describe("حارس منع تسرب ألوان الثيم الزمردي وضمان توافق الهويات المستقبلية", () => {
  it("Guard 1: لا توجد أسطح زمردية ثابتة غير مغطاة برموز useAppTheme() في app/ وcomponents/", () => {
    const files = [
      ...collectTsxFiles(join(ROOT, "app")),
      ...collectTsxFiles(join(ROOT, "components")),
    ];
    const leaks: string[] = [];

    for (const absPath of files) {
      const relPath = relative(ROOT, absPath).replace(/\\/g, "/");
      if (EXCLUDED_FILES.has(relPath)) continue;

      const src = readFileSync(absPath, "utf8");
      leaks.push(...findEmeraldLeaksInSource(relPath, src));
    }

    expect(leaks, `تم رصد أسطح زمردية ثابتة دون تغطية ديناميكية:\n${leaks.join("\n")}`).toEqual([]);
  });

  it("Guard 2: تطابق كامل لمفاتيح الرموز وتباين WCAG AA (>= 4.5:1) لكل هوية في APP_THEME_IDS", () => {
    const base = APP_THEMES.emerald;
    const baseColorKeys = Object.keys(base.colors).sort();
    const baseSurfaceKeys = Object.keys(base.surfaces).sort();
    const baseChromeKeys = Object.keys(base.chrome).sort();
    const baseStyleKeys = Object.keys(base.style).sort();
    const baseTokenKeys = Object.keys(base.tokens).sort();
    const isSixDigitHex = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

    for (const id of APP_THEME_IDS) {
      const theme = APP_THEMES[id];
      expect(Object.keys(theme.colors).sort(), `${id}.colors`).toEqual(baseColorKeys);
      expect(Object.keys(theme.surfaces).sort(), `${id}.surfaces`).toEqual(baseSurfaceKeys);
      expect(Object.keys(theme.chrome).sort(), `${id}.chrome`).toEqual(baseChromeKeys);
      expect(Object.keys(theme.style).sort(), `${id}.style`).toEqual(baseStyleKeys);
      expect(Object.keys(theme.tokens).sort(), `${id}.tokens`).toEqual(baseTokenKeys);

      if (id !== "emerald") {
        expect(theme.colors.ink, `${id}.colors.ink`).not.toBe(base.colors.ink);
        expect(theme.colors.pine, `${id}.colors.pine`).not.toBe(base.colors.pine);
        expect(theme.surfaces.cardSurface, `${id}.surfaces.cardSurface`).not.toBe(base.surfaces.cardSurface);
        expect(theme.surfaces.cardSurfaceElevated, `${id}.surfaces.cardSurfaceElevated`).not.toBe(base.surfaces.cardSurfaceElevated);
        expect(theme.surfaces.cardSurfaceSubtle, `${id}.surfaces.cardSurfaceSubtle`).not.toBe(base.surfaces.cardSurfaceSubtle);
        expect(theme.chrome.tabBarTop, `${id}.chrome.tabBarTop`).not.toBe(base.chrome.tabBarTop);
        expect(theme.chrome.modalSheetBg, `${id}.chrome.modalSheetBg`).not.toBe(base.chrome.modalSheetBg);
        expect(theme.chrome.switchTrackOff, `${id}.chrome.switchTrackOff`).not.toBe(base.chrome.switchTrackOff);
        expect(theme.chrome.memberActiveBorder, `${id}.chrome.memberActiveBorder`).not.toBe(base.chrome.memberActiveBorder);
      }

      const c = theme.colors;
      const t = theme.tokens;
      const pairs: [string, string, string][] = [
        ["cream on ink", c.cream, c.ink],
        ["goldPale on ink", c.goldPale, c.ink],
        ["mint on ink", c.mint, c.ink],
        ["mintPale on ink", c.mintPale, c.ink],
        ["gold on ink", c.gold, c.ink],
        ["night on gold", c.night, c.gold],
        ["cream on deepGreen", c.cream, c.deepGreen],
        ["cream on moss", c.cream, c.moss],
      ];
      const tokenPairs: [string, string, string][] = [
        ["tokens.textPrimary on tokens.background", t.textPrimary, t.background],
        ["tokens.textSecondary on tokens.background", t.textSecondary, t.background],
        ["tokens.textPrimary on tokens.surface", t.textPrimary, t.surface],
        ["tokens.textSecondary on tokens.surface", t.textSecondary, t.surface],
        ["tokens.primaryText on tokens.primary", t.primaryText, t.primary],
        ["tokens.secondaryText on tokens.secondary", t.secondaryText, t.secondary],
        ["tokens.danger on tokens.surface", t.danger, t.surface],
      ];
      for (const [label, fg, bg] of tokenPairs) {
        if (isSixDigitHex(fg) && isSixDigitHex(bg)) {
          pairs.push([label, fg, bg]);
        }
      }
      if (isSixDigitHex(theme.style.tabInactiveTint) && isSixDigitHex(theme.chrome.tabBarTop)) {
        pairs.push(["tabInactiveTint on tabBarTop", theme.style.tabInactiveTint, theme.chrome.tabBarTop]);
      }
      if (isSixDigitHex(theme.style.tabActiveTint) && isSixDigitHex(theme.style.tabActivePillBg)) {
        pairs.push(["tabActiveTint on tabActivePillBg", theme.style.tabActiveTint, theme.style.tabActivePillBg]);
      }
      for (const [label, fg, bg] of pairs) {
        expect(contrastRatio(fg, bg), `${id}: ${label}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("Guard 3: خلو الشاشات والمكوّنات المشتركة من شروط الثيم الثنائية", () => {
    const targets = [
      "app/(tabs)/index.tsx",
      "app/(tabs)/account.tsx",
      "app/(tabs)/stats.tsx",
      "app/(tabs)/rules.tsx",
      "app/(tabs)/settings.tsx",
      "components/tarneeb/home-majlis-stage.tsx",
      "components/tarneeb/progression-card.tsx",
      "components/tarneeb/progression-section.tsx",
      "components/account/account-management-section.tsx",
      "components/ui/royal-screen-shell.tsx",
      "components/ui/section-card.tsx",
      "components/ui/royal-tab-bar.tsx",
      "components/ui/tab-icons.tsx",
      "lib/tarneeb/ui-art.ts",
    ];
    const binaryBranchRe = /===\s*["'](?:emerald|sapphire|ishraqa)["']|!==\s*["'](?:emerald|sapphire|ishraqa)["']/;
    const violations: string[] = [];

    for (const rel of targets) {
      const src = readFileSync(join(ROOT, rel), "utf8");
      if (binaryBranchRe.test(src)) {
        violations.push(rel);
      }
    }
    expect(violations).toEqual([]);
  });

  it("Guard 4: تكافؤ الصور وHTML الإقلاع وCSS لوحة الإدارة وبيانات التسمية لكل هوية", () => {
    const uiArtSrc = readFileSync(join(ROOT, "lib/tarneeb/ui-art.ts"), "utf8");
    const bgBlock = extractObjectBlock(uiArtSrc, "HOME_MAJLIS_BG_LOADERS");
    const logoBlock = extractObjectBlock(uiArtSrc, "HOME_LOGO_LOADERS");
    const adminCss = readFileSync(join(ROOT, "admin-web/src/styles/admin.css"), "utf8");
    const uiBrandingSrc = readFileSync(join(ROOT, "admin-web/src/tabs/UiBrandingTab.tsx"), "utf8");
    const metaBlock = extractObjectBlock(uiBrandingSrc, "APP_THEME_META");
    const htmlSrc = readFileSync(join(ROOT, "app/+html.tsx"), "utf8");

    for (const id of APP_THEME_IDS) {
      expect(bgBlock, `HOME_MAJLIS_BG_LOADERS.${id}`).toContain(`${id}:`);
      expect(logoBlock, `HOME_LOGO_LOADERS.${id}`).toContain(`${id}:`);
      expect(adminCss, `admin.css .adm-preview-box--${id}`).toContain(`.adm-preview-box--${id}`);
      expect(metaBlock, `APP_THEME_META.${id}`).toContain(`${id}:`);
      if (id !== "emerald") {
        expect(adminCss, `admin.css [data-admin-theme="${id}"]`).toContain(`[data-admin-theme="${id}"]`);
        expect(htmlSrc, `+html.tsx html[data-app-theme="${id}"]`).toContain(`html[data-app-theme="${id}"]`);
      }
    }
  });

  it("Guard 5: إقلاع بلا وميض زمردي في اللعبة ولوحة التحكم عبر /api/boot-theme.js والتمهيد غير الحاجز", () => {
    const serverSrc = readFileSync(join(ROOT, "server/_core/index.ts"), "utf8");
    expect(serverSrc).toContain('"/api/boot-theme.js"');
    expect(serverSrc).toContain("stale-while-revalidate");
    expect(serverSrc).toContain("__TAR_NEEB_SERVER_THEME__");
    expect(serverSrc).toContain("__TAR_NEEB_APPLY_BOOT_THEME__");

    const htmlSrc = readFileSync(join(ROOT, "app/+html.tsx"), "utf8");
    const bootScriptIdx = htmlSrc.indexOf('<script src="/api/boot-theme.js" async');
    const styleIdx = htmlSrc.indexOf("<style>");
    const bodyIdx = htmlSrc.indexOf("<body>");
    const dataAttrIdx = htmlSrc.indexOf('setAttribute("data-app-theme",resolved)');
    expect(bootScriptIdx).toBeGreaterThan(-1);
    expect(styleIdx).toBeGreaterThan(bootScriptIdx);
    expect(bodyIdx).toBeGreaterThan(styleIdx);
    expect(dataAttrIdx).toBeGreaterThan(bootScriptIdx);
    expect(dataAttrIdx).toBeLessThan(styleIdx);
    expect(htmlSrc).toContain('html[data-app-theme="emerald"]');
    const unscopedHtmlBody = htmlSrc.match(/html,body\{[^}]+\}/)?.[0] ?? "";
    expect(unscopedHtmlBody).not.toContain("APP_COLORS.deepGreen");
    expect(unscopedHtmlBody).not.toContain("#09221B");
    expect(unscopedHtmlBody).toContain("#070B14");

    const adminBuildSrc = readFileSync(join(ROOT, "scripts/build-admin-web.mjs"), "utf8");
    const adminBootIdx = adminBuildSrc.indexOf('<script src="/api/boot-theme.js"></script>');
    const adminStyleIdx = adminBuildSrc.indexOf("<style>", adminBootIdx);
    expect(adminBootIdx).toBeGreaterThan(-1);
    expect(adminStyleIdx).toBeGreaterThan(adminBootIdx);
    expect(adminBuildSrc).toContain("__TAR_NEEB_SERVER_THEME__");
    expect(adminBuildSrc).toContain('html[data-admin-theme="emerald"]');
    const unscopedAdminBoot = adminBuildSrc.match(/\.adm-boot\{[^}]+\}/)?.[0] ?? "";
    expect(unscopedAdminBoot).not.toContain("#09221B");
    expect(unscopedAdminBoot).toContain("#070B14");

    const remoteCfgSrc = readFileSync(join(ROOT, "lib/tarneeb/remote-config.tsx"), "utf8");
    expect(remoteCfgSrc).toContain("readInitialWebRemoteConfig");
    expect(remoteCfgSrc).toContain("__TAR_NEEB_SERVER_THEME__");

    const adminThemeSrc = readFileSync(join(ROOT, "admin-web/src/lib/admin-theme.ts"), "utf8");
    expect(adminThemeSrc).toContain("__TAR_NEEB_SERVER_THEME__");
  });

  it("Guard 6: لا توجد نصوص فاتحة ثابتة غير مغطاة برموز useAppTheme() في app/ وcomponents/", () => {
    const files = [
      ...collectTsxFiles(join(ROOT, "app")),
      ...collectTsxFiles(join(ROOT, "components")),
    ];
    const leaks: string[] = [];

    for (const absPath of files) {
      const relPath = relative(ROOT, absPath).replace(/\\/g, "/");
      if (EXCLUDED_FILES.has(relPath)) continue;

      const src = readFileSync(absPath, "utf8");
      leaks.push(...findLightTextLeaksInSource(relPath, src));
    }

    expect(leaks, `تم رصد نصوص فاتحة ثابتة دون تغطية ديناميكية:\n${leaks.join("\n")}`).toEqual([]);
  });

  it("Guard regression: كشف ترتيب التغطية وتفادي طمس appTheme في section-card.tsx وtrick-history-modal.tsx", () => {
    const lateSurfaceSample = `
      const styles = StyleSheet.create({
        card: { backgroundColor: APP_SURFACES.cardSurface },
        cardFeatured: { backgroundColor: APP_SURFACES.cardSurfaceElevated, borderColor: APP_SURFACES.cardBorderStrong },
      });
      const el = <View style={[styles.card, { backgroundColor: appTheme.surfaces.cardSurface }, featured && styles.cardFeatured]} />;
    `;
    expect(findEmeraldLeaksInSource("synthetic/card.tsx", lateSurfaceSample)).toEqual([
      expect.stringContaining("[cardFeatured]"),
    ]);

    const lateLightTextSample = `
      const styles = StyleSheet.create({
        name: { color: APP_COLORS.mintPale },
        winner: { color: APP_COLORS.goldPale },
      });
      const el = <Text style={[styles.name, { color: appTheme.colors.goldPale }, isWinner && styles.winner]} />;
    `;
    expect(findLightTextLeaksInSource("synthetic/name.tsx", lateLightTextSample)).toEqual([
      expect.stringContaining("[winner]"),
    ]);

    const bareThemeSample = `
      const styles = StyleSheet.create({
        label: { color: APP_COLORS.cream },
      });
      const el = <Text style={[styles.label, { backgroundColor: appTheme.surfaces.pillSurface }]} />;
    `;
    expect(findLightTextLeaksInSource("synthetic/label.tsx", bareThemeSample)).toEqual([
      expect.stringContaining("[label]"),
    ]);

    const sectionCardSrc = readFileSync(join(ROOT, "components/ui/section-card.tsx"), "utf8");
    const cardFeaturedBlock = sectionCardSrc.match(/cardFeatured:\s*\{[^}]*\}/)?.[0] ?? "";
    expect(cardFeaturedBlock).not.toMatch(/\bbackgroundColor\s*:/);
    expect(cardFeaturedBlock).not.toMatch(/\bborderColor\s*:/);
    expect(sectionCardSrc.indexOf("featured && styles.cardFeatured")).toBeLessThan(
      sectionCardSrc.indexOf("backgroundColor: featured ? appTheme.surfaces.cardSurfaceElevated"),
    );

    const trickHistorySrc = readFileSync(join(ROOT, "components/tarneeb/trick-history-modal.tsx"), "utf8");
    const winnerBlock = trickHistorySrc.match(/playPlayerNameWinner:\s*\{[^}]*\}/)?.[0] ?? "";
    expect(winnerBlock).not.toMatch(/\bcolor\s*:/);
    expect(trickHistorySrc.indexOf("isWinnerCard && styles.playPlayerNameWinner")).toBeLessThan(
      trickHistorySrc.indexOf("appTheme.colors.goldDeep"),
    );
  });
});
