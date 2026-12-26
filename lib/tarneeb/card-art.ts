import type { ImageSourcePropType } from "react-native";
import type { AvatarFrameId } from "./progression/cosmetics";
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

export function getIshraqaCourtArtAsset(rank: Rank): ImageSourcePropType | null {
  switch (rank) {
    case 13:
      return loadStaticAsset(() => require("../../assets/images/cards/court-ishraqa-king.jpg"));
    case 12:
      return loadStaticAsset(() => require("../../assets/images/cards/court-ishraqa-queen.jpg"));
    case 11:
      return loadStaticAsset(() => require("../../assets/images/cards/court-ishraqa-jack.jpg"));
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
    case "walnut":
      return loadStaticAsset(() => require("../../assets/images/cards/back-walnut.jpg"));
    case "navy":
      return loadStaticAsset(() => require("../../assets/images/cards/back-navy.jpg"));
    case "majesty":
      return loadStaticAsset(() => require("../../assets/images/cards/back-majesty.jpg"));
    case "royal":
      return loadStaticAsset(() => require("../../assets/images/cards/back-royal.jpg"));
    case "ishraqa":
      return loadStaticAsset(() => require("../../assets/images/cards/back-ishraqa.jpg"));
    default:
      return null;
  }
}

export function getAvatarFrameAsset(frame: AvatarFrameId): ImageSourcePropType | null {
  switch (frame) {
    case "bronze":
      return loadStaticAsset(() => require("../../assets/images/frames/frame-bronze.png"));
    case "silver":
      return loadStaticAsset(() => require("../../assets/images/frames/frame-silver.png"));
    case "gold":
      return loadStaticAsset(() => require("../../assets/images/frames/frame-gold.png"));
    case "diamond":
      return loadStaticAsset(() => require("../../assets/images/frames/frame-diamond.png"));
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
