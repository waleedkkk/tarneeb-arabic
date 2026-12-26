import type { RoundRecord } from "./types";

export interface LocalStatsSummary {
  totalRounds: number;
  ownContractAttempts: number;
  ownContractsMade: number;
  ownContractRate: number;
  tricksTeam0: number;
  tricksTeam1: number;
  netScoreTeam0: number;
}

export function summarizeRoundRecords(records: RoundRecord[]): LocalStatsSummary {
  const ownContracts = records.filter((record) => record.bidderTeam === 0);
  const ownContractsMade = ownContracts.filter((record) => record.madeContract).length;
  return {
    totalRounds: records.length,
    ownContractAttempts: ownContracts.length,
    ownContractsMade,
    ownContractRate: ownContracts.length === 0 ? 0 : Math.round((ownContractsMade / ownContracts.length) * 100),
    tricksTeam0: records.reduce((total, record) => total + record.tricksTeam0, 0),
    tricksTeam1: records.reduce((total, record) => total + record.tricksTeam1, 0),
    netScoreTeam0: records.reduce((total, record) => total + record.scoreChange0, 0),
  };
}

export interface ScoreTrendPoint {
  key: string;
  roundNumber: number;
  delta: number;
  madeContract: boolean;
  heightRatio: number;
  isPositive: boolean;
}

/**
 * يعيد نقاط مسار آخر `limit` جولة مرتبة زمنيًا من الأقدم إلى الأحدث.
 * التخزين المحلي يرتّب السجلات من الأحدث إلى الأقدم، لذلك نفرز زمنيًا هنا.
 */
export function buildRecentScoreTrend(
  records: readonly RoundRecord[],
  limit = 10,
): { points: ScoreTrendPoint[]; wins: number; losses: number; maxAbsDelta: number } {
  const safeLimit = Math.max(1, Math.min(20, Math.floor(Number.isFinite(limit) ? limit : 10)));
  const chronological = [...records]
    .sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0))
    .slice(-safeLimit);

  const deltas = chronological.map((record) =>
    Number.isFinite(record.scoreChange0) ? Math.round(record.scoreChange0) : 0,
  );
  const maxAbsDelta = Math.max(1, ...deltas.map((value) => Math.abs(value)));
  let wins = 0;
  let losses = 0;

  const points: ScoreTrendPoint[] = chronological.map((record, index) => {
    const delta = deltas[index];
    const isPositive = delta >= 0;
    if (delta > 0) wins += 1;
    else if (delta < 0) losses += 1;
    const heightRatio =
      delta === 0 ? 0.12 : Math.max(0.18, Math.min(1, Math.abs(delta) / maxAbsDelta));
    return {
      key: `${record.timestamp}-${record.roundNumber}-${index}`,
      roundNumber: record.roundNumber,
      delta,
      madeContract: Boolean(record.madeContract),
      heightRatio,
      isPositive,
    };
  });

  return { points, wins, losses, maxAbsDelta };
}

