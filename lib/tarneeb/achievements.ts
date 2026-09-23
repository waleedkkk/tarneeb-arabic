import type { RoundRecord } from "./types";

/** فوز الجولة من منظور فريق المستخدم (0): حقق طلبه أو كسر طلب الخصم. */
export function isRoundWinForUser(record: RoundRecord): boolean {
  return (record.bidderTeam === 0 && record.madeContract) || (record.bidderTeam === 1 && !record.madeContract);
}

export interface BadgeDef {
  id: string;
  icon: string;
  title: string;
  description: string;
  /** الهدف العددي (للتقدم) — undefined للأوسمة الثنائية. */
  target?: number;
}

export interface BadgeState extends BadgeDef {
  unlocked: boolean;
  /** التقدم الحالي نحو الهدف. */
  progress: number;
}

export const BADGE_DEFS: BadgeDef[] = [
  { id: "first-round", icon: "🎲", title: "البداية", description: "العب أول جولة كاملة", target: 1 },
  { id: "bid-king", icon: "👑", title: "ملك المزايدة", description: "زايد بـ 13 وحقق الطلب" },
  { id: "contract-breaker", icon: "🎯", title: "كسّار الطلبات", description: "اكسر طلب الخصم 5 مرات", target: 5 },
  { id: "kabwa", icon: "⚡", title: "الكبوة الكاملة", description: "اجمع اللمم الـ 13 كلها في جولة" },
  { id: "iron-defense", icon: "🛡️", title: "الدفاع الصلب", description: "اكسر طلب 10 أو أعلى للخصم" },
  { id: "persistent", icon: "🏆", title: "المثابر", description: "العب 50 جولة كاملة", target: 50 },
  { id: "streak", icon: "🔥", title: "سلسلة نارية", description: "اكسب 5 جولات متتالية", target: 5 },
  { id: "partner-maker", icon: "🤝", title: "صانع الشراكات", description: "أنشئ شريكًا مخصصًا يلعب معك" },
];

/**
 * يقيّم الأوسمة من سجل الجولات (مرتبًا زمنيًا) + وجود شريك مخصص.
 * خالص وحتمي: نفس السجل يعطي نفس النتيجة دائمًا.
 */
export function evaluateAchievements(records: RoundRecord[], hasCustomPartner: boolean): BadgeState[] {
  const sorted = [...records].sort((a, b) => a.timestamp - b.timestamp);
  const totalRounds = sorted.length;
  const breaks = sorted.filter((r) => r.bidderTeam === 1 && !r.madeContract).length;
  const hasBidKing = sorted.some((r) => r.bidderTeam === 0 && r.bid === 13 && r.madeContract);
  const hasKabwa = sorted.some((r) => r.tricksTeam0 === 13);
  const hasIronDefense = sorted.some((r) => r.bidderTeam === 1 && !r.madeContract && r.bid >= 10);
  let bestStreak = 0;
  let run = 0;
  for (const record of sorted) {
    run = isRoundWinForUser(record) ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
  }
  const progressOf: Record<string, number> = {
    "first-round": Math.min(totalRounds, 1),
    "bid-king": hasBidKing ? 1 : 0,
    "contract-breaker": Math.min(breaks, 5),
    kabwa: hasKabwa ? 1 : 0,
    "iron-defense": hasIronDefense ? 1 : 0,
    persistent: Math.min(totalRounds, 50),
    streak: Math.min(bestStreak, 5),
    "partner-maker": hasCustomPartner ? 1 : 0,
  };
  return BADGE_DEFS.map((def) => {
    const progress = progressOf[def.id] ?? 0;
    const unlocked = def.target !== undefined ? progress >= def.target : progress > 0;
    return { ...def, unlocked, progress };
  });
}
