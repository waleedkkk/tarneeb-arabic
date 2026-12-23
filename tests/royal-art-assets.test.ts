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
  ];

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

  it("getCardBackArtAsset يعيد null لمفاتيح الأنماط CSS (royal/navy/walnut/majesty)", () => {
    const cssPatterns: CardBackKey[] = ["royal", "navy", "walnut", "majesty"];
    for (const pattern of cssPatterns) {
      expect(getCardBackArtAsset(pattern)).toBeNull();
    }
  });

  it("getCardBackArtAsset يربط emerald/arabesque/sadu/palace بأصولها الثابتة الموجودة على القرص", () => {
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
    const cornerIdx = playingCardSrc.indexOf("style={styles.cornerIndex}");
    const trumpBadgeIdx = playingCardSrc.indexOf("style={styles.trumpBadge}");
    const disabledOverlayIdx = playingCardSrc.indexOf("style={styles.disabledOverlay}");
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

    expect(cardBackSrc).toMatch(/backArt\s*\?\s*\([\s\S]*?<View pointerEvents="none" style=\{StyleSheet\.absoluteFillObject\}>[\s\S]*?<Image[\s\S]*?source=\{backArt\}[\s\S]*?resizeMode="cover"[\s\S]*?style=\{StyleSheet\.absoluteFillObject\}[\s\S]*?<\/View>[\s\S]*?\)\s*:\s*\([\s\S]*?<BackPattern/);
    expect(cardBackSrc).toContain("backMedallionScrim");
    expect(cardBackSrc).toContain("backMedallionArtContrast");
  });
});
