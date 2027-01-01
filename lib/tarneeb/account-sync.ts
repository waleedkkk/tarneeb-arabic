import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@/server/routers";
import {
  hasMeaningfulCampaignProgress,
  mergeCampaignState,
  type CampaignState,
} from "./campaign/state";
import { AVAILABLE_AI_PERSONA_IDS } from "./personas";
import {
  hasMeaningfulPuzzleProgress,
  mergePuzzleState,
} from "./puzzles/state";
import type { PuzzleState } from "./puzzles/types";
import type { CustomPartnerData, EvolvedPersonaMap, PlayerProfileData } from "./storage";
import { mergeProgression, type ProgressionState } from "./progression/state";
import { normalizeProgression } from "./progression/storage";
import {
  mergeRoundRecords,
  parseCampaignJson,
  parsePuzzleJson,
  parseRoundStatsJson,
} from "./sync-schemas";
import { mergePartnerTombstones, type SyncOutboxPayload } from "./sync-outbox";
import type { RoundRecord } from "./types";

/**
 * مزامنة الحساب (بروفايل + شركاء مخصصون + التقدّم) مع السيرفر.
 *
 * مبدآن صارمان:
 * 1. التخزين المحلي مصدر الحقيقة أثناء اللعب دائمًا — السيرفر نسخة احتياطية.
 * 2. بلا جلسة = صفر شبكة: كل الدوال تتحقق من التوكن أولًا وتتخطى بصمت.
 * الفشل الشبكي لا يوقف اللعب أبدًا (التقاط هادئ داخلي).
 *
 * كل الاعتماديات تُحقن (نقل/تخزين/جلسة) لتبقى الدوال خالصة قابلة للاختبار
 * دون React Native أو AsyncStorage.
 */

export type RemotePartnerRecord = {
  id: string;
  name: string;
  avatarKey: string;
  genome: string;
  generation: number;
  stagnantGenerations: number;
  createdAt: number | Date;
  updatedAt: number | Date;
};

export type RemoteProfileRecord = {
  name: string;
  avatarKey: string;
  titleKey?: string | null;
  updatedAt: number | Date;
};

export type SyncBootstrapResponse =
  | {
      unchanged: true;
      syncVersion: number;
      deletedPartners: Record<string, number>;
    }
  | {
      unchanged: false;
      syncVersion: number;
      deletedPartners: Record<string, number>;
      profile: RemoteProfileRecord | null | undefined;
      partners: RemotePartnerRecord[];
      progress: { data: string; totalXp: number; updatedAt: number | Date } | null | undefined;
      evolvedPersonas: { data: string; updatedAt: number | Date } | null | undefined;
      campaign: { data: string; totalStars: number; updatedAt: number | Date } | null | undefined;
      puzzles: { data: string; solvedCount: number; updatedAt: number | Date } | null | undefined;
      roundStats: { data: string; totalRounds: number; updatedAt: number | Date } | null | undefined;
    };

export interface SyncTransport {
  logout: () => Promise<unknown>;
  deletePartner: (id: string) => Promise<unknown>;
  getProfile: () => Promise<RemoteProfileRecord | null | undefined>;
  listPartners: () => Promise<RemotePartnerRecord[]>;
  saveProfile: (input: { name: string; avatarKey: string; titleKey?: string | null }) => Promise<unknown>;
  savePartner: (input: { id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number }) => Promise<unknown>;
  getProgress?: () => Promise<{ data: string; totalXp: number; updatedAt: number | Date } | null | undefined>;
  saveProgress?: (input: { data: string }) => Promise<unknown>;
  getEvolvedPersonas?: () => Promise<{ data: string; updatedAt: number | Date } | null | undefined>;
  saveEvolvedPersonas?: (input: { data: string }) => Promise<unknown>;
  getCampaign?: () => Promise<{ data: string; totalStars: number; updatedAt: number | Date } | null | undefined>;
  saveCampaign?: (input: { data: string }) => Promise<unknown>;
  getPuzzles?: () => Promise<{ data: string; solvedCount: number; updatedAt: number | Date } | null | undefined>;
  savePuzzles?: (input: { data: string }) => Promise<unknown>;
  getRoundStats?: () => Promise<{ data: string; totalRounds: number; updatedAt: number | Date } | null | undefined>;
  saveRoundStats?: (input: { data: string }) => Promise<unknown>;
  syncBootstrap?: (input?: { sinceVersion?: number }) => Promise<SyncBootstrapResponse>;
}

export function createSyncTransport(options: { apiBaseUrl: string; getToken: () => Promise<string | null>; webCookieAuth?: boolean }): SyncTransport {
  let cached: ReturnType<typeof createTRPCProxyClient<AppRouter>> | null = null;
  const proxy = () => {
    if (!cached) {
      cached = createTRPCProxyClient<AppRouter>({
        links: [
          httpBatchLink({
            url: `${options.apiBaseUrl.replace(/\/$/, "")}/api/trpc`,
            transformer: superjson,
            headers: async () => {
              const token = await options.getToken();
              return token ? { Authorization: `Bearer ${token}` } : {};
            },
            fetch: options.webCookieAuth
              ? (url, init) => fetch(url, { ...init, credentials: "include" })
              : undefined,
          }),
        ],
      });
    }
    return cached;
  };
  return {
    logout: () => proxy().auth.logout.mutate(),
    deletePartner: (id: string) => proxy().tarneeb.deleteCustomPartner.mutate({ id }),
    getProfile: () => proxy().tarneeb.getProfile.query(),
    listPartners: () => proxy().tarneeb.listCustomPartners.query(),
    saveProfile: (input) => proxy().tarneeb.saveProfile.mutate(input),
    savePartner: (input) => proxy().tarneeb.saveCustomPartner.mutate(input),
    getProgress: () => proxy().tarneeb.getProgress.query(),
    saveProgress: (input) => proxy().tarneeb.saveProgress.mutate(input),
    getEvolvedPersonas: () => proxy().tarneeb.getEvolvedPersonas.query(),
    saveEvolvedPersonas: (input) => proxy().tarneeb.saveEvolvedPersonas.mutate(input),
    getCampaign: () => proxy().tarneeb.getCampaign.query(),
    saveCampaign: (input) => proxy().tarneeb.saveCampaign.mutate(input),
    getPuzzles: () => proxy().tarneeb.getPuzzles.query(),
    savePuzzles: (input) => proxy().tarneeb.savePuzzles.mutate(input),
    getRoundStats: () => proxy().tarneeb.getRoundStats.query(),
    saveRoundStats: (input) => proxy().tarneeb.saveRoundStats.mutate(input),
    syncBootstrap: (input) => proxy().tarneeb.syncBootstrap.query(input),
  };
}

/** بوابة المزامنة: التوكن مطلوب أصلًا، أو cookie المصادقة على الويب. */
export function shouldSync(sessionToken: string | null | undefined, allowCookieAuth = false): boolean {
  return allowCookieAuth || (typeof sessionToken === "string" && sessionToken.length > 0);
}

/**
 * شبكة أمان عمود avatarKey (varchar(64) بالقاعدة): أي قيمة أطول من الحد
 * (أو فارغة) تُستبدل بمفتاح افتراضي آمن قبل لمس الشبكة — لا تصل القيمة
 * الأصلية الطويلة لطبقة النقل أبدًا. القيمة المحلية المخزنة لا تُمس.
 */
export const SYNC_AVATAR_KEY_LIMIT = 60;

export function sanitizeAvatarKeyForSync(
  avatarKey: string,
  fallback = "male",
): { avatarKey: string; substituted: boolean } {
  if (typeof avatarKey === "string" && avatarKey.length > 0 && avatarKey.length <= SYNC_AVATAR_KEY_LIMIT) {
    return { avatarKey, substituted: false };
  }
  return { avatarKey: fallback, substituted: true };
}

export interface SyncDiagnostic {
  kind: string;
  message: string;
}

const toMs = (value: number | Date | string): number => {
  if (typeof value === "number") return value;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : 0;
};

export interface ProfileMerge {
  profile: PlayerProfileData | null;
  saveLocal: boolean;
  upload: boolean;
}

/** دمج الأحدث-يفوز: الأحدث زمنيًا ينتصر، والتساوي يُبقي المحلي بلا حركة. */
export function mergeProfile(
  local: PlayerProfileData | null,
  remote: { name: string; avatarKey: string; titleKey?: string | null; updatedAt: number | Date } | null | undefined,
): ProfileMerge {
  if (!local && !remote) return { profile: null, saveLocal: false, upload: false };
  if (!local && remote) {
    return {
      profile: {
        name: remote.name,
        avatarKey: remote.avatarKey,
        ...(remote.titleKey ? { titleKey: remote.titleKey } : {}),
        updatedAt: toMs(remote.updatedAt),
      },
      saveLocal: true,
      upload: false,
    };
  }
  if (local && !remote) return { profile: local, saveLocal: false, upload: true };
  const remoteMs = toMs(remote!.updatedAt);
  if (remoteMs > local!.updatedAt) {
    const titleKey = remote!.titleKey ?? local!.titleKey;
    return {
      profile: {
        name: remote!.name,
        avatarKey: remote!.avatarKey,
        ...(titleKey ? { titleKey } : {}),
        ...(local!.avatarUri ? { avatarUri: local!.avatarUri } : {}),
        updatedAt: remoteMs,
      },
      saveLocal: true,
      upload: false,
    };
  }
  return { profile: local, saveLocal: false, upload: remoteMs < local!.updatedAt };
}

export interface PartnersMerge {
  partners: CustomPartnerData[];
  saveLocal: boolean;
  toUpload: CustomPartnerData[];
  toDeleteRemote: string[];
}

function serializePartnerGenome(partner: Pick<CustomPartnerData, "genome" | "gender">): string {
  return JSON.stringify(
    partner.gender ? { ...partner.genome, gender: partner.gender } : partner.genome,
  );
}

/** اتحاد حسب المعرف مع فوز الأحدث لكل شريك واحترام شواهد الحذف (tombstones). */
export function mergePartners(
  local: CustomPartnerData[],
  remote: RemotePartnerRecord[],
  tombstones?: Readonly<Record<string, number>>,
): PartnersMerge {
  const isDeletedAt = (id: string, updatedAtMs: number): boolean => {
    const deletedAt = tombstones?.[id];
    return typeof deletedAt === "number" && Number.isFinite(deletedAt) && deletedAt >= updatedAtMs;
  };

  const byId = new Map<string, CustomPartnerData>();
  for (const entry of local) {
    if (isDeletedAt(entry.id, entry.updatedAt)) continue;
    byId.set(entry.id, entry);
  }
  const toUpload: CustomPartnerData[] = [];
  const toDeleteRemote: string[] = [];
  const seenRemote = new Set<string>();
  const suppressedRemote = new Set<string>();
  for (const entry of remote) {
    seenRemote.add(entry.id);
    const current = byId.get(entry.id);
    const remoteUpdatedAt = toMs(entry.updatedAt);
    if (isDeletedAt(entry.id, remoteUpdatedAt)) {
      suppressedRemote.add(entry.id);
      if (!current) {
        toDeleteRemote.push(entry.id);
      }
      continue;
    }
    let genome: CustomPartnerData["genome"];
    let remoteGender: "male" | "female" | undefined;
    try {
      const raw = JSON.parse(entry.genome) as CustomPartnerData["genome"] & { gender?: unknown };
      if (raw.gender === "male" || raw.gender === "female") {
        remoteGender = raw.gender;
      }
      const { gender: _ignoredGender, ...pureGenome } = raw;
      genome = pureGenome;
    } catch {
      continue;
    }
    const resolvedGender = remoteGender ?? current?.gender;
    const normalized: CustomPartnerData = {
      id: entry.id,
      name: entry.name,
      avatarKey: entry.avatarKey,
      genome,
      generation: entry.generation,
      stagnantGenerations: entry.stagnantGenerations,
      ...(resolvedGender ? { gender: resolvedGender } : {}),
      ...(current?.templateId ? { templateId: current.templateId } : {}),
      ...(current?.avatarUri ? { avatarUri: current.avatarUri } : {}),
      ...(current?.lastTrainedAt !== undefined ? { lastTrainedAt: current.lastTrainedAt } : {}),
      ...(current?.lastFitness !== undefined ? { lastFitness: current.lastFitness } : {}),
      ...(current?.lastNote !== undefined ? { lastNote: current.lastNote } : {}),
      createdAt: toMs(entry.createdAt),
      updatedAt: remoteUpdatedAt,
    };
    if (!current || normalized.updatedAt > current.updatedAt) {
      byId.set(entry.id, normalized);
    } else if (normalized.updatedAt < current.updatedAt) {
      toUpload.push(current);
    }
  }
  const partners = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const entry of local) {
    if (isDeletedAt(entry.id, entry.updatedAt)) continue;
    if (!seenRemote.has(entry.id) || suppressedRemote.has(entry.id)) toUpload.push(entry);
  }
  const saveLocal = JSON.stringify(partners) !== JSON.stringify(local);
  return { partners, saveLocal, toUpload, toDeleteRemote };
}

export interface SyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: SyncTransport;
  loadProfile: () => Promise<PlayerProfileData | null>;
  loadPartners: () => Promise<CustomPartnerData[]>;
  saveProfile: (profile: PlayerProfileData) => Promise<void>;
  savePartners: (partners: CustomPartnerData[]) => Promise<void>;
  loadTombstones?: () => Promise<Record<string, number>>;
  saveTombstones?: (map: Record<string, number>) => Promise<void>;
}

/** سحب عند الدخول: دمج ثم حفظ محلي ورفع ما فاز محليًا. صامت تمامًا عند الفشل. */
export async function pullAccountData(deps: SyncDeps): Promise<{ pulled: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return { pulled: false };
  try {
    const [localProfile, localPartners, localTombstones, remoteProfile, remotePartners] = await Promise.all([
      deps.loadProfile(),
      deps.loadPartners(),
      deps.loadTombstones ? deps.loadTombstones() : Promise.resolve({} as Record<string, number>),
      deps.transport.getProfile(),
      deps.transport.listPartners(),
    ]);
    const profileMerge = mergeProfile(localProfile, remoteProfile);
    if (profileMerge.saveLocal && profileMerge.profile) await deps.saveProfile(profileMerge.profile);
    if (profileMerge.upload && profileMerge.profile) {
      const guarded = sanitizeAvatarKeyForSync(profileMerge.profile.avatarKey);
      await deps.transport
        .saveProfile({
          name: profileMerge.profile.name,
          avatarKey: guarded.avatarKey,
          ...(profileMerge.profile.titleKey ? { titleKey: profileMerge.profile.titleKey } : {}),
        })
        .catch(() => undefined);
    }
    const partnersMerge = mergePartners(localPartners, remotePartners, localTombstones);
    if (partnersMerge.saveLocal) await deps.savePartners(partnersMerge.partners);
    for (const id of partnersMerge.toDeleteRemote) {
      await deps.transport.deletePartner(id).catch(() => undefined);
    }
    for (const partner of partnersMerge.toUpload) {
      const guarded = sanitizeAvatarKeyForSync(partner.avatarKey);
      await deps.transport.savePartner({
        id: partner.id,
        name: partner.name,
        avatarKey: guarded.avatarKey,
        genome: serializePartnerGenome(partner),
        generation: partner.generation,
        stagnantGenerations: partner.stagnantGenerations,
      }).catch(() => undefined);
    }
    return { pulled: true };
  } catch {
    return { pulled: false };
  }
}

export interface PushResult {
  uploaded: boolean;
  substituted: boolean;
}

/** رفع صامت بعد تعديل محلي: بلا جلسة يُتخطى، والفشل لا يرمي أبدًا. */
export async function pushProfileToCloud(
  deps: Pick<SyncDeps, "sessionToken" | "allowCookieAuth" | "transport"> & { onDiagnostic?: (entry: SyncDiagnostic) => void },
  profile: PlayerProfileData,
): Promise<PushResult> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return { uploaded: false, substituted: false };
  const guarded = sanitizeAvatarKeyForSync(profile.avatarKey);
  if (guarded.substituted) {
    deps.onDiagnostic?.({
      kind: "sync",
      message: "profile avatarKey exceeded sync limit; uploaded default avatar instead (local photo kept on device)",
    });
  }
  try {
    await deps.transport.saveProfile({
      name: profile.name,
      avatarKey: guarded.avatarKey,
      ...(profile.titleKey ? { titleKey: profile.titleKey } : {}),
    });
    return { uploaded: true, substituted: guarded.substituted };
  } catch {
    // فشل الشبكة لا يوقف اللعب.
    return { uploaded: false, substituted: guarded.substituted };
  }
}

/** حذف سحابي صامت (حتى لا يعود المحذوف من السحابة عند السحب التالي). */
export async function pushPartnerDeletionToCloud(
  deps: Pick<SyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  partnerId: string,
): Promise<boolean> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return false;
  try {
    await deps.transport.deletePartner(partnerId);
    return true;
  } catch {
    return false;
  }
}

/** رفع شريك محلي للسحابة (بدون صورة مخصصة — محلية فقط). */
export async function pushPartnerToCloud(
  deps: Pick<SyncDeps, "sessionToken" | "allowCookieAuth" | "transport"> & { onDiagnostic?: (entry: SyncDiagnostic) => void },
  partner: CustomPartnerData,
): Promise<PushResult> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return { uploaded: false, substituted: false };
  const guarded = sanitizeAvatarKeyForSync(partner.avatarKey);
  if (guarded.substituted) {
    deps.onDiagnostic?.({
      kind: "sync",
      message: "partner avatarKey exceeded sync limit; uploaded default avatar instead (local photo kept on device)",
    });
  }
  try {
    await deps.transport.savePartner({
      id: partner.id,
      name: partner.name,
      avatarKey: guarded.avatarKey,
      genome: serializePartnerGenome(partner),
      generation: partner.generation,
      stagnantGenerations: partner.stagnantGenerations,
    });
    return { uploaded: true, substituted: guarded.substituted };
  } catch {
    // فشل الشبكة لا يوقف اللعب.
    return { uploaded: false, substituted: guarded.substituted };
  }
}

export interface ProgressSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: Pick<SyncTransport, "getProgress" | "saveProgress">;
  loadProgression: () => Promise<ProgressionState | null>;
  saveProgression?: (state: ProgressionState) => Promise<void>;
  applyMerged?: (remote: ProgressionState) => Promise<ProgressionState>;
}

export interface ProgressPullResult {
  pulled: boolean;
  state: ProgressionState | null;
  changed: boolean;
}

function hasMeaningfulProgress(state: ProgressionState): boolean {
  return state.totalXp > 0 || state.lastActiveDay !== null || state.avatarFrame !== null;
}

/** سحب ودمج حالة التقدّم من السحابة. بلا جلسة = صفر شبكة، والفشل صامت تمامًا. */
export async function pullProgressFromCloud(deps: ProgressSyncDeps): Promise<ProgressPullResult> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.getProgress) {
    return { pulled: false, state: null, changed: false };
  }
  try {
    const [localState, remoteRow] = await Promise.all([
      deps.loadProgression(),
      deps.transport.getProgress(),
    ]);
    let remoteState: ProgressionState | null = null;
    if (remoteRow && typeof remoteRow.data === "string") {
      try {
        remoteState = normalizeProgression(JSON.parse(remoteRow.data));
      } catch {
        remoteState = null;
      }
    }
    if (remoteState) {
      let merged: ProgressionState;
      if (deps.applyMerged) {
        merged = await deps.applyMerged(remoteState);
      } else {
        merged = localState ? mergeProgression(localState, remoteState) : remoteState;
        if (deps.saveProgression) await deps.saveProgression(merged);
      }
      const changed = !localState || JSON.stringify(merged) !== JSON.stringify(localState);
      if (deps.transport.saveProgress && JSON.stringify(merged) !== JSON.stringify(remoteState)) {
        await deps.transport.saveProgress({ data: JSON.stringify(merged) }).catch(() => undefined);
      }
      return { pulled: true, state: merged, changed };
    }
    if (localState && hasMeaningfulProgress(localState) && deps.transport.saveProgress) {
      await deps.transport.saveProgress({ data: JSON.stringify(localState) }).catch(() => undefined);
    }
    return { pulled: true, state: localState, changed: false };
  } catch {
    return { pulled: false, state: null, changed: false };
  }
}

/** رفع حالة التقدّم للسحابة: بلا جلسة يُتخطى، والفشل لا يرمي أبدًا. */
export async function pushProgressToCloud(
  deps: Pick<ProgressSyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  state: ProgressionState,
): Promise<{ uploaded: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.saveProgress) {
    return { uploaded: false };
  }
  try {
    await deps.transport.saveProgress({ data: JSON.stringify(state) });
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

export interface EvolvedPersonasMerge {
  merged: EvolvedPersonaMap;
  saveLocal: boolean;
  upload: boolean;
}

/** دمج خرائط الشخصيات المتطورة السبع: الجيل الأعلى يفوز، والتعادل يحسمه الأحدث زمنيًا. */
export function mergeEvolvedPersonas(
  local: EvolvedPersonaMap,
  remote: EvolvedPersonaMap,
): EvolvedPersonasMerge {
  const merged: EvolvedPersonaMap = {};
  let saveLocal = false;
  let upload = false;

  for (const id of AVAILABLE_AI_PERSONA_IDS) {
    const loc = local[id];
    const rem = remote[id];
    if (!loc && !rem) continue;
    if (loc && !rem) {
      merged[id] = loc;
      upload = true;
      continue;
    }
    if (!loc && rem) {
      merged[id] = rem;
      saveLocal = true;
      continue;
    }
    if (rem!.generation > loc!.generation) {
      merged[id] = rem!;
      saveLocal = true;
    } else if (loc!.generation > rem!.generation) {
      merged[id] = loc!;
      upload = true;
    } else if (rem!.updatedAt > loc!.updatedAt) {
      merged[id] = rem!;
      saveLocal = true;
    } else if (loc!.updatedAt > rem!.updatedAt) {
      merged[id] = loc!;
      upload = true;
    } else {
      merged[id] = loc!;
    }
  }

  return { merged, saveLocal, upload };
}

export interface EvolvedPersonasSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: Pick<SyncTransport, "getEvolvedPersonas" | "saveEvolvedPersonas">;
  loadEvolvedPersonas: () => Promise<EvolvedPersonaMap>;
  saveEvolvedPersonas: (map: EvolvedPersonaMap) => Promise<void>;
}

export interface EvolvedPersonasPullResult {
  pulled: boolean;
  map: EvolvedPersonaMap;
  changed: boolean;
}

/** سحب ودمج الشخصيات السبع المتطورة من السحابة. بلا جلسة = صفر شبكة، والفشل صامت تمامًا. */
export async function pullEvolvedPersonasFromCloud(
  deps: EvolvedPersonasSyncDeps,
): Promise<EvolvedPersonasPullResult> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.getEvolvedPersonas) {
    return { pulled: false, map: {}, changed: false };
  }
  try {
    const [localMap, remoteRow] = await Promise.all([
      deps.loadEvolvedPersonas(),
      deps.transport.getEvolvedPersonas(),
    ]);
    let remoteMap: EvolvedPersonaMap = {};
    if (remoteRow && typeof remoteRow.data === "string") {
      try {
        const parsed = JSON.parse(remoteRow.data);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          remoteMap = parsed as EvolvedPersonaMap;
        }
      } catch {
        remoteMap = {};
      }
    }
    const hasRemote = Object.keys(remoteMap).length > 0;
    const hasLocal = Object.keys(localMap).length > 0;
    if (!hasRemote) {
      if (hasLocal && deps.transport.saveEvolvedPersonas) {
        await deps.transport.saveEvolvedPersonas({ data: JSON.stringify(localMap) }).catch(() => undefined);
      }
      return { pulled: true, map: localMap, changed: false };
    }
    const { merged, saveLocal, upload } = mergeEvolvedPersonas(localMap, remoteMap);
    if (saveLocal) await deps.saveEvolvedPersonas(merged);
    if (upload && deps.transport.saveEvolvedPersonas) {
      await deps.transport.saveEvolvedPersonas({ data: JSON.stringify(merged) }).catch(() => undefined);
    }
    return { pulled: true, map: merged, changed: saveLocal };
  } catch {
    return { pulled: false, map: {}, changed: false };
  }
}

/** رفع الشخصيات السبع المتطورة للسحابة: بلا جلسة يُتخطى، والفشل لا يرمي أبدًا. */
export async function pushEvolvedPersonasToCloud(
  deps: Pick<EvolvedPersonasSyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  map: EvolvedPersonaMap,
): Promise<{ uploaded: boolean }> {
  if (
    !shouldSync(deps.sessionToken, deps.allowCookieAuth)
    || !deps.transport.saveEvolvedPersonas
    || Object.keys(map).length === 0
  ) {
    return { uploaded: false };
  }
  try {
    await deps.transport.saveEvolvedPersonas({ data: JSON.stringify(map) });
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

export interface CampaignSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: Pick<SyncTransport, "getCampaign" | "saveCampaign">;
  loadCampaign: () => Promise<CampaignState | null>;
  saveCampaign?: (state: CampaignState) => Promise<void>;
  applyMerged?: (remote: CampaignState) => Promise<CampaignState>;
}

export async function pullCampaignFromCloud(
  deps: CampaignSyncDeps,
): Promise<{ pulled: boolean; state: CampaignState | null; changed: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.getCampaign) {
    return { pulled: false, state: null, changed: false };
  }
  try {
    const [localState, remoteRow] = await Promise.all([
      deps.loadCampaign(),
      deps.transport.getCampaign(),
    ]);
    const remoteState =
      remoteRow && typeof remoteRow.data === "string" ? parseCampaignJson(remoteRow.data) : null;
    if (remoteState) {
      let merged: CampaignState;
      if (deps.applyMerged) {
        merged = await deps.applyMerged(remoteState);
      } else {
        merged = localState ? mergeCampaignState(localState, remoteState) : remoteState;
        if (deps.saveCampaign) await deps.saveCampaign(merged);
      }
      const changed = !localState || JSON.stringify(merged) !== JSON.stringify(localState);
      if (deps.transport.saveCampaign && JSON.stringify(merged) !== JSON.stringify(remoteState)) {
        await deps.transport.saveCampaign({ data: JSON.stringify(merged) }).catch(() => undefined);
      }
      return { pulled: true, state: merged, changed };
    }
    if (localState && hasMeaningfulCampaignProgress(localState) && deps.transport.saveCampaign) {
      await deps.transport.saveCampaign({ data: JSON.stringify(localState) }).catch(() => undefined);
    }
    return { pulled: true, state: localState, changed: false };
  } catch {
    return { pulled: false, state: null, changed: false };
  }
}

export async function pushCampaignToCloud(
  deps: Pick<CampaignSyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  state: CampaignState,
): Promise<{ uploaded: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.saveCampaign) {
    return { uploaded: false };
  }
  try {
    await deps.transport.saveCampaign({ data: JSON.stringify(state) });
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

export interface PuzzlesSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: Pick<SyncTransport, "getPuzzles" | "savePuzzles">;
  loadPuzzles: () => Promise<PuzzleState | null>;
  savePuzzles?: (state: PuzzleState) => Promise<void>;
  applyMerged?: (remote: PuzzleState) => Promise<PuzzleState>;
}

export async function pullPuzzlesFromCloud(
  deps: PuzzlesSyncDeps,
): Promise<{ pulled: boolean; state: PuzzleState | null; changed: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.getPuzzles) {
    return { pulled: false, state: null, changed: false };
  }
  try {
    const [localState, remoteRow] = await Promise.all([
      deps.loadPuzzles(),
      deps.transport.getPuzzles(),
    ]);
    const remoteState =
      remoteRow && typeof remoteRow.data === "string" ? parsePuzzleJson(remoteRow.data) : null;
    if (remoteState) {
      let merged: PuzzleState;
      if (deps.applyMerged) {
        merged = await deps.applyMerged(remoteState);
      } else {
        merged = localState ? mergePuzzleState(localState, remoteState) : remoteState;
        if (deps.savePuzzles) await deps.savePuzzles(merged);
      }
      const changed = !localState || JSON.stringify(merged) !== JSON.stringify(localState);
      if (deps.transport.savePuzzles && JSON.stringify(merged) !== JSON.stringify(remoteState)) {
        await deps.transport.savePuzzles({ data: JSON.stringify(merged) }).catch(() => undefined);
      }
      return { pulled: true, state: merged, changed };
    }
    if (localState && hasMeaningfulPuzzleProgress(localState) && deps.transport.savePuzzles) {
      await deps.transport.savePuzzles({ data: JSON.stringify(localState) }).catch(() => undefined);
    }
    return { pulled: true, state: localState, changed: false };
  } catch {
    return { pulled: false, state: null, changed: false };
  }
}

export async function pushPuzzlesToCloud(
  deps: Pick<PuzzlesSyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  state: PuzzleState,
): Promise<{ uploaded: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.savePuzzles) {
    return { uploaded: false };
  }
  try {
    await deps.transport.savePuzzles({ data: JSON.stringify(state) });
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

export interface RoundStatsSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: Pick<SyncTransport, "getRoundStats" | "saveRoundStats">;
  loadStats: () => Promise<RoundRecord[]>;
  saveStats: (records: RoundRecord[]) => Promise<void>;
}

export async function pullRoundStatsFromCloud(
  deps: RoundStatsSyncDeps,
): Promise<{ pulled: boolean; records: RoundRecord[]; changed: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth) || !deps.transport.getRoundStats) {
    return { pulled: false, records: [], changed: false };
  }
  try {
    const [localRecords, remoteRow] = await Promise.all([
      deps.loadStats(),
      deps.transport.getRoundStats(),
    ]);
    const remoteRecords =
      remoteRow && typeof remoteRow.data === "string" ? parseRoundStatsJson(remoteRow.data) : null;
    if (remoteRecords) {
      const merged = mergeRoundRecords(localRecords, remoteRecords);
      const changed = JSON.stringify(merged) !== JSON.stringify(localRecords);
      if (changed) await deps.saveStats(merged);
      if (deps.transport.saveRoundStats && JSON.stringify(merged) !== JSON.stringify(remoteRecords)) {
        await deps.transport.saveRoundStats({ data: JSON.stringify(merged) }).catch(() => undefined);
      }
      return { pulled: true, records: merged, changed };
    }
    if (localRecords.length > 0 && deps.transport.saveRoundStats) {
      await deps.transport.saveRoundStats({ data: JSON.stringify(localRecords) }).catch(() => undefined);
    }
    return { pulled: true, records: localRecords, changed: false };
  } catch {
    return { pulled: false, records: [], changed: false };
  }
}

export async function pushRoundStatsToCloud(
  deps: Pick<RoundStatsSyncDeps, "sessionToken" | "allowCookieAuth" | "transport">,
  records: RoundRecord[],
): Promise<{ uploaded: boolean }> {
  if (
    !shouldSync(deps.sessionToken, deps.allowCookieAuth)
    || !deps.transport.saveRoundStats
    || records.length === 0
  ) {
    return { uploaded: false };
  }
  try {
    await deps.transport.saveRoundStats({ data: JSON.stringify(records) });
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

/** ينفّذ عملية واحدة من صف المزامنة المحلي ويعيد true فقط عند نجاح الرفع. */
export async function executeSyncOutboxOp(
  deps: { sessionToken: string | null; allowCookieAuth?: boolean; transport: SyncTransport },
  payload: SyncOutboxPayload,
): Promise<boolean> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return false;
  switch (payload.kind) {
    case "profile":
      return (await pushProfileToCloud(deps, payload.profile)).uploaded;
    case "partner-save":
      return (await pushPartnerToCloud(deps, payload.partner)).uploaded;
    case "partner-delete":
      return pushPartnerDeletionToCloud(deps, payload.partnerId);
    case "progress":
      return (await pushProgressToCloud(deps, payload.state)).uploaded;
    case "evolved":
      return (await pushEvolvedPersonasToCloud(deps, payload.map)).uploaded;
    case "campaign":
      return (await pushCampaignToCloud(deps, payload.state)).uploaded;
    case "puzzles":
      return (await pushPuzzlesToCloud(deps, payload.state)).uploaded;
    case "roundStats":
      return (await pushRoundStatsToCloud(deps, payload.records)).uploaded;
  }
}

export interface BootstrapSyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: SyncTransport;
  sinceVersion?: number;
  drainOutbox?: () => Promise<void>;
  loadProfile: () => Promise<PlayerProfileData | null>;
  saveProfile: (profile: PlayerProfileData) => Promise<void>;
  loadPartners: () => Promise<CustomPartnerData[]>;
  savePartners: (partners: CustomPartnerData[]) => Promise<void>;
  loadTombstones?: () => Promise<Record<string, number>>;
  saveTombstones?: (map: Record<string, number>) => Promise<void>;
  saveLastSyncVersion?: (version: number) => Promise<void>;
  loadProgression?: () => Promise<ProgressionState | null>;
  applyMergedProgression?: (remote: ProgressionState) => Promise<ProgressionState>;
  loadEvolvedPersonas?: () => Promise<EvolvedPersonaMap>;
  saveEvolvedPersonas?: (map: EvolvedPersonaMap) => Promise<void>;
  loadCampaign?: () => Promise<CampaignState | null>;
  applyMergedCampaign?: (remote: CampaignState) => Promise<CampaignState>;
  loadPuzzles?: () => Promise<PuzzleState | null>;
  applyMergedPuzzles?: (remote: PuzzleState) => Promise<PuzzleState>;
  loadStats?: () => Promise<RoundRecord[]>;
  saveStats?: (records: RoundRecord[]) => Promise<void>;
}

export interface BootstrapPullResult {
  supported: boolean;
  pulled: boolean;
  unchanged: boolean;
  syncVersion: number;
  progressionState?: ProgressionState | null;
  evolvedMap?: EvolvedPersonaMap;
}

/**
 * سحب موحّد لحالة الحساب كاملةً عبر طلب واحد `syncBootstrap` مع دعم `sinceVersion`
 * وشواهد حذف الشركاء (tombstones). إذا لم يدعم النقل `syncBootstrap` يعيد `supported: false`.
 */
export async function pullBootstrapFromCloud(
  deps: BootstrapSyncDeps,
): Promise<BootstrapPullResult> {
  if (!deps.transport.syncBootstrap) {
    return { supported: false, pulled: false, unchanged: false, syncVersion: 0 };
  }
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) {
    return { supported: true, pulled: false, unchanged: false, syncVersion: 0 };
  }
  try {
    if (deps.drainOutbox) {
      await deps.drainOutbox().catch(() => undefined);
    }
    const boot = await deps.transport.syncBootstrap(
      deps.sinceVersion !== undefined ? { sinceVersion: deps.sinceVersion } : undefined,
    );
    const localTombstones = deps.loadTombstones ? await deps.loadTombstones() : {};
    const mergedTombstones = mergePartnerTombstones(localTombstones, boot.deletedPartners ?? {});
    if (deps.saveTombstones && Object.keys(mergedTombstones).length > 0) {
      await deps.saveTombstones(mergedTombstones);
    }

    if (boot.unchanged) {
      if (deps.saveLastSyncVersion && boot.syncVersion > 0) {
        await deps.saveLastSyncVersion(boot.syncVersion);
      }
      return {
        supported: true,
        pulled: true,
        unchanged: true,
        syncVersion: boot.syncVersion,
      };
    }

    // 1. البروفايل
    const localProfile = await deps.loadProfile();
    const profileMerge = mergeProfile(localProfile, boot.profile);
    if (profileMerge.saveLocal && profileMerge.profile) {
      await deps.saveProfile(profileMerge.profile);
    }
    if (profileMerge.upload && profileMerge.profile) {
      const guarded = sanitizeAvatarKeyForSync(profileMerge.profile.avatarKey);
      await deps.transport
        .saveProfile({
          name: profileMerge.profile.name,
          avatarKey: guarded.avatarKey,
          ...(profileMerge.profile.titleKey ? { titleKey: profileMerge.profile.titleKey } : {}),
        })
        .catch(() => undefined);
    }

    // 2. الشركاء المخصصون مع شواهد الحذف
    const localPartners = await deps.loadPartners();
    const partnersMerge = mergePartners(localPartners, boot.partners, mergedTombstones);
    if (partnersMerge.saveLocal) {
      await deps.savePartners(partnersMerge.partners);
    }
    for (const id of partnersMerge.toDeleteRemote) {
      await deps.transport.deletePartner(id).catch(() => undefined);
    }
    for (const partner of partnersMerge.toUpload) {
      const guarded = sanitizeAvatarKeyForSync(partner.avatarKey);
      await deps.transport
        .savePartner({
          id: partner.id,
          name: partner.name,
          avatarKey: guarded.avatarKey,
          genome: serializePartnerGenome(partner),
          generation: partner.generation,
          stagnantGenerations: partner.stagnantGenerations,
        })
        .catch(() => undefined);
    }

    // 3. التقدّم
    let progressionState: ProgressionState | null = null;
    if (deps.loadProgression) {
      const localProgress = await deps.loadProgression();
      let remoteProgress: ProgressionState | null = null;
      if (boot.progress && typeof boot.progress.data === "string") {
        try {
          remoteProgress = normalizeProgression(JSON.parse(boot.progress.data));
        } catch {
          remoteProgress = null;
        }
      }
      if (remoteProgress) {
        progressionState = deps.applyMergedProgression
          ? await deps.applyMergedProgression(remoteProgress)
          : localProgress
            ? mergeProgression(localProgress, remoteProgress)
            : remoteProgress;
        if (deps.transport.saveProgress && JSON.stringify(progressionState) !== JSON.stringify(remoteProgress)) {
          await deps.transport.saveProgress({ data: JSON.stringify(progressionState) }).catch(() => undefined);
        }
      } else {
        progressionState = localProgress;
        if (localProgress && hasMeaningfulProgress(localProgress) && deps.transport.saveProgress) {
          await deps.transport.saveProgress({ data: JSON.stringify(localProgress) }).catch(() => undefined);
        }
      }
    }

    // 4. الشخصيات المتطورة
    let evolvedMap: EvolvedPersonaMap | undefined;
    if (deps.loadEvolvedPersonas && deps.saveEvolvedPersonas) {
      const localMap = await deps.loadEvolvedPersonas();
      let remoteMap: EvolvedPersonaMap = {};
      if (boot.evolvedPersonas && typeof boot.evolvedPersonas.data === "string") {
        try {
          const parsed = JSON.parse(boot.evolvedPersonas.data);
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            remoteMap = parsed as EvolvedPersonaMap;
          }
        } catch {
          remoteMap = {};
        }
      }
      if (Object.keys(remoteMap).length > 0) {
        const mergedEvolved = mergeEvolvedPersonas(localMap, remoteMap);
        if (mergedEvolved.saveLocal) await deps.saveEvolvedPersonas(mergedEvolved.merged);
        if (mergedEvolved.upload && deps.transport.saveEvolvedPersonas) {
          await deps.transport.saveEvolvedPersonas({ data: JSON.stringify(mergedEvolved.merged) }).catch(() => undefined);
        }
        evolvedMap = mergedEvolved.merged;
      } else {
        if (Object.keys(localMap).length > 0 && deps.transport.saveEvolvedPersonas) {
          await deps.transport.saveEvolvedPersonas({ data: JSON.stringify(localMap) }).catch(() => undefined);
        }
        evolvedMap = localMap;
      }
    }

    // 5. الحملة
    if (deps.loadCampaign && deps.applyMergedCampaign) {
      const localCampaign = await deps.loadCampaign();
      const remoteCampaign =
        boot.campaign && typeof boot.campaign.data === "string"
          ? parseCampaignJson(boot.campaign.data)
          : null;
      if (remoteCampaign) {
        const merged = await deps.applyMergedCampaign(remoteCampaign);
        if (deps.transport.saveCampaign && JSON.stringify(merged) !== JSON.stringify(remoteCampaign)) {
          await deps.transport.saveCampaign({ data: JSON.stringify(merged) }).catch(() => undefined);
        }
      } else if (localCampaign && hasMeaningfulCampaignProgress(localCampaign) && deps.transport.saveCampaign) {
        await deps.transport.saveCampaign({ data: JSON.stringify(localCampaign) }).catch(() => undefined);
      }
    }

    // 6. الألغاز
    if (deps.loadPuzzles && deps.applyMergedPuzzles) {
      const localPuzzles = await deps.loadPuzzles();
      const remotePuzzles =
        boot.puzzles && typeof boot.puzzles.data === "string"
          ? parsePuzzleJson(boot.puzzles.data)
          : null;
      if (remotePuzzles) {
        const merged = await deps.applyMergedPuzzles(remotePuzzles);
        if (deps.transport.savePuzzles && JSON.stringify(merged) !== JSON.stringify(remotePuzzles)) {
          await deps.transport.savePuzzles({ data: JSON.stringify(merged) }).catch(() => undefined);
        }
      } else if (localPuzzles && hasMeaningfulPuzzleProgress(localPuzzles) && deps.transport.savePuzzles) {
        await deps.transport.savePuzzles({ data: JSON.stringify(localPuzzles) }).catch(() => undefined);
      }
    }

    // 7. سجل الجولات
    if (deps.loadStats && deps.saveStats) {
      const localRecords = await deps.loadStats();
      const remoteRecords =
        boot.roundStats && typeof boot.roundStats.data === "string"
          ? parseRoundStatsJson(boot.roundStats.data)
          : null;
      if (remoteRecords) {
        const merged = mergeRoundRecords(localRecords, remoteRecords);
        if (JSON.stringify(merged) !== JSON.stringify(localRecords)) {
          await deps.saveStats(merged);
        }
        if (deps.transport.saveRoundStats && JSON.stringify(merged) !== JSON.stringify(remoteRecords)) {
          await deps.transport.saveRoundStats({ data: JSON.stringify(merged) }).catch(() => undefined);
        }
      } else if (localRecords.length > 0 && deps.transport.saveRoundStats) {
        await deps.transport.saveRoundStats({ data: JSON.stringify(localRecords) }).catch(() => undefined);
      }
    }

    if (deps.saveLastSyncVersion && boot.syncVersion > 0) {
      await deps.saveLastSyncVersion(boot.syncVersion);
    }

    return {
      supported: true,
      pulled: true,
      unchanged: false,
      syncVersion: boot.syncVersion,
      progressionState,
      evolvedMap,
    };
  } catch {
    return { supported: true, pulled: false, unchanged: false, syncVersion: 0 };
  }
}
