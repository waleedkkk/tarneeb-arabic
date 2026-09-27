/**
 * @deprecated — façade توافق مؤقت فوق المشغل الموحد الجديد.
 * الاستدعاءات القديمة في game-context تُنقل تدريجيًا إلى useGameFeedback.
 */
import { useCallback, useMemo } from "react";

import type { GameSettings, SoundProfile } from "./types";
import { useGameFeedback } from "./use-game-feedback";

export function useGameSounds(enabled: boolean, profile: SoundProfile) {
  // الهابتكس تبقى مطفأة على هذا المسار القديم؛ game-context سيتحول للمشغل الجديد مباشرة.
  const facadeSettings = useMemo(
    () => ({ soundEnabled: enabled, soundProfile: profile, hapticsEnabled: false }) as unknown as GameSettings,
    [enabled, profile],
  );
  const feedback = useGameFeedback(facadeSettings);

  const playShuffle = useCallback(() => feedback.fire("cardDealt"), [feedback]);
  const playCard = useCallback(() => feedback.fire("cardPlayed"), [feedback]);
  const playTrick = useCallback(() => feedback.fire("trickWon"), [feedback]);
  const playTimerAlert = useCallback(() => feedback.fire("timerWarning"), [feedback]);

  return useMemo(() => ({ playShuffle, playCard, playTrick, playTimerAlert }), [playCard, playShuffle, playTimerAlert, playTrick]);
}
