import { useEffect, useRef } from "react";
import { useOnlineLobby } from "@/lib/tarneeb/online-lobby-context";
import {
  nextOnlineProgressionEvents,
  type OnlineProgressionTracker,
} from "@/lib/tarneeb/progression/events";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { trackTelemetryMilestone } from "@/lib/tarneeb/telemetry";

/**
 * جسر تسجيل نقاط الخبرة والتحديات لمباريات الردهة الحيّة (onlineRoom):
 * يحوّل انتقالات حالة المباراة الأونلاين إلى أحداث progression من نوع "room"
 * مع منع التكرار على مستوى الجولة والمباراة.
 */
export function OnlineProgressionBridge() {
  const { matchState } = useOnlineLobby();
  const { hydrated, recordRound, recordMatch } = useProgression();
  const trackerRef = useRef<OnlineProgressionTracker>({
    lastRoundKey: null,
    lastMatchId: null,
  });

  useEffect(() => {
    if (matchState && matchState.matchMode === "onlineRoom") {
      void trackTelemetryMilestone("online_room_joined");
      void trackTelemetryMilestone("first_round_started");
    }
  }, [matchState]);

  useEffect(() => {
    if (!hydrated) return;
    const { roundEvent, matchEvent } = nextOnlineProgressionEvents(
      matchState,
      trackerRef.current,
      Date.now(),
    );
    if (roundEvent) {
      recordRound(roundEvent);
      void trackTelemetryMilestone("first_round_completed");
    }
    if (matchEvent) {
      recordMatch(matchEvent);
      void trackTelemetryMilestone("first_match_completed");
    }
  }, [hydrated, matchState, recordMatch, recordRound]);

  return null;
}
