import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const SHEET_PATH = join(ROOT, "components/tarneeb/online-lobby-sheet.tsx");
const STAGING_PATH = join(ROOT, "components/tarneeb/online-room-staging.tsx");

const BINARY_THEME_CHECK_RE = /===?\s*["'](?:emerald|sapphire|ishraqa)["']|!==?\s*["'](?:emerald|sapphire|ishraqa)["']/;
const BOT_WORD_AR_RE = /بوت/;
const BOT_WORD_EN_RE = /\bbot\b/i;

function readSource(path: string): string {
  return readFileSync(path, "utf8");
}

function extractTextInputTags(src: string): string[] {
  const tags: string[] = [];
  let cursor = 0;
  while (cursor < src.length) {
    const start = src.indexOf("<TextInput", cursor);
    if (start < 0) break;
    let i = start + "<TextInput".length;
    let braceDepth = 0;
    let inString: string | null = null;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (inString) {
        if (ch === "\\") {
          i += 1;
          continue;
        }
        if (ch === inString) inString = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        inString = ch;
        continue;
      }
      if (ch === "{") braceDepth += 1;
      else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
      else if (ch === ">" && braceDepth === 0) {
        tags.push(src.slice(start, i + 1));
        cursor = i + 1;
        break;
      }
    }
    if (i >= src.length) break;
  }
  return tags;
}

describe("واجهة الردهة الحيّة وتنسيق الغرفة (OnlineLobbySheet & OnlineRoomStaging)", () => {
  it("كلا الملفين يلتزمان بعقود useAppTheme وarabicRow وdirection ltr وplaceholderTextColor ومنع الشروط الثنائية", () => {
    for (const [label, path, expectedHook] of [
      ["online-lobby-sheet.tsx", SHEET_PATH, "useOnlineLobby("],
      ["online-room-staging.tsx", STAGING_PATH, "useOnlineRoom("],
    ] as const) {
      const src = readSource(path);
      expect(src, `${label}: ${expectedHook}`).toContain(expectedHook);
      if (label === "online-room-staging.tsx") {
        expect(src, `${label}: must not subscribe to full lobby snapshots`).not.toContain("useOnlineLobby(");
      }
      expect(src, `${label}: useAppTheme`).toContain("useAppTheme(");
      expect(src, `${label}: arabicRow`).toContain("arabicRow()");
      expect(src, `${label}: direction ltr`).toContain('direction: "ltr"');
      expect(src, `${label}: no binary theme branch`).not.toMatch(BINARY_THEME_CHECK_RE);

      const textInputs = extractTextInputTags(src);
      for (const tag of textInputs) {
        expect(tag, `${label}: TextInput missing placeholderTextColor={appTheme.colors.mint}`).toContain(
          "placeholderTextColor={appTheme.colors.mint}",
        );
      }
    }
  });

  it("عقد منع تسريب البوتات: لا يظهر لفظ بوت أو bot في أي نص واجهة", () => {
    for (const [label, path] of [
      ["online-lobby-sheet.tsx", SHEET_PATH],
      ["online-room-staging.tsx", STAGING_PATH],
    ] as const) {
      const src = readSource(path);
      expect(src, `${label}: must not contain Arabic word بوت`).not.toMatch(BOT_WORD_AR_RE);
      expect(src, `${label}: must not contain English word bot`).not.toMatch(BOT_WORD_EN_RE);
    }
  });

  it("OnlineLobbySheet يتضمن التبويبات الثلاثة وإنشاء الغرفة والانضمام بالرمز وزر الغرفة المحلية", () => {
    const src = readSource(SHEET_PATH);

    // Filter tabs
    expect(src).toContain("الكل");
    expect(src).toContain("مفتوحة");
    expect(src).toContain("قيد اللعب");

    // Room cards (open join CTA & live round/score display)
    expect(src).toContain("انضم الآن");
    expect(src).toContain("room.round");
    expect(src).toContain("room.scores");
    expect(src).toContain("room.occupiedCount");

    // Room creation options
    expect(src).toContain("عامة");
    expect(src).toContain("خاصة");
    expect(src).toMatch(/\b31\b/);
    expect(src).toMatch(/\b41\b/);
    expect(src).toMatch(/\b61\b/);
    expect(src).toContain("createRoom(");

    // Join by code & deep-link auto-join props
    expect(src).toContain("initialJoinCode");
    expect(src).toContain("initialJoinKey");
    expect(src).toContain("joinByCode(");
    expect(extractTextInputTags(src).length).toBeGreaterThanOrEqual(3);

    // Local room fallback & repo modal conventions
    expect(src).toContain("غرفة محلية (Wi-Fi / LAN)");
    expect(src).toContain("onOpenLocalRoom");
    expect(src).toContain("useWebModalEscape(");
    expect(src).toContain("WEB_MODAL_SHEET_FRAME");
    expect(src).toContain("resolveAvatarSource(");

    // Staging integration
    expect(src).toContain("OnlineRoomStaging");
  });

  it("OnlineRoomStaging يتضمن حجز المقاعد والرابط المباشر وQR والمشاركة وبدء المباراة", () => {
    const src = readSource(STAGING_PATH);

    // Required props & actions
    expect(src).toContain("onLeave");
    expect(src).toContain("onOpenAvailablePlayers");
    expect(src).toContain("toggleSeatReserve(");
    expect(src).toContain("startNow(");

    // Invite link, QR, Clipboard, Share
    expect(src).toContain("/?join=");
    expect(src).toContain("&k=");
    expect(src).toContain("<QRCode");
    expect(src).toContain("Clipboard.setStringAsync(");
    expect(src).toContain("Share.share(");

    // Required Arabic CTAs
    expect(src).toContain("دعوة من الردهة");
    expect(src).toContain("ابدأ المباراة الآن");
    expect(src).toContain("resolveAvatarSource(");
  });
});
