import type { ImageSourcePropType } from "react-native";
import type { CardBackKey } from "./themes";
import type { Rank } from "./types";

/**
 * يستدعي `require()` الثابت بأمان: في Metro/Expo/esbuild يعود معرّف الأصل،
 * وفي بيئة Node الخام (الاختبارات بلا محمّل صور) يعود null دون تعطل.
 */
function loadStaticAsset(loader: () => ImageSourcePropType): ImageSourcePropType | null {
  try {
    return loader();
  } catch {
    return null;
  }
}

export function getCourtEmblemAsset(rank: Rank): ImageSourcePropType | null {
  switch (rank) {
    case 14:
      return loadStaticAsset(() => require("../../assets/images/cards/court-ace.png"));
    case 13:
      return loadStaticAsset(() => require("../../assets/images/cards/court-king.png"));
    case 12:
      return loadStaticAsset(() => require("../../assets/images/cards/court-queen.png"));
    case 11:
      return loadStaticAsset(() => require("../../assets/images/cards/court-jack.png"));
    default:
      return null;
  }
}

export function getCardBackArtAsset(pattern: CardBackKey): ImageSourcePropType | null {
  switch (pattern) {
    case "emerald":
      return loadStaticAsset(() => require("../../assets/images/cards/back-emerald.jpg"));
    case "arabesque":
      return loadStaticAsset(() => require("../../assets/images/cards/back-arabesque.jpg"));
    case "sadu":
      return loadStaticAsset(() => require("../../assets/images/cards/back-sadu.jpg"));
    case "palace":
      return loadStaticAsset(() => require("../../assets/images/cards/back-palace.jpg"));
    default:
      return null;
  }
}

export const TABLE_FELT_GRAIN_ASSET: ImageSourcePropType = loadStaticAsset(() =>
  require("../../assets/images/table/felt-grain.png"),
) as ImageSourcePropType;

export const TABLE_WATERMARK_ASSET: ImageSourcePropType = loadStaticAsset(() =>
  require("../../assets/images/table/table-watermark.png"),
) as ImageSourcePropType;

export const VICTORY_CREST_ASSET: ImageSourcePropType = loadStaticAsset(() =>
  require("../../assets/images/badges/victory-crest.png"),
) as ImageSourcePropType;
