import { useCallback, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";

import { getApiBaseUrl, startOAuthLogin } from "@/constants/oauth";
import { clearUserInfo, getSessionToken, getUserInfo, removeSessionToken, type User } from "@/lib/_core/auth";
import { useGame } from "@/lib/tarneeb/game-context";
import {
  createSyncTransport,
  pullAccountData,
  pushPartnerDeletionToCloud,
  pushPartnerToCloud,
  pushProfileToCloud,
  remotePartnerToLocal,
  type PartnerSyncConflict,
} from "@/lib/tarneeb/account-sync";
import { recordDiagnostic } from "@/lib/tarneeb/diagnostics";
import {
  AI_PERSONAS,
  genomeFromPersona,
  loadCustomPersonasIntoRegistry,
  registerCustomPersona,
  unregisterCustomPersona,
} from "@/lib/tarneeb/personas";
import {
  loadCustomPartners,
  loadEvolvedPersonas,
  loadPendingPartnerDeletions,
  loadPlayerProfile,
  loadStoredStats,
  clearPendingPartnerDeletion,
  queuePendingPartnerDeletion,
  savePendingPartnerDeletions,
  saveCustomPartners,
  savePlayerProfile,
  type CustomPartnerData,
  type EvolvedPersonaMap,
  type PlayerProfileData,
} from "@/lib/tarneeb/storage";
import type { RoundRecord } from "@/lib/tarneeb/types";

export type AccountLoadState = "loading" | "ready" | "error";
export type AccountSyncState = "idle" | "syncing" | "synced" | "pending" | "offline" | "error" | "conflict";
export type AccountPendingAction = "profile" | "partner-create" | "partner-rename" | "partner-delete" | "partner-conflict" | "login" | "logout" | null;

export interface AccountSnapshot {
  user: User | null;
  profile: PlayerProfileData | null;
  partners: CustomPartnerData[];
  activePartnerId: string | null;
  records: RoundRecord[];
  evolvedPersonas: EvolvedPersonaMap;
}

export interface AccountProfileInput {
  name: string;
  avatarKey: string;
  avatarUri?: string;
}

export interface AccountPartnerInput extends AccountProfileInput {
  templateId: CustomPartnerData["templateId"];
}

export interface AccountController {
  snapshot: AccountSnapshot;
  loadState: AccountLoadState;
  syncState: AccountSyncState;
  partnerConflicts: PartnerSyncConflict[];
  pendingAction: AccountPendingAction;
  notice: string | null;
  refresh: () => Promise<void>;
  setNotice: (notice: string | null) => void;
  setActivePartner: (partnerId: string | null) => void;
  selectTitle: (titleKey: string) => Promise<boolean>;
  saveProfile: (input: AccountProfileInput) => Promise<boolean>;
  createPartner: (input: AccountPartnerInput) => Promise<boolean>;
  renamePartner: (partnerId: string, name: string) => Promise<boolean>;
  deletePartner: (partnerId: string) => Promise<boolean>;
  resolvePartnerConflict: (partnerId: string, choice: "local" | "server") => Promise<boolean>;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const EMPTY_SNAPSHOT: AccountSnapshot = {
  user: null,
  profile: null,
  partners: [],
  activePartnerId: null,
  records: [],
  evolvedPersonas: {},
};

export function useAccountController(): AccountController {
  const { settings, updateSettings } = useGame();
  const [snapshot, setSnapshot] = useState<AccountSnapshot>(EMPTY_SNAPSHOT);
  const [loadState, setLoadState] = useState<AccountLoadState>("loading");
  const [syncState, setSyncState] = useState<AccountSyncState>("idle");
  const [partnerConflicts, setPartnerConflicts] = useState<PartnerSyncConflict[]>([]);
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
    let local: { user: User | null; profile: PlayerProfileData | null; partners: CustomPartnerData[]; records: RoundRecord[]; evolvedPersonas: EvolvedPersonaMap };
    try {
      const [user, profile, partners, records, evolvedPersonas] = await Promise.all([
        getUserInfo().catch(() => null),
        loadPlayerProfile(),
        loadCustomPartners(),
        loadStoredStats().catch(() => [] as RoundRecord[]),
        loadEvolvedPersonas().catch(() => ({} as EvolvedPersonaMap)),
      ]);
      local = { user, profile, partners, records, evolvedPersonas };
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
      evolvedPersonas: local.evolvedPersonas,
    });
    setLoadState("ready");
    if (!local.user) {
      setPartnerConflicts([]);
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
      const { pulled, partnerConflicts: pulledConflicts, pendingUploads } = await pullAccountData({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
        loadProfile: loadPlayerProfile,
        loadPartners: loadCustomPartners,
        saveProfile: savePlayerProfile,
        savePartners: saveCustomPartners,
        loadPendingPartnerDeletions,
        savePendingPartnerDeletions,
      });
      if (requestId !== requestRef.current) return;
      if (!pulled) {
        setSyncState("error");
        return;
      }
      setPartnerConflicts(pulledConflicts);
      const [freshProfile, freshPartners] = await Promise.all([loadPlayerProfile(), loadCustomPartners()]);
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
      }));
      if (pulledConflicts.length > 0) {
        setSyncState("conflict");
        setNotice("توجد تعديلات متعارضة على شريك مخصص؛ احتفظنا بنسختك المحلية ولم نستبدل نسخة الخادم.");
      } else if (pendingUploads) {
        setSyncState("pending");
        setNotice("تم تحديث البيانات المحلية، وما زال رفع بعضها معلقًا حتى يتوفر الاتصال.");
      } else {
        setSyncState("synced");
      }
    } catch {
      if (requestId === requestRef.current) setSyncState("error");
    }
  }, [settings.activePartnerId, transport, updateSettings]);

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
      setNotice("تم حفظ اللقب على هذا الجهاز.");
      return true;
    } catch {
      setNotice("تعذر حفظ اللقب على هذا الجهاز.");
      return false;
    }
  }, [snapshot.profile]);

  const saveProfile = useCallback(async (input: AccountProfileInput) => {
    setPendingAction("profile");
    let localSaved = false;
    try {
      const name = input.name.trim().slice(0, 30);
      if (!name) {
        setNotice("أدخل اسمًا للبروفايل أولًا.");
        return false;
      }
      const profile: PlayerProfileData = {
        ...(snapshot.profile ?? {}),
        name,
        avatarKey: input.avatarKey === "female" ? "female" : "male",
        avatarUri: input.avatarUri,
        updatedAt: Date.now(),
      };
      await savePlayerProfile(profile);
      localSaved = true;
      setSnapshot((state) => ({ ...state, profile }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (!sessionToken && Platform.OS !== "web") {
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
      setSyncState(result.uploaded ? "synced" : "pending");
      setNotice(result.uploaded
        ? input.avatarUri
          ? "تم الحفظ. الصورة المخصصة تبقى على هذا الجهاز."
          : "تم الحفظ ومزامنته."
        : "تم الحفظ على الجهاز، والمزامنة معلقة.");
      return true;
    } catch {
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم الحفظ على الجهاز، والمزامنة معلقة." : "تعذر حفظ البروفايل.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.profile, transport]);

  const createPartner = useCallback(async (input: AccountPartnerInput) => {
    setPendingAction("partner-create");
    let localSaved = false;
    try {
      const name = input.name.trim().slice(0, 30);
      const templateId = input.templateId && input.templateId in AI_PERSONAS ? input.templateId : "walid";
      if (!name) {
        setNotice("أدخل اسمًا للشريك المخصص.");
        return false;
      }
      const evolved = snapshot.evolvedPersonas[templateId];
      const now = Date.now();
      const partner: CustomPartnerData = {
        id: `${now.toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`,
        name,
        avatarKey: input.avatarKey === "female" ? "female" : "male",
        avatarUri: input.avatarUri,
        templateId,
        genome: evolved ? { ...evolved.genome } : genomeFromPersona(AI_PERSONAS[templateId]),
        generation: evolved?.generation ?? 0,
        stagnantGenerations: 0,
        serverVersion: 0,
        createdAt: now,
        updatedAt: now,
      };
      const partners = [partner, ...snapshot.partners];
      await saveCustomPartners(partners);
      localSaved = true;
      registerCustomPersona(partner);
      setSnapshot((state) => ({ ...state, partners }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (!sessionToken && Platform.OS !== "web") {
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
      if (result.partner) {
        const acknowledged = partners.map((entry) => entry.id === partner.id ? result.partner! : entry);
        await saveCustomPartners(acknowledged);
        setSnapshot((state) => ({ ...state, partners: acknowledged }));
      }
      if (result.conflict) {
        setPartnerConflicts((current) => [...current.filter((entry) => entry.id !== partner.id), result.conflict!]);
        setSyncState("conflict");
        setNotice("تعارضت نسخة الشريك مع نسخة الخادم؛ احتفظنا بالنسختين ولم نستبدل بياناتك.");
      } else {
        setPartnerConflicts((current) => current.filter((entry) => entry.id !== partner.id));
        setSyncState(result.uploaded ? "synced" : "pending");
        setNotice(result.uploaded ? "تم إنشاء الشريك ومزامنته." : "تم إنشاء الشريك، والمزامنة معلقة.");
      }
      return true;
    } catch {
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم إنشاء الشريك على الجهاز، والمزامنة معلقة." : "تعذر إنشاء الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.evolvedPersonas, snapshot.partners, transport]);

  const renamePartner = useCallback(async (partnerId: string, name: string) => {
    setPendingAction("partner-rename");
    let localSaved = false;
    try {
      const clean = name.trim().slice(0, 30);
      if (!clean) {
        setNotice("أدخل اسمًا أولًا.");
        return false;
      }
      const partners = snapshot.partners.map((partner) => partner.id === partnerId
        ? { ...partner, name: clean, updatedAt: Date.now() }
        : partner);
      const updated = partners.find((partner) => partner.id === partnerId) ?? null;
      if (!updated) return false;
      await saveCustomPartners(partners);
      localSaved = true;
      registerCustomPersona(updated);
      setSnapshot((state) => ({ ...state, partners }));
      const sessionToken = await getSessionToken().catch(() => null);
      if (sessionToken || Platform.OS === "web") {
        const result = await pushPartnerToCloud({
          sessionToken,
          allowCookieAuth: Platform.OS === "web",
          transport,
          onDiagnostic: (entry) => {
            void recordDiagnostic({ kind: "network", message: entry.message });
          },
        }, updated);
        if (result.partner) {
          const acknowledged = partners.map((entry) => entry.id === partnerId ? result.partner! : entry);
          await saveCustomPartners(acknowledged);
          setSnapshot((state) => ({ ...state, partners: acknowledged }));
        }
        if (result.conflict) {
          setPartnerConflicts((current) => [...current.filter((entry) => entry.id !== partnerId), result.conflict!]);
          setSyncState("conflict");
          setNotice("تعارضت إعادة التسمية مع تعديل على جهاز آخر؛ احتفظنا بنسختك المحلية ولم نكتب فوق الخادم.");
        } else {
          setPartnerConflicts((current) => current.filter((entry) => entry.id !== partnerId));
          setSyncState(result.uploaded ? "synced" : "pending");
          setNotice("تمت إعادة التسمية.");
        }
      }
      return true;
    } catch {
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تمت إعادة التسمية محليًا، والمزامنة معلقة." : "تعذر إعادة تسمية الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [snapshot.partners, transport]);

  const deletePartner = useCallback(async (partnerId: string) => {
    setPendingAction("partner-delete");
    let localSaved = false;
    try {
      const sessionToken = await getSessionToken().catch(() => null);
      const shouldSyncDelete = Boolean(sessionToken) || (Platform.OS === "web" && Boolean(snapshot.user));
      if (shouldSyncDelete && !(await queuePendingPartnerDeletion(partnerId))) {
        throw new Error("Could not persist partner deletion intent");
      }
      const partners = snapshot.partners.filter((partner) => partner.id !== partnerId);
      await saveCustomPartners(partners);
      localSaved = true;
      setPartnerConflicts((current) => current.filter((entry) => entry.id !== partnerId));
      unregisterCustomPersona(partnerId);
      if (snapshot.activePartnerId === partnerId) setActivePartner(null);
      setSnapshot((state) => ({ ...state, partners, activePartnerId: state.activePartnerId === partnerId ? null : state.activePartnerId }));
      const cloudDeleted = await pushPartnerDeletionToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
      }, partnerId);
      const tombstoneCleared = !shouldSyncDelete || (cloudDeleted && await clearPendingPartnerDeletion(partnerId));
      const synced = cloudDeleted && tombstoneCleared;
      setSyncState(synced ? "synced" : shouldSyncDelete ? "pending" : "idle");
      setNotice(synced ? "تم حذف الشريك ومزامنة الحذف." : "تم الحذف من الجهاز؛ سيُعاد إرسال الحذف عند توفر الاتصال.");
      return true;
    } catch {
      setSyncState(localSaved ? "pending" : "error");
      setNotice(localSaved ? "تم الحذف من الجهاز، والمزامنة معلقة." : "تعذر حذف الشريك.");
      return localSaved;
    } finally {
      setPendingAction(null);
    }
  }, [setActivePartner, snapshot.activePartnerId, snapshot.partners, snapshot.user, transport]);

  const resolvePartnerConflict = useCallback(async (partnerId: string, choice: "local" | "server") => {
    const conflict = partnerConflicts.find((entry) => entry.id === partnerId);
    const local = snapshot.partners.find((entry) => entry.id === partnerId);
    if (!conflict || !local) return false;
    setPendingAction("partner-conflict");
    try {
      if (choice === "server") {
        const latestRecords = await transport.listPartners();
        const latestRecord = latestRecords.find((entry) => entry.id === partnerId);
        const latestServerPartner = latestRecord ? remotePartnerToLocal(latestRecord, local) : null;
        if (latestRecord && !latestServerPartner) {
          throw new Error("The latest server partner record is invalid");
        }
        const partners = latestServerPartner
          ? snapshot.partners.map((entry) => entry.id === partnerId ? latestServerPartner : entry)
          : snapshot.partners.filter((entry) => entry.id !== partnerId);
        if (latestServerPartner) registerCustomPersona(latestServerPartner);
        else unregisterCustomPersona(partnerId);
        if (!latestServerPartner && snapshot.activePartnerId === partnerId) setActivePartner(null);
        await saveCustomPartners(partners);
        setSnapshot((current) => ({
          ...current,
          partners,
          activePartnerId: !latestServerPartner && current.activePartnerId === partnerId ? null : current.activePartnerId,
        }));
        const remaining = partnerConflicts.filter((entry) => entry.id !== partnerId);
        setPartnerConflicts(remaining);
        setSyncState(remaining.length > 0 ? "conflict" : "synced");
        setNotice(latestServerPartner ? "اعتمدنا أحدث نسخة من الخادم لهذا الشريك." : "تأكدنا من حذف الشريك من الخادم واعتمدنا الحذف.");
        return true;
      }

      const candidate: CustomPartnerData = conflict.serverPartner
        ? { ...local, serverVersion: conflict.serverPartner.serverVersion, syncBase: conflict.serverPartner.syncBase }
        : { ...local, serverVersion: 0, syncBase: undefined };
      const staged = snapshot.partners.map((entry) => entry.id === partnerId ? candidate : entry);
      await saveCustomPartners(staged);
      registerCustomPersona(candidate);
      setSnapshot((current) => ({ ...current, partners: staged }));

      const sessionToken = await getSessionToken().catch(() => null);
      if (!sessionToken && Platform.OS !== "web") {
        const remaining = partnerConflicts.filter((entry) => entry.id !== partnerId);
        setPartnerConflicts(remaining);
        setSyncState("pending");
        setNotice("احتفظنا بنسختك على الجهاز؛ ستُرفع عند تسجيل الدخول وعودة الاتصال.");
        return true;
      }

      const result = await pushPartnerToCloud({
        sessionToken,
        allowCookieAuth: Platform.OS === "web",
        transport,
      }, candidate);
      if (result.partner) {
        const acknowledged = staged.map((entry) => entry.id === partnerId ? result.partner! : entry);
        await saveCustomPartners(acknowledged);
        setSnapshot((current) => ({ ...current, partners: acknowledged }));
      }
      if (result.conflict) {
        setPartnerConflicts((current) => [...current.filter((entry) => entry.id !== partnerId), result.conflict!]);
        setSyncState("conflict");
        setNotice("ظهر تعديل جديد أثناء الحل؛ لم نستبدل أي نسخة. أعد اختيار النسخة المطلوبة.");
        return false;
      }
      const remaining = partnerConflicts.filter((entry) => entry.id !== partnerId);
      setPartnerConflicts(remaining);
      setSyncState(result.uploaded ? (remaining.length ? "conflict" : "synced") : "pending");
      setNotice(result.uploaded ? "احتفظنا بنسخة هذا الجهاز ومزامنتها مع الخادم." : "احتفظنا بنسختك على الجهاز؛ المزامنة معلقة.");
      return true;
    } catch {
      setSyncState("error");
      setNotice("تعذر حل التعارض الآن؛ لم نحذف بياناتك المحلية.");
      return false;
    } finally {
      setPendingAction(null);
    }
  }, [partnerConflicts, setActivePartner, snapshot.activePartnerId, snapshot.partners, transport]);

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
      setPartnerConflicts([]);
      setSnapshot((state) => ({ ...state, user: null }));
      setSyncState("idle");
      setNotice("تم تسجيل الخروج. البيانات المحلية باقية على هذا الجهاز.");
    } catch {
      setSyncState("error");
      setNotice("تعذر إكمال تسجيل الخروج على هذا الجهاز.");
    } finally {
      setPendingAction(null);
    }
  }, [transport]);

  return {
    snapshot,
    loadState,
    syncState,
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
    partnerConflicts,
    resolvePartnerConflict,
    login,
    logout,
  };
}
