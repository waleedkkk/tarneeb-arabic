import { dayKey, daysBetween } from "./streak";

export const ATTENDANCE_CYCLE_DAYS = 7;

export interface AttendanceRewardDef {
  day: number;
  xp: number;
  label: string;
}

export interface AttendanceState {
  cycleDay: number;
  lastClaimDay: string | null;
  totalClaims: number;
}

export interface AttendanceDaySlot extends AttendanceRewardDef {
  status: "claimed" | "claimable" | "upcoming";
}

export interface AttendanceCalendarView {
  slots: AttendanceDaySlot[];
  canClaimToday: boolean;
  claimedToday: boolean;
  nextReward: AttendanceRewardDef;
  cycleDay: number;
  totalClaims: number;
}

export const ATTENDANCE_REWARDS: readonly AttendanceRewardDef[] = [
  { day: 1, xp: 25, label: "ترحيب المجلس" },
  { day: 2, xp: 35, label: "عودة موفّقة" },
  { day: 3, xp: 45, label: "تواصل متألق" },
  { day: 4, xp: 60, label: "ضيف دائم" },
  { day: 5, xp: 75, label: "عميد الطاولة" },
  { day: 6, xp: 90, label: "نجم الأسبوع" },
  { day: 7, xp: 150, label: "صندوق الأسبوع الملكي" },
] as const;

export function createInitialAttendance(): AttendanceState {
  return {
    cycleDay: 0,
    lastClaimDay: null,
    totalClaims: 0,
  };
}

function safeCycleDay(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.min(ATTENDANCE_CYCLE_DAYS, Math.floor(value));
}

export function canClaimAttendanceToday(
  attendance: AttendanceState | undefined | null,
  now: Date = new Date(),
): boolean {
  const today = dayKey(now);
  if (!attendance?.lastClaimDay) return true;
  return daysBetween(attendance.lastClaimDay, today) > 0;
}

export function getAttendanceCalendarView(
  attendance: AttendanceState | undefined | null,
  now: Date = new Date(),
): AttendanceCalendarView {
  const base = attendance ?? createInitialAttendance();
  const cycleDay = safeCycleDay(base.cycleDay);
  const totalClaims = Number.isFinite(base.totalClaims) && base.totalClaims > 0
    ? Math.floor(base.totalClaims)
    : 0;
  const canClaimToday = canClaimAttendanceToday(base, now);
  const claimedToday = Boolean(base.lastClaimDay && daysBetween(base.lastClaimDay, dayKey(now)) === 0);

  const nextDayNumber = canClaimToday
    ? (cycleDay >= ATTENDANCE_CYCLE_DAYS ? 1 : cycleDay + 1)
    : (cycleDay === 0 ? 1 : cycleDay);
  const nextReward = ATTENDANCE_REWARDS[nextDayNumber - 1] ?? ATTENDANCE_REWARDS[0];

  const slots: AttendanceDaySlot[] = ATTENDANCE_REWARDS.map((reward) => {
    let status: AttendanceDaySlot["status"] = "upcoming";
    if (canClaimToday) {
      if (cycleDay < ATTENDANCE_CYCLE_DAYS && reward.day <= cycleDay) {
        status = "claimed";
      } else if (reward.day === nextDayNumber) {
        status = "claimable";
      }
    } else if (reward.day <= cycleDay) {
      status = "claimed";
    }
    return { ...reward, status };
  });

  return {
    slots,
    canClaimToday,
    claimedToday,
    nextReward,
    cycleDay,
    totalClaims,
  };
}

/**
 * استلام مكافأة تقويم الحضور لليوم (دورة غير عقابية من 7 أيام: 1→7 ثم تعود إلى 1).
 * يمنع التكرار في نفس اليوم أو الرجوع بتاريخ قديم.
 */
export function claimAttendanceDay(
  attendance: AttendanceState | undefined | null,
  now: Date = new Date(),
): { next: AttendanceState; reward: AttendanceRewardDef | null; claimed: boolean } {
  const base = attendance ?? createInitialAttendance();
  if (!canClaimAttendanceToday(base, now)) {
    return { next: base, reward: null, claimed: false };
  }
  const prevCycleDay = safeCycleDay(base.cycleDay);
  const nextCycleDay = prevCycleDay >= ATTENDANCE_CYCLE_DAYS ? 1 : prevCycleDay + 1;
  const reward = ATTENDANCE_REWARDS[nextCycleDay - 1] ?? ATTENDANCE_REWARDS[0];
  const prevTotal = Number.isFinite(base.totalClaims) && base.totalClaims > 0
    ? Math.floor(base.totalClaims)
    : 0;
  return {
    next: {
      cycleDay: nextCycleDay,
      lastClaimDay: dayKey(now),
      totalClaims: prevTotal + 1,
    },
    reward,
    claimed: true,
  };
}
