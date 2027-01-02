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
    expect(tableSource).toContain("resolveCardFace(pack, cardFaceColor, effectiveFourColorDeck)");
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

describe("Task 5: طاولة إشراقة والربط المتقاطع (4-way cross-pairing) والفيزياء الشمسية", () => {
  const root = process.cwd();
  const read = (rel: string) => readFileSync(join(root, rel), "utf8");

  it("TableFeltSurface يعزز الإضاءة الدافئة ويخفف الظلال الجانبية لحزم screenScheme === 'light' دون تغيير الداكنة", () => {
    const src = read("components/tarneeb/table-felt-surface.tsx");
    expect(src).toContain('pack.screenScheme === "light"');
    expect(src).toContain("0.24");
    expect(src).toContain("0.16");
    expect(src).toContain("0.34");
    expect(src).toMatch(/isLight\w*\s*\?\s*0\.24\s*:\s*0\.16/);
    expect(src).toMatch(/isLight\w*\s*\?\s*0\.16\s*:\s*0\.34/);
  });

  it("CARD_BACK_THEMES.ishraqa يملك مظهر طين محروق وكريم واضح عند غياب الصورة دون إطار داخلي داكن", () => {
    expect(cardSource).toMatch(/ishraqaFrame:\s*\{[^}]*#F7F1E4/);
    expect(cardSource).toMatch(/ishraqaFrame:\s*\{[^}]*borderWidth:\s*0/);
    expect(cardSource).toMatch(/ishraqaFrame:\s*\{[^}]*padding:\s*0/);
    expect(cardSource).not.toMatch(/ishraqaFrame:\s*\{[^}]*borderColor:\s*"#332922"/);
    expect(cardSource).toMatch(/ishraqaInner:\s*\{[^}]*#B94A35/);
    expect(cardSource).toMatch(/ishraqaInner:\s*\{[^}]*borderWidth:\s*0/);
    expect(cardSource).toMatch(/ishraqaPattern:\s*\{[^}]*#F7F1E4/);
    expect(cardSource).toContain('ishraqa: { frame: styles.ishraqaFrame');
  });

  it("يبقي الخلفية الخارجية داكنة متناغمة مع الثيم الداكن عند اختيار طاولة فاتحة دون قلب الأزرار العلوية", () => {
    const biddingSrc = read("components/tarneeb/bidding-table-stage.tsx");
    const tableSrc = read("components/tarneeb/table.tsx");
    const indexSrc = read("app/(tabs)/index.tsx");

    for (const [name, src] of [
      ["bidding-table-stage.tsx", biddingSrc],
      ["table.tsx", tableSrc],
      ["app/(tabs)/index.tsx", indexSrc],
    ] as const) {
      expect(src, `${name} must inspect pack.screenScheme`).toContain('screenScheme === "light"');
      expect(src, `${name} must guard dark appTheme`).toContain('appTheme.style.scheme === "dark"');
      expect(src, `${name} must use appTheme.colors.ink for dark outer screen`).toContain("appTheme.colors.ink");
      expect(src, `${name} must disable reverse cross-pairing overrides`).toContain("const isReverseCrossPairing = false;");
    }

    expect(indexSrc).toMatch(/const liveStatusBarStyle\s*=\s*appTheme\.style\.scheme === "light"\s*\?\s*"dark"\s*:\s*"light"/);
    expect(indexSrc).toContain("<StatusBar style={liveStatusBarStyle} />");
  });

  it("SpeechBubble يعتمد أسلوب البورسلين اللمسي مع نبضة spring متوازنة تحترم reduceMotion", () => {
    const src = read("components/tarneeb/speech-bubble.tsx");
    expect(src).toContain("useAppTheme");
    expect(src).toContain('appTheme.style.styleFamily === "tactile"');
    expect(src).toContain("appTheme.chrome.hudPillBg");
    expect(src).toContain("appTheme.style.cardBorderColor");
    expect(src).toContain("withSpring");
    expect(src).toContain("reduceMotion");
  });

  it("CelebrationParticles يوائم ألوان الجسيمات في الوضع اللمسي مع لوحة إشراقة الملكية", () => {
    const src = read("components/tarneeb/celebration-particles.tsx");
    expect(src).toContain("useAppTheme");
    expect(src).toContain('appTheme.style.styleFamily === "tactile"');
    expect(src).toContain("#176B57");
    expect(src).toContain("#D6A33A");
    expect(src).toContain("#124B3F");
    expect(src).toContain("#B94A35");
    expect(src).not.toContain("#FFFDF9");
  });

  it("ملفات Task 5 خالية من أي تفرع ثابت باسم الهوية (emerald/sapphire/ishraqa)", () => {
    const files = [
      "components/tarneeb/card.tsx",
      "components/tarneeb/table-felt-surface.tsx",
      "components/tarneeb/table.tsx",
      "components/tarneeb/bidding-table-stage.tsx",
      "components/tarneeb/speech-bubble.tsx",
      "components/tarneeb/chat-drawer.tsx",
      "components/tarneeb/trick-history-modal.tsx",
      "components/tarneeb/celebration-particles.tsx",
      "app/(tabs)/index.tsx",
    ];
    for (const rel of files) {
      const src = read(rel);
      expect(src, `${rel} must not branch on theme id`).not.toMatch(/(?:appTheme|resolvedTheme)\.id\s*[!=]==\s*["'](?:emerald|sapphire|ishraqa)["']/);
    }
  });

  it("مخطط نقاط الورق الكلاسيكية يغطي الرتب 2..10 بدقة وظهر إشراقة نظيف بلا شارة ط مع توحيد مراوح وشارات المقاعد", async () => {
    const { CLASSIC_PIP_LAYOUTS } = await import("../lib/tarneeb/classic-card-pips");
    for (let rank = 2; rank <= 10; rank += 1) {
      const pips = CLASSIC_PIP_LAYOUTS[rank];
      expect(pips, `rank ${rank}`).toHaveLength(rank);
      for (const pip of pips) {
        expect(pip.x).toBeGreaterThanOrEqual(0);
        expect(pip.x).toBeLessThanOrEqual(1);
        expect(pip.y).toBeGreaterThanOrEqual(0);
        expect(pip.y).toBeLessThanOrEqual(1);
      }
    }
    expect(cardSource).toContain('const showMedallion = pattern !== "ishraqa";');
    expect(cardSource).toContain("export const OpponentSideFan =");
    expect(cardSource).toContain("cornerIndexBottomRight");
    expect(cardSource).toContain("isIllustratedCardFace(cardFaceStyle, isTactile)");
    const cardFanSrc = read("components/tarneeb/card-fan.tsx");
    const playingCardCalls = [...cardFanSrc.matchAll(/<PlayingCard[^]*?\/>/g)].map((m) => m[0]);
    expect(playingCardCalls).toHaveLength(2);
    for (const call of playingCardCalls) {
      expect(call).toContain("cardFaceStyle={cardFaceStyle}");
    }
    const tableSrc = read("components/tarneeb/table.tsx");
    expect(tableSrc).toContain("tableWoodFrameLight");
    expect(tableSrc).toContain("<OpponentSideFan");
    expect(read("components/tarneeb/bidding-table-stage.tsx")).toContain("tableWoodFrameLight");
    expect(cardSource).toMatch(/classicPip:\s*\{[^}]*fontWeight:\s*"400"/);
    expect(cardSource).toMatch(/tactileSuit:\s*\{[^}]*fontWeight:\s*"400"/);
    expect(cardSource).toMatch(/compactTactileSuit:\s*\{[^}]*fontWeight:\s*"400"/);
    expect(cardSource).toContain("dir * (90 + fanAngle)");
    expect(cardSource).toContain("Math.cos(rad)");
    expect(cardSource).toContain("Math.sin(rad)");
    expect(cardSource).toContain("topRadialFanHost");
    expect(cardSource).toContain("topRadialFanCard");
    expect(cardSource).toContain("const cardRotate = -fanAngle;");
    const topFanSlice = cardSource.slice(cardSource.indexOf("export const OpponentTopFan"), cardSource.indexOf("function BackPattern"));
    expect(topFanSlice).toContain("const radius = 36;");
    expect(topFanSlice).toContain("<CardBack compact pattern={pattern} />");
    expect(tableSrc).toContain("styles.topRadialFanWrap");
    expect(tableSrc).toContain("styles.topAvatarBadge");
    expect(tableSrc).toContain("styles.seatInfoRowTop");
    expect(tableSrc).not.toContain("styles.seatInfoRowTopTactile");
    expect(tableSrc).toContain('position="bottom"');
  });
});

