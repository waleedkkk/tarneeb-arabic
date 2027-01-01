/**
 * مخطط التحقق المشترك (zod) لحالة التقدّم — خالص بلا React Native أو AsyncStorage
 * حتى يُحزَم داخل السيرفر (esbuild) دون أي تسرب للعميل.
 */
import { z } from "zod";
import { getChallenge } from "./challenges";
import { AVATAR_FRAME_IDS } from "./cosmetics";
import { MAX_COUNTED_MATCH_IDS, MAX_COUNTED_ROUND_KEYS } from "./state";

export const MAX_PROGRESS_BYTES = 16 * 1024;
export const MAX_TOTAL_XP = 10_000_000;
export const MAX_STREAK = 10_000;
export const MAX_DAY_XP = 100_000;
export const MAX_ROUND_STREAK = 100_000;
export const MAX_TIMESTAMP_MS = 4_102_444_800_000;

const DAY_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEK_KEY_RE = /^W-\d{4}-\d{2}-\d{2}$/;

export function isValidCalendarDay(key: string): boolean {
  if (!DAY_KEY_RE.test(key)) return false;
  const [y, m, d] = key.split("-").map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function isValidWeekKey(key: string): boolean {
  return WEEK_KEY_RE.test(key) && isValidCalendarDay(key.slice(2));
}

const CalendarDaySchema = z.string().refine(isValidCalendarDay, { message: "Invalid calendar day key" });
const WeekKeySchema = z.string().refine(isValidWeekKey, { message: "Invalid week key" });

export const ChallengeProgressSchema = z
  .object({
    id: z.string().min(1).max(64).refine((id) => Boolean(getChallenge(id)), { message: "Unknown challenge id" }),
    progress: z.number().int().min(0).max(1000),
    completed: z.boolean(),
  })
  .strict()
  .superRefine((entry, ctx) => {
    const def = getChallenge(entry.id);
    if (!def) return;
    if (entry.progress > def.target) {
      ctx.addIssue({
        code: "custom",
        path: ["progress"],
        message: "Challenge progress exceeds target",
      });
    }
  });

export const ProgressionStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    totalXp: z.number().int().min(0).max(MAX_TOTAL_XP),
    seededAt: z.number().int().min(0).max(MAX_TIMESTAMP_MS).nullable(),
    lastActiveDay: CalendarDaySchema.nullable(),
    streak: z.number().int().min(0).max(MAX_STREAK),
    bestStreak: z.number().int().min(0).max(MAX_STREAK),
    freezeWeek: WeekKeySchema.nullable(),
    day: z
      .object({
        key: CalendarDaySchema,
        xp: z.number().int().min(0).max(MAX_DAY_XP),
        challenges: z.array(ChallengeProgressSchema).min(1).max(5),
        allBonusClaimed: z.boolean().optional(),
      })
      .strict()
      .nullable(),
    week: z
      .object({
        key: WeekKeySchema,
        challenge: ChallengeProgressSchema,
      })
      .strict()
      .nullable(),
    countedRoundKeys: z.array(z.string().min(1).max(128)).max(MAX_COUNTED_ROUND_KEYS),
    countedMatchIds: z.array(z.string().min(1).max(128)).max(MAX_COUNTED_MATCH_IDS),
    bests: z
      .object({
        bestBidMade: z.number().int().min(0).max(13),
        bestRoundWinStreak: z.number().int().min(0).max(MAX_ROUND_STREAK),
        currentRoundWinStreak: z.number().int().min(0).max(MAX_ROUND_STREAK),
        mostXpInDay: z.number().int().min(0).max(MAX_DAY_XP),
      })
      .strict(),
    avatarFrame: z.enum(AVATAR_FRAME_IDS).nullable().optional().transform((v) => v ?? null),
    attendance: z
      .object({
        cycleDay: z.number().int().min(0).max(7),
        lastClaimDay: CalendarDaySchema.nullable(),
        totalClaims: z.number().int().min(0).max(100_000),
      })
      .strict()
      .optional(),
    adminRevision: z.number().int().min(0).max(1_000_000).optional(),
  })
  .strict();
