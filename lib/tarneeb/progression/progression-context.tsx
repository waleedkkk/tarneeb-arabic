import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { evaluateAchievements } from "../achievements";
import { loadCustomPartners, loadStoredStats } from "../storage";
import { getAttendanceCalendarView, type AttendanceCalendarView } from "./attendance";
import { getChallenge, type ChallengeDef, type ChallengeProgress } from "./challenges";
import type { AvatarFrameId } from "./cosmetics";
import {
  createProgressionController,
  type Celebration,
  type LastProgressionGrant,
  type ProgressionPushEvent,
  type ProgressionSnapshot,
} from "./controller";
import { seedFromLegacy, type ProgressionState } from "./state";
import { loadProgression, saveProgression } from "./storage";
import type { LevelInfo, MatchEvent, RoundEvent } from "./types";
import { levelFromXp, prestigeFromLevel, type PrestigeInfo } from "./xp";
import { useRemoteGameConfig } from "../remote-config";
import { resolveActiveXpMultiplier } from "@/shared/game-admin-runtime";

export type { Celebration, LastProgressionGrant, ProgressionPushEvent };

export interface XpEventInfo {
  multiplier: number;
  label: string | null;
  active: boolean;
}

export interface ProgressionContextValue {
  hydrated: boolean;
  state: ProgressionState;
  level: LevelInfo;
  prestige: PrestigeInfo;
  attendanceCalendar: AttendanceCalendarView;
  /** مضاعف خبرة الفعالية الحي (من إعدادات LiveOps البعيدة). */
  xpEvent: XpEventInfo;
  daily: Array<ChallengeProgress & { def: ChallengeDef }>;
  weekly: (ChallengeProgress & { def: ChallengeDef }) | null;
  recordRound: (e: RoundEvent) => void;
  recordMatch: (e: MatchEvent) => void;
  grantBonusXp: (xp: number, label: string, at?: number) => void;
  claimDailyAttendance: (at?: number) => void;
  mergeRemote: (remote: ProgressionState) => Promise<ProgressionState>;
  setAvatarFrame: (frame: AvatarFrameId | null) => void;
  subscribePush: (listener: (event: ProgressionPushEvent) => void) => () => void;
  celebration: Celebration | null;
  lastGrant: LastProgressionGrant | null;
  dismissCelebration: () => void;
  reset: () => Promise<void>;
}

const ProgressionContext = createContext<ProgressionContextValue | null>(null);

function makeDefaultController() {
  return createProgressionController({
    load: loadProgression,
    save: saveProgression,
    seedLegacy: async (initial, nowMs) => {
      const [records, partners] = await Promise.all([
        loadStoredStats().catch(() => []),
        loadCustomPartners().catch(() => []),
      ]);
      const unlockedCount = evaluateAchievements(records, partners.length > 0).filter((b) => b.unlocked).length;
      return seedFromLegacy(initial, records.length, unlockedCount, nowMs);
    },
  });
}

export function ProgressionProvider({ children }: { children: React.ReactNode }) {
  const controllerRef = useRef<ReturnType<typeof createProgressionController> | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = makeDefaultController();
  }
  const controller = controllerRef.current;

  const [snap, setSnap] = useState<ProgressionSnapshot>(() => controller.getSnapshot());

  const remoteGameConfig = useRemoteGameConfig();
  const progressionAdmin = remoteGameConfig.config.progression;
  const xpEvent = useMemo<XpEventInfo>(
    () => resolveActiveXpMultiplier(remoteGameConfig.config.events),
    [remoteGameConfig.config.events],
  );

  useEffect(() => {
    controller.setEventMultiplier(xpEvent.multiplier);
  }, [controller, xpEvent.multiplier]);

  useEffect(() => {
    controller.setProgressionConfig({
      xpEconomy: progressionAdmin.xpEconomy,
      rewardOverrides: progressionAdmin.unlockMatrix.rewardOverrides,
      challenges: progressionAdmin.challenges,
    });
  }, [controller, progressionAdmin]);

  useEffect(() => {
    const unsubscribe = controller.subscribe(setSnap);
    setSnap(controller.getSnapshot());
    void controller.hydrate();
    return () => {
      unsubscribe();
      controller.dispose();
    };
  }, [controller]);

  const recordRound = useCallback((event: RoundEvent) => {
    controller.recordRound(event);
  }, [controller]);

  const recordMatch = useCallback((event: MatchEvent) => {
    controller.recordMatch(event);
  }, [controller]);

  const grantBonusXp = useCallback((xp: number, label: string, at?: number) => {
    controller.grantBonusXp(xp, label, at);
  }, [controller]);

  const claimDailyAttendance = useCallback((at?: number) => {
    controller.claimDailyAttendance(at);
  }, [controller]);

  const mergeRemote = useCallback((remote: ProgressionState) => {
    return controller.applyMerged(remote);
  }, [controller]);

  const setAvatarFrame = useCallback((frame: AvatarFrameId | null) => {
    controller.setAvatarFrame(frame);
  }, [controller]);

  const subscribePush = useCallback((listener: (event: ProgressionPushEvent) => void) => {
    return controller.subscribePush(listener);
  }, [controller]);

  const dismissCelebration = useCallback(() => {
    controller.dismissCelebration();
  }, [controller]);

  const reset = useCallback(async () => {
    await controller.reset();
  }, [controller]);

  const level = useMemo(
    () => levelFromXp(snap.state.totalXp, progressionAdmin.xpEconomy),
    [snap.state.totalXp, progressionAdmin.xpEconomy],
  );

  const prestige = useMemo(
    () => prestigeFromLevel(level.level),
    [level.level],
  );

  const attendanceCalendar = useMemo(
    () => getAttendanceCalendarView(snap.state.attendance),
    [snap.state.attendance],
  );

  const daily = useMemo(() => {
    const list = snap.state.day?.challenges ?? [];
    return list
      .map((entry) => {
        const def = getChallenge(entry.id, progressionAdmin.challenges);
        return def ? { ...entry, def } : null;
      })
      .filter((item): item is ChallengeProgress & { def: ChallengeDef } => item !== null);
  }, [snap.state.day, progressionAdmin.challenges]);

  const weekly = useMemo(() => {
    const entry = snap.state.week?.challenge;
    if (!entry) return null;
    const def = getChallenge(entry.id, progressionAdmin.challenges);
    return def ? { ...entry, def } : null;
  }, [snap.state.week, progressionAdmin.challenges]);

  const value = useMemo<ProgressionContextValue>(() => ({
    hydrated: snap.hydrated,
    state: snap.state,
    level,
    prestige,
    attendanceCalendar,
    xpEvent,
    daily,
    weekly,
    recordRound,
    recordMatch,
    grantBonusXp,
    claimDailyAttendance,
    mergeRemote,
    setAvatarFrame,
    subscribePush,
    celebration: snap.celebration,
    lastGrant: snap.lastGrant,
    dismissCelebration,
    reset,
  }), [snap, level, prestige, attendanceCalendar, xpEvent, daily, weekly, recordRound, recordMatch, grantBonusXp, claimDailyAttendance, mergeRemote, setAvatarFrame, subscribePush, dismissCelebration, reset]);

  return <ProgressionContext.Provider value={value}>{children}</ProgressionContext.Provider>;
}

export function useProgression(): ProgressionContextValue {
  const context = useContext(ProgressionContext);
  if (!context) {
    throw new Error("يجب استخدام useProgression داخل ProgressionProvider");
  }
  return context;
}
