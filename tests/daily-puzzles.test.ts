import { describe, expect, it } from "vitest";
import { chooseAiTrump } from "../lib/tarneeb/ai";
import { legalCards } from "../lib/tarneeb/engine";
import { getDailyPuzzle, getPuzzleById, PUZZLE_BANK } from "../lib/tarneeb/puzzles/bank";
import { getDailyPuzzleMeta, isValidPuzzleId, PUZZLE_COUNT, PUZZLE_META } from "../lib/tarneeb/puzzles/meta";
import {
  ARCHIVE_PUZZLE_XP,
  createInitialPuzzleState,
  DAILY_PUZZLE_XP_FIRST_TRY,
  DAILY_PUZZLE_XP_RETRY,
  getPuzzleSummary,
  isDailyPuzzleSolved,
  submitPuzzleAnswer,
} from "../lib/tarneeb/puzzles/state";
import { normalizePuzzleState } from "../lib/tarneeb/puzzles/storage";
import type { Trick } from "../lib/tarneeb/types";

describe("الألغاز اليومية — بنك الألغاز والمنطق الخالص", () => {
  it("يحتوي على 21 لغزًا فريدًا ومتنوعًا (لعب ومزايدة وطرنيب) دون تكرار أوراق وبإجابات قانونية", () => {
    expect(PUZZLE_BANK).toHaveLength(21);
    const ids = new Set(PUZZLE_BANK.map((p) => p.id));
    expect(ids.size).toBe(21);

    const playPuzzles = PUZZLE_BANK.filter((p) => p.kind === "play");
    const bidPuzzles = PUZZLE_BANK.filter((p) => p.kind === "bid");
    const trumpPuzzles = PUZZLE_BANK.filter((p) => p.kind === "trump");
    expect(playPuzzles.length).toBeGreaterThanOrEqual(10);
    expect(bidPuzzles.length).toBeGreaterThanOrEqual(5);
    expect(trumpPuzzles.length).toBeGreaterThanOrEqual(5);

    for (const puzzle of PUZZLE_BANK) {
      expect(puzzle.options.some((opt) => opt.id === puzzle.correctOptionId), puzzle.id).toBe(true);
      expect(puzzle.hint.length, puzzle.id).toBeGreaterThan(5);
      expect(puzzle.explanation.length, puzzle.id).toBeGreaterThan(10);

      // لا توجد أوراق مكررة بين اليد والطاولة
      const seenCardIds = new Set<string>();
      for (const card of puzzle.hand) {
        expect(seenCardIds.has(card.id), `${puzzle.id} dup ${card.id}`).toBe(false);
        seenCardIds.add(card.id);
      }
      for (const play of puzzle.tablePlays ?? []) {
        expect(seenCardIds.has(play.card.id), `${puzzle.id} table dup ${play.card.id}`).toBe(false);
        seenCardIds.add(play.card.id);
      }

      if (puzzle.kind === "play") {
        const trick: Trick = {
          leaderId: 0,
          leadSuit: puzzle.leadSuit ?? null,
          plays: (puzzle.tablePlays ?? []).map((p, idx) => ({ playerId: idx as 0 | 1 | 2 | 3, card: p.card })),
        };
        const legal = legalCards(puzzle.hand, trick);
        expect(legal.some((card) => card.id === puzzle.correctOptionId), `${puzzle.id} legal`).toBe(true);
      } else {
        // ألغاز المزايدة والطرنيب تعرض يدًا كاملة من 13 ورقة
        expect(puzzle.hand, puzzle.id).toHaveLength(13);
      }

      if (puzzle.kind === "trump") {
        // اختيار الطرنيب الصحيح يتطابق مع اختيار الذكاء الخبير المتوازن
        expect(chooseAiTrump(puzzle.hand, "خبير", "متوازن"), puzzle.id).toBe(puzzle.correctOptionId);
      }
    }
  });

  it("يختار لغز اليوم بشكل حتمي ويدور على جميع الألغاز الـ 21 في 21 يومًا متتاليًا", () => {
    const first = getDailyPuzzle("2026-12-23");
    const repeat = getDailyPuzzle("2026-12-23");
    expect(repeat.id).toBe(first.id);

    const picked = new Set<string>();
    const start = Date.UTC(2026, 11, 1);
    for (let i = 0; i < PUZZLE_BANK.length; i += 1) {
      const d = new Date(start + i * 86_400_000);
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
      picked.add(getDailyPuzzle(key).id);
    }
    expect(picked.size).toBe(PUZZLE_BANK.length);
  });

  it("يمنح +40 XP من المحاولة الأولى للغز اليوم و+20 XP بعد خطأ، دون تكرار في نفس اليوم، ويبني سلسلة الأيام", () => {
    let state = createInitialPuzzleState();
    const day1 = "2026-12-22";
    const puzzle1 = getDailyPuzzle(day1);

    // حل اليوم 1 من المحاولة الأولى -> +40 XP وسلسلة 1
    const res1 = submitPuzzleAnswer(state, {
      puzzleId: puzzle1.id,
      optionId: puzzle1.correctOptionId,
      isDailyMode: true,
      dayKey: day1,
    });
    state = res1.state;
    expect(res1.correct).toBe(true);
    expect(res1.firstTryDaily).toBe(true);
    expect(res1.xpAwarded).toBe(DAILY_PUZZLE_XP_FIRST_TRY);
    expect(res1.streakIncreased).toBe(true);
    expect(state.streak).toBe(1);
    expect(isDailyPuzzleSolved(state, day1)).toBe(true);

    // إعادة حل لغز اليوم نفسه لا تمنح XP مجددًا
    const dup = submitPuzzleAnswer(state, {
      puzzleId: puzzle1.id,
      optionId: puzzle1.correctOptionId,
      isDailyMode: true,
      dayKey: day1,
    });
    expect(dup.xpAwarded).toBe(0);
    expect(dup.state.streak).toBe(1);

    // اليوم 2: محاولة خاطئة ثم صحيحة -> +20 XP وسلسلة 2
    const day2 = "2026-12-23";
    const puzzle2 = getDailyPuzzle(day2);
    const wrongOption = puzzle2.options.find((o) => o.id !== puzzle2.correctOptionId)!;
    const miss = submitPuzzleAnswer(state, {
      puzzleId: puzzle2.id,
      optionId: wrongOption.id,
      isDailyMode: true,
      dayKey: day2,
    });
    state = miss.state;
    expect(miss.correct).toBe(false);
    expect(miss.xpAwarded).toBe(0);
    expect(state.dailyWrongAttempts).toBe(1);

    const res2 = submitPuzzleAnswer(state, {
      puzzleId: puzzle2.id,
      optionId: puzzle2.correctOptionId,
      isDailyMode: true,
      dayKey: day2,
    });
    state = res2.state;
    expect(res2.correct).toBe(true);
    expect(res2.firstTryDaily).toBe(false);
    expect(res2.xpAwarded).toBe(DAILY_PUZZLE_XP_RETRY);
    expect(state.streak).toBe(2);
    expect(state.bestStreak).toBe(2);

    // فجوة يومين تعيد السلسلة إلى 1 مع الحفاظ على bestStreak = 2
    const day5 = "2026-12-26";
    const puzzle5 = getDailyPuzzle(day5);
    const res5 = submitPuzzleAnswer(state, {
      puzzleId: puzzle5.id,
      optionId: puzzle5.correctOptionId,
      isDailyMode: true,
      dayKey: day5,
    });
    state = res5.state;
    expect(state.streak).toBe(1);
    expect(state.bestStreak).toBe(2);
  });

  it("يمنح +15 XP لأول حل للغز من الأرشيف مرة واحدة فقط دون تعديل سلسلة اليوم", () => {
    let state = createInitialPuzzleState();
    const today = "2026-12-23";
    const daily = getDailyPuzzle(today);
    const archivePuzzle = PUZZLE_BANK.find((p) => p.id !== daily.id)!;

    const first = submitPuzzleAnswer(state, {
      puzzleId: archivePuzzle.id,
      optionId: archivePuzzle.correctOptionId,
      isDailyMode: false,
      dayKey: today,
    });
    state = first.state;
    expect(first.correct).toBe(true);
    expect(first.xpAwarded).toBe(ARCHIVE_PUZZLE_XP);
    expect(state.streak).toBe(0);
    expect(getPuzzleSummary(state, today).solvedCount).toBe(1);
    expect(getPuzzleSummary(state, today).dailySolved).toBe(false);

    const second = submitPuzzleAnswer(state, {
      puzzleId: archivePuzzle.id,
      optionId: archivePuzzle.correctOptionId,
      isDailyMode: false,
      dayKey: today,
    });
    expect(second.xpAwarded).toBe(0);
  });

  it("يطبع البيانات التالفة بأمان ويتجاهل المعرّفات والتواريخ غير الصالحة", () => {
    expect(normalizePuzzleState(null)).toBeNull();
    expect(normalizePuzzleState({ schemaVersion: 2 })).toBeNull();

    const normalized = normalizePuzzleState({
      schemaVersion: 1,
      streak: 3,
      bestStreak: 1,
      lastSolvedDay: "2026-12-23",
      solvedIds: ["p01", "p01", "unknown-id", 123],
      dailyRewardedDays: ["2026-12-23", "not-a-date"],
      dailyAttemptDay: "2026-99-99",
      dailyWrongAttempts: -4,
      totalSolvedCount: 0,
    });
    expect(normalized).not.toBeNull();
    expect(normalized!.solvedIds).toEqual(["p01"]);
    expect(normalized!.dailyRewardedDays).toEqual(["2026-12-23"]);
    expect(normalized!.bestStreak).toBe(3);
    expect(normalized!.dailyAttemptDay).toBeNull();
    expect(normalized!.dailyWrongAttempts).toBe(0);
    expect(normalized!.totalSolvedCount).toBe(1);
    expect(getPuzzleById("p01")).toBeDefined();
  });

  it("يتطابق فهرس PUZZLE_META الخفيف تمامًا (1:1) مع PUZZLE_BANK في المعرفات والعناوين والإجابات واختيار لغز اليوم", () => {
    expect(PUZZLE_COUNT).toBe(PUZZLE_BANK.length);
    expect(PUZZLE_META).toHaveLength(PUZZLE_BANK.length);

    for (let i = 0; i < PUZZLE_BANK.length; i += 1) {
      const full = PUZZLE_BANK[i];
      const meta = PUZZLE_META[i];
      expect(meta).toEqual({
        id: full.id,
        index: full.index,
        title: full.title,
        correctOptionId: full.correctOptionId,
      });
      expect(isValidPuzzleId(full.id)).toBe(true);
    }
    expect(isValidPuzzleId("non-existent-puzzle")).toBe(false);

    for (const dateKey of ["2026-12-01", "2026-12-15", "2026-12-29", "2027-01-10"]) {
      expect(getDailyPuzzleMeta(dateKey).id).toBe(getDailyPuzzle(dateKey).id);
      const customCfg = {
        dailyXpFirstTry: 40,
        dailyXpRetry: 20,
        archiveXp: 15,
        featuredPuzzleId: null,
        disabledPuzzleIds: ["p01", "p02", "p05"],
      };
      expect(getDailyPuzzleMeta(dateKey, customCfg).id).toBe(getDailyPuzzle(dateKey, customCfg).id);
    }
  });
});
