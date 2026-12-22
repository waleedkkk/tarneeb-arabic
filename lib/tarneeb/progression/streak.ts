export interface StreakState {
  lastActiveDay: string | null;
  streak: number;
  bestStreak: number;
  freezeWeek: string | null;
}

const MS_PER_DAY = 86_400_000;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function dayKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function weekKey(date: Date): string {
  // Saturday = 6 -> offset 0; Sunday = 0 -> offset 1; ... Friday = 5 -> offset 6
  const offset = (date.getDay() + 1) % 7;
  const saturday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
  return `W-${dayKey(saturday)}`;
}

function parseDayKeyUtc(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((parseDayKeyUtc(toKey) - parseDayKeyUtc(fromKey)) / MS_PER_DAY);
}

export function streakBonus(streak: number): number {
  const safe = Number.isFinite(streak) && streak >= 1 ? Math.floor(streak) : 1;
  return 20 + 5 * Math.min(safe - 1, 6);
}

export function applyActiveDay(
  s: StreakState,
  now: Date,
): { next: StreakState; bonusXp: number; usedFreeze: boolean } {
  const today = dayKey(now);
  if (s.lastActiveDay === null) {
    const streak = 1;
    return {
      next: {
        lastActiveDay: today,
        streak,
        bestStreak: Math.max(s.bestStreak, streak),
        freezeWeek: s.freezeWeek,
      },
      bonusXp: streakBonus(streak),
      usedFreeze: false,
    };
  }

  const diff = daysBetween(s.lastActiveDay, today);
  if (diff <= 0) {
    return { next: s, bonusXp: 0, usedFreeze: false };
  }

  if (diff === 1) {
    const streak = s.streak + 1;
    return {
      next: {
        lastActiveDay: today,
        streak,
        bestStreak: Math.max(s.bestStreak, streak),
        freezeWeek: s.freezeWeek,
      },
      bonusXp: streakBonus(streak),
      usedFreeze: false,
    };
  }

  const currentWeek = weekKey(now);
  if (diff === 2 && s.freezeWeek !== currentWeek) {
    const streak = s.streak + 1;
    return {
      next: {
        lastActiveDay: today,
        streak,
        bestStreak: Math.max(s.bestStreak, streak),
        freezeWeek: currentWeek,
      },
      bonusXp: streakBonus(streak),
      usedFreeze: true,
    };
  }

  const streak = 1;
  return {
    next: {
      lastActiveDay: today,
      streak,
      bestStreak: Math.max(s.bestStreak, streak),
      freezeWeek: s.freezeWeek,
    },
    bonusXp: streakBonus(streak),
    usedFreeze: false,
  };
}
