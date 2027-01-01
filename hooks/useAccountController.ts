import { useCallback, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";

import { getApiBaseUrl, startOAuthLogin } from "@/constants/oauth";
import * as Api from "@/lib/_core/api";
import {
  clearUserInfo,
  getSessionToken,
  getUserInfo,
  removeSessionToken,
  setSessionToken,
  setUserInfo,
  type User,
} from "@/lib/_core/auth";
import { useGame } from "@/lib/tarneeb/game-context";
import {
  createSyncTransport,
  executeSyncOutboxOp,
  pullAccountData,
  pullBootstrapFromCloud,
  pullCampaignFromCloud,
  pullEvolvedPersonasFromCloud,
  pullProgressFromCloud,
  pullPuzzlesFromCloud,
  pullRoundStatsFromCloud,
  pushPartnerDeletionToCloud,
  pushPartnerToCloud,
  pushProfileToCloud,
} from "@/lib/tarneeb/account-sync";
import {
  clearPartnerTombstone,
  clearSyncOutbox,
  drainStoredSyncOutbox,
  enqueueSyncOutboxOp,
  loadPartnerTombstones,
  readSyncOutbox,
  recordPartnerTombstone,
  saveLastSyncVersion,
  savePartnerTombstones,
} from "@/lib/tarneeb/sync-outbox";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import { loadCampaignState } from "@/lib/tarneeb/campaign/storage";
import { applyStoredGenomesToRegistry } from "@/lib/tarneeb/persona-evolution-config";
import { isAvatarFrameUnlocked } from "@/lib/tarneeb/progression/cosmetics";
import { usePlayerAccountLive } from "@/lib/tarneeb/player-account-live";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { levelFromXp } from "@/lib/tarneeb/progression/xp";
import { loadProgression } from "@/lib/tarneeb/progression/storage";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";
import { loadPuzzleState } from "@/lib/tarneeb/puzzles/storage";
import { recordDiagnostic } from "@/lib/tarneeb/diagnostics";
import {
  AI_PERSONAS,
  genomeFromPersona,
  inferGenderFromAvatarKey,
  isValidAvatarKey,
  loadCustomPersonasIntoRegistry,
  registerCustomPersona,
  unregisterCustomPersona,
} from "@/lib/tarneeb/personas";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadLifetimeCareer,
  loadPlayerProfile,
  loadStoredStats,
  saveCustomPartners,
  saveEvolvedPersonas,
  savePlayerProfile,
  saveStoredStats,
  saveWelcomeGateChoice,
  type CustomPartnerData,
  type EvolvedPersonaMap,
  type PlayerProfileData,
} from "@/lib/tarneeb/storage";
import type { LifetimeCareerState } from "@/lib/tarneeb/career-stats";
import { trackTelemetryMilestone } from "@/lib/tarneeb/telemetry";
import type { RoundRecord } from "@/lib/tarneeb/types";

export type AccountLoadState = "loading" | "ready" | "error";
export type AccountSyncState = "idle" | "syncing" | "synced" | "pending" | "offline" | "error";
export type AccountPendingAction =
  | "profile"
  | "partner-create"
  | "partner-rename"
  | "partner-delete"
  | "login"
  | "register"
  | "password"
  | "logout"
  | null;

export interface AccountSnapshot {
  user: User | null;
  profile: PlayerProfileData | null;
  partners: CustomPartnerData[];
  activePartnerId: string | null;
  records: RoundRecord[];
  lifetimeCareer?: LifetimeCareerState | null;
  evolvedPersonas: EvolvedPersonaMap;
}

export interface AccountProfileInput {
  name: string;
  avatarKey: string;
  avatarUri?: string;
}

export interface AccountPartnerInput extends AccountProfileInput {
  templateId: CustomPartnerData["templateId"];
  gender?: "male" | "female";
}

export interface AccountPartnerUpdateInput {
  avatarKey?: string;
  avatarUri?: string;
  gender?: "male" | "female";
}

export type AuthActionResult = { ok: true } | { ok: false; error: string };

export interface AccountController {
  snapshot: AccountSnapshot;
  loadState: AccountLoadState;
  syncState: AccountSyncState;
  pendingSyncCount: number;
  pendingAction: AccountPendingAction;
  notice: string | null;
  refresh: () => Promise<void>;
  setNotice: (notice: string | null) => void;
  setActivePartner: (partnerId: string | null) => void;
  selectTitle: (titleKey: string) => Promise<boolean>;
  saveProfile: (input: AccountProfileInput) => Promise<boolean>;
  createPartner: (input: AccountPartnerInput) => Promise<boolean>;
  renamePartner: (
    partnerId: string,
    name: string,
    updates?: AccountPartnerUpdateInput,
  ) => Promise<boolean>;
  deletePartner: (partnerId: string) => Promise<boolean>;
  register: (input: Api.RegisterAccountPayload) => Promise<AuthActionResult>;
  loginWithCredentials: (input: Api.LoginAccountPayload) => Promise<AuthActionResult>;
  changePassword: (input: { currentPassword: string; newPassword: string }) => Promise<AuthActionResult>;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const EMPTY_SNAPSHOT: AccountSnapshot = {
  user: null,
  profile: null,
  partners: [],
  activePartnerId: null,
  records: [],
  lifetimeCareer: null,
  evolvedPersonas: {},
};

function toStoredUser(apiUser: Api.ApiAuthUser): User {
  return {
    id: apiUser.id,
    openId: apiUser.openId,
    username: apiUser.username ?? null,
    name: apiUser.name,
    email: apiUser.email,
    phone: apiUser.phone ?? null,
    phoneCountryCode: apiUser.phoneCountryCode ?? null,
    loginMethod: apiUser.loginMethod,
    role: apiUser.role === "admin" ? "admin" : apiUser.role === "moderator" ? "moderator" : "user",
    status: apiUser.status === "suspended" ? "suspended" : "active",
    chatMutedUntil: apiUser.chatMutedUntil ?? null,
    chatMuteReason: apiUser.chatMuteReason ?? null,
    lastSignedIn: new Date(apiUser.lastSignedIn),
  };
}

export function useAccountController(): AccountController {
  const { settings, updateSettings } = useGame();
  const { mergeRemote: mergeRemoteProgression } = useProgression();
  const { mergeRemote: mergeRemoteCampaign } = useCampaign();
  const { mergeRemote: mergeRemotePuzzles } = usePuzzles();
  const remoteConfig = useRemoteGameConfig();
  const { grantedRewardIds, refresh: refreshPlayerLive } = usePlayerAccountLive();
  const avatarFrameRef = useRef(settings.avatarFrame);
  avatarFrameRef.current = settings.avatarFrame;
  const rewardOverridesRef = useRef(remoteConfig.config.progression.unlockMatrix.rewardOverrides);
  rewardOverridesRef.current = remoteConfig.config.progression.unlockMatrix.rewardOverrides;
  const grantedRewardIdsRef = useRef(grantedRewardIds);
  grantedRewardIdsRef.current = grantedRewardIds;
  const [snapshot, setSnapshot] = useState<AccountSnapshot>(EMPTY_SNAPSHOT);
  const [loadState, setLoadState] = useState<AccountLoadState>("loading");
  const [syncState, setSyncState] = useState<AccountSyncState>("idle");
  const [pendingSyncCount, setPendingSyncCount] = useState(0);
  const [pendingAction, setPendingAction] = useState<AccountPendingAction>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const requestRef = useRef(0);
  const transport = useMemo(() => createSyncTransport({
    apiBaseUrl: getApiBaseUrl(),
    getToken: () => getSessionToken().catch(() => null),
    webCookieAuth: Platform.OS === "web",
  }), []);

  const refresh = useCallback(async () => {
    const requestId = ++requestRef.current;
    setLoadState((current) => current === "ready" ? "ready" : "loading");
    let local: {
      user: User | null;
      profile: PlayerProfileData | null;
      partners: CustomPartnerData[];
      records: RoundRecord[];
      lifetimeCareer: LifetimeCareerState | null;
      evolvedPersonas: EvolvedPersonaMap;
    };
    try {
      const [cachedUser, liveUser, profile, partners, records, evolvedPersonas] = await Promise.all([
        getUserInfo().catch(() => null),
        Platform.OS === "web" ? Api.getMe().catch(() => undefined) : Promise.resolve(undefined),
        loadPlayerProfile(),
        loadCustomPartners(),
        loadStoredStats().catch(() => [] as RoundRecord[]),
        loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap)),
      ]);
      const lifetimeCareer = await loadLifetimeCareer(records).catch(() => null);
      let user = cachedUser;
      if (Platform.OS === "web" && liveUser !== undefined) {
        if (liveUser) {
          user = toStoredUser(liveUser);
          await setUserInfo(user);
        } else {
          user = null;
          await clearUserInfo();
        }
      }
      local = { user, profile, partners, records, lifetimeCareer, evolvedPersonas };
    } catch {
      if (requestId === requestRef.current) {
        setLoadState("error");
        setSyncState("error");
      }
      return;
    }
    if (requestId !== requestRef.current) return;
    loadCustomPersonasIntoRegistry(local.partners);
    setSnapshot({
      user: local.user,
      profile: local.profile,
      partners: local.partners,
      activePartnerId: settings.activePartnerId,
      records: local.records,
      lifetimeCareer: local.lifetimeCareer,
      evolvedPersonas: local.evolvedPersonas,
    });
    setLoadState("ready");
    if (!local.user) {
      setSyncState("idle");
      return;
    }
    const sessionToken = await getSessionToken().catch(() => null);
    if (!sessionToken && Platform.OS !== "web") {
      setSyncState("pending");
      return;
    }
    setSyncState("syncing");
    try {
      await drainStoredSyncOutbox(
        (payload) =>
          executeSyncOutboxOp(
            { sessionToken, allowCookieAuth: Platform.OS === "web", transport },
            payload,
          ),
        { ignoreBackoff: true },
      );

      const boot = await pullBootstrapFromCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
        sinceVersion: 0,
        loadProfile: loadPlayerProfile,
        saveProfile: savePlayerProfile,
        loadPartners: loadCustomPartners,
        savePartners: saveCustomPartners,
        loadTombstones: loadPartnerTombstones,
        saveTombstones: savePartnerTombstones,
        saveLastSyncVersion,
        loadProgression,
        applyMergedProgression: mergeRemoteProgression,
        loadEvolvedPersonas,
        saveEvolvedPersonas,
        loadCampaign: loadCampaignState,
        applyMergedCampaign: mergeRemoteCampaign,
        loadPuzzles: loadPuzzleState,
        applyMergedPuzzles: mergeRemotePuzzles,
        loadStats: loadStoredStats,
        saveStats: saveStoredStats,
      });

      let pulled = boot.pulled;
      let progressState = boot.progressionState ?? null;
      let evolvedMap = boot.evolvedMap;

      if (!boot.supported) {
        const [accountRes, progressPull, evolvedPull] = await Promise.all([
          pullAccountData({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadProfile: loadPlayerProfile,
            loadPartners: loadCustomPartners,
            saveProfile: savePlayerProfile,
            savePartners: saveCustomPartners,
            loadTombstones: loadPartnerTombstones,
            saveTombstones: savePartnerTombstones,
          }),
          pullProgressFromCloud({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadProgression,
            applyMerged: mergeRemoteProgression,
          }),
          pullEvolvedPersonasFromCloud({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadEvolvedPersonas,
            saveEvolvedPersonas,
          }),
          pullCampaignFromCloud({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadCampaign: loadCampaignState,
            applyMerged: mergeRemoteCampaign,
          }),
          pullPuzzlesFromCloud({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadPuzzles: loadPuzzleState,
            applyMerged: mergeRemotePuzzles,
          }),
          pullRoundStatsFromCloud({
            sessionToken,
            allowCookieAuth: Platform.OS === "web",
            transport,
            loadStats: loadStoredStats,
            saveStats: saveStoredStats,
          }),
        ]);
        pulled = accountRes.pulled;
        progressState = progressPull.pulled ? progressPull.state : null;
        evolvedMap = evolvedPull.pulled ? evolvedPull.map : undefined;
      }

      if (requestId !== requestRef.current) return;
      if (evolvedMap && Object.keys(evolvedMap).length > 0) {
        applyStoredGenomesToRegistry(evolvedMap);
      }
      if (progressState) {
        const mergedFrame = progressState.avatarFrame;
        const mergedLevel = levelFromXp(progressState.totalXp).level;
        const allowed =
          mergedFrame === null ||
          isAvatarFrameUnlocked(
            mergedFrame,
            mergedLevel,
            rewardOverridesRef.current,
            grantedRewardIdsRef.current,
          );
        if (allowed && mergedFrame !== avatarFrameRef.current) {
          updateSettings({ avatarFrame: mergedFrame });
        }
      }
      const remainingOutbox = await readSyncOutbox();
      if (requestId !== requestRef.current) return;
      setPendingSyncCount(remainingOutbox.length);
      if (!pulled) {
        setSyncState("error");
        return;
      }
      const [freshProfile, freshPartners, freshRecords, freshEvolved] = await Promise.all([
        loadPlayerProfile(),
        loadCustomPartners(),
        loadStoredStats().catch(() => [] as RoundRecord[]),
        loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap)),
      ]);
      const freshLifetimeCareer = await loadLifetimeCareer(freshRecords).catch(() => null);
      if (requestId !== requestRef.current) return;
      loadCustomPersonasIntoRegistry(freshPartners);
      const activePartnerId = settings.activePartnerId && freshPartners.some((partner) => partner.id === settings.activePartnerId)
        ? settings.activePartnerId
        : null;
      if (settings.activePartnerId && !activePartnerId) updateSettings({ activePartnerId: null });
      setSnapshot((current) => ({
        ...current,
        profile: freshProfile,
        partners: freshPartners,
        activePartnerId,
        records: freshRecords,
        lifetimeCareer: freshLifetimeCareer,
        evolvedPersonas: freshEvolved,
      }));
      setSyncState(remainingOutbox.length > 0 ? "pending" : "synced");
    } catch {
      if (requestId === requestRef.current) setSyncState("error");
    }
  }, [mergeRemoteCampaign, mergeRemoteProgression, mergeRemotePuzzles, settings.activePartnerId, transport, updateSettings]);

  const setActivePartner = useCallback((partnerId: string | null) => {
    updateSettings({ activePartnerId: partnerId });
    setSnapshot((current) => ({ ...current, activePartnerId: partnerId }));
  }, [updateSettings]);

  const selectTitle = useCallback(async (titleKey: string) => {
    const current = snapshot.profile ?? { name: "لاعب طرنيب", avatarKey: "male", updatedAt: Date.now() };
    const profile: PlayerProfileData = { ...current, titleKey, updatedAt: Date.now() };
    try {
      await savePlayerProfile(profile);
      setSnapshot((state) => ({ ...state, profile }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (snapshot.user && (sessionToken || Platform.OS === "web")) {
        const result = await pushProfileToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
        }, profile);
        if (!result.uploaded) {
          setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "profile", profile }));
        }
        setSyncState(result.uploaded ? "synced" : "pending");
        setNotice(result.uploaded ? "تم حفظ اللقب ومزامنته." : "تم حفظ اللقب على هذا الجهاز، والمزامنة معلقة.");
        return true;
      }
      setNotice("تم حفظ اللقب على هذا الجهاز.");
      return true;
    } catch {
      setNotice("تعذر حفظ اللقب على هذا الجهاز.");
      return false;
    }
  }, [snapshot.profile, snapshot.user, transport]);

  const saveProfile = useCallback(async (input: AccountProfileInput) => {
    setPendingAction("profile");
    let localSaved = false;
    let savedProfile: PlayerProfileData | null = null;
    try {
      const name = input.name.trim().slice(0, 30);
      if (!name) {
        setNotice("أدخل اسمًا للبروفايل أولًا.");
        return false;
      }
      const profile: PlayerProfileData = {
        ...(snapshot.profile ?? {}),
        name,
        avatarKey: isValidAvatarKey(input.avatarKey) ? input.avatarKey : "male",
        avatarUri: input.avatarUri,
        updatedAt: Date.now(),
      };
      await savePlayerProfile(profile);
      savedProfile = profile;
      localSaved = true;
      setSnapshot((state) => ({ ...state, profile }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (!snapshot.user || (!sessionToken && Platform.OS !== "web")) {
        setSyncState("idle");
        setNotice("تم الحفظ على هذا الجهاز.");
        return true;
      }
      setSyncState("syncing");
      const result = await pushProfileToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
        onDiagnostic: (entry) => {
          void recordDiagnostic({ kind: "network", message: entry.message });
        },
      }, profile);
      if (!result.uploaded) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "profile", profile }));
      }
      setSyncState(result.uploaded ? "synced" : "pending");
      setNotice(result.uploaded
        ? input.avatarUri
          ? "تم الحفظ. الصورة المخصصة تبقى على هذا الجهاز."
          : "تم الحفظ ومزامنته."
        : "تم الحفظ على الجهاز، والمزامنة معلقة.");
      return true;
    } catch {
      if (savedProfile && snapshot.user) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "profile", profile: savedProfile }));
      }
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم الحفظ على الجهاز، والمزامنة معلقة." : "تعذر حفظ البروفايل.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.profile, snapshot.user, transport]);

  const createPartner = useCallback(async (input: AccountPartnerInput) => {
    setPendingAction("partner-create");
    let localSaved = false;
    let savedPartner: CustomPartnerData | null = null;
    try {
      const name = input.name.trim().slice(0, 30);
      const templateId = input.templateId && input.templateId in AI_PERSONAS ? input.templateId : "walid";
      if (!name) {
        setNotice("أدخل اسمًا للشريك المخصص.");
        return false;
      }
      const evolved = snapshot.evolvedPersonas[templateId];
      const now = Date.now();
      const safeAvatarKey = isValidAvatarKey(input.avatarKey) ? input.avatarKey : "male";
      const resolvedGender: "male" | "female" =
        input.gender === "male" || input.gender === "female"
          ? input.gender
          : inferGenderFromAvatarKey(safeAvatarKey) === "female"
            ? "female"
            : "male";
      const partner: CustomPartnerData = {
        id: `${now.toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`,
        name,
        avatarKey: safeAvatarKey,
        avatarUri: input.avatarUri,
        gender: resolvedGender,
        templateId,
        genome: evolved ? { ...evolved.genome } : genomeFromPersona(AI_PERSONAS[templateId]),
        generation: evolved?.generation ?? 0,
        stagnantGenerations: 0,
        createdAt: now,
        updatedAt: now,
      };
      const partners = [partner, ...snapshot.partners];
      await saveCustomPartners(partners);
      await clearPartnerTombstone(partner.id);
      savedPartner = partner;
      localSaved = true;
      registerCustomPersona(partner);
      setSnapshot((state) => ({ ...state, partners }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (!snapshot.user || (!sessionToken && Platform.OS !== "web")) {
        setSyncState("idle");
        setNotice("تم إنشاء الشريك على هذا الجهاز.");
        return true;
      }
      const result = await pushPartnerToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
        onDiagnostic: (entry) => {
          void recordDiagnostic({ kind: "network", message: entry.message });
        },
      }, partner);
      if (!result.uploaded) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-save", partner }));
      }
      setSyncState(result.uploaded ? "synced" : "pending");
      setNotice(result.uploaded ? "تم إنشاء الشريك ومزامنته." : "تم إنشاء الشريك، والمزامنة معلقة.");
      return true;
    } catch {
      if (savedPartner && snapshot.user) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-save", partner: savedPartner }));
      }
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم إنشاء الشريك على الجهاز، والمزامنة معلقة." : "تعذر إنشاء الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.evolvedPersonas, snapshot.partners, snapshot.user, transport]);

  const renamePartner = useCallback(async (
    partnerId: string,
    name: string,
    updates?: AccountPartnerUpdateInput,
  ) => {
    setPendingAction("partner-rename");
    let localSaved = false;
    let updatedPartner: CustomPartnerData | null = null;
    try {
      const clean = name.trim().slice(0, 30);
      if (!clean) {
        setNotice("أدخل اسمًا أولًا.");
        return false;
      }
      const partners = snapshot.partners.map((partner) => {
        if (partner.id !== partnerId) return partner;
        const nextAvatarKey = updates?.avatarKey && isValidAvatarKey(updates.avatarKey)
          ? updates.avatarKey
          : partner.avatarKey;
        const nextGender = updates?.gender === "male" || updates?.gender === "female"
          ? updates.gender
          : partner.gender;
        return {
          ...partner,
          name: clean,
          avatarKey: nextAvatarKey,
          avatarUri: updates && "avatarUri" in updates ? updates.avatarUri : partner.avatarUri,
          ...(nextGender ? { gender: nextGender } : {}),
          updatedAt: Date.now(),
        };
      });
      const updated = partners.find((partner) => partner.id === partnerId) ?? null;
      if (!updated) return false;
      await saveCustomPartners(partners);
      await clearPartnerTombstone(updated.id);
      updatedPartner = updated;
      localSaved = true;
      registerCustomPersona(updated);
      setSnapshot((state) => ({ ...state, partners }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (snapshot.user && (sessionToken || Platform.OS === "web")) {
        const result = await pushPartnerToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
          onDiagnostic: (entry) => {
            void recordDiagnostic({ kind: "network", message: entry.message });
          },
        }, updated);
        if (!result.uploaded) {
          setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-save", partner: updated }));
        }
        setSyncState(result.uploaded ? "synced" : "pending");
      }
      setNotice("تم تحديث بيانات الشريك.");
      return true;
    } catch {
      if (updatedPartner && snapshot.user) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-save", partner: updatedPartner }));
      }
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تمت إعادة التسمية محليًا، والمزامنة معلقة." : "تعذر إعادة تسمية الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.partners, snapshot.user, transport]);

  const deletePartner = useCallback(async (partnerId: string) => {
    setPendingAction("partner-delete");
    let localSaved = false;
    const deletedAt = Date.now();
    try {
      const partners = snapshot.partners.filter((partner) => partner.id !== partnerId);
      await saveCustomPartners(partners);
      await recordPartnerTombstone(partnerId, deletedAt);
      localSaved = true;
      unregisterCustomPersona(partnerId);
      if (snapshot.activePartnerId === partnerId) setActivePartner(null);
      setSnapshot((state) => ({ ...state, partners, activePartnerId: state.activePartnerId === partnerId ? null : state.activePartnerId }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (!snapshot.user || (!sessionToken && Platform.OS !== "web")) {
        setSyncState("idle");
        setNotice("تم حذف الشريك من هذا الجهاز.");
        return true;
      }
      const cloudDeleted = await pushPartnerDeletionToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
      }, partnerId);
      if (!cloudDeleted) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-delete", partnerId, deletedAt }));
      }
      setSyncState(cloudDeleted ? "synced" : "pending");
      setNotice(cloudDeleted ? "تم حذف الشريك ومزامنته." : "تم الحذف من الجهاز، والمزامنة معلقة.");
      return true;
    } catch {
      if (snapshot.user) {
        setPendingSyncCount(await enqueueSyncOutboxOp({ kind: "partner-delete", partnerId, deletedAt }));
      }
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم الحذف من الجهاز، والمزامنة معلقة." : "تعذر حذف الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [setActivePartner, snapshot.activePartnerId, snapshot.partners, snapshot.user, transport]);

  const ensureDefaultProfileIfMissing = useCallback(async (sessionToken: string | null, signedInUser: User) => {
    try {
      const existing = await loadPlayerProfile();
      if (existing) return;
      const defaultProfile: PlayerProfileData = {
        name: signedInUser.name ?? signedInUser.username ?? "لاعب طرنيب",
        avatarKey: "male",
        updatedAt: Date.now(),
      };
      await savePlayerProfile(defaultProfile);
      setSnapshot((current) => ({ ...current, profile: defaultProfile }));
      await pushProfileToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
      }, defaultProfile).catch(() => undefined);
    } catch {
      // يمكن إنشاء البروفايل لاحقًا من محرر الحساب.
    }
  }, [transport]);

  const register = useCallback(async (input: Api.RegisterAccountPayload): Promise<AuthActionResult> => {
    setPendingAction("register");
    try {
      const { sessionToken, user: apiUser } = await Api.registerAccount(input);
      const user = toStoredUser(apiUser);
      if (Platform.OS !== "web" && sessionToken) {
        await setSessionToken(sessionToken);
      }
      await setUserInfo(user);
      void saveWelcomeGateChoice("member");
      void trackTelemetryMilestone("signup_completed");
      await refresh();
      await refreshPlayerLive().catch(() => undefined);
      await ensureDefaultProfileIfMissing(Platform.OS === "web" ? null : sessionToken, user);
      setNotice(`مرحبًا ${user.name ?? user.username ?? "بك"}! تم إنشاء حسابك وحفظ تقدّمك سحابيًا.`);
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "تعذر إنشاء الحساب حاليًا.";
      return { ok: false, error: message };
    } finally {
      setPendingAction(null);
    }
  }, [ensureDefaultProfileIfMissing, refresh, refreshPlayerLive]);

  const loginWithCredentials = useCallback(async (input: Api.LoginAccountPayload): Promise<AuthActionResult> => {
    setPendingAction("login");
    try {
      const { sessionToken, user: apiUser } = await Api.loginAccount(input);
      const user = toStoredUser(apiUser);
      if (Platform.OS !== "web" && sessionToken) {
        await setSessionToken(sessionToken);
      }
      await setUserInfo(user);
      void saveWelcomeGateChoice("member");
      await refresh();
      await refreshPlayerLive().catch(() => undefined);
      await ensureDefaultProfileIfMissing(Platform.OS === "web" ? null : sessionToken, user);
      setNotice(`أهلًا بعودتك ${user.name ?? user.username ?? ""}! تمت مزامنة حسابك.`);
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "تعذر تسجيل الدخول حاليًا.";
      return { ok: false, error: message };
    } finally {
      setPendingAction(null);
    }
  }, [ensureDefaultProfileIfMissing, refresh, refreshPlayerLive]);

  const changePassword = useCallback(async (input: { currentPassword: string; newPassword: string }): Promise<AuthActionResult> => {
    setPendingAction("password");
    try {
      await Api.changeAccountPassword(input);
      setNotice("تم تحديث كلمة المرور بنجاح.");
      return { ok: true };
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : "تعذر تحديث كلمة المرور.";
      return { ok: false, error: message };
    } finally {
      setPendingAction(null);
    }
  }, []);

  const login = useCallback(async () => {
    setPendingAction("login");
    try {
      await startOAuthLogin();
      setNotice("إذا لم تفتح صفحة الدخول، تحقق من الاتصال ثم حاول مجددًا.");
    } catch {
      setNotice("تعذر فتح صفحة تسجيل الدخول.");
    } finally {
      setPendingAction(null);
    }
  }, []);

  const logout = useCallback(async () => {
    setPendingAction("logout");
    try {
      try {
        await transport.logout();
      } catch {
        setSyncState("pending");
      }
      await clearUserInfo();
      await removeSessionToken();
      await clearSyncOutbox();
      await saveLastSyncVersion(0);
      setPendingSyncCount(0);
      void saveWelcomeGateChoice("guest");
      setSnapshot((state) => ({ ...state, user: null }));
      await refreshPlayerLive().catch(() => undefined);
      setSyncState("idle");
      setNotice("تم تسجيل الخروج. البيانات المحلية باقية على هذا الجهاز.");
    } catch {
      setSyncState("error");
      setNotice("تعذر إكمال تسجيل الخروج على هذا الجهاز.");
    } finally {
      setPendingAction(null);
    }
  }, [refreshPlayerLive, transport]);

  return {
    snapshot,
    loadState,
    syncState,
    pendingSyncCount,
    pendingAction,
    notice,
    refresh,
    setNotice,
    setActivePartner,
    selectTitle,
    saveProfile,
    createPartner,
    renamePartner,
    deletePartner,
    register,
    loginWithCredentials,
    changePassword,
    login,
    logout,
  };
}
