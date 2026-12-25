import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useProgression } from "../progression/progression-context";
import { useRemoteGameConfig } from "../remote-config";
import {
  getEffectiveCampaignStage,
  getEffectiveCampaignStages,
  type CampaignStageDef,
  type CampaignStageId,
} from "./stages";
import {
  applyCampaignMatchResult,
  createInitialCampaignState,
  getCampaignSummary,
  isCampaignCompleted,
  isStageUnlocked,
  mergeCampaignState,
  type CampaignMatchInput,
  type CampaignMatchOutcome,
  type CampaignState,
} from "./state";
import { loadCampaignState, saveCampaignState } from "./storage";

export interface CampaignPushEvent {
  reason: "stage" | "reset";
  state: CampaignState;
}

export interface CampaignContextValue {
  hydrated: boolean;
  state: CampaignState;
  stages: CampaignStageDef[];
  summary: ReturnType<typeof getCampaignSummary>;
  isCompleted: boolean;
  isUnlocked: (stageId: CampaignStageId) => boolean;
  recordStageMatch: (input: CampaignMatchInput) => CampaignMatchOutcome;
  mergeRemote: (remote: CampaignState) => Promise<CampaignState>;
  subscribePush: (listener: (event: CampaignPushEvent) => void) => () => void;
  reset: () => Promise<void>;
}

const CampaignContext = createContext<CampaignContextValue | null>(null);

export function CampaignProvider({ children }: { children: React.ReactNode }) {
  const { grantBonusXp } = useProgression();
  const remoteConfig = useRemoteGameConfig();
  const campaignAdmin = remoteConfig.config.content.campaign;
  const [state, setState] = useState<CampaignState>(createInitialCampaignState);
  const [hydrated, setHydrated] = useState(false);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pushListenersRef = useRef(new Set<(event: CampaignPushEvent) => void>());

  const emitPush = useCallback((event: CampaignPushEvent) => {
    for (const listener of pushListenersRef.current) {
      listener(event);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadCampaignState()
      .then((loaded) => {
        if (!active) return;
        if (loaded) {
          stateRef.current = loaded;
          setState(loaded);
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const recordStageMatch = useCallback((input: CampaignMatchInput): CampaignMatchOutcome => {
    const { state: nextState, outcome } = applyCampaignMatchResult(stateRef.current, input, campaignAdmin);
    if (nextState !== stateRef.current) {
      stateRef.current = nextState;
      setState(nextState);
      void saveCampaignState(nextState);
      emitPush({ reason: "stage", state: nextState });
    }
    if (outcome.xpAwarded > 0) {
      const stage = getEffectiveCampaignStage(input.stageId, campaignAdmin);
      grantBonusXp(outcome.xpAwarded, `رحلة المجلس · ${stage.title}`, input.at);
    }
    return outcome;
  }, [campaignAdmin, emitPush, grantBonusXp]);

  const mergeRemote = useCallback(async (remote: CampaignState): Promise<CampaignState> => {
    const merged = mergeCampaignState(stateRef.current, remote);
    if (JSON.stringify(merged) !== JSON.stringify(stateRef.current)) {
      stateRef.current = merged;
      setState(merged);
    }
    await saveCampaignState(merged);
    return merged;
  }, []);

  const subscribePush = useCallback((listener: (event: CampaignPushEvent) => void) => {
    pushListenersRef.current.add(listener);
    return () => {
      pushListenersRef.current.delete(listener);
    };
  }, []);

  const reset = useCallback(async () => {
    const fresh = createInitialCampaignState();
    stateRef.current = fresh;
    setState(fresh);
    emitPush({ reason: "reset", state: fresh });
    await saveCampaignState(fresh);
  }, [emitPush]);

  const stages = useMemo(() => getEffectiveCampaignStages(campaignAdmin), [campaignAdmin]);
  const isUnlocked = useCallback(
    (stageId: CampaignStageId) => isStageUnlocked(state, stageId, campaignAdmin),
    [campaignAdmin, state],
  );
  const summary = useMemo(() => getCampaignSummary(state), [state]);
  const isCompleted = useMemo(() => isCampaignCompleted(state), [state]);

  const value = useMemo<CampaignContextValue>(() => ({
    hydrated,
    state,
    stages,
    summary,
    isCompleted,
    isUnlocked,
    recordStageMatch,
    mergeRemote,
    subscribePush,
    reset,
  }), [hydrated, state, stages, summary, isCompleted, isUnlocked, recordStageMatch, mergeRemote, subscribePush, reset]);

  return <CampaignContext.Provider value={value}>{children}</CampaignContext.Provider>;
}

export function useCampaign(): CampaignContextValue {
  const context = useContext(CampaignContext);
  if (!context) {
    throw new Error("يجب استخدام useCampaign داخل CampaignProvider");
  }
  return context;
}
