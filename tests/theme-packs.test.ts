import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

import { CARD_BACK_KEYS, THEME_PACKS, getThemePack, resolveCardFace } from "../lib/tarneeb/themes";

const cardSource = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");

describe("حزم الثيم الموحّدة", () => {
  it("تعرّف الحزم السبع المعتمدة بالترتيب", () => {
    expect(Object.keys(THEME_PACKS)).toEqual(["classic", "cafe", "midnight", "majesty", "desert", "andalus", "ishraqa"]);
  });

  it("حزمة إشراقة فاتحة ومجانية افتراضيًا", () => {
    expect(THEME_PACKS.ishraqa.screenScheme).toBe("light");
    expect(THEME_PACKS.ishraqa.rewardId).toBeUndefined();
  });

  it("كل حزمة مكتملة الحقول بدون قيم فارغة", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      expect(pack.id, `id for ${pack.label}`).toBeTruthy();
      expect(pack.label, `label for ${pack.id}`).toBeTruthy();
      expect(pack.screen, `screen for ${pack.id}`).toBeTruthy();
      expect(pack.table, `table for ${pack.id}`).toBeTruthy();
      expect(pack.border, `border for ${pack.id}`).toBeTruthy();
      expect(pack.accent, `accent for ${pack.id}`).toBeTruthy();
      expect(pack.cardFace.bg, `cardFace.bg for ${pack.id}`).toBeTruthy();
      expect(pack.cardFace.black, `cardFace.black for ${pack.id}`).toBeTruthy();
      expect(pack.cardFace.red, `cardFace.red for ${pack.id}`).toBeTruthy();
      expect(pack.cardBack.key, `cardBack.key for ${pack.id}`).toBeTruthy();
    }
  });

  it("يعود إلى classic عند معرّف مجهول أو غائب", () => {
    expect(getThemePack("bogus")).toBe(THEME_PACKS.classic);
    expect(getThemePack(undefined)).toBe(THEME_PACKS.classic);
    expect(getThemePack(null)).toBe(THEME_PACKS.classic);
  });

  it("يعيد الحزمة نفسها لمعرّف صالح", () => {
    expect(getThemePack("majesty")).toBe(THEME_PACKS.majesty);
  });

  it("معرّفات وراثية (toString/__proto__/constructor) لا تتسرب كحزم", () => {
    for (const inherited of ["toString", "__proto__", "constructor", "hasOwnProperty"]) {
      expect(getThemePack(inherited), inherited).toBe(THEME_PACKS.classic);
    }
  });

  it("كل مفاتيح ظهور الحزم معرّفة في سجل الظهور النقي", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      expect(CARD_BACK_KEYS, `back key for ${pack.id}`).toContain(pack.cardBack.key);
    }
  });

  it("مكوّن البطاقة يملك style set لكل مفتاح ظهر تستخدمه الحزم", () => {
    const usedKeys = Array.from(new Set(Object.values(THEME_PACKS).map((p) => p.cardBack.key)));
    for (const key of usedKeys) {
      expect(cardSource, `CARD_BACK_THEMES.${key}`).toContain(`${key}: { frame:`);
    }
  });

  it("مكوّن البطاقة يقرأ لوحة الوجه من الحزمة لا من خريطة أسماء قديمة", () => {
    expect(cardSource).toContain("cardFace:");
    expect(cardSource).not.toContain("CARD_FACE_THEMES[");
    expect(cardSource).toContain("facePalette.rim");
  });

  it("الطاولة تمرّر لون الحزمة المميز (accent) على إطار ذهبي hardcoded", () => {
    const tableSource = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSource).toContain("pack.accent");
  });

  it("كل الحزم تستخدم أسود حقيقي وأحمر ورقي للرموز", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      expect(pack.cardFace.black, `black for ${pack.id}`).toBe("#000000");
      expect(pack.cardFace.red, `red for ${pack.id}`).toBe("#C81E1E");
    }
  });

  it("العاجي يُبقي لوحة الحزمة كما هي", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      expect(resolveCardFace(pack, "ivory")).toEqual(pack.cardFace);
      expect(resolveCardFace(pack, null)).toEqual(pack.cardFace);
      expect(resolveCardFace(pack, "bogus")).toEqual(pack.cardFace);
    }
  });

  it("الأبيض يستبدل الخلفية فقط ويُبقي الرموز والإطار", () => {
    const face = resolveCardFace(THEME_PACKS.majesty, "white");
    expect(face.bg).toBe("#FFFFFF");
    expect(face.black).toBe(THEME_PACKS.majesty.cardFace.black);
    expect(face.red).toBe(THEME_PACKS.majesty.cardFace.red);
    expect(face.rim).toBe(THEME_PACKS.majesty.cardFace.rim);
  });

  it("الطاولة تحلّ وجه الورق من اختيار اللاعب لا من الحزمة مباشرة", () => {
    const tableSource = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSource).toContain("resolveCardFace(pack, cardFaceColor)");
  });

  it("لون العاجي في كل حزمة يختلف بصريًا بوضوح عن الأبيض الناصع (#FFFFFF)", () => {
    for (const pack of Object.values(THEME_PACKS)) {
      const hex = pack.cardFace.bg.replace("#", "");
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const distanceFromWhite = Math.hypot(255 - r, 255 - g, 255 - b);
      expect(distanceFromWhite, `${pack.id} (${pack.cardFace.bg}) must differ clearly from #FFFFFF`).toBeGreaterThanOrEqual(55);
      // دافئ عاجي (الأحمر >= الأخضر > الأزرق)
      expect(r, `${pack.id} r >= g`).toBeGreaterThanOrEqual(g);
      expect(g, `${pack.id} g > b`).toBeGreaterThan(b);
    }
  });
});
