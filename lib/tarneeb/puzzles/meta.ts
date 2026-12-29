/**
 * فهرس خفيف لبيانات الألغاز اليومية (المعرف + العنوان + الإجابة الصحيحة) فقط.
 * يُبقي `PuzzleProvider` و`sync-schemas.ts` و`storage.ts` و`state.ts` خفيفة
 * دون سحب `PUZZLE_BANK` الكامل (~42KB من التوزيعات والشروحات) إلى حزمة `__common`.
 * تتحقق اختبارات `tests/daily-puzzles.test.ts` من التطابق التام 1:1 مع `bank.ts`.
 */
import type { PuzzlesAdminConfig } from "../../../shared/game-admin-config";

export interface PuzzleMeta {
  id: string;
  index: number;
  title: string;
  correctOptionId: string;
}

export const PUZZLE_META: readonly PuzzleMeta[] = [
  { id: "p01", index: 1, title: "حماية لطشة الشريك", correctOptionId: "clubs-3" },
  { id: "p02", index: 2, title: "اليد الثانية تلعب واطي", correctOptionId: "hearts-3" },
  { id: "p03", index: 3, title: "اليد الثالثة تلعب عالي", correctOptionId: "clubs-13" },
  { id: "p04", index: 4, title: "القطع الفوقي الاقتصادي", correctOptionId: "spades-10" },
  { id: "p05", index: 5, title: "حفظ الآص الجانبي", correctOptionId: "clubs-2" },
  { id: "p06", index: 6, title: "استدراج الآص لحماية الشايب", correctOptionId: "diamonds-4" },
  { id: "p07", index: 7, title: "إيقاف سحب الطرنيب", correctOptionId: "hearts-9" },
  { id: "p08", index: 8, title: "سحب طرنيب الخصوم", correctOptionId: "spades-14" },
  { id: "p09", index: 9, title: "الاقتصاد في اليد الرابعة", correctOptionId: "clubs-8" },
  { id: "p10", index: 10, title: "تسليم التقطيع للشريك", correctOptionId: "diamonds-6" },
  { id: "p11", index: 11, title: "تجنّب القطع الخاسر", correctOptionId: "diamonds-3" },
  { id: "p12", index: 12, title: "حكمة التمرير", correctOptionId: "pass" },
  { id: "p13", index: 13, title: "فتح متزن على 7", correctOptionId: "7" },
  { id: "p14", index: 14, title: "لا تزايد فوق شريكك", correctOptionId: "pass" },
  { id: "p15", index: 15, title: "المزايدة التدريجية (+1)", correctOptionId: "8" },
  { id: "p16", index: 16, title: "ضبط النفس أمام طلب مرتفع", correctOptionId: "pass" },
  { id: "p17", index: 17, title: "الطول يغلب الآص المنفرد", correctOptionId: "spades" },
  { id: "p18", index: 18, title: "جودة الأوراق عند تساوي الطول", correctOptionId: "hearts" },
  { id: "p19", index: 19, title: "استثمار الفراغ الجانبي", correctOptionId: "diamonds" },
  { id: "p20", index: 20, title: "خمسة محمية أمام أربعة", correctOptionId: "clubs" },
  { id: "p21", index: 21, title: "الطرنيب الطويل مع الورقة المفردة", correctOptionId: "hearts" },
] as const;

export const PUZZLE_COUNT = PUZZLE_META.length;

const PUZZLE_META_BY_ID = new Map<string, PuzzleMeta>(
  PUZZLE_META.map((entry) => [entry.id, entry]),
);

export function getPuzzleMetaById(id: string): PuzzleMeta | undefined {
  return PUZZLE_META_BY_ID.get(id);
}

export function isValidPuzzleId(id: string): boolean {
  return PUZZLE_META_BY_ID.has(id);
}

/**
 * اختيار حتمي للغز اليوم مطابق تمامًا لمنطق `getDailyPuzzle` في `bank.ts`
 * دون الحاجة لتحميل مصفوفة التوزيعات الكاملة.
 */
export function getDailyPuzzleMeta(dateKey: string, config?: PuzzlesAdminConfig): PuzzleMeta {
  if (config?.featuredPuzzleId) {
    const featured = getPuzzleMetaById(config.featuredPuzzleId);
    if (featured) return featured;
  }
  const disabledSet = config?.disabledPuzzleIds?.length ? new Set(config.disabledPuzzleIds) : null;
  const activePool = disabledSet ? PUZZLE_META.filter((p) => !disabledSet.has(p.id)) : PUZZLE_META;
  const pool = activePool.length > 0 ? activePool : PUZZLE_META;

  const parts = dateKey.split("-").map(Number);
  const utcDayNumber = parts.length === 3 && parts.every(Number.isFinite)
    ? Math.floor(Date.UTC(parts[0], parts[1] - 1, parts[2]) / 86_400_000)
    : 0;
  const idx = ((utcDayNumber % pool.length) + pool.length) % pool.length;
  return pool[idx];
}
