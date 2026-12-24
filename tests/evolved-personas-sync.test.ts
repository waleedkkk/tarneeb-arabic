import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";

import {
  mergeEvolvedPersonas,
  pullEvolvedPersonasFromCloud,
  pushEvolvedPersonasToCloud,
} from "../lib/tarneeb/account-sync";
import { AI_PERSONAS, genomeFromPersona } from "../lib/tarneeb/personas";
import type { EvolvedPersonaMap, EvolvedPersonaRecord } from "../lib/tarneeb/storage";
import { getEvolvedPersonas } from "../server/db";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

function evoRecord(generation: number, updatedAt: number, lastFitness = 0.55): EvolvedPersonaRecord {
  return {
    genome: genomeFromPersona(AI_PERSONAS.layaan),
    generation,
    lastFitness,
    stagnantGenerations: 0,
    stabilizedAtGeneration: null,
    updatedAt,
    lastNote: null,
  };
}

describe("مزامنة الشخصيات السبع المتطورة", () => {
  it("يدمج بالجيل الأعلى أولًا ثم الأحدث زمنيًا ويتجاهل المعرفات غير المعروفة", () => {
    const local: EvolvedPersonaMap = {
      layaan: evoRecord(3, 100),
      walid: evoRecord(2, 500),
      jihad: evoRecord(1, 200),
    };
    const remote: EvolvedPersonaMap = {
      layaan: evoRecord(5, 50), // جيل أعلى يفوز
      walid: evoRecord(2, 300), // نفس الجيل، المحلي أحدث
      jihad: evoRecord(1, 900), // نفس الجيل، السحابي أحدث
      rania: evoRecord(4, 100), // غير موجود محليًا
      unknown_bot: evoRecord(99, 999999),
    };
    const { merged, saveLocal, upload } = mergeEvolvedPersonas(local, remote);
    expect(saveLocal).toBe(true);
    expect(upload).toBe(true);
    expect(merged.layaan?.generation).toBe(5);
    expect(merged.walid?.updatedAt).toBe(500);
    expect(merged.jihad?.updatedAt).toBe(900);
    expect(merged.rania?.generation).toBe(4);
    expect("unknown_bot" in merged).toBe(false);
  });

  it("بلا جلسة: صفر شبكة في السحب والرفع", async () => {
    let calls = 0;
    const transport = {
      getEvolvedPersonas: async () => { calls++; return null; },
      saveEvolvedPersonas: async () => { calls++; },
    };
    const pullRes = await pullEvolvedPersonasFromCloud({
      sessionToken: null,
      transport,
      loadEvolvedPersonas: async () => ({ layaan: evoRecord(1, 10) }),
      saveEvolvedPersonas: async () => undefined,
    });
    const pushRes = await pushEvolvedPersonasToCloud(
      { sessionToken: null, transport },
      { layaan: evoRecord(1, 10) },
    );
    expect(pullRes.pulled).toBe(false);
    expect(pushRes.uploaded).toBe(false);
    expect(calls).toBe(0);
  });

  it("يسحب ويدمج ويرفع النسخة الفائزة ويتحمل فشل الشبكة بهدوء", async () => {
    const savedLocal: { value: EvolvedPersonaMap | null } = { value: null };
    const uploadedPayload: { value: string | null } = { value: null };
    const transport = {
      getEvolvedPersonas: async () => ({
        data: JSON.stringify({ layaan: evoRecord(4, 200) }),
        updatedAt: 200,
      }),
      saveEvolvedPersonas: async (input: { data: string }) => {
        uploadedPayload.value = input.data;
      },
    };
    const res = await pullEvolvedPersonasFromCloud({
      sessionToken: "tok",
      transport,
      loadEvolvedPersonas: async () => ({ walid: evoRecord(2, 100) }),
      saveEvolvedPersonas: async (map) => { savedLocal.value = map; },
    });
    expect(res.pulled).toBe(true);
    expect(res.changed).toBe(true);
    expect(savedLocal.value?.layaan?.generation).toBe(4);
    expect(savedLocal.value?.walid?.generation).toBe(2);
    expect(uploadedPayload.value).not.toBeNull();
    expect(JSON.parse(uploadedPayload.value!).walid.generation).toBe(2);

    const offline = await pushEvolvedPersonasToCloud(
      {
        sessionToken: "tok",
        transport: {
          saveEvolvedPersonas: async () => { throw new Error("offline"); },
        },
      },
      { layaan: evoRecord(1, 10) },
    );
    expect(offline.uploaded).toBe(false);
  });

  it("يتحقق من سكيمة السيرفر والترحيل وحماية الإجراءات وغياب قاعدة البيانات", async () => {
    const { EvolvedPersonasMapSchema } = await import("../server/routers");
    expect(EvolvedPersonasMapSchema.safeParse({ layaan: evoRecord(2, 100) }).success).toBe(true);
    expect(EvolvedPersonasMapSchema.safeParse({ layaan: evoRecord(2, 100, 1.5) }).success).toBe(false);
    expect(await getEvolvedPersonas(1)).toBeUndefined();
    expect(source("drizzle/schema.ts")).toContain("evolved_personas");
    const migrations = readdirSync(join(root, "drizzle")).filter((f) => f.endsWith(".sql"));
    expect(migrations.some((f) => source(join("drizzle", f)).includes("evolved_personas"))).toBe(true);
    const routers = source("server/routers.ts");
    expect(routers).toContain("getEvolvedPersonas: protectedProcedure");
    expect(routers).toContain("saveEvolvedPersonas: protectedProcedure");
    expect(routers).toContain("MAX_EVOLVED_PERSONAS_BYTES");
  });
});
