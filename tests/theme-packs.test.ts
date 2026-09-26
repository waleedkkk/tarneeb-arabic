import { describe, expect, it } from "vitest";

import { THEME_PACKS, getThemePack } from "../lib/tarneeb/themes";

describe("حزم الثيم الموحّدة", () => {
  it("تعرّف الحزم الأربع المعتمدة بالترتيب", () => {
    expect(Object.keys(THEME_PACKS)).toEqual(["classic", "cafe", "midnight", "majesty"]);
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
});
