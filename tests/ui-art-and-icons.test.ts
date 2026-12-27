import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { BADGE_DEFS } from "../lib/tarneeb/achievements";
import { EMOTE_PACKS } from "../lib/tarneeb/chat/emote-packs";
import { resolveResultBackdropMood, resolveRoundOutcomeArtKey } from "../lib/tarneeb/ui-art";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

describe("سجل الشارات والأيقونات الملكية (المرحلة ب)", () => {
  it("كل require() في lib/tarneeb/ui-art.ts يشير إلى ملف موجود وغير فارغ", () => {
    const src = read("lib/tarneeb/ui-art.ts");
    const matches = [...src.matchAll(/require\("([^"]+)"\)/g)];
    expect(matches.length).toBeGreaterThanOrEqual(30);
    for (const [, relPath] of matches) {
      const absPath = join(root, "lib/tarneeb", relPath);
      expect(existsSync(absPath), relPath).toBe(true);
      expect(statSync(absPath).size, relPath).toBeGreaterThan(0);
    }
  });

  it("يغطي جميع الإنجازات الثمانية وجميع حزم التعبيرات الأربع والأوسمة والميداليات وخلفيات النتيجة", () => {
    const src = read("lib/tarneeb/ui-art.ts");
    for (const def of BADGE_DEFS) {
      expect(src, def.id).toContain(`case "${def.id}":`);
      expect(existsSync(join(root, `assets/images/badges/achievement-${def.id}.png`))).toBe(true);
    }
    for (const pack of EMOTE_PACKS) {
      expect(src, pack.id).toContain(`case "${pack.id}":`);
      expect(existsSync(join(root, `assets/images/badges/pack-${pack.id}.png`))).toBe(true);
    }
    for (const rank of [1, 2, 3]) {
      expect(existsSync(join(root, `assets/images/badges/rank-${rank}.png`))).toBe(true);
    }
    for (const name of [
      "badge-locked.png",
      "icon-campaign.png",
      "icon-puzzle.png",
      "icon-leaderboard.png",
      "icon-streak-flame.png",
      "icon-royal-crown.png",
      "outcome-contract-made.png",
      "outcome-contract-broken.png",
      "outcome-opponent-made.png",
      "outcome-opponent-broken.png",
      "outcome-match-defeat.png",
    ]) {
      expect(existsSync(join(root, "assets/images/badges", name)), name).toBe(true);
    }
    for (const bg of [
      "match-victory-bg.jpg",
      "match-defeat-bg.jpg",
      "round-win-bg.jpg",
      "round-loss-bg.jpg",
    ]) {
      const abs = join(root, "assets/images/result", bg);
      expect(existsSync(abs), bg).toBe(true);
      expect(statSync(abs).size, bg).toBeGreaterThan(0);
    }
  });

  it("resolveRoundOutcomeArtKey وresolveResultBackdropMood يميّزان حالات الجولات والمباراة", () => {
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 0, madeContract: true, matchWinner: "فريقك" })).toBe("match-victory");
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 1, madeContract: true, matchWinner: "الفريق المنافس" })).toBe("match-defeat");
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 0, madeContract: true, matchWinner: null })).toBe("contract-made");
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 0, madeContract: false, matchWinner: null })).toBe("contract-broken");
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 1, madeContract: true, matchWinner: null })).toBe("opponent-made");
    expect(resolveRoundOutcomeArtKey({ bidderTeam: 1, madeContract: false, matchWinner: null })).toBe("opponent-broken");

    expect(resolveResultBackdropMood({ isWin: true, isMatchEnd: true })).toBe("match-victory");
    expect(resolveResultBackdropMood({ isWin: false, isMatchEnd: true })).toBe("match-defeat");
    expect(resolveResultBackdropMood({ isWin: true, isMatchEnd: false })).toBe("round-win");
    expect(resolveResultBackdropMood({ isWin: false, isMatchEnd: false })).toBe("round-loss");
  });

  it("royal-icons.tsx يصدّر RoyalBadgeArt وRoyalSvgIcon بجميع الأيقونات الهندسية والنتيجة", () => {
    const src = read("components/tarneeb/royal-icons.tsx");
    expect(src).toMatch(/export\s+function\s+RoyalBadgeArt\b/);
    expect(src).toMatch(/export\s+function\s+RoyalSvgIcon\b/);
    for (const icon of [
      "chat",
      "scroll",
      "sound-on",
      "sound-off",
      "settings",
      "lock",
      "check",
      "globe",
      "trophy",
      "crown",
      "sparkle",
      "flame",
      "shield",
      "shield-crack",
      "replay",
      "home",
      "star-filled",
      "star-outline",
    ]) {
      expect(src, icon).toContain(`name === "${icon}"`);
    }
  });

  it("يربط الشاشات والنوافذ بـ RoyalBadgeArt وRoyalSvgIcon دون 🏆 في table.tsx", () => {
    const files = [
      "app/(tabs)/account.tsx",
      "app/(tabs)/index.tsx",
      "components/tarneeb/table.tsx",
      "components/tarneeb/leaderboard-card.tsx",
      "components/tarneeb/leaderboard-sheet.tsx",
      "components/tarneeb/campaign-sheet.tsx",
      "components/tarneeb/daily-puzzle-sheet.tsx",
      "components/tarneeb/challenges-sheet.tsx",
      "components/tarneeb/progression-card.tsx",
      "components/tarneeb/progression-section.tsx",
      "components/tarneeb/trick-history-modal.tsx",
      "components/tarneeb/chat-drawer.tsx",
    ];
    for (const file of files) {
      const src = read(file);
      expect(src, file).toMatch(/RoyalBadgeArt|RoyalSvgIcon/);
    }
    expect(read("components/tarneeb/table.tsx")).not.toContain("🏆");
  });
});
