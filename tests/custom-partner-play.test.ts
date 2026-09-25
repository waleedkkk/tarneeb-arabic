import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

import {
  AI_PERSONAS,
  clearCustomPersonas,
  clearPersonaGenomeOverrides,
  composeMatchPersonas,
  genomeFromPersona,
  getAiPersona,
  getCustomPersona,
  loadCustomPersonasIntoRegistry,
  registerCustomPersona,
  toStrictPersonaId,
  unregisterCustomPersona,
} from "../lib/tarneeb/personas";
import type { CustomPartnerData } from "../lib/tarneeb/storage";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

const genome = {
  bidBias: 0.3,
  trumpLengthBias: 0.6,
  trumpHonorBias: 0.5,
  leadRankBias: 0.1,
  preserveTrump: false,
  preferWinningPressure: true,
};

function partner(overrides: Partial<CustomPartnerData> = {}): CustomPartnerData {
  return {
    id: "partner-1",
    name: "شريكي الخاص",
    avatarKey: "male",
    genome: { ...genome },
    generation: 2,
    stagnantGenerations: 0,
    createdAt: 100,
    updatedAt: 200,
    templateId: "jihad",
    ...overrides,
  };
}

afterEach(() => {
  clearCustomPersonas();
  clearPersonaGenomeOverrides();
});

describe("الشريك المخصص كلاعب فعلي", () => {
  it("السجل يحل الجينوم والاسم والصورة للقالب", () => {
    registerCustomPersona(partner());
    const effective = getAiPersona("partner-1");
    expect(effective.name).toBe("شريكي الخاص");
    expect(effective.bidBias).toBe(0.3);
    expect(effective.preserveTrump).toBe(false);
    expect(effective.title).toBe(AI_PERSONAS.jihad.title);
    expect(effective.tendency).toBe(AI_PERSONAS.jihad.tendency);
    expect(getCustomPersona("partner-1")?.generation).toBe(2);
  });

  it("المعرف المجهول يسقط لشخصية آمنة ولا ينهار", () => {
    const effective = getAiPersona("ghost-id");
    expect(effective.name).toBe(AI_PERSONAS.walid.name);
    expect(getCustomPersona("ghost-id")).toBeUndefined();
  });

  it("toStrictPersonaId يحمي مسارات الشبكة من المعرفات المخصصة", () => {
    expect(toStrictPersonaId("walid")).toBe("walid");
    expect(toStrictPersonaId("partner-1")).toBeUndefined();
    expect(toStrictPersonaId(null)).toBeUndefined();
  });

  it("تشكيل المقاعد يضع النشط بالمقعد 2 فقط عند تسجيله", () => {
    const base = { 1: "layaan", 2: "walid", 3: "jihad" } as const;
    expect(composeMatchPersonas({ ...base }, null)[2]).toBe("walid");
    expect(composeMatchPersonas({ ...base }, "ghost")[2]).toBe("walid");
    registerCustomPersona(partner({ id: "p9" }));
    const composed = composeMatchPersonas({ ...base }, "p9");
    expect(composed[2]).toBe("p9");
    expect(composed[1]).toBe("layaan");
    unregisterCustomPersona("p9");
    expect(composeMatchPersonas({ ...base }, "p9")[2]).toBe("walid");
  });

  it("تحميل السجل من قائمة يفعّل الكل وإلغاء التسجيل يعزل", () => {
    loadCustomPersonasIntoRegistry([partner({ id: "a" }), partner({ id: "b" })]);
    expect(getAiPersona("a").name).toBe("شريكي الخاص");
    expect(getAiPersona("b").name).toBe("شريكي الخاص");
    unregisterCustomPersona("a");
    expect(getAiPersona("a").name).toBe(AI_PERSONAS.walid.name);
  });
});

describe("أسلاك لعب الشريك: الأنواع والواجهة", () => {
  it("الإعدادات تحمل activePartnerId والبدء يستخدم التشكيل", () => {
    const context = source("lib/tarneeb/game-context.tsx");
    expect(context).toContain("activePartnerId");
    expect(context).toContain("selectSoloPersonas(");
    expect(context).toContain("currentSoloPersonas(");
    expect(context).toContain("loadCustomPersonasIntoRegistry");
    const types = source("lib/tarneeb/types.ts");
    expect(types).toContain("activePartnerId: string | null");
  });

  it("واجهة الإدارة: لعب وحذف وتسمية وتمييز النشط", () => {
    const management = source("components/account/account-management-section.tsx");
    for (const text of ["تفعيل", "تأكيد الحذف", "إعادة تسمية", "شريكك النشط", "templateId"]) {
      expect(management).toContain(text);
    }
  });

  it("شاشة حسابي: ترويسة بعدادات وأشرطة لياقة", () => {
    const screen = source("app/(tabs)/account.tsx");
    for (const text of ["ProfileHero", "AnimatedNumber", "أعلى جيل", "barFill", "وضع الضيف"]) {
      expect(screen).toContain(text);
    }
  });

  it("نقطة حذف الشريك محمية بالسيرفر", () => {
    const routers = source("server/routers.ts");
    expect(routers).toContain("deleteCustomPartner");
    const db = source("server/db.ts");
    expect(db).toContain("export async function deleteCustomPartner");
  });
});
