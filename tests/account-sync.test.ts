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
  shouldSync,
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
      savePartner: async () => {
        calls.push("savePartner");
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
    expect(result).toEqual({ pulled: false });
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
    const local: PlayerProfileData = { name: "محلي", avatarKey: "walid", updatedAt: 30 };
    const newer = { name: "سحابي", avatarKey: "jihad", updatedAt: 40 };
    const merged = mergeProfile(local, newer);
    expect(merged.profile?.name).toBe("سحابي");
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
      { ...partner({ id: "a" }), updatedAt: 30, genome: JSON.stringify(genome) },
      { ...partner({ id: "c" }), updatedAt: 5, genome: JSON.stringify(genome) },
      { id: "bad", genome: "ليس-json" },
    ];
    const merged = mergePartners(local, remote as never);
    const byId = new Map(merged.partners.map((entry) => [entry.id, entry]));
    expect(byId.get("a")?.updatedAt).toBe(30);
    expect(byId.get("b")?.updatedAt).toBe(50);
    expect(byId.get("c")?.updatedAt).toBe(5);
    expect(byId.has("bad")).toBe(false);
    expect(merged.saveLocal).toBe(true);
    expect(merged.toUpload.map((entry) => entry.id)).toEqual(["b"]);
  });
});

describe("السحب الكامل يدمج ويحفظ ويرفع الفائز المحلي", () => {
  it("سحابي أحدث يُحفظ محليًا ومحلي أحدث يُرفع", async () => {
    const { calls, transport } = mockTransport();
    const remoteProfile = { name: "سحابي", avatarKey: "jihad", updatedAt: 100 };
    const remotePartners = [{ ...partner({ id: "r1" }), updatedAt: 100, genome: JSON.stringify(genome) }];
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
    expect(result).toEqual({ pulled: true });
    expect(savedProfile.value?.name).toBe("سحابي");
    expect(savedPartners.value.map((entry) => entry.id).sort()).toEqual(["mine", "r1"]);
    expect(calls).toContain("savePartner");
    expect(calls).not.toContain("saveProfile");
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
    const settings = source("app/(tabs)/settings.tsx");
    expect(settings).toContain("AccountSection");
    expect(settings).toContain("تسجيل الدخول");
    expect(settings).toContain("تسجيل الخروج");
    expect(settings).toContain("حفظ البروفايل");
    expect(settings).toContain("إنشاء شريك مخصص");
    expect(settings).toContain("label={persona.tendency}");
    expect(settings).not.toContain("OAUTH_PORTAL_URL");
  });

  it("عميل المزامنة يُبنى دون أي اتصال شبكة", () => {
    const client = createSyncTransport({ apiBaseUrl: "https://example.invalid", getToken: async () => null });
    expect(typeof client.getProfile).toBe("function");
    expect(typeof client.logout).toBe("function");
  });
});
