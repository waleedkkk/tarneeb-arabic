import type { Card, MatchState, Seat, Suit, Team } from "./types";
import type { AdaptiveProfile } from "./adaptive-profile";
import type { PlayerLearningSummary } from "./player-learning";
import type { AiPersona } from "./personas";

export type AiDecisionKind = "bid" | "trump" | "card";
export type AiRandom = () => number;

export interface AiDecisionOptions {
  /** مولد اختياري للاختبارات وإعادة التشغيل؛ الافتراضي حتمي من الحالة. */
  rng?: AiRandom;
  /** seed صريح لإعادة تشغيل قرار بعينه. */
  seed?: number;
  /** ملف تكيف مؤقت؛ لا يغير الجينوم المحفوظ ولا السلوك الافتراضي. */
  adaptiveProfile?: AdaptiveProfile;
  /** ذاكرة طويلة المدى؛ تُحوّل إلى سياسات محدودة قبل القرار. */
  learningSummary?: PlayerLearningSummary;
  /** ملف قرار صريح للمحاكاة؛ يمنع الاعتماد على سجل الشخصيات العام. */
  personaOverride?: AiPersona;
  /** يعطّل عدادات القرار العامة داخل محاكاة معزولة. */
  recordDecision?: boolean;
  recordMetrics?: boolean;
  /** مقعد اللاعب الحالي في المزايدة لتجنّب المزايدة فوق الشريك (معلومة عامة). */
  seat?: Seat;
  /** صاحب أعلى طلب حاليًا في المزايدة (معلومة عامة). */
  highestBidder?: Seat | null;
  /** نتيجة المباراة الحالية وهدفها للمزايدة الواعية بالنتيجة (معلومات عامة). */
  scores?: Record<Team, number>;
  targetScore?: number;
  /** تفعيل اختيار «صن» بلا طرنيب في قواعد المجلس. */
  allowSun?: boolean;
}

export interface AiPerformanceSnapshot {
  decisions: number;
  totalMs: number;
  byKind: Record<AiDecisionKind, { decisions: number; totalMs: number; maxMs: number }>;
  cacheHits: number;
  cacheMisses: number;
}

const metrics: AiPerformanceSnapshot = {
  decisions: 0,
  totalMs: 0,
  byKind: {
    bid: { decisions: 0, totalMs: 0, maxMs: 0 },
    trump: { decisions: 0, totalMs: 0, maxMs: 0 },
    card: { decisions: 0, totalMs: 0, maxMs: 0 },
  },
  cacheHits: 0,
  cacheMisses: 0,
};

let metricsSuppressionDepth = 0;

/** يشغّل حسابًا داخليًا دون إضافته إلى تشخيصات قرارات اللاعب الحية. */
export function withAiMetricsSuppressed<T>(operation: () => T): T {
  metricsSuppressionDepth++;
  try {
    return operation();
  } finally {
    metricsSuppressionDepth--;
  }
}

function hashString(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function seedForAiDecision(
  state: MatchState,
  playerId: Seat,
  kind: AiDecisionKind,
  explicitSeed?: number,
): number {
  if (explicitSeed !== undefined) return explicitSeed >>> 0;
  const trick = state.trick.plays.map((play) => `${play.playerId}:${play.card.id}`).join(",");
  const hand = state.players[playerId]?.hand.map((card) => card.id).sort().join(",") ?? "";
  return hashString(`${state.matchId}:${state.round}:${state.sequence}:${playerId}:${kind}:${state.phase}:${trick}:${hand}`);
}

export function createSeededRng(seed: number): AiRandom {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

export function resolveAiRng(state: MatchState, playerId: Seat, kind: AiDecisionKind, options?: AiDecisionOptions): AiRandom {
  return options?.rng ?? createSeededRng(seedForAiDecision(state, playerId, kind, options?.seed));
}

export function measureAiDecision<T>(kind: AiDecisionKind, decision: () => T): T {
  const started = typeof performance !== "undefined" ? performance.now() : Date.now();
  try {
    return decision();
  } finally {
    const ended = typeof performance !== "undefined" ? performance.now() : Date.now();
    const elapsed = Math.max(0, ended - started);
    metrics.decisions += 1;
    metrics.totalMs += elapsed;
    metrics.byKind[kind].decisions += 1;
    metrics.byKind[kind].totalMs += elapsed;
    metrics.byKind[kind].maxMs = Math.max(metrics.byKind[kind].maxMs, elapsed);
  }
}

export function noteAiCache(hit: boolean): void {
  if (metricsSuppressionDepth > 0) return;
  if (hit) metrics.cacheHits += 1;
  else metrics.cacheMisses += 1;
}

export function getAiPerformanceSnapshot(): AiPerformanceSnapshot {
  return JSON.parse(JSON.stringify(metrics)) as AiPerformanceSnapshot;
}

export function resetAiPerformanceMetrics(): void {
  metrics.decisions = 0;
  metrics.totalMs = 0;
  metrics.cacheHits = 0;
  metrics.cacheMisses = 0;
  (Object.keys(metrics.byKind) as AiDecisionKind[]).forEach((kind) => {
    metrics.byKind[kind] = { decisions: 0, totalMs: 0, maxMs: 0 };
  });
}

export function cardSignature(card: Card): string {
  return `${card.suit}-${card.rank}`;
}

export function suitSignature(suit: Suit): string {
  return suit;
}
