import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

import {
  createSyncTransport,
  mergePartners,
  mergeProfile,
  pullAccountData,
  pushPartnerToCloud,
  pushProfileToCloud,
  sanitizeAvatarKeyForSync,
  shouldSync,
  SYNC_AVATAR_KEY_LIMIT,
  type RemotePartnerRecord,
} from "../lib/tarneeb/account-sync";
import { getCustomPartners, getPlayerProfile } from "../server/db";
import type { CustomPartnerData, PlayerProfileData } from "../lib/tarneeb/storage";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

const genome = {
  bidBias: 0,
  trumpLengthBias: 0.5,
  trumpHonorBias: 0.4,
  leadRankBias: 0,
  preserveTrump: true,
  preferWinningPressure: false,
};

function partner(overrides: Partial<CustomPartnerData> = {}): CustomPartnerData {
  return {
    id: "p1",
    name: "شريكي",
    avatarKey: "walid",
    genome: { ...genome },
    generation: 1,
    stagnantGenerations: 0,
    createdAt: 1000,
    updatedAt: 1000,
    ...overrides,
  };
}

function remotePartner(overrides: Partial<CustomPartnerData> & { version?: number } = {}): RemotePartnerRecord {
  const local = partner(overrides);
  return {
    id: local.id,
    name: local.name,
    avatarKey: local.avatarKey,
    genome: JSON.stringify(local.genome),
    generation: local.generation,
    stagnantGenerations: local.stagnantGenerations,
    version: overrides.version ?? 1,
    createdAt: local.createdAt,
    updatedAt: local.updatedAt,
  };
}

function mockTransport() {
  const calls: string[] = [];
  return {
    calls,
    transport: {
      logout: async () => {
        calls.push("logout");
      },
      getProfile: async () => {
        calls.push("getProfile");
        return null;
      },
      listPartners: async () => {
        calls.push("listPartners");
        return [];
      },
      saveProfile: async () => {
        calls.push("saveProfile");
      },
      savePartner: async (input: { id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number; baseVersion: number }) => {
        calls.push("savePartner");
        return {
          kind: "saved" as const,
          partner: {
            id: input.id,
            name: input.name,
            avatarKey: input.avatarKey,
            genome: input.genome,
            generation: input.generation,
            stagnantGenerations: input.stagnantGenerations,
            version: input.baseVersion + 1,
            createdAt: 1000,
            updatedAt: 2000,
          },
        };
      },
      deletePartner: async () => {
        calls.push("deletePartner");
      },
    },
  };
}

describe("بوابة المزامنة: بلا جلسة صفر شبكة", () => {
  it("shouldSync يرفض الغائب والفارغ", () => {
    expect(shouldSync(null)).toBe(false);
    expect(shouldSync(undefined)).toBe(false);
    expect(shouldSync("")).toBe(false);
    expect(shouldSync("tok123")).toBe(true);
  });

  it("المزامنة على الويب تسمح عبر cookie المصادقة", () => {
    expect(shouldSync(null, true)).toBe(true);
  });

  it("pull بدون جلسة لا يلمس الشبكة ولا التخزين", async () => {
    const { calls, transport } = mockTransport();
    let writes = 0;
    const result = await pullAccountData({
      sessionToken: null,
      transport,
      loadProfile: async () => null,
      loadPartners: async () => [],
      saveProfile: async () => {
        writes++;
      },
      savePartners: async () => {
        writes++;
      },
    });
    expect(result).toEqual({ pulled: false, partnerConflicts: [], pendingUploads: false });
    expect(calls).toEqual([]);
    expect(writes).toBe(0);
  });

  it("الرفع الصامت يُتخطى بلا جلسة ولا يرمي عند فشل الشبكة", async () => {
    const { calls, transport } = mockTransport();
    const profile: PlayerProfileData = { name: "لاعب", avatarKey: "walid", updatedAt: 5 };
    await pushProfileToCloud({ sessionToken: null, transport }, profile);
    await pushPartnerToCloud({ sessionToken: null, transport }, partner());
    expect(calls).toEqual([]);

    const failing = {
      ...transport,
      saveProfile: async () => {
        throw new Error("offline");
      },
      savePartner: async () => {
        throw new Error("offline");
      },
      deletePartner: async () => {
        throw new Error("offline");
      },
    };
    await pushProfileToCloud({ sessionToken: "tok", transport: failing }, profile);
    await pushPartnerToCloud({ sessionToken: "tok", transport: failing }, partner());
  });
});

describe("دمج الأحدث-يفوز للبروفايل", () => {
  it("غياب الطرفين يعني لا شيء", () => {
    expect(mergeProfile(null, null)).toEqual({ profile: null, saveLocal: false, upload: false });
  });

  it("طرف واحد يُعتمد مع الاتجاه الصحيح", () => {
    const local: PlayerProfileData = { name: "محلي", avatarKey: "walid", updatedAt: 10 };
    expect(mergeProfile(local, null)).toEqual({ profile: local, saveLocal: false, upload: true });
    const remote = { name: "سحابي", avatarKey: "jihad", updatedAt: 20 };
    expect(mergeProfile(null, remote)).toEqual({
      profile: { name: "سحابي", avatarKey: "jihad", updatedAt: 20 },
      saveLocal: true,
      upload: false,
    });
  });

  it("الأحدث زمنيًا يفوز والتعادل يُبقي المحلي بلا حركة", () => {
    const local: PlayerProfileData = { name: "محلي", avatarKey: "walid", titleKey: "strategist", avatarUri: "data:image/png;base64,local", updatedAt: 30 };
    const newer = { name: "سحابي", avatarKey: "jihad", updatedAt: 40 };
    const merged = mergeProfile(local, newer);
    expect(merged.profile?.name).toBe("سحابي");
    expect(merged.profile?.titleKey).toBe("strategist");
    expect(merged.profile?.avatarUri).toBe("data:image/png;base64,local");
    expect(merged.saveLocal).toBe(true);

    const older = { name: "قديم", avatarKey: "rania", updatedAt: 20 };
    const kept = mergeProfile(local, older);
    expect(kept.profile).toBe(local);
    expect(kept.upload).toBe(true);

    const tie = mergeProfile(local, { name: "آخر", avatarKey: "humam", updatedAt: 30 });
    expect(tie.profile).toBe(local);
    expect(tie.saveLocal).toBe(false);
    expect(tie.upload).toBe(false);
  });
});

describe("دمج الشركاء المخصصين", () => {
  it("اتحاد حسب المعرف مع فوز الأحدث وتجاهل التالف", () => {
    const local = [partner({ id: "a", updatedAt: 10 }), partner({ id: "b", updatedAt: 50 })];
    const remote = [
      remotePartner({ id: "a", updatedAt: 30, version: 1 }),
      remotePartner({ id: "c", updatedAt: 5, version: 1 }),
      { ...remotePartner({ id: "bad" }), genome: "ليس-json" },
    ];
    const merged = mergePartners(local, remote as never);
    const byId = new Map(merged.partners.map((entry) => [entry.id, entry]));
    expect(byId.get("a")?.updatedAt).toBe(30);
    expect(byId.get("b")?.updatedAt).toBe(50);
    expect(byId.get("c")?.updatedAt).toBe(5);
    expect(byId.has("bad")).toBe(false);
    expect(merged.saveLocal).toBe(true);
    expect(merged.toUpload.map((entry) => entry.id)).toEqual(["b"]);
    expect(merged.conflicts).toEqual([]);
  });

  it("يدمج تعديل الاسم المحلي مع تعديل الجينوم الخادمي باستخدام نسخة الأساس", () => {
    const local = partner({
      name: "اسم محلي",
      serverVersion: 1,
      syncBase: {
        version: 1,
        name: "شريكي",
        avatarKey: "walid",
        genome: { ...genome },
        generation: 1,
        stagnantGenerations: 0,
        updatedAt: 1000,
      },
    });
    const changedGenome = { ...genome, bidBias: 0.25 };
    const merged = mergePartners([local], [remotePartner({ genome: changedGenome, version: 2, updatedAt: 3000 })]);
    expect(merged.conflicts).toEqual([]);
    expect(merged.partners[0]).toMatchObject({ name: "اسم محلي", genome: changedGenome, serverVersion: 2 });
    expect(merged.toUpload).toHaveLength(1);
    expect(merged.toUpload[0].syncBase?.version).toBe(2);
  });

  it("يكتشف تعديلين مختلفين للحقل نفسه ولا يكتب فوق أي نسخة", () => {
    const local = partner({
      name: "اسم الجهاز",
      serverVersion: 1,
      syncBase: {
        version: 1,
        name: "شريكي",
        avatarKey: "walid",
        genome: { ...genome },
        generation: 1,
        stagnantGenerations: 0,
        updatedAt: 1000,
      },
    });
    const merged = mergePartners([local], [remotePartner({ name: "اسم الخادم", version: 2, updatedAt: 3000 })]);
    expect(merged.toUpload).toEqual([]);
    expect(merged.partners[0].name).toBe("اسم الجهاز");
    expect(merged.conflicts[0]).toMatchObject({ id: "p1", fields: ["name"], serverPartner: { name: "اسم الخادم" } });
  });

  it("لا تستخدم ساعة الهاتف لحسم سجل قديم يفتقد نسخة الأساس", () => {
    const local = partner({ name: "نسخة محلية متأخرة الساعة", updatedAt: 9_999_999_999_999 });
    const remote = remotePartner({ name: "نسخة الخادم", updatedAt: 1, version: 4 });
    const merged = mergePartners([local], [remote]);
    expect(merged.partners[0].name).toBe("نسخة محلية متأخرة الساعة");
    expect(merged.toUpload).toEqual([]);
    expect(merged.conflicts[0]).toMatchObject({
      id: "p1",
      fields: expect.arrayContaining(["legacy-baseline-missing", "name"]),
      serverPartner: { name: "نسخة الخادم", serverVersion: 4 },
    });
  });

  it("يعيد محاولة الكتابة على الإصدار الأحدث بعد دمج الحقول غير المتعارضة", async () => {
    const sentVersions: number[] = [];
    const local = partner({
      name: "اسم محلي",
      serverVersion: 1,
      syncBase: {
        version: 1,
        name: "شريكي",
        avatarKey: "walid",
        genome: { ...genome },
        generation: 1,
        stagnantGenerations: 0,
        updatedAt: 1000,
      },
    });
    const changedGenome = { ...genome, bidBias: 0.2 };
    const transport = {
      ...mockTransport().transport,
      savePartner: async (input: { baseVersion: number; id: string; name: string; avatarKey: string; genome: string; generation: number; stagnantGenerations: number }) => {
        sentVersions.push(input.baseVersion);
        if (sentVersions.length === 1) {
          return { kind: "conflict" as const, partner: remotePartner({ genome: changedGenome, version: 2, updatedAt: 2000 }) };
        }
        return {
          kind: "saved" as const,
          partner: remotePartner({ name: input.name, genome: JSON.parse(input.genome), version: 3, updatedAt: 3000 }),
        };
      },
    };
    const result = await pushPartnerToCloud({ sessionToken: "tok", transport }, local);
    expect(sentVersions).toEqual([1, 2]);
    expect(result.uploaded).toBe(true);
    expect(result.partner).toMatchObject({ name: "اسم محلي", genome: changedGenome, serverVersion: 3 });
  });
});

describe("السحب الكامل يدمج ويحفظ ويرفع الفائز المحلي", () => {
  it("سحابي أحدث يُحفظ محليًا ومحلي أحدث يُرفع", async () => {
    const { calls, transport } = mockTransport();
    const remoteProfile = { name: "سحابي", avatarKey: "jihad", updatedAt: 100 };
    const remotePartners = [remotePartner({ id: "r1", updatedAt: 100, version: 1 })];
    const logging = {
      ...transport,
      getProfile: async () => {
        calls.push("getProfile");
        return remoteProfile;
      },
      listPartners: async () => {
        calls.push("listPartners");
        return remotePartners;
      },
    };
    let savedProfile: { value: PlayerProfileData | null } = { value: null };
    let savedPartners: { value: CustomPartnerData[] } = { value: [] };
    const result = await pullAccountData({
      sessionToken: "tok",
      transport: logging,
      loadProfile: async () => ({ name: "محلي", avatarKey: "walid", updatedAt: 10 }),
      loadPartners: async () => [partner({ id: "mine", updatedAt: 200 })],
      saveProfile: async (profile) => {
        savedProfile = { value: profile };
      },
      savePartners: async (partners) => {
        savedPartners = { value: partners };
      },
    });
    expect(result).toEqual({ pulled: true, partnerConflicts: [], pendingUploads: false });
    expect(savedProfile.value?.name).toBe("سحابي");
    expect(savedPartners.value.map((entry) => entry.id).sort()).toEqual(["mine", "r1"]);
    expect(calls).toContain("savePartner");
    expect(calls).not.toContain("saveProfile");
    expect(result.pendingUploads).toBe(false);
  });

  it("تسجل الرفع المعلق إذا فشل رفع شريك أثناء السحب", async () => {
    const base = {
      version: 1,
      name: "شريكي",
      avatarKey: "walid",
      genome: { ...genome },
      generation: 1,
      stagnantGenerations: 0,
      updatedAt: 1000,
    };
    const staleLocal = partner({
      name: "اسم محلي أحدث",
      serverVersion: 1,
      syncBase: base,
    });
    const transport = {
      ...mockTransport().transport,
      listPartners: async () => [remotePartner({ version: 1 })],
      savePartner: async () => { throw new Error("offline"); },
    };
    const result = await pullAccountData({
      sessionToken: "tok",
      transport,
      loadProfile: async () => null,
      loadPartners: async () => [staleLocal],
      saveProfile: async () => undefined,
      savePartners: async () => undefined,
    });
    expect(result).toMatchObject({ pulled: true, pendingUploads: true, partnerConflicts: [] });
  });

  it("تحفظ حذفًا غير متصل وتمنع إعادة إحياء الشريك القادم من السحابة", async () => {
    const deletionAttempts: string[] = [];
    const persistedTombstones: string[][] = [];
    let savedPartners: CustomPartnerData[] = [partner()];
    const transport = {
      ...mockTransport().transport,
      listPartners: async () => [remotePartner({ id: "p1", version: 2 })],
      deletePartner: async (id: string) => {
        deletionAttempts.push(id);
        throw new Error("offline");
      },
    };
    const result = await pullAccountData({
      sessionToken: "tok",
      transport,
      loadProfile: async () => null,
      loadPartners: async () => [partner()],
      saveProfile: async () => undefined,
      savePartners: async (partners) => { savedPartners = partners; },
      loadPendingPartnerDeletions: async () => ["p1"],
      savePendingPartnerDeletions: async (ids) => { persistedTombstones.push(ids); return true; },
    });
    expect(deletionAttempts).toEqual(["p1"]);
    expect(savedPartners).toEqual([]);
    expect(persistedTombstones).toEqual([["p1"]]);
    expect(result).toMatchObject({ pulled: true, pendingUploads: true, partnerConflicts: [] });
  });
});

describe("حارس طول avatarKey قبل الشبكة (حماية عمود varchar(64))", () => {
  it("القيم القصيرة تمر كما هي والحد 60 بهامش أمان", () => {
    expect(SYNC_AVATAR_KEY_LIMIT).toBe(60);
    expect(sanitizeAvatarKeyForSync("male")).toEqual({ avatarKey: "male", substituted: false });
    expect(sanitizeAvatarKeyForSync("x".repeat(60))).toEqual({ avatarKey: "x".repeat(60), substituted: false });
  });

  it("الطويل والفارغ يُستبدلان بالافتراضي ولا يصل الأصل للشبكة", async () => {
    expect(sanitizeAvatarKeyForSync("x".repeat(61))).toEqual({ avatarKey: "male", substituted: true });
    expect(sanitizeAvatarKeyForSync("data:image/jpeg;base64,/9j/xxxx")).toEqual({
      avatarKey: "data:image/jpeg;base64,/9j/xxxx",
      substituted: false,
    });
    expect(sanitizeAvatarKeyForSync(`data:image/jpeg;base64,${"A".repeat(100)}`).substituted).toBe(true);
    expect(sanitizeAvatarKeyForSync("")).toEqual({ avatarKey: "male", substituted: true });

    const sent: Array<Record<string, unknown>> = [];
    const diagnostics: string[] = [];
    const transport = {
      logout: async () => undefined,
      getProfile: async () => null,
      listPartners: async () => [],
      saveProfile: async (input: Record<string, unknown>) => {
        sent.push(input);
      },
      savePartner: async (input: Record<string, unknown>) => {
        sent.push(input);
        return {
          kind: "saved" as const,
          partner: {
            id: String(input.id),
            name: String(input.name),
            avatarKey: String(input.avatarKey),
            genome: String(input.genome),
            generation: Number(input.generation),
            stagnantGenerations: Number(input.stagnantGenerations),
            version: Number(input.baseVersion) + 1,
            createdAt: 1,
            updatedAt: 2,
          },
        };
      },
      deletePartner: async () => undefined,
    };
    const deps = {
      sessionToken: "tok",
      transport,
      onDiagnostic: (entry: { message: string }) => {
        diagnostics.push(entry.message);
      },
    };
    const longKey = "data:image/jpeg;base64," + "A".repeat(5000);
    const profileResult = await pushProfileToCloud(deps, { name: "لاعب", avatarKey: longKey, updatedAt: 1 });
    expect(profileResult).toEqual({ uploaded: true, substituted: true });
    const partnerResult = await pushPartnerToCloud(
      deps,
      {
        id: "p1",
        name: "شريك",
        avatarKey: longKey,
        genome: {
          bidBias: 0,
          trumpLengthBias: 0,
          trumpHonorBias: 0,
          leadRankBias: 0,
          preserveTrump: false,
          preferWinningPressure: false,
        },
        generation: 0,
        stagnantGenerations: 0,
        createdAt: 1,
        updatedAt: 2,
      },
    );
    expect(partnerResult.substituted).toBe(true);
    expect(sent).toHaveLength(2);
    for (const input of sent) {
      expect(typeof input.avatarKey).toBe("string");
      expect((input.avatarKey as string).length).toBeLessThanOrEqual(SYNC_AVATAR_KEY_LIMIT);
    }
    expect(diagnostics).toHaveLength(2);
  });

  it("مسار الرفع في السحب يطبق نفس الحارس", async () => {
    const sent: Array<Record<string, unknown>> = [];
    const transport = {
      logout: async () => undefined,
      getProfile: async () => null,
      listPartners: async () => [],
      saveProfile: async (input: Record<string, unknown>) => {
        sent.push(input);
      },
      savePartner: async (input: Record<string, unknown>) => ({
        kind: "saved" as const,
        partner: {
          id: String(input.id),
          name: String(input.name),
          avatarKey: String(input.avatarKey),
          genome: String(input.genome),
          generation: Number(input.generation),
          stagnantGenerations: Number(input.stagnantGenerations),
          version: Number(input.baseVersion) + 1,
          createdAt: 1,
          updatedAt: 2,
        },
      }),
      deletePartner: async () => undefined,
    };
    const result = await pullAccountData({
      sessionToken: "tok",
      transport,
      loadProfile: async () => ({ name: "محلي", avatarKey: "y".repeat(200), updatedAt: 50 }),
      loadPartners: async () => [],
      saveProfile: async () => undefined,
      savePartners: async () => undefined,
    });
    expect(result).toEqual({ pulled: true, partnerConflicts: [], pendingUploads: false });
    expect(sent).toHaveLength(1);
    expect((sent[0].avatarKey as string).length).toBeLessThanOrEqual(SYNC_AVATAR_KEY_LIMIT);
  });

  it("الواجهة تُعلم المستخدم عند الاستبدال", () => {
    const profile = source("components/account/profile-editor-sheet.tsx");
    expect(profile).toContain("الصورة المخصصة تبقى على هذا الجهاز فقط");
  });
});

describe("طبقة السيرفر بدون قاعدة بيانات", () => {
  it("تعيد فراغًا آمنًا بدل الرمي", async () => {
    expect(await getPlayerProfile(1)).toBeUndefined();
    expect(await getCustomPartners(1)).toEqual([]);
  });
});

describe("أسلاك الحساب: سكيمة وراوتر وواجهة", () => {
  it("جداول قاعدة البيانات موجودة مع ترحيل مولّد", () => {
    const schema = source("drizzle/schema.ts");
    expect(schema).toContain("player_profiles");
    expect(schema).toContain("custom_partners");
    expect(schema).toContain('version: int("version").default(1).notNull()');
    expect(source("drizzle/0003_partner_sync_version.sql")).toContain("ADD `version` int DEFAULT 1 NOT NULL");
    expect(source("server/db.ts")).toContain("CURRENT_TIMESTAMP(3)");
    expect(source("server/db.ts")).toContain("current.version !== partner.baseVersion");
    const migrations = readdirSync(join(root, "drizzle")).filter((file) => file.endsWith(".sql"));
    const withTables = migrations.filter((file) =>
      source(join("drizzle", file)).includes("player_profiles"),
    );
    expect(withTables.length).toBeGreaterThan(0);
  });

  it("راوتر tarneeb محمي بالنهايات الأربع", () => {
    const routers = source("server/routers.ts");
    expect(routers).toContain("tarneeb: router({");
    for (const procedure of ["getProfile", "saveProfile", "listCustomPartners", "saveCustomPartner"]) {
      expect(routers).toContain(procedure);
    }
    expect(routers).toContain("protectedProcedure");
  });

  it("قسم حسابي بالإعدادات: دخول وخروج وبروفايل وشريك", () => {
    const account = source("app/(tabs)/account.tsx");
    const management = source("components/account/account-management-section.tsx");
    const profile = source("components/account/profile-editor-sheet.tsx");
    expect(account).toContain("ProfileHero");
    expect(account).toContain("AccountManagementSection");
    expect(management).toContain("تسجيل الدخول");
    expect(management).toContain("تسجيل الخروج");
    expect(profile).toContain("حفظ البروفايل");
    expect(management).toContain("إنشاء شريك مخصص");
    expect(management).toContain("persona.tendency");
    expect(account).not.toContain("OAUTH_PORTAL_URL");
  });

  it("عميل المزامنة يُبنى دون أي اتصال شبكة", () => {
    const client = createSyncTransport({ apiBaseUrl: "https://example.invalid", getToken: async () => null });
    expect(typeof client.getProfile).toBe("function");
    expect(typeof client.logout).toBe("function");
  });
});
