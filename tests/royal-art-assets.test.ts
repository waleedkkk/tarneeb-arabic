import { existsSync, readFileSync, statSync } from "fs";
import { dirname, join, resolve } from "path";
import { describe, expect, it } from "vitest";
import { getCardBackArtAsset, getCourtEmblemAsset } from "../lib/tarneeb/card-art";
import type { CardBackKey } from "../lib/tarneeb/themes";
import type { Rank } from "../lib/tarneeb/types";

const root = process.cwd();
const cardArtPath = join(root, "lib/tarneeb/card-art.ts");
const cardArtSource = () => readFileSync(cardArtPath, "utf8");
const cardSource = () => readFileSync(join(root, "components/tarneeb/card.tsx"), "utf8");

function extractFunctionBody(src: string, fnName: string): string {
  const start = src.indexOf(`export function ${fnName}`);
  expect(start, `expected function ${fnName}`).toBeGreaterThan(-1);
  const nextFn = src.indexOf("\nexport ", start + 1);
  return nextFn === -1 ? src.slice(start) : src.slice(start, nextFn);
}

describe("خريطة أصول البطاقات الملكية (card-art.ts)", () => {
  const expectedCourtAssets: readonly [Rank, string][] = [
    [14, "../../assets/images/cards/court-ace.png"],
    [13, "../../assets/images/cards/court-king.png"],
    [12, "../../assets/images/cards/court-queen.png"],
    [11, "../../assets/images/cards/court-jack.png"],
  ];

  const expectedBackAssets: readonly [CardBackKey, string][] = [
    ["emerald", "../../assets/images/cards/back-emerald.jpg"],
    ["arabesque", "../../assets/images/cards/back-arabesque.jpg"],
    ["sadu", "../../assets/images/cards/back-sadu.jpg"],
    ["palace", "../../assets/images/cards/back-palace.jpg"],
    ["walnut", "../../assets/images/cards/back-walnut.jpg"],
    ["navy", "../../assets/images/cards/back-navy.jpg"],
    ["majesty", "../../assets/images/cards/back-majesty.jpg"],
    ["royal", "../../assets/images/cards/back-royal.jpg"],
    ["ishraqa", "../../assets/images/cards/back-ishraqa.jpg"],
  ];

  const expectedFrameAssets = [
    ["bronze", "../../assets/images/frames/frame-bronze.png"],
    ["silver", "../../assets/images/frames/frame-silver.png"],
    ["gold", "../../assets/images/frames/frame-gold.png"],
    ["diamond", "../../assets/images/frames/frame-diamond.png"],
  ] as const;

  it("getCourtEmblemAsset يعيد null لرتب الأرقام 2..10", () => {
    const numberRanks: Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    for (const rank of numberRanks) {
      expect(getCourtEmblemAsset(rank)).toBeNull();
    }
  });

  it("getCourtEmblemAsset يربط A/K/Q/J بأصولها الثابتة الموجودة على القرص", () => {
    const body = extractFunctionBody(cardArtSource(), "getCourtEmblemAsset");
    expect(body).toMatch(/default:\s*\n\s*return null;/);

    for (const [rank, relPath] of expectedCourtAssets) {
      const pattern = new RegExp(
        `case\\s+${rank}:\\s*\\n\\s*return\\s+loadStaticAsset\\(\\(\\)\\s*=>\\s*require\\("${relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\)\\);`,
      );
      expect(body, `rank ${rank} must map to ${relPath}`).toMatch(pattern);

      const absPath = resolve(dirname(cardArtPath), relPath);
      expect(existsSync(absPath), `missing asset ${absPath}`).toBe(true);
      expect(statSync(absPath).size, `empty asset ${absPath}`).toBeGreaterThan(0);
    }
  });

  it("getCardBackArtAsset يربط جميع ظهور البطاقات التسعة بأصولها الثابتة الموجودة على القرص", () => {
    const body = extractFunctionBody(cardArtSource(), "getCardBackArtAsset");
    expect(body).toMatch(/default:\s*\n\s*return null;/);

    for (const [key, relPath] of expectedBackAssets) {
      const pattern = new RegExp(
        `case\\s+"${key}":\\s*\\n\\s*return\\s+loadStaticAsset\\(\\(\\)\\s*=>\\s*require\\("${relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\)\\);`,
      );
      expect(body, `card back ${key} must map to ${relPath}`).toMatch(pattern);

      const absPath = resolve(dirname(cardArtPath), relPath);
      expect(existsSync(absPath), `missing asset ${absPath}`).toBe(true);
      expect(statSync(absPath).size, `empty asset ${absPath}`).toBeGreaterThan(0);
    }
  });

  it("getAvatarFrameAsset يربط الإطارات الأربعة بأصولها الثابتة الموجودة على القرص", () => {
    const body = extractFunctionBody(cardArtSource(), "getAvatarFrameAsset");
    expect(body).toMatch(/default:\s*\n\s*return null;/);

    for (const [frameId, relPath] of expectedFrameAssets) {
      const pattern = new RegExp(
        `case\\s+"${frameId}":\\s*\\n\\s*return\\s+loadStaticAsset\\(\\(\\)\\s*=>\\s*require\\("${relPath.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\)\\);`,
      );
      expect(body, `avatar frame ${frameId} must map to ${relPath}`).toMatch(pattern);

      const absPath = resolve(dirname(cardArtPath), relPath);
      expect(existsSync(absPath), `missing asset ${absPath}`).toBe(true);
      expect(statSync(absPath).size, `empty asset ${absPath}`).toBeGreaterThan(0);
    }
  });

  it("getIshraqaCourtArtAsset يربط K/Q/J فقط ويعيد null لباقي الرتب مع وجود الملفات", () => {
    const cardArtPath = join(root, "lib/tarneeb/card-art.ts");
    const src = readFileSync(cardArtPath, "utf8");
    const fnStart = src.indexOf("export function getIshraqaCourtArtAsset");
    expect(fnStart).toBeGreaterThan(-1);
    const fnSrc = src.slice(fnStart);
    expect(fnSrc).toContain("case 13:");
    expect(fnSrc).toContain("case 12:");
    expect(fnSrc).toContain("case 11:");
    expect(fnSrc).toContain("return null");
    for (const rel of [
      "../../assets/images/cards/court-ishraqa-king.jpg",
      "../../assets/images/cards/court-ishraqa-queen.jpg",
      "../../assets/images/cards/court-ishraqa-jack.jpg",
    ]) {
      expect(fnSrc).toContain(rel);
      const absPath = resolve(dirname(cardArtPath), rel);
      expect(existsSync(absPath), `missing asset ${absPath}`).toBe(true);
      expect(statSync(absPath).size, `empty asset ${absPath}`).toBeGreaterThan(0);
    }
  });
});

describe("عقد عرض البطاقات الملكية وظهور الورق في components/tarneeb/card.tsx", () => {
  it("PlayingCard يستورد ويستدعي getCourtEmblemAsset ويعرض <Image pointerEvents=\"none\"> قبل الزوايا وشارة الطرنيب والتعطيل", () => {
    const src = cardSource();
    expect(src).toMatch(/import\s*\{[^}]*\bImage\b[^}]*\}\s*from\s*"react-native"/);
    const cardArtImport = src.match(/import\s*\{([^}]+)\}\s*from\s*"@\/lib\/tarneeb\/card-art"/)?.[1] ?? "";
    expect(cardArtImport).toMatch(/\bgetCourtEmblemAsset\b/);
    expect(cardArtImport).toMatch(/\bgetCardBackArtAsset\b/);

    const playingCardStart = src.indexOf("export const PlayingCard");
    const cardBackStart = src.indexOf("export const CardBack");
    expect(playingCardStart).toBeGreaterThan(-1);
    expect(cardBackStart).toBeGreaterThan(playingCardStart);
    const playingCardSrc = src.slice(playingCardStart, cardBackStart);

    expect(playingCardSrc).toContain("getCourtEmblemAsset(card.rank)");
    expect(playingCardSrc).toMatch(/<View pointerEvents="none"[\s\S]*?<Image[\s\S]*?source=\{courtArt\}[\s\S]*?resizeMode="contain"/);

    const courtImageIdx = playingCardSrc.indexOf("source={courtArt}");
    const cornerIdx = playingCardSrc.search(/style=\{\[?styles\.cornerIndex\b/);
    const trumpBadgeIdx = playingCardSrc.indexOf("style={styles.trumpBadge}");
    const disabledOverlayIdx = playingCardSrc.search(/style=\{\[?styles\.disabledOverlay\b/);
    const centerEmblemIdx = playingCardSrc.indexOf("styles.centerEmblem");

    expect(courtImageIdx).toBeGreaterThan(-1);
    expect(cornerIdx).toBeGreaterThan(courtImageIdx);
    expect(trumpBadgeIdx).toBeGreaterThan(courtImageIdx);
    expect(disabledOverlayIdx).toBeGreaterThan(courtImageIdx);
    expect(centerEmblemIdx).toBeGreaterThan(courtImageIdx);
  });

  it("PlayingCard يضبط حجم وشفافية الشعار الملكي حسب compact وemblemSize وللآس (14) مقابل K/Q/J", () => {
    const src = cardSource();
    const playingCardSrc = src.slice(src.indexOf("export const PlayingCard"), src.indexOf("export const CardBack"));

    expect(playingCardSrc).toContain("card.rank === 14");
    expect(playingCardSrc).toContain("emblemTextStyle.fontSize");
    expect(playingCardSrc).toContain("compact");
    expect(playingCardSrc).toContain("emblemShift");
    expect(playingCardSrc).toContain("courtArtClip");
  });

  it("CardBack يعرض <Image source={backArt}> بـ cover داخل backInner تحت backMedallion ويعود إلى <BackPattern> عند غياب الصورة", () => {
    const src = cardSource();
    const cardBackStart = src.indexOf("export const CardBack");
    const opponentStackStart = src.indexOf("export const OpponentDeckStack");
    expect(cardBackStart).toBeGreaterThan(-1);
    expect(opponentStackStart).toBeGreaterThan(cardBackStart);
    const cardBackSrc = src.slice(cardBackStart, opponentStackStart);

    expect(cardBackSrc).toContain("getCardBackArtAsset(pattern)");

    const backInnerIdx = cardBackSrc.indexOf("styles.backInner");
    const backImageIdx = cardBackSrc.indexOf("source={backArt}");
    const backPatternIdx = cardBackSrc.indexOf("<BackPattern");
    const medallionIdx = cardBackSrc.indexOf("styles.backMedallion");

    expect(backInnerIdx).toBeGreaterThan(-1);
    expect(backImageIdx).toBeGreaterThan(backInnerIdx);
    expect(backPatternIdx).toBeGreaterThan(backImageIdx);
    expect(medallionIdx).toBeGreaterThan(backPatternIdx);

    expect(cardBackSrc).toMatch(/backArt\s*\?\s*\([\s\S]*?<View pointerEvents="none" style=\{StyleSheet\.absoluteFillObject\}>[\s\S]*?<Image[\s\S]*?source=\{backArt\}[\s\S]*?resizeMode="cover"[\s\S]*?style=\{\[?StyleSheet\.absoluteFillObject[\s\S]*?<\/View>[\s\S]*?\)\s*:\s*\([\s\S]*?<BackPattern/);
    expect(cardBackSrc).toContain("backMedallionScrim");
    expect(cardBackSrc).toContain("backMedallionArtContrast");
  });
});

describe("عقد سطح البساط المخملي المشترك (TableFeltSurface) وشارة النصر الملكية", () => {
  const feltSurfacePath = join(root, "components/tarneeb/table-felt-surface.tsx");
  const readFeltSurface = () => {
    expect(existsSync(feltSurfacePath), "components/tarneeb/table-felt-surface.tsx must exist").toBe(true);
    return readFileSync(feltSurfacePath, "utf8");
  };

  it("TableFeltSurface يلف المحتوى بـ pointerEvents=\"none\" ويقص داخل overflow hidden دون التأثير على overflow: visible في tableFelt", () => {
    const src = readFeltSurface();
    expect(src).toMatch(/export\s+function\s+TableFeltSurface\b/);
    expect(src).toContain("ThemePack");
    expect(src).toContain("borderRadius");
    expect(src).toContain("showWatermark = false");
    expect(src).toContain("useId");
    expect(src).toContain('pointerEvents="none"');
    expect(src).toContain("StyleSheet.absoluteFillObject");
    expect(src).toMatch(/overflow:\s*"hidden"/);

    // SVG RadialGradient spotlight + outer edge vignette with unique per-instance ID
    expect(src).toMatch(/import\s+Svg,\s*\{[^}]*\bDefs\b[^}]*\bRadialGradient\b[^}]*\bRect\b[^}]*\bStop\b[^}]*\}\s*from\s*"react-native-svg"/);
    expect(src).toContain("id={gradientId}");
    expect(src).toContain("fill={`url(#${gradientId})`}");
    expect(src).toContain("0.16");
    expect(src).toContain("0.34");

    // Felt grain and conditional watermark with truthiness guards and opacity contracts
    expect(src).toContain("TABLE_FELT_GRAIN_ASSET");
    expect(src).toMatch(/TABLE_FELT_GRAIN_ASSET\s*\?/);
    expect(src).toContain('resizeMode="repeat"');
    expect(src).toContain("TABLE_WATERMARK_ASSET");
    expect(src).toMatch(/showWatermark\s*&&\s*!isLightTable\s*&&\s*TABLE_WATERMARK_ASSET\s*\?/);
    expect(src).toMatch(/watermarkImage:\s*\{[^}]*opacity:\s*0\.14\b/);
  });

  it("يربط TableFeltSurface في table.tsx (showWatermark) وbidding-table-stage.tsx وsettings-live-preview.tsx مع الحفاظ على overflow: visible", () => {
    const tableSrc = readFileSync(join(root, "components/tarneeb/table.tsx"), "utf8");
    const biddingSrc = readFileSync(join(root, "components/tarneeb/bidding-table-stage.tsx"), "utf8");
    const previewSrc = readFileSync(join(root, "components/tarneeb/settings-live-preview.tsx"), "utf8");

    expect(tableSrc).toContain("<TableFeltSurface pack={pack} borderRadius={166} showWatermark />");
    expect(tableSrc).toMatch(/tableFelt:\s*\{[^}]*overflow:\s*"visible"/);
    expect(tableSrc).toContain("styles.tableWoodSheen");
    const tableFeltIdx = tableSrc.indexOf("style={[styles.tableFelt, { backgroundColor: pack.table }, isLightTableScreen && styles.tableFeltLight]}");
    const tableSurfaceIdx = tableSrc.indexOf("<TableFeltSurface pack={pack} borderRadius={166} showWatermark />");
    const tableInlayIdx = tableSrc.indexOf("style={[styles.feltOvalInlay, isLightTableScreen && styles.feltOvalInlayLight]}");
    expect(tableSurfaceIdx).toBeGreaterThan(tableFeltIdx);
    expect(tableInlayIdx).toBeGreaterThan(tableSurfaceIdx);

    expect(biddingSrc).toContain("<TableFeltSurface pack={pack} borderRadius={156} showWatermark={false} />");
    expect(biddingSrc).toMatch(/tableFelt:\s*\{[^}]*overflow:\s*"visible"/);
    expect(biddingSrc).toContain("styles.tableWoodSheen");
    const bidFeltIdx = biddingSrc.indexOf("style={[styles.tableFelt, { backgroundColor: pack.table }, isLightTableScreen && styles.tableFeltLight]}");
    const bidSurfaceIdx = biddingSrc.indexOf("<TableFeltSurface pack={pack} borderRadius={156} showWatermark={false} />");
    const bidInlayIdx = biddingSrc.indexOf("style={[styles.feltOvalInlay, isLightTableScreen && styles.feltOvalInlayLight]}");
    expect(bidSurfaceIdx).toBeGreaterThan(bidFeltIdx);
    expect(bidInlayIdx).toBeGreaterThan(bidSurfaceIdx);

    expect(previewSrc).toContain("<TableFeltSurface pack={pack} borderRadius={22} showWatermark={false} />");
    const prevFrameIdx = previewSrc.indexOf("styles.feltFrame");
    const prevSurfaceIdx = previewSrc.indexOf("<TableFeltSurface pack={pack} borderRadius={22} showWatermark={false} />");
    const prevRimIdx = previewSrc.indexOf("styles.feltInnerRim");
    expect(prevSurfaceIdx).toBeGreaterThan(prevFrameIdx);
    expect(prevRimIdx).toBeGreaterThan(prevSurfaceIdx);
  });

  it("يستبدل إيموجي LevelUpModal بـ VICTORY_CREST_ASSET ويعرض الشارة في RoundResult عند isMatchVictory", () => {
    const modalSrc = readFileSync(join(root, "components/tarneeb/level-up-modal.tsx"), "utf8");
    expect(modalSrc).toContain("VICTORY_CREST_ASSET");
    expect(modalSrc).toMatch(/VICTORY_CREST_ASSET\s*\?/);
    expect(modalSrc).toMatch(/<Image[\s\S]*?source=\{VICTORY_CREST_ASSET\}[\s\S]*?resizeMode="contain"/);
    expect(modalSrc).not.toContain("🎉");
    expect(modalSrc).not.toContain("⭐");

    const indexSrc = readFileSync(join(root, "app/(tabs)/index.tsx"), "utf8");
    const roundResultStart = indexSrc.indexOf("function RoundResult(");
    const primaryBtnStart = indexSrc.indexOf("function PrimaryButton(");
    expect(roundResultStart).toBeGreaterThan(-1);
    expect(primaryBtnStart).toBeGreaterThan(roundResultStart);
    const roundResultSrc = indexSrc.slice(roundResultStart, primaryBtnStart);

    expect(indexSrc).toContain("VICTORY_CREST_ASSET");
    expect(roundResultSrc).toMatch(/isMatchVictory\s*&&\s*VICTORY_CREST_ASSET\s*\?/);
    expect(roundResultSrc).toMatch(/<Image[\s\S]*?source=\{VICTORY_CREST_ASSET\}[\s\S]*?resizeMode="contain"/);

    const crestIdx = roundResultSrc.indexOf("source={VICTORY_CREST_ASSET}");
    const topRowIdx = roundResultSrc.indexOf("style={styles.resultTopRow}");
    expect(crestIdx).toBeGreaterThan(-1);
    expect(topRowIdx).toBeGreaterThan(crestIdx);
  });
});

