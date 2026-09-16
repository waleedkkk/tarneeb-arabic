import { createTRPCProxyClient, httpBatchLink } from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@/server/routers";
import type { CustomPartnerData, PlayerProfileData } from "./storage";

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
  listPartners: () => Promise<Array<{ id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number; createdAt: number | Date; updatedAt: number | Date }>>;
  saveProfile: (input: { name: string; avatarKey: string }) => Promise<unknown>;
  savePartner: (input: { id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number }) => Promise<unknown>;
}

export function createSyncTransport(options: { apiBaseUrl: string; getToken: () => Promise<string | null> }): SyncTransport {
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

/** بوابة المزامنة: بلا توكن جلسة لا يحدث أي اتصال إطلاقًا. */
export function shouldSync(sessionToken: string | null | undefined): boolean {
  return typeof sessionToken === "string" && sessionToken.length > 0;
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
      profile: { name: remote!.name, avatarKey: remote!.avatarKey, updatedAt: remoteMs },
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
}

/** اتحاد حسب المعرف مع فوز الأحدث لكل شريك. */
export function mergePartners(
  local: CustomPartnerData[],
  remote: Array<{ id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number; createdAt: number | Date; updatedAt: number | Date }>,
): PartnersMerge {
  const byId = new Map<string, CustomPartnerData>();
  for (const entry of local) byId.set(entry.id, entry);
  const toUpload: CustomPartnerData[] = [];
  const seenRemote = new Set<string>();
  for (const entry of remote) {
    seenRemote.add(entry.id);
    const current = byId.get(entry.id);
    let genome: CustomPartnerData["genome"];
    try {
      genome = JSON.parse(entry.genome) as CustomPartnerData["genome"];
    } catch {
      continue;
    }
    const normalized: CustomPartnerData = {
      id: entry.id,
      name: entry.name,
      avatarKey: entry.avatarKey,
      genome,
      generation: entry.generation,
      stagnantGenerations: entry.stagnantGenerations,
      createdAt: toMs(entry.createdAt),
      updatedAt: toMs(entry.updatedAt),
    };
    if (!current || normalized.updatedAt > current.updatedAt) {
      byId.set(entry.id, normalized);
    } else if (normalized.updatedAt < current.updatedAt) {
      toUpload.push(current);
    }
  }
  const partners = [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt);
  for (const entry of local) {
    if (!seenRemote.has(entry.id)) toUpload.push(entry);
  }
  const saveLocal = JSON.stringify(partners) !== JSON.stringify(local);
  return { partners, saveLocal, toUpload };
}

export interface SyncDeps {
  sessionToken: string | null;
  transport: SyncTransport;
  loadProfile: () => Promise<PlayerProfileData | null>;
  loadPartners: () => Promise<CustomPartnerData[]>;
  saveProfile: (profile: PlayerProfileData) => Promise<void>;
  savePartners: (partners: CustomPartnerData[]) => Promise<void>;
}

/** سحب عند الدخول: دمج ثم حفظ محلي ورفع ما فاز محليًا. صامت تمامًا عند الفشل. */
export async function pullAccountData(deps: SyncDeps): Promise<{ pulled: boolean }> {
  if (!shouldSync(deps.sessionToken)) return { pulled: false };
  try {
    const [localProfile, localPartners, remoteProfile, remotePartners] = await Promise.all([
      deps.loadProfile(),
      deps.loadPartners(),
      deps.transport.getProfile(),
      deps.transport.listPartners(),
    ]);
    const profileMerge = mergeProfile(localProfile, remoteProfile);
    if (profileMerge.saveLocal && profileMerge.profile) await deps.saveProfile(profileMerge.profile);
    if (profileMerge.upload && profileMerge.profile) {
      await deps.transport.saveProfile({ name: profileMerge.profile.name, avatarKey: profileMerge.profile.avatarKey }).catch(() => undefined);
    }
    const partnersMerge = mergePartners(localPartners, remotePartners);
    if (partnersMerge.saveLocal) await deps.savePartners(partnersMerge.partners);
    for (const partner of partnersMerge.toUpload) {
      await deps.transport.savePartner({
        id: partner.id,
        name: partner.name,
        avatarKey: partner.avatarKey,
        genome: JSON.stringify(partner.genome),
        generation: partner.generation,
        stagnantGenerations: partner.stagnantGenerations,
      }).catch(() => undefined);
    }
    return { pulled: true };
  } catch {
    return { pulled: false };
  }
}

/** رفع صامت بعد تعديل محلي: بلا جلسة يُتخطى، والفشل لا يرمي أبدًا. */
export async function pushProfileToCloud(deps: Pick<SyncDeps, "sessionToken" | "transport">, profile: PlayerProfileData): Promise<void> {
  if (!shouldSync(deps.sessionToken)) return;
  try {
    await deps.transport.saveProfile({ name: profile.name, avatarKey: profile.avatarKey });
  } catch {
    // فشل الشبكة لا يوقف اللعب.
  }
}

/** حذف سحابي صامت (حتى لا يعود المحذوف من السحابة عند السحب التالي). */
export async function pushPartnerDeletionToCloud(
  deps: Pick<SyncDeps, "sessionToken" | "transport">,
  partnerId: string,
): Promise<void> {
  if (!shouldSync(deps.sessionToken)) return;
  try {
    await deps.transport.deletePartner(partnerId);
  } catch {
    // فشل الشبكة لا يوقف اللعب.
  }
}

/** رفع شريك محلي للسحابة (بدون صورة مخصصة — محلية فقط). */
export async function pushPartnerToCloud(
  deps: Pick<SyncDeps, "sessionToken" | "transport">,
  partner: CustomPartnerData,
): Promise<void> {
  if (!shouldSync(deps.sessionToken)) return;
  try {
    await deps.transport.savePartner({
      id: partner.id,
      name: partner.name,
      avatarKey: partner.avatarKey,
      genome: JSON.stringify(partner.genome),
      generation: partner.generation,
      stagnantGenerations: partner.stagnantGenerations,
    });
  } catch {
    // فشل الشبكة لا يوقف اللعب.
  }
}
