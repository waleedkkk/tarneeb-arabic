import { describe, expect, it } from "vitest";
import {
  buildCouncilLeaderboard,
  COUNCIL_RIVALS,
  extractPublicProgressMeta,
  sanitizePublicDisplayName,
} from "../lib/tarneeb/leaderboard/council";
import { AVAILABLE_AI_PERSONA_IDS } from "../lib/tarneeb/personas";
import { getGlobalLeaderboard } from "../server/db";
import { appRouter } from "../server/routers";

describe("لوحة المتصدرين — ترتيب المجلس والتعقيم العام", () => {
  it("تضم شخصيات المجلس السبع الفريدة وترتّب اللاعب بدقة مع حساب XP المتبقي", () => {
    expect(COUNCIL_RIVALS).toHaveLength(7);
    for (const id of AVAILABLE_AI_PERSONA_IDS) {
      expect(COUNCIL_RIVALS.some((r) => r.personaId === id)).toBe(true);
    }

    // لاعب جديد بـ 40 XP -> المركز 8 خلف ليان (220 XP)
    const rookie = buildCouncilLeaderboard({
      displayName: "كريم",
      avatarKey: "male",
      avatarFrame: null,
      totalXp: 40,
      streak: 1,
    });
    expect(rookie.entries).toHaveLength(8);
    expect(rookie.selfEntry.rank).toBe(8);
    expect(rookie.nextRival?.displayName).toBe("ليان");
    expect(rookie.xpToNextRival).toBe(180);

    // عند التساوي في النقاط مع ليان (220 XP) يتقدّم اللاعب البشري للمركز 7
    const tied = buildCouncilLeaderboard({
      displayName: "كريم",
      avatarKey: "male",
      avatarFrame: null,
      totalXp: 220,
      streak: 2,
    });
    expect(tied.selfEntry.rank).toBe(7);
    expect(tied.nextRival?.displayName).toBe("وليد");

    // لاعب متفوّق على الجميع (20000 XP) -> المركز 1 بلا خصم تالٍ
    const top = buildCouncilLeaderboard({
      displayName: "كريم",
      avatarKey: "male",
      avatarFrame: "diamond",
      totalXp: 20000,
      streak: 30,
    });
    expect(top.selfEntry.rank).toBe(1);
    expect(top.nextRival).toBeNull();
    expect(top.xpToNextRival).toBe(0);
  });

  it("يعقّم الأسماء وبيانات التقدّم العامة دون تسريب بريد إلكتروني أو حقول غير صالحة", () => {
    expect(sanitizePublicDisplayName("أحمد", "ahmed@example.com")).toBe("أحمد");
    expect(sanitizePublicDisplayName(null, "player123@example.com")).toBe("player123");
    expect(sanitizePublicDisplayName("", "")).toBe("لاعب طرنيب");

    expect(extractPublicProgressMeta(JSON.stringify({ avatarFrame: "gold", streak: 5, email: "secret@x.com" }))).toEqual({
      avatarFrame: "gold",
      streak: 5,
    });
    expect(extractPublicProgressMeta(JSON.stringify({ avatarFrame: "hacked", streak: -3 }))).toEqual({
      avatarFrame: null,
      streak: 0,
    });
    expect(extractPublicProgressMeta("not-json")).toEqual({
      avatarFrame: null,
      streak: 0,
    });
  });

  it("يعيد مسار السيرفر tarneeb.getLeaderboard استجابة آمنة للضيوف عند غياب قاعدة البيانات ويرفض حدودًا غير صالحة", async () => {
    const dbRes = await getGlobalLeaderboard(25, null);
    expect(dbRes).toEqual({ available: false, entries: [], myEntry: null });

    const caller = appRouter.createCaller({
      user: null,
      req: {} as never,
      res: {} as never,
    });
    const res = await caller.tarneeb.getLeaderboard({ limit: 10 });
    expect(res).toEqual({ available: false, entries: [], myEntry: null });

    await expect(caller.tarneeb.getLeaderboard({ limit: 0 })).rejects.toThrow();
    await expect(caller.tarneeb.getLeaderboard({ limit: 51 })).rejects.toThrow();
  });

  it("يتخطّى عميل اللوحة العالمية الشبكة على الأصيل دون apiBaseUrl ويسمح بالمسار النسبي على الويب", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const clientSource = readFileSync(join(process.cwd(), "lib/tarneeb/leaderboard/client.ts"), "utf8");
    expect(clientSource).toContain("if (!options.apiBaseUrl && !options.webCookieAuth)");
  });
});
