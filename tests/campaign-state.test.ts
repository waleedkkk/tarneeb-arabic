import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_MAX_STARS,
  CAMPAIGN_STAGES,
  getCampaignStage,
  getNextCampaignStage,
} from "../lib/tarneeb/campaign/stages";
import {
  applyCampaignMatchResult,
  computeCampaignStars,
  createInitialCampaignState,
  getCampaignSummary,
  isCampaignCompleted,
  isStageUnlocked,
} from "../lib/tarneeb/campaign/state";
import { normalizeCampaignState } from "../lib/tarneeb/campaign/storage";
import { summarizeCareer } from "../lib/tarneeb/career-stats";
import { AVAILABLE_AI_PERSONA_IDS } from "../lib/tarneeb/personas";
import { getUnlockedTitles, withCampaignTitle } from "../lib/tarneeb/player-titles";
import { applyBonusXp, createInitialProgression } from "../lib/tarneeb/progression/state";
import { createProgressionController } from "../lib/tarneeb/progression/controller";

describe("طور الحملة — رحلة المجلس (10 مراحل)", () => {
  it("يحتوي على 10 مراحل متدرجة تغطي الشخصيات السبع الفريدة + 3 زعماء بهدف 41", () => {
    expect(CAMPAIGN_STAGES).toHaveLength(10);
    expect(CAMPAIGN_MAX_STARS).toBe(30);

    const firstSevenFeatured = CAMPAIGN_STAGES.slice(0, 7).map((s) => s.featuredPersonaId);
    for (const id of AVAILABLE_AI_PERSONA_IDS) {
      expect(firstSevenFeatured).toContain(id);
    }

    for (const stage of CAMPAIGN_STAGES.slice(0, 7)) {
      expect(stage.boss).toBe(false);
      expect(stage.targetScore).toBe(31);
    }
    for (const stage of CAMPAIGN_STAGES.slice(7)) {
      expect(stage.boss).toBe(true);
      expect(stage.targetScore).toBe(41);
      expect(stage.aiLevel).toBe("خبير");
    }
    expect(getNextCampaignStage("stage-1")?.id).toBe("stage-2");
    expect(getNextCampaignStage("stage-10")).toBeNull();
  });

  it("يحسب النجوم (0..3) بدقة حسب الفوز وفارق النقاط والهدف", () => {
    expect(computeCampaignStars(28, 32, 31)).toBe(0);
    expect(computeCampaignStars(31, 31, 31)).toBe(0);
    expect(computeCampaignStars(31, 25, 31)).toBe(1);
    expect(computeCampaignStars(32, 22, 31)).toBe(2);
    expect(computeCampaignStars(35, 17, 31)).toBe(3);
    expect(computeCampaignStars(31, 14, 31)).toBe(3);
    expect(computeCampaignStars(41, 35, 41)).toBe(1);
    expect(computeCampaignStars(42, 30, 41)).toBe(2);
    expect(computeCampaignStars(42, 20, 41)).toBe(3);
  });

  it("يفتح المراحل بالتسلسل ويمنح XP عند أول فوز وعند تحسين النجوم فقط دون تكرار لنفس matchId", () => {
    let state = createInitialCampaignState();
    expect(isStageUnlocked(state, "stage-1")).toBe(true);
    expect(isStageUnlocked(state, "stage-2")).toBe(false);

    // خسارة المرحلة 1 لا تفتح المرحلة 2 ولا تمنح XP
    const loss = applyCampaignMatchResult(state, {
      stageId: "stage-1",
      matchId: "m-loss",
      scoreTeam0: 20,
      scoreTeam1: 31,
      targetScore: 31,
      at: 1000,
    });
    state = loss.state;
    expect(loss.outcome.won).toBe(false);
    expect(loss.outcome.starsEarned).toBe(0);
    expect(loss.outcome.xpAwarded).toBe(0);
    expect(isStageUnlocked(state, "stage-2")).toBe(false);

    // أول فوز بنجمة واحدة يمنح firstClearXp ويفتح المرحلة 2
    const stage1 = getCampaignStage("stage-1");
    const win1 = applyCampaignMatchResult(state, {
      stageId: "stage-1",
      matchId: "m-win-1",
      scoreTeam0: 31,
      scoreTeam1: 26,
      targetScore: 31,
      at: 2000,
    });
    state = win1.state;
    expect(win1.outcome.isFirstClear).toBe(true);
    expect(win1.outcome.starsEarned).toBe(1);
    expect(win1.outcome.xpAwarded).toBe(stage1.firstClearXp);
    expect(win1.outcome.unlockedNextStageId).toBe("stage-2");
    expect(isStageUnlocked(state, "stage-2")).toBe(true);

    // تكرار نفس matchId لا يمنح XP مجددًا
    const dup = applyCampaignMatchResult(state, {
      stageId: "stage-1",
      matchId: "m-win-1",
      scoreTeam0: 35,
      scoreTeam1: 10,
      targetScore: 31,
      at: 2500,
    });
    expect(dup.outcome.xpAwarded).toBe(0);

    // إعادة اللعب والفوز بـ 3 نجوم يمنح مكافأة النجمتين الجديدتين فقط
    const win3 = applyCampaignMatchResult(state, {
      stageId: "stage-1",
      matchId: "m-win-3",
      scoreTeam0: 36,
      scoreTeam1: 12,
      targetScore: 31,
      at: 3000,
    });
    state = win3.state;
    expect(win3.outcome.isFirstClear).toBe(false);
    expect(win3.outcome.isNewBestStars).toBe(true);
    expect(win3.outcome.starsEarned).toBe(3);
    expect(win3.outcome.xpAwarded).toBe(2 * stage1.starBonusXp);
    expect(state.stages["stage-1"].stars).toBe(3);
  });

  it("يفتح لقب «بطل المجلس» الحصري عند إتمام المرحلة 10", () => {
    let state = createInitialCampaignState();
    const emptyCareer = summarizeCareer([]);

    const beforeTitles = withCampaignTitle(getUnlockedTitles(emptyCareer, 1), isCampaignCompleted(state));
    expect(beforeTitles.find((t) => t.key === "council-champion")?.unlocked).toBe(false);

    for (const stage of CAMPAIGN_STAGES) {
      const res = applyCampaignMatchResult(state, {
        stageId: stage.id,
        matchId: `clear-${stage.id}`,
        scoreTeam0: stage.targetScore + 5,
        scoreTeam1: 10,
        targetScore: stage.targetScore,
        at: 5000 + stage.index,
      });
      state = res.state;
      if (stage.id === "stage-10") {
        expect(res.outcome.completedCampaignNow).toBe(true);
      }
    }

    expect(isCampaignCompleted(state)).toBe(true);
    const summary = getCampaignSummary(state);
    expect(summary.clearedStages).toBe(10);
    expect(summary.totalStars).toBe(30);
    expect(summary.completed).toBe(true);

    const afterTitles = withCampaignTitle(getUnlockedTitles(emptyCareer, 1), isCampaignCompleted(state));
    const champion = afterTitles.find((t) => t.key === "council-champion");
    expect(champion?.label).toBe("بطل المجلس");
    expect(champion?.unlocked).toBe(true);
  });

  it("يطبع ويطبّع الحالة المخزّنة بأمان ضد البيانات التالفة", () => {
    expect(normalizeCampaignState(null)).toBeNull();
    expect(normalizeCampaignState({ schemaVersion: 2 })).toBeNull();

    const normalized = normalizeCampaignState({
      schemaVersion: 1,
      stages: {
        "stage-1": { stars: 99, wins: 0, attempts: 0, bestMargin: -5, firstClearedAt: 1234.9, xpAwarded: false },
      },
      countedMatchIds: ["m1", "", 42],
      championUnlockedAt: null,
    });
    expect(normalized).not.toBeNull();
    expect(normalized!.stages["stage-1"].stars).toBe(3);
    expect(normalized!.stages["stage-1"].wins).toBe(1);
    expect(normalized!.stages["stage-1"].xpAwarded).toBe(true);
    expect(normalized!.stages["stage-2"].stars).toBe(0);
    expect(normalized!.countedMatchIds).toEqual(["m1"]);
  });

  it("يضيف applyBonusXp وgrantBonusXp نقاط الخبرة ويدعم الترقية السحابية دون كسر المخطط", async () => {
    const initial = createInitialProgression();
    const res = applyBonusXp(initial, { xp: 200, label: "رحلة المجلس · قمة المجلس", at: Date.UTC(2026, 11, 22) });
    expect(res.state.totalXp).toBe(200);
    expect(res.leveledUpTo).toBeGreaterThanOrEqual(2);
    expect(res.gains[0]?.kind).toBe("campaign");

    let savedXp = 0;
    let pushed = 0;
    const ctrl = createProgressionController({
      load: async () => null,
      save: async (s) => { savedXp = s.totalXp; },
      seedLegacy: async (s) => s,
      now: () => new Date(Date.UTC(2026, 11, 22)),
    });
    ctrl.subscribePush(() => { pushed += 1; });
    ctrl.grantBonusXp(150, "رحلة المجلس · مجلس البداية");
    await ctrl.hydrate();
    await ctrl.flush();
    expect(ctrl.getSnapshot().state.totalXp).toBe(150);
    expect(savedXp).toBe(150);
    expect(pushed).toBeGreaterThanOrEqual(1);
    ctrl.dispose();
  });
});
