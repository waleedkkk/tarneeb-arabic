import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import {
  adminLeaderboardSeasons,
  playerInboxMessages,
  playerProfiles,
  playerProgress,
  seasonScores,
  users,
} from "../drizzle/schema";
import {
  extractPublicProgressMeta,
  sanitizePublicDisplayName,
} from "../lib/tarneeb/leaderboard/council";
import { resolveTitleLabelByKey } from "../lib/tarneeb/player-titles";
import { levelFromXp, prestigeFromLevel } from "../lib/tarneeb/progression/xp";
import type { Seat } from "../lib/tarneeb/types";
import {
  DEFAULT_ELO_RATING,
  buildSeasonRewardInboxPayload,
  clampEloRating,
  computeEloDelta,
  eloTierFromRating,
  parseAuthenticatedWsUserId,
  type CurrentSeasonLeaderboardResponse,
  type HallOfFameChampion,
  type HallOfFameSeason,
  type SeasonLeaderboardEntry,
} from "../shared/seasons";
import { getDb, leaderboardVisibilityCondition, type DbClient } from "./db";

const DEFAULT_SEASON_NAME = "موسم المجلس 1";
const ONLINE_WIN_SEASON_XP = 40;
const ONLINE_PLAY_SEASON_XP = 15;
const MAX_MATCH_DEDUPE_IDS = 500;
const SEASON_REWARD_TTL_MS = 30 * 86_400_000;

const processedMatchIds = new Set<string>();
const processedMatchQueue: string[] = [];

export function resetOnlineMatchEloDedupeForTests(): void {
  processedMatchIds.clear();
  processedMatchQueue.length = 0;
}

function rememberProcessedMatch(matchId: string): boolean {
  if (processedMatchIds.has(matchId)) return false;
  processedMatchIds.add(matchId);
  processedMatchQueue.push(matchId);
  while (processedMatchQueue.length > MAX_MATCH_DEDUPE_IDS) {
    const oldest = processedMatchQueue.shift();
    if (oldest) processedMatchIds.delete(oldest);
  }
  return true;
}

export interface OnlineMatchSeatSnapshot {
  seat: Seat;
  playerId: string;
  isVirtual: boolean;
  presence: string;
}

export interface OnlineMatchCompletedEvent {
  roomId: string;
  matchId: string;
  winnerTeam: 0 | 1;
  scores: [number, number];
  seats: OnlineMatchSeatSnapshot[];
}

export interface EloUpdateResult {
  userId: number;
  previousRating: number;
  nextRating: number;
  delta: number;
  won: boolean;
  seasonXpAdded: number;
}

function toIsoString(value: Date | string | null | undefined): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.length > 0) return value;
  return new Date(0).toISOString();
}

function parseHallOfFameChampions(json: string | null): HallOfFameChampion[] {
  if (!json) return [];
  try {
    const parsed: unknown = JSON.parse(json);
    if (!Array.isArray(parsed)) return [];
    const out: HallOfFameChampion[] = [];
    for (const item of parsed.slice(0, 3)) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.displayName !== "string") continue;
      out.push({
        rank: typeof rec.rank === "number" && Number.isFinite(rec.rank) ? Math.max(1, Math.floor(rec.rank)) : out.length + 1,
        displayName: rec.displayName.trim().slice(0, 60) || "لاعب طرنيب",
        totalXp: typeof rec.totalXp === "number" && Number.isFinite(rec.totalXp) ? Math.max(0, Math.floor(rec.totalXp)) : 0,
        ...(typeof rec.rating === "number" && Number.isFinite(rec.rating)
          ? { rating: clampEloRating(rec.rating) }
          : {}),
      });
    }
    return out;
  } catch {
    return [];
  }
}

export async function ensureActiveSeason(
  dbOverride?: DbClient,
): Promise<{ id: number; name: string; startedAt: Date } | null> {
  const db = dbOverride ?? (await getDb());
  if (!db) return null;

  const existing = await db
    .select({
      id: adminLeaderboardSeasons.id,
      name: adminLeaderboardSeasons.name,
      startedAt: adminLeaderboardSeasons.startedAt,
    })
    .from(adminLeaderboardSeasons)
    .where(isNull(adminLeaderboardSeasons.endedAt))
    .orderBy(desc(adminLeaderboardSeasons.id))
    .limit(1);

  if (existing[0]) return existing[0];

  const now = new Date();
  const inserted = await db
    .insert(adminLeaderboardSeasons)
    .values({
      name: DEFAULT_SEASON_NAME,
      startedAt: now,
      endedAt: null,
      topSnapshotJson: "[]",
      createdBy: null,
    })
    .$returningId();

  const id = Number(inserted[0]?.id ?? 0);
  if (id > 0) {
    return { id, name: DEFAULT_SEASON_NAME, startedAt: now };
  }

  const refetched = await db
    .select({
      id: adminLeaderboardSeasons.id,
      name: adminLeaderboardSeasons.name,
      startedAt: adminLeaderboardSeasons.startedAt,
    })
    .from(adminLeaderboardSeasons)
    .where(isNull(adminLeaderboardSeasons.endedAt))
    .orderBy(desc(adminLeaderboardSeasons.id))
    .limit(1);
  return refetched[0] ?? null;
}

export async function recordSeasonXpDelta(
  userId: number,
  xpDelta: number,
  dbOverride?: DbClient,
): Promise<void> {
  const safeDelta = Math.floor(Number.isFinite(xpDelta) ? xpDelta : 0);
  if (!Number.isSafeInteger(userId) || userId <= 0 || safeDelta <= 0) return;

  const db = dbOverride ?? (await getDb());
  if (!db) return;

  const active = await ensureActiveSeason(db);
  if (!active) return;

  await db
    .insert(seasonScores)
    .values({
      seasonId: active.id,
      userId,
      seasonXp: safeDelta,
      rating: DEFAULT_ELO_RATING,
      peakRating: DEFAULT_ELO_RATING,
      onlineMatches: 0,
      onlineWins: 0,
    })
    .onDuplicateKeyUpdate({
      set: {
        seasonXp: sql`${seasonScores.seasonXp} + ${safeDelta}`,
      },
    });
}

/**
 * يسجّل تعديل تصنيف Elo-lite ونقاط الموسم عند اكتمال مباراة أونلاين:
 * - يشمل الحسابات البشرية المسجّلة فقط (يتجاهل الضيوف والمقاعد الافتراضية تمامًا).
 * - يمنع إعادة احتساب نفس `matchId` عبر ذاكرة محدودة (500 مباراة).
 */
export async function recordOnlineMatchElo(
  event: OnlineMatchCompletedEvent,
  dbOverride?: DbClient,
): Promise<EloUpdateResult[]> {
  if (!event.matchId || !rememberProcessedMatch(event.matchId)) {
    return [];
  }

  const humanParticipants: Array<{ seat: Seat; team: 0 | 1; userId: number }> = [];
  const seenUsers = new Set<number>();
  for (const seatInfo of event.seats) {
    if (seatInfo.isVirtual || seatInfo.presence === "bot") continue;
    const userId = parseAuthenticatedWsUserId(seatInfo.playerId);
    if (userId === null || seenUsers.has(userId)) continue;
    seenUsers.add(userId);
    humanParticipants.push({
      seat: seatInfo.seat,
      team: (seatInfo.seat % 2 === 0 ? 0 : 1) as 0 | 1,
      userId,
    });
  }

  if (humanParticipants.length === 0) return [];

  const db = dbOverride ?? (await getDb());
  if (!db) return [];

  const active = await ensureActiveSeason(db);
  if (!active) return [];

  const userIds = humanParticipants.map((p) => p.userId);
  const existingRows = await db
    .select({
      userId: seasonScores.userId,
      rating: seasonScores.rating,
      peakRating: seasonScores.peakRating,
      onlineMatches: seasonScores.onlineMatches,
      onlineWins: seasonScores.onlineWins,
      seasonXp: seasonScores.seasonXp,
    })
    .from(seasonScores)
    .where(and(eq(seasonScores.seasonId, active.id), inArray(seasonScores.userId, userIds)));

  const byUser = new Map(existingRows.map((row) => [row.userId, row]));

  const teamRatings: Record<0 | 1, number[]> = { 0: [], 1: [] };
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    const team: 0 | 1 = seat % 2 === 0 ? 0 : 1;
    const human = humanParticipants.find((p) => p.seat === seat);
    const rating = human ? clampEloRating(byUser.get(human.userId)?.rating ?? DEFAULT_ELO_RATING) : DEFAULT_ELO_RATING;
    teamRatings[team].push(rating);
  }

  const scoreDiff = Math.abs((event.scores[0] ?? 0) - (event.scores[1] ?? 0));
  const rawMarginBonus = scoreDiff >= 20 ? 2 : scoreDiff >= 10 ? 1 : 0;

  const updates: EloUpdateResult[] = [];
  for (const participant of humanParticipants) {
    const prev = byUser.get(participant.userId);
    const prevRating = clampEloRating(prev?.rating ?? DEFAULT_ELO_RATING);
    const prevMatches = Math.max(0, Number(prev?.onlineMatches ?? 0));
    const oppTeam: 0 | 1 = participant.team === 0 ? 1 : 0;
    const oppAvg = (teamRatings[oppTeam][0] + teamRatings[oppTeam][1]) / 2;
    const won = participant.team === event.winnerTeam;
    const marginBonus = won ? rawMarginBonus : -rawMarginBonus;

    const { nextRating, delta } = computeEloDelta({
      playerRating: prevRating,
      opponentAvgRating: oppAvg,
      won,
      matchesPlayed: prevMatches,
      marginBonus,
    });
    const seasonXpAdded = won ? ONLINE_WIN_SEASON_XP : ONLINE_PLAY_SEASON_XP;

    await db
      .insert(seasonScores)
      .values({
        seasonId: active.id,
        userId: participant.userId,
        seasonXp: seasonXpAdded,
        rating: nextRating,
        peakRating: Math.max(DEFAULT_ELO_RATING, nextRating),
        onlineMatches: 1,
        onlineWins: won ? 1 : 0,
      })
      .onDuplicateKeyUpdate({
        set: {
          rating: nextRating,
          peakRating: sql`GREATEST(${seasonScores.peakRating}, ${nextRating})`,
          onlineMatches: sql`${seasonScores.onlineMatches} + 1`,
          onlineWins: sql`${seasonScores.onlineWins} + ${won ? 1 : 0}`,
          seasonXp: sql`${seasonScores.seasonXp} + ${seasonXpAdded}`,
        },
      });

    updates.push({
      userId: participant.userId,
      previousRating: prevRating,
      nextRating,
      delta,
      won,
      seasonXpAdded,
    });
  }

  return updates;
}

export async function getSeasonLeaderboard(
  limit = 25,
  currentUserId?: number | null,
  dbOverride?: DbClient,
): Promise<CurrentSeasonLeaderboardResponse> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    return { available: false, season: null, entries: [], myEntry: null, hallOfFame: [] };
  }

  const safeLimit = Math.min(50, Math.max(1, Math.floor(limit)));
  try {
    const active = await ensureActiveSeason(db);
    if (!active) {
      return { available: false, season: null, entries: [], myEntry: null, hallOfFame: [] };
    }

    const rows = await db
      .select({
        userId: seasonScores.userId,
        seasonXp: seasonScores.seasonXp,
        rating: seasonScores.rating,
        onlineMatches: seasonScores.onlineMatches,
        onlineWins: seasonScores.onlineWins,
        totalXp: playerProgress.totalXp,
        data: playerProgress.data,
        profileName: playerProfiles.name,
        avatarKey: playerProfiles.avatarKey,
        titleKey: playerProfiles.titleKey,
        userName: users.name,
      })
      .from(seasonScores)
      .leftJoin(playerProgress, eq(seasonScores.userId, playerProgress.userId))
      .leftJoin(playerProfiles, eq(seasonScores.userId, playerProfiles.userId))
      .leftJoin(users, eq(seasonScores.userId, users.id))
      .where(and(eq(seasonScores.seasonId, active.id), leaderboardVisibilityCondition()))
      .orderBy(desc(seasonScores.rating), desc(seasonScores.seasonXp), asc(seasonScores.updatedAt))
      .limit(safeLimit);

    const mapRow = (row: (typeof rows)[number], rank: number, isSelf: boolean): SeasonLeaderboardEntry => {
      const totalXp = Math.max(0, Number(row.totalXp ?? 0));
      const rating = clampEloRating(Number(row.rating ?? DEFAULT_ELO_RATING));
      const level = levelFromXp(totalXp).level;
      const meta = row.data ? extractPublicProgressMeta(row.data) : { avatarFrame: null, streak: 0 };
      const subtitle = resolveTitleLabelByKey(row.titleKey);
      return {
        id: isSelf ? "s:self" : `s:${rank}`,
        rank,
        displayName: sanitizePublicDisplayName(row.profileName, row.userName),
        avatarKey: row.avatarKey && row.avatarKey.length <= 60 ? row.avatarKey : "male",
        avatarFrame: meta.avatarFrame,
        totalXp,
        level,
        streak: meta.streak,
        ...(subtitle ? { subtitle } : {}),
        isSelf,
        isAi: false,
        seasonXp: Math.max(0, Number(row.seasonXp ?? 0)),
        rating,
        onlineWins: Math.max(0, Number(row.onlineWins ?? 0)),
        onlineMatches: Math.max(0, Number(row.onlineMatches ?? 0)),
        tierLabel: eloTierFromRating(rating).label,
        prestigeTier: prestigeFromLevel(level).tier,
      };
    };

    const entries = rows.map((row, idx) =>
      mapRow(row, idx + 1, currentUserId !== undefined && currentUserId !== null && row.userId === currentUserId),
    );
    let myEntry: SeasonLeaderboardEntry | null = entries.find((entry) => entry.isSelf) ?? null;

    if (!myEntry && currentUserId !== undefined && currentUserId !== null) {
      const mine = await db
        .select({
          userId: seasonScores.userId,
          seasonXp: seasonScores.seasonXp,
          rating: seasonScores.rating,
          onlineMatches: seasonScores.onlineMatches,
          onlineWins: seasonScores.onlineWins,
          totalXp: playerProgress.totalXp,
          data: playerProgress.data,
          profileName: playerProfiles.name,
          avatarKey: playerProfiles.avatarKey,
          titleKey: playerProfiles.titleKey,
          userName: users.name,
        })
        .from(seasonScores)
        .leftJoin(playerProgress, eq(seasonScores.userId, playerProgress.userId))
        .leftJoin(playerProfiles, eq(seasonScores.userId, playerProfiles.userId))
        .leftJoin(users, eq(seasonScores.userId, users.id))
        .where(
          and(
            eq(seasonScores.seasonId, active.id),
            eq(seasonScores.userId, currentUserId),
            leaderboardVisibilityCondition(),
          ),
        )
        .limit(1);

      if (mine[0]) {
        const myRow = mine[0];
        const myRating = clampEloRating(Number(myRow.rating ?? DEFAULT_ELO_RATING));
        const mySeasonXp = Math.max(0, Number(myRow.seasonXp ?? 0));
        const higher = await db
          .select({ count: sql<number>`count(*)` })
          .from(seasonScores)
          .leftJoin(users, eq(seasonScores.userId, users.id))
          .where(
            and(
              eq(seasonScores.seasonId, active.id),
              leaderboardVisibilityCondition(),
              sql`(${seasonScores.rating} > ${myRating} OR (${seasonScores.rating} = ${myRating} AND ${seasonScores.seasonXp} > ${mySeasonXp}))`,
            ),
          );
        const rank = Number(higher[0]?.count ?? 0) + 1;
        myEntry = mapRow(myRow, rank, true);
      }
    }

    const closedSeasons = await db
      .select({
        id: adminLeaderboardSeasons.id,
        name: adminLeaderboardSeasons.name,
        startedAt: adminLeaderboardSeasons.startedAt,
        endedAt: adminLeaderboardSeasons.endedAt,
        topSnapshotJson: adminLeaderboardSeasons.topSnapshotJson,
      })
      .from(adminLeaderboardSeasons)
      .where(isNotNull(adminLeaderboardSeasons.endedAt))
      .orderBy(desc(adminLeaderboardSeasons.endedAt), desc(adminLeaderboardSeasons.id))
      .limit(8);

    const hallOfFame: HallOfFameSeason[] = closedSeasons.map((season) => ({
      id: season.id,
      name: season.name,
      startedAt: toIsoString(season.startedAt),
      endedAt: season.endedAt ? toIsoString(season.endedAt) : null,
      champions: parseHallOfFameChampions(season.topSnapshotJson),
    }));

    return {
      available: true,
      season: {
        id: active.id,
        name: active.name,
        startedAt: toIsoString(active.startedAt),
      },
      entries,
      myEntry,
      hallOfFame,
    };
  } catch (error) {
    console.warn("[Seasons] Failed to load season leaderboard:", error);
    return { available: false, season: null, entries: [], myEntry: null, hallOfFame: [] };
  }
}

/**
 * توزيع مكافآت نهاية الموسم تلقائيًا لأول 10 متصدرين عبر صندوق الهدايا (`player_inbox_messages`).
 */
export async function distributeSeasonClosureRewards(
  params: {
    closedSeasonId: number;
    closedSeasonName: string;
    actorUserId: number;
  },
  dbOverride?: DbClient,
): Promise<{
  rewardedCount: number;
  topSnapshot: Array<{ rank: number; displayName: string; totalXp: number; rating: number }>;
}> {
  const db = dbOverride ?? (await getDb());
  if (!db) return { rewardedCount: 0, topSnapshot: [] };

  const rows = await db
    .select({
      userId: seasonScores.userId,
      seasonXp: seasonScores.seasonXp,
      rating: seasonScores.rating,
      profileName: playerProfiles.name,
      userName: users.name,
    })
    .from(seasonScores)
    .leftJoin(playerProfiles, eq(seasonScores.userId, playerProfiles.userId))
    .leftJoin(users, eq(seasonScores.userId, users.id))
    .where(and(eq(seasonScores.seasonId, params.closedSeasonId), leaderboardVisibilityCondition()))
    .orderBy(desc(seasonScores.rating), desc(seasonScores.seasonXp), asc(seasonScores.updatedAt))
    .limit(25);

  const topSnapshot = rows.map((row, idx) => ({
    rank: idx + 1,
    displayName: sanitizePublicDisplayName(row.profileName, row.userName),
    totalXp: Math.max(0, Number(row.seasonXp ?? 0)),
    rating: clampEloRating(Number(row.rating ?? DEFAULT_ELO_RATING)),
  }));

  let rewardedCount = 0;
  const expiresAt = new Date(Date.now() + SEASON_REWARD_TTL_MS);

  for (let i = 0; i < Math.min(10, rows.length); i += 1) {
    const row = rows[i];
    const payload = buildSeasonRewardInboxPayload({
      seasonName: params.closedSeasonName,
      rank: i + 1,
      rating: Number(row.rating ?? DEFAULT_ELO_RATING),
      seasonXp: Number(row.seasonXp ?? 0),
    });
    if (!payload) continue;

    await db.insert(playerInboxMessages).values({
      id: randomUUID(),
      userId: row.userId,
      kind: "gift",
      title: payload.title,
      body: payload.body,
      giftXp: payload.giftXp,
      giftRewardId: null,
      sentBy: params.actorUserId,
      expiresAt,
    });
    rewardedCount += 1;
  }

  return { rewardedCount, topSnapshot };
}
