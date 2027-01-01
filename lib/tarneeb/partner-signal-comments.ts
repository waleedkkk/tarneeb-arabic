import { getPartnerDiscardSignals } from "./ai-knowledge";
import { teamOf } from "./engine";
import { analyzePartnerSignals } from "./partner-signals";
import type { MatchState, ResolvedTrick, Suit } from "./types";

export type PartnerSignalCommentKind = "returned-preferred" | "covered-duck" | "followed-encourage";

/** نصوص شرح تفاعل الشريك مع إشارات اللاعب */
export const PARTNER_SIGNAL_DIALOGUES = [
  "فهمت عليك، تاركها إلك 🤝",
  "وصلت الإشارة، اتركها علي 🎯",
  "رجعتلك نوعك مثل ما بدك 😉",
  "قريت حركتك صح 👏",
];

const DIALOGUES_BY_KIND: Record<PartnerSignalCommentKind, readonly string[]> = {
  "followed-encourage": [
    "وصلت الإشارة، رجعتلك النوع اللي شجعته 🎯",
    "شفت تطفيشك العالي ولعبت لك عليه 👏",
  ],
  "returned-preferred": [
    "رجعتلك نوعك مثل ما بدك 😉",
    "قريت حركتك ورجّعتلك سوتك 👏",
  ],
  "covered-duck": [
    "فهمت عليك، غطّيت اللطشة إلك 🤝",
    "اتركها علي، مسكتها لك 🎯",
  ],
};

export function getPartnerSignalComment(
  kind?: PartnerSignalCommentKind,
  rng: () => number = Math.random,
): string {
  const pool = kind ? DIALOGUES_BY_KIND[kind] : PARTNER_SIGNAL_DIALOGUES;
  const raw = rng();
  const safe = Number.isFinite(raw) ? Math.min(0.999999, Math.max(0, raw)) : 0;
  return pool[Math.floor(safe * pool.length)];
}

/**
 * يكتشف لحظة تفاعل واضحة من الشريك (مقعد 2) مع إشارة اللاعب البشري (مقعد 0)
 * بالاعتماد على سجل اللعب العام فقط — بلا أي قراءة لأيدٍ مخفية.
 */
export function detectPartnerSignalFollowUp(
  state: MatchState,
  lastTrick: ResolvedTrick,
): PartnerSignalCommentKind | null {
  const partnerPlayer = state.players[2];
  if (!partnerPlayer || partnerPlayer.isHuman) return null;
  if (lastTrick.plays.length < 4) return null;
  if (teamOf(lastTrick.winnerId) !== 0) return null;

  const priorTricks = state.matchLog.tricks.slice(0, -1);
  if (priorTricks.length === 0) return null;
  const priorState: MatchState = {
    ...state,
    trick: { leaderId: lastTrick.leaderId, leadSuit: null, plays: [] },
    matchLog: {
      ...state.matchLog,
      tricks: priorTricks,
    },
  };

  const leadSuit: Suit | null = lastTrick.leadSuit ?? lastTrick.plays[0]?.card.suit ?? null;

  if (lastTrick.leaderId === 2 && leadSuit && leadSuit !== state.bidding.trumpSuit) {
    const discardSignals = getPartnerDiscardSignals(priorState, 2);
    if (discardSignals.bySuit[leadSuit] === "encourage") {
      return "followed-encourage";
    }
    const leadRead = analyzePartnerSignals(priorState, 2);
    if (leadRead.humanPreferredLeadSuit === leadSuit) {
      return "returned-preferred";
    }
  }

  if (lastTrick.winnerId === 2 && leadSuit) {
    const humanPlay = lastTrick.plays.find((play) => play.playerId === 0);
    if (humanPlay && humanPlay.card.suit === leadSuit && humanPlay.card.rank <= 9) {
      return "covered-duck";
    }
  }

  return null;
}
