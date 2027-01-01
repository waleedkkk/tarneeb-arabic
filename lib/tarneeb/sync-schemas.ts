/**
 * مخططات التحقق المشتركة (zod) ودوال دمج السجلات لمزامنة الحملة والألغاز وسجل الجولات.
 * خالصة بلا React Native أو AsyncStorage حتى تُحزَم داخل السيرفر (esbuild).
 */
import { z } from "zod";
import { CAMPAIGN_STAGES } from "./campaign/stages";
import { MAX_CAMPAIGN_MATCH_IDS, type CampaignState } from "./campaign/state";
import { isValidCalendarDay, MAX_STREAK, MAX_TIMESTAMP_MS } from "./progression/schema";
import { isValidPuzzleId } from "./puzzles/meta";
import { MAX_REWARDED_DAYS } from "./puzzles/state";
import type { PuzzleState } from "./puzzles/types";
import { SUITS, type RoundRecord } from "./types";

export const MAX_ROUND_STATS_BYTES = 48 * 1024;
export const MAX_ROUND_STATS_RECORDS = 100;
export const MAX_CAMPAIGN_BYTES = 16 * 1024;
export const MAX_PUZZLES_BYTES = 16 * 1024;

const CalendarDaySchema = z.string().refine(isValidCalendarDay, { message: "Invalid calendar day key" });
const TimestampSchema = z.number().int().min(0).max(MAX_TIMESTAMP_MS);

export const RoundRecordSchema = z
  .object({
    roundNumber: z.number().int().min(1).max(10_000),
    bid: z.number().int().min(7).max(13),
    bidderName: z.string().min(1).max(64),
    bidderTeam: z.union([z.literal(0), z.literal(1)]),
    trump: z.enum(SUITS),
    madeContract: z.boolean(),
    tricksTeam0: z.number().int().min(0).max(13),
    tricksTeam1: z.number().int().min(0).max(13),
    scoreChange0: z.number().int().min(-26).max(26),
    scoreChange1: z.number().int().min(-26).max(26),
    timestamp: TimestampSchema,
    isSun: z.boolean().optional(),
    kaboot: z.boolean().optional(),
  })
  .strict();

export const RoundStatsPayloadSchema = z.array(RoundRecordSchema).max(MAX_ROUND_STATS_RECORDS);

export const CampaignStageRecordSchema = z
  .object({
    stars: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
    wins: z.number().int().min(0).max(100_000),
    attempts: z.number().int().min(0).max(100_000),
    bestMargin: z.number().int().min(0).max(1000),
    firstClearedAt: TimestampSchema.nullable(),
    xpAwarded: z.boolean(),
  })
  .strict();

const campaignStagesShape = Object.fromEntries(
  CAMPAIGN_STAGES.map((stage) => [stage.id, CampaignStageRecordSchema]),
) as Record<(typeof CAMPAIGN_STAGES)[number]["id"], typeof CampaignStageRecordSchema>;

export const CampaignStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    stages: z.object(campaignStagesShape).strict(),
    countedMatchIds: z.array(z.string().min(1).max(128)).max(MAX_CAMPAIGN_MATCH_IDS),
    championUnlockedAt: TimestampSchema.nullable(),
  })
  .strict();

export const PuzzleStateSchema = z
  .object({
    schemaVersion: z.literal(1),
    streak: z.number().int().min(0).max(MAX_STREAK),
    bestStreak: z.number().int().min(0).max(MAX_STREAK),
    lastSolvedDay: CalendarDaySchema.nullable(),
    solvedIds: z
      .array(z.string().min(1).max(64).refine(isValidPuzzleId, { message: "Unknown puzzle id" }))
      .max(200),
    dailyRewardedDays: z.array(CalendarDaySchema).max(MAX_REWARDED_DAYS),
    dailyAttemptDay: CalendarDaySchema.nullable(),
    dailyWrongAttempts: z.number().int().min(0).max(1000),
    totalSolvedCount: z.number().int().min(0).max(100_000),
  })
  .strict();

function roundRecordKey(r: RoundRecord): string {
  return `${r.timestamp}:${r.roundNumber}:${r.bid}:${r.bidderTeam}:${r.trump}:${r.tricksTeam0}:${r.tricksTeam1}`;
}

/**
 * دمج سجل الجولات: إزالة التكرار بمفتاح مركب، ثم الترتيب من الأحدث إلى الأقدم
 * مع الاحتفاظ بأحدث limit جولة.
 */
export function mergeRoundRecords(
  local: RoundRecord[],
  remote: RoundRecord[],
  limit = MAX_ROUND_STATS_RECORDS,
): RoundRecord[] {
  const byKey = new Map<string, RoundRecord>();
  for (const record of remote) {
    byKey.set(roundRecordKey(record), record);
  }
  for (const record of local) {
    byKey.set(roundRecordKey(record), record);
  }
  return Array.from(byKey.values())
    .sort((a, b) => (b.timestamp - a.timestamp) || (b.roundNumber - a.roundNumber))
    .slice(0, limit);
}

export function parseRoundStatsJson(raw: string): RoundRecord[] | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = RoundStatsPayloadSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function parseCampaignJson(raw: string): CampaignState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = CampaignStateSchema.safeParse(parsed);
    return result.success ? (result.data as CampaignState) : null;
  } catch {
    return null;
  }
}

export function parsePuzzleJson(raw: string): PuzzleState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    const result = PuzzleStateSchema.safeParse(parsed);
    return result.success ? (result.data as PuzzleState) : null;
  } catch {
    return null;
  }
}
