import { useEffect } from "react";
import { useGame } from "@/lib/tarneeb/game-context";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { lockedCosmeticsPatch } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";

/**
 * المكان الوحيد الذي يفرض قفل المستوى على العناصر الشكلية المختارة: بعد ترطيب
 * التقدّم، أي اختيار غير مفتوح (مسح البيانات، تخزين معدّل) يعود للافتراضي.
 */
export function CosmeticsGuard() {
  const { settings, updateSettings } = useGame();
  const { hydrated, level } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds } = usePlayerAccountLive();
  const rewardOverrides = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const { themePack, cardBackOverride, avatarFrame } = settings;
  useEffect(() => {
    if (!hydrated) return;
    const patch = lockedCosmeticsPatch(
      { themePack, cardBackOverride, avatarFrame },
      level.level,
      rewardOverrides,
      grantedRewardIds,
    );
    if (Object.keys(patch).length > 0) updateSettings(patch);
  }, [hydrated, level.level, themePack, cardBackOverride, avatarFrame, rewardOverrides, grantedRewardIds, updateSettings]);
  return null;
}
