import type { ResolvedTrick, Team } from "./types";

export type ContractMilestoneKind = "own-secured" | "opponent-broken" | "own-broken" | "opponent-secured";

export interface ContractMilestone {
  kind: ContractMilestoneKind;
  /** خبر سار لفريق المستخدم؟ */
  isGood: boolean;
  title: string;
  subtitle: string;
}

/**
 * يحدد لحظة حسم العقد أثناء اللعب (قبل نهاية الجولة):
 * - صاحب الطلب يضمنه بجمع `bid` لمّة.
 * - المدافع يكسره بجمع `14 - bid` لمّة.
 * يُرجع null إذا لم يُحسم بعد، أو إذا اكتملت الجولة (شاشة النتيجة تغطيها).
 */
export function getContractMilestone(params: {
  bidderTeam: Team | null;
  bid: number | null;
  tricksWon: Record<Team, number>;
}): ContractMilestone | null {
  const { bidderTeam, bid, tricksWon } = params;
  if (bidderTeam === null || bid === null) return null;
  const total = tricksWon[0] + tricksWon[1];
  if (total >= 13) return null;
  const opponentTeam: Team = bidderTeam === 0 ? 1 : 0;
  const breakThreshold = 14 - bid;

  if (tricksWon[bidderTeam] >= bid) {
    return bidderTeam === 0
       ? { kind: "own-secured", isGood: true, title: "ضمنتم الطلب! 👏", subtitle: `جمعتم ${tricksWon[0]} لطش — الباقي زيادة في النقاط!` }
       : { kind: "opponent-secured", isGood: false, title: "الخصم ضمن طلبه!", subtitle: `جمع الخصم ${tricksWon[1]} لطش وحسم العقد.` };
  }
  if (tricksWon[opponentTeam] >= breakThreshold) {
    return bidderTeam === 0
       ? { kind: "own-broken", isGood: false, title: "خسر طلبكم! 💔", subtitle: `جمع الخصم ${tricksWon[1]} لطش وكسر العقد.` }
       : { kind: "opponent-broken", isGood: true, title: "كسرتم طلب الخصم! 🎯", subtitle: `جمعتم ${tricksWon[0]} لطش — طلبه سقط رسميًا!` };
  }
  return null;
}

/**
 * هل كانت هذه اللمّة هي التي نقلت العقد من غير محسوم إلى محسوم؟
 * تُستخدم للـ feedback البصري مرة واحدة على بطاقة الفائز، لا على كل ورقة.
 */
export function isContractDecisiveTrick(params: {
  bidderTeam: Team | null;
  bid: number | null;
  tricksWon: Record<Team, number>;
  trick: ResolvedTrick | null;
}): boolean {
  const { bidderTeam, bid, tricksWon, trick } = params;
  if (trick === null) return false;
  const winnerTeam: Team = trick.winnerId % 2 === 0 ? 0 : 1;
  if (tricksWon[winnerTeam] <= 0) return false;

  const previousTricksWon: Record<Team, number> = {
    0: tricksWon[0],
    1: tricksWon[1],
  };
  previousTricksWon[winnerTeam] -= 1;

  return getContractMilestone({ bidderTeam, bid, tricksWon }) !== null
    && getContractMilestone({ bidderTeam, bid, tricksWon: previousTricksWon }) === null;
}
