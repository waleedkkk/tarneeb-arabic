import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PLAYER_TITLE_DEFS,
  resolveTitleLabelByKey,
  titleKeyFromRewardId,
} from "../lib/tarneeb/player-titles";
import { resolveRewardEquipAction } from "../lib/tarneeb/progression/cosmetics";
import { REWARDS } from "../lib/tarneeb/progression/rewards";
import { getGlobalLeaderboard } from "../server/db";

const root = process.cwd();
const readSource = (relPath: string) => readFileSync(join(root, relPath), "utf8");

function makeMockDb(results: Array<unknown[]>) {
  let callIndex = 0;
  return {
    select: () => {
      const current = results[callIndex++] ?? [];
      const chain: Record<string, unknown> = {
        from: () => chain,
        leftJoin: () => chain,
        where: () => chain,
        orderBy: () => chain,
        limit: () => Promise.resolve(current),
        then: (resolve: (value: unknown[]) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve(current).then(resolve, reject),
      };
      return chain;
    },
  };
}

describe("Wave 1.3: title and cosmetic quick-equip helpers", () => {
  it("resolves every known title key to its Arabic label and returns null for empty or unknown keys", () => {
    for (const def of PLAYER_TITLE_DEFS) {
      expect(resolveTitleLabelByKey(def.key)).toBe(def.label);
    }
    expect(resolveTitleLabelByKey("  master  ")).toBe("المعلّم");
    expect(resolveTitleLabelByKey(null)).toBeNull();
    expect(resolveTitleLabelByKey(undefined)).toBeNull();
    expect(resolveTitleLabelByKey("")).toBeNull();
    expect(resolveTitleLabelByKey("unknown-title")).toBeNull();
  });

  it("maps title reward IDs back to player title keys and rejects non-title IDs", () => {
    expect(titleKeyFromRewardId("title-rising")).toBe("rising");
    expect(titleKeyFromRewardId("title-table-owner")).toBe("table-owner");
    expect(titleKeyFromRewardId("title-master")).toBe("master");
    expect(titleKeyFromRewardId("title-sheikh")).toBe("sheikh");
    expect(titleKeyFromRewardId("frame-gold")).toBeNull();
    expect(titleKeyFromRewardId("unknown")).toBeNull();
  });

  it("resolves an executable equip action for every built-in reward and null for unknown rewards", () => {
    for (const reward of REWARDS) {
      const action = resolveRewardEquipAction(reward);
      expect(action, `missing equip action for ${reward.id}`).not.toBeNull();
      expect(action?.kind).toBe(reward.kind);
    }
    expect(resolveRewardEquipAction({ id: "frame-missing", kind: "avatarFrame" })).toBeNull();
    expect(resolveRewardEquipAction({ id: "back-missing", kind: "cardBack" })).toBeNull();
    expect(resolveRewardEquipAction({ id: "theme-missing", kind: "themePack" })).toBeNull();
    expect(resolveRewardEquipAction({ id: "title-missing", kind: "title" })).toBeNull();
  });
});

describe("Wave 1.3: global leaderboard titles and avatar frames", () => {
  it("attaches resolved Arabic subtitle and avatarFrame to entries and myEntry, omitting invalid or null titleKey", async () => {
    const db = makeMockDb([
      [
        {
          userId: 10,
          totalXp: 5400,
          data: JSON.stringify({ avatarFrame: "gold", streak: 8 }),
          profileName: "رامي",
          avatarKey: "male",
          titleKey: "master",
          userName: "Rami",
        },
        {
          userId: 11,
          totalXp: 3200,
          data: JSON.stringify({ avatarFrame: "bronze", streak: 2 }),
          profileName: "سارة",
          avatarKey: "female",
          titleKey: null,
          userName: "Sara",
        },
        {
          userId: 12,
          totalXp: 1500,
          data: JSON.stringify({ avatarFrame: "silver", streak: 1 }),
          profileName: "طارق",
          avatarKey: "male",
          titleKey: "not-real-title",
          userName: "Tarek",
        },
      ],
      [
        {
          userId: 99,
          totalXp: 900,
          data: JSON.stringify({ avatarFrame: "diamond", streak: 4 }),
          profileName: "ندى",
          avatarKey: "female",
          titleKey: "sheikh",
          userName: "Nada",
        },
      ],
      [{ count: 3 }],
    ]);

    const res = await getGlobalLeaderboard(10, 99, db as never);
    expect(res.available).toBe(true);
    expect(res.entries).toHaveLength(3);
    expect(res.entries[0].subtitle).toBe("المعلّم");
    expect(res.entries[0].avatarFrame).toBe("gold");
    expect(res.entries[1].subtitle).toBeUndefined();
    expect(res.entries[1].avatarFrame).toBe("bronze");
    expect(res.entries[2].subtitle).toBeUndefined();
    expect(res.entries[2].avatarFrame).toBe("silver");

    expect(res.myEntry).not.toBeNull();
    expect(res.myEntry?.rank).toBe(4);
    expect(res.myEntry?.subtitle).toBe("شيخ الطرنيب");
    expect(res.myEntry?.avatarFrame).toBe("diamond");
  });
});

describe("Wave 1.3: UI wiring contracts", () => {
  it("renders titles and AvatarFrameRing on GameTable without elevation on seatAvatarFrameWrap", () => {
    const src = readSource("components/tarneeb/table.tsx");
    expect(src).toContain("AvatarFrameRing");
    expect(src).toContain("resolveTitleLabelByKey");
    expect(src).toContain("avatarFrame?: AvatarFrameId | null");
    expect(src).toContain("titleLabel={topTitleLabel}");
    expect(src).toContain("avatarFrame={humanAvatarFrame}");
    expect(src).toContain("titleLabel={humanTitleLabel}");
    expect(src).toContain("styles.seatTitleText");
    const wrapStyle = src.match(/seatAvatarFrameWrap:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(wrapStyle.length).toBeGreaterThan(0);
    expect(wrapStyle).not.toContain("elevation:");
  });

  it("displays titles and frames on leaderboard sheet and podium card", () => {
    const sheetSrc = readSource("components/tarneeb/leaderboard-sheet.tsx");
    expect(sheetSrc).toContain("resolveTitleLabelByKey(profile?.titleKey)");
    expect(sheetSrc).toContain("styles.metaTitleText");
    expect(sheetSrc).toContain("entry.subtitle");

    const cardSrc = readSource("components/tarneeb/leaderboard-card.tsx");
    expect(cardSrc).toContain("AvatarFrameRing");
    expect(cardSrc).toContain("resolveTitleLabelByKey(profile.titleKey)");
    expect(cardSrc).toContain("styles.podiumAvatarRing");
    expect(cardSrc).toContain("styles.podiumSubtitle");

    const indexSrc = readSource("app/(tabs)/index.tsx");
    expect(indexSrc).toContain("avatarFrame={game.settings.avatarFrame}");
    expect(indexSrc).toContain("avatarFrame: settings.avatarFrame ?? progressionState.avatarFrame");
  });

  it("adds quick-equip in LevelUpModal without introducing raw hex colors", () => {
    const src = readSource("components/tarneeb/level-up-modal.tsx");
    expect(src).toContain("resolveRewardEquipAction");
    expect(src).toContain("جهّز الآن");
    expect(src).toContain("✓ مُجهَّز");
    expect(src).toContain("event.stopPropagation?.()");
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}/);
  });

  it("exposes local frame picker inside GuestAccountShowcase while keeping AvatarFramePicker out of settings.tsx", () => {
    const accountSrc = readSource("app/(tabs)/account.tsx");
    const guestStart = accountSrc.indexOf("function GuestAccountShowcase(");
    const guestEnd = accountSrc.indexOf("\nfunction SyncStatus(", guestStart);
    const guestBlock = accountSrc.slice(guestStart, guestEnd);
    expect(guestBlock).toContain("<AvatarFramePicker");
    expect(guestBlock).toContain("<AvatarFrameRing");
    expect(guestBlock).toContain("updateSettings({ avatarFrame })");
    expect(guestBlock).toContain("setAvatarFrame(avatarFrame)");
    expect(accountSrc).not.toContain('alignItems: "flex-start"');

    const settingsSrc = readSource("app/(tabs)/settings.tsx");
    expect(settingsSrc).not.toContain("AvatarFramePicker");

    const editorSrc = readSource("components/account/profile-editor-sheet.tsx");
    expect(editorSrc).toContain("setAvatarFrame(avatarFrame)");

    const pickerSrc = readSource("components/account/avatar-frame-picker.tsx");
    expect(pickerSrc).toContain("على الطاولة وفي لوحة المتصدرين وصفحة الحساب");
  });
});
