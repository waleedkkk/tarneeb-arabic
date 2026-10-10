import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@/server/routers";
import type { CustomPartnerData, PartnerSyncBase, PlayerProfileData } from "./storage";

export interface RemotePartnerRecord {
  id: string;
  name: string;
  avatarKey: string;
  genome: string;
  generation: number;
  stagnantGenerations: number;
  version: number;
  createdAt: number | Date;
  updatedAt: number | Date;
}

export type SavePartnerResponse =
  | { kind: "saved"; partner: RemotePartnerRecord }
  | { kind: "conflict"; partner: RemotePartnerRecord | null };

export interface PartnerSyncConflict {
  id: string;
  fields: string[];
  serverPartner: CustomPartnerData | null;
}

/**
 * مزامنة الحساب (بروفايل + شركاء مخصصون) مع السيرفر.
 *
 * مبدآن صارمان:
 * 1. التخزين المحلي مصدر الحقيقة أثناء اللعب دائمًا — السيرفر نسخة احتياطية.
 * 2. بلا جلسة = صفر شبكة: كل الدوال تتحقق من التوكن أولًا وتتخطى بصمت.
 * الفشل الشبكي لا يوقف اللعب أبدًا (التقاط هادئ داخلي).
 *
 * كل الاعتماديات تُحقن (نقل/تخزين/جلسة) لتبقى الدوال خالصة قابلة للاختبار
 * دون React Native أو AsyncStorage.
 */

export interface SyncTransport {
  logout: () => Promise<unknown>;
  deletePartner: (id: string) => Promise<unknown>;
  getProfile: () => Promise<{ name: string; avatarKey: string; updatedAt: number | Date } | null | undefined>;
  listPartners: () => Promise<RemotePartnerRecord[]>;
  saveProfile: (input: { name: string; avatarKey: string }) => Promise<unknown>;
  savePartner: (input: { id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number; baseVersion: number }) => Promise<SavePartnerResponse>;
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
  remote: { name: string; avatarKey: string; updatedAt: number | Date } | null | undefined,
): ProfileMerge {
  if (!local && !remote) return { profile: null, saveLocal: false, upload: false };
  if (!local && remote) {
    return {
      profile: { name: remote.name, avatarKey: remote.avatarKey, updatedAt: toMs(remote.updatedAt) },
      saveLocal: true,
      upload: false,
    };
  }
  if (local && !remote) return { profile: local, saveLocal: false, upload: true };
  const remoteMs = toMs(remote!.updatedAt);
  if (remoteMs > local!.updatedAt) {
    return {
      profile: {
        name: remote!.name,
        avatarKey: remote!.avatarKey,
        ...(local!.titleKey ? { titleKey: local!.titleKey } : {}),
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
  conflicts: PartnerSyncConflict[];
}

const PARTNER_SYNC_FIELDS = ["name", "avatarKey", "genome", "generation", "stagnantGenerations"] as const;
type PartnerSyncField = (typeof PARTNER_SYNC_FIELDS)[number];

function sameValue(left: unknown, right: unknown): boolean {
  const stable = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(stable);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value as Record<string, unknown>)
          .sort(([leftKey], [rightKey]) => leftKey.localeCompare(rightKey))
          .map(([key, entry]) => [key, stable(entry)]),
      );
    }
    return value;
  };
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}

export function remotePartnerToLocal(entry: RemotePartnerRecord, current?: CustomPartnerData): CustomPartnerData | null {
  let genome: CustomPartnerData["genome"];
  try {
    genome = JSON.parse(entry.genome) as CustomPartnerData["genome"];
  } catch {
    return null;
  }
  const updatedAt = toMs(entry.updatedAt);
  const syncBase: PartnerSyncBase = {
    version: entry.version,
    name: entry.name,
    avatarKey: entry.avatarKey,
    genome,
    generation: entry.generation,
    stagnantGenerations: entry.stagnantGenerations,
    updatedAt,
  };
  return {
    id: entry.id,
    name: entry.name,
    avatarKey: entry.avatarKey,
    genome,
    generation: entry.generation,
    stagnantGenerations: entry.stagnantGenerations,
    serverVersion: entry.version,
    syncBase,
    ...(current?.templateId ? { templateId: current.templateId } : {}),
    ...(current?.avatarUri ? { avatarUri: current.avatarUri } : {}),
    ...(current?.lastTrainedAt !== undefined ? { lastTrainedAt: current.lastTrainedAt } : {}),
    createdAt: toMs(entry.createdAt),
    updatedAt,
  };
}

function mergePartnerAgainstServer(
  local: CustomPartnerData,
  remote: CustomPartnerData,
): { partner: CustomPartnerData; upload: boolean; conflicts: PartnerSyncField[] } {
  const base = local.syncBase;
  if (!base || local.serverVersion === undefined || local.serverVersion === 0) {
    return { partner: local, upload: false, conflicts: [...PARTNER_SYNC_FIELDS] };
  }

  const localChanged = PARTNER_SYNC_FIELDS.filter((field) => !sameValue(local[field], base[field]));
  const remoteChanged = PARTNER_SYNC_FIELDS.filter((field) => !sameValue(remote[field], base[field]));
  const conflicts = localChanged.filter((field) =>
    remoteChanged.includes(field) && !sameValue(local[field], remote[field]),
  );
  if (conflicts.length > 0) return { partner: local, upload: false, conflicts };

  const partner: CustomPartnerData = { ...remote };
  for (const field of localChanged) {
    partner[field] = local[field] as never;
  }
  partner.templateId = local.templateId ?? remote.templateId;
  partner.avatarUri = local.avatarUri ?? remote.avatarUri;
  partner.lastTrainedAt = local.lastTrainedAt ?? remote.lastTrainedAt;
  partner.serverVersion = remote.serverVersion;
  partner.syncBase = remote.syncBase;
  partner.updatedAt = localChanged.some((field) => !sameValue(local[field], remote[field]))
    ? local.updatedAt
    : remote.updatedAt;
  const upload = PARTNER_SYNC_FIELDS.some((field) => !sameValue(partner[field], remote[field]));
  return { partner, upload, conflicts: [] };
}

function acceptServerPartner(local: CustomPartnerData, remote: RemotePartnerRecord): CustomPartnerData | null {
  return remotePartnerToLocal(remote, local);
}

/** دمج حسب المعرف؛ عند وجود قاعدة محفوظة يُدمج حقول غير متعارضة ويحتفظ بالتعارضات بدل الكتابة فوقها. */
export function mergePartners(
  local: CustomPartnerData[],
  remote: RemotePartnerRecord[],
): PartnersMerge {
  const byId = new Map<string, CustomPartnerData>();
  for (const entry of local) byId.set(entry.id, entry);
  const toUpload: CustomPartnerData[] = [];
  const seenRemote = new Set<string>();
  const conflicts: PartnerSyncConflict[] = [];
  for (const entry of remote) {
    seenRemote.add(entry.id);
    const current = byId.get(entry.id);
    const normalized = remotePartnerToLocal(entry, current);
    if (!normalized) continue;
    if (!current) {
      byId.set(entry.id, normalized);
      continue;
    }

    if (current.serverVersion === undefined || !current.syncBase) {
      // Older local records have no trustworthy server baseline. Never use the device clock
      // to choose a winner; accept exact matches and surface divergent data for resolution.
      const changedFields = PARTNER_SYNC_FIELDS.filter((field) => !sameValue(current[field], normalized[field]));
      if (changedFields.length === 0) {
        byId.set(entry.id, normalized);
      } else {
        conflicts.push({ id: entry.id, fields: ["legacy-baseline-missing", ...changedFields], serverPartner: normalized });
        byId.set(entry.id, current);
      }
      continue;
    }

    if (entry.version < current.serverVersion) {
      conflicts.push({ id: entry.id, fields: ["server-version-regressed"], serverPartner: normalized });
      byId.set(entry.id, current);
      continue;
    }

    const merged = mergePartnerAgainstServer(current, normalized);
    if (merged.conflicts.length > 0) {
      conflicts.push({ id: entry.id, fields: merged.conflicts, serverPartner: normalized });
      byId.set(entry.id, current);
      continue;
    }
    byId.set(entry.id, merged.partner);
    if (merged.upload) toUpload.push(merged.partner);
  }
  const partners = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const entry of local) {
    if (seenRemote.has(entry.id)) continue;
    if ((entry.serverVersion ?? 0) > 0) {
      conflicts.push({ id: entry.id, fields: ["server-deleted"], serverPartner: null });
    } else {
      toUpload.push(entry);
    }
  }
  const saveLocal = JSON.stringify(partners) !== JSON.stringify(local);
  return { partners, saveLocal, toUpload, conflicts };
}

export interface SyncDeps {
  sessionToken: string | null;
  allowCookieAuth?: boolean;
  transport: SyncTransport;
  loadProfile: () => Promise<PlayerProfileData | null>;
  loadPartners: () => Promise<CustomPartnerData[]>;
  saveProfile: (profile: PlayerProfileData) => Promise<void>;
  savePartners: (partners: CustomPartnerData[]) => Promise<void>;
  loadPendingPartnerDeletions?: () => Promise<string[]>;
  savePendingPartnerDeletions?: (ids: string[]) => Promise<boolean>;
}

/** سحب عند الدخول: دمج ثم حفظ محلي ورفع ما فاز محليًا. صامت تمامًا عند الفشل. */
export async function pullAccountData(deps: SyncDeps): Promise<{ pulled: boolean; partnerConflicts: PartnerSyncConflict[]; pendingUploads: boolean }> {
  if (!shouldSync(deps.sessionToken, deps.allowCookieAuth)) return { pulled: false, partnerConflicts: [], pendingUploads: false };
  try {
    const [localProfile, storedPartners, remoteProfile, remoteRecords, pendingDeletions] = await Promise.all([
      deps.loadProfile(),
      deps.loadPartners(),
      deps.transport.getProfile(),
      deps.transport.listPartners(),
      deps.loadPendingPartnerDeletions?.() ?? Promise.resolve([]),
    ]);
    const pendingDeletionIds = [...new Set(pendingDeletions)];
    let pendingUploads = false;
    const pendingSet = new Set(pendingDeletionIds);
    const localPartners = storedPartners.filter((partner) => !pendingSet.has(partner.id));
    const remotePartners = remoteRecords.filter((partner) => !pendingSet.has(partner.id));
    if (localPartners.length !== storedPartners.length) await deps.savePartners(localPartners);
    if (pendingDeletionIds.length > 0) {
      const stillPending: string[] = [];
      for (const partnerId of pendingDeletionIds) {
        try {
          await deps.transport.deletePartner(partnerId);
        } catch {
          stillPending.push(partnerId);
        }
      }
      if (stillPending.length > 0) pendingUploads = true;
      if (deps.savePendingPartnerDeletions && !(await deps.savePendingPartnerDeletions(stillPending))) {
        pendingUploads = true;
      }
    }
    const profileMerge = mergeProfile(localProfile, remoteProfile);
    if (profileMerge.saveLocal && profileMerge.profile) await deps.saveProfile(profileMerge.profile);
    if (profileMerge.upload && profileMerge.profile) {
      const guarded = sanitizeAvatarKeyForSync(profileMerge.profile.avatarKey);
      try {
        await deps.transport.saveProfile({ name: profileMerge.profile.name, avatarKey: guarded.avatarKey });
      } catch {
        pendingUploads = true;
      }
    }
    const partnersMerge = mergePartners(localPartners, remotePartners);
    let mergedPartners = partnersMerge.partners;
    if (partnersMerge.saveLocal) await deps.savePartners(mergedPartners);
    const partnerConflicts = [...partnersMerge.conflicts];
    for (const partner of partnersMerge.toUpload) {
      const result = await pushPartnerToCloud(deps, partner);
      if (!result.uploaded && !result.conflict) pendingUploads = true;
      if (result.partner) {
        mergedPartners = mergedPartners.map((entry) => entry.id === partner.id ? result.partner! : entry);
        await deps.savePartners(mergedPartners);
      }
      if (result.conflict) partnerConflicts.push(result.conflict);
    }
    return { pulled: true, partnerConflicts, pendingUploads };
  } catch {
    return { pulled: false, partnerConflicts: [], pendingUploads: true };
  }
}

export interface PushResult {
  uploaded: boolean;
  substituted: boolean;
  partner?: CustomPartnerData;
  conflict?: PartnerSyncConflict;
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
    await deps.transport.saveProfile({ name: profile.name, avatarKey: guarded.avatarKey });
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
  let substituted = guarded.substituted;
  const write = (candidate: CustomPartnerData, baseVersion: number) => {
    const candidateAvatar = sanitizeAvatarKeyForSync(candidate.avatarKey);
    substituted ||= candidateAvatar.substituted;
    return deps.transport.savePartner({
      baseVersion,
      id: candidate.id,
      name: candidate.name,
      avatarKey: candidateAvatar.avatarKey,
      genome: JSON.stringify(candidate.genome),
      generation: candidate.generation,
      stagnantGenerations: candidate.stagnantGenerations,
    });
  };

  const asConflict = (remote: CustomPartnerData | null, fields: string[]): PartnerSyncConflict => ({
    id: partner.id,
    fields,
    serverPartner: remote,
  });

  try {
    const first = await write(partner, partner.serverVersion ?? 0);
    if (first.kind === "saved") {
      const saved = acceptServerPartner(partner, first.partner);
      return { uploaded: true, substituted: guarded.substituted, ...(saved ? { partner: saved } : {}) };
    }

    if (!first.partner) {
      return {
        uploaded: false,
        substituted: guarded.substituted,
        conflict: asConflict(null, ["server-deleted-or-id-collision"]),
      };
    }
    const remote = remotePartnerToLocal(first.partner, partner);
    if (!remote) {
      return { uploaded: false, substituted: guarded.substituted, conflict: asConflict(null, ["invalid-server-record"]) };
    }
    const merged = mergePartnerAgainstServer(partner, remote);
    if (merged.conflicts.length > 0) {
      return { uploaded: false, substituted: guarded.substituted, conflict: asConflict(remote, merged.conflicts) };
    }
    if (!merged.upload) {
      return { uploaded: true, substituted: guarded.substituted, partner: remote };
    }

    const retry = await write(merged.partner, remote.serverVersion ?? remote.syncBase?.version ?? 0);
    if (retry.kind === "saved") {
      const saved = acceptServerPartner(merged.partner, retry.partner);
      return { uploaded: true, substituted: guarded.substituted, ...(saved ? { partner: saved } : {}) };
    }
    const latest = retry.partner ? remotePartnerToLocal(retry.partner, partner) : null;
    return {
      uploaded: false,
      substituted: guarded.substituted,
      conflict: asConflict(latest, latest ? PARTNER_SYNC_FIELDS.filter((field) => !sameValue(merged.partner[field], latest[field])) : ["server-deleted-or-id-collision"]),
    };
  } catch {
    // فشل الشبكة لا يوقف اللعب؛ يبقى الإصدار المحلي محفوظًا لإعادة المحاولة.
    return { uploaded: false, substituted: guarded.substituted };
  }
}
