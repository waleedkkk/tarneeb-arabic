import { useEffect } from "react";
import { useGame } from "@/lib/tarneeb/game-context";
import { lockedCosmeticsPatch } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";

/**
 * المكان الوحيد الذي يفرض قفل المستوى على العناصر الشكلية المختارة: بعد ترطيب
 * التقدّم، أي اختيار غير مفتوح (مسح البيانات، تخزين معدّل) يعود للافتراضي.
 */
export function CosmeticsGuard() {
  const { settings, updateSettings } = useGame();
  const { hydrated, level } = useProgression();
  const { themePack, cardBackOverride, avatarFrame } = settings;
  useEffect(() => {
    if (!hydrated) return;
    const patch = lockedCosmeticsPatch({ themePack, cardBackOverride, avatarFrame }, level.level);
    if (Object.keys(patch).length > 0) updateSettings(patch);
  }, [hydrated, level.level, themePack, cardBackOverride, avatarFrame, updateSettings]);
  return null;
}
