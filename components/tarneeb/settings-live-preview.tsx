import { StyleSheet, Text, View } from "react-native";
import { CardBack, PlayingCard } from "@/components/tarneeb/card";
import { TableFeltSurface } from "@/components/tarneeb/table-felt-surface";
import { arabicRow } from "@/lib/rtl-style";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { applyThemePackOverride, effectiveCardBack, getThemePack, resolveCardFace, type CardFaceStyle, type ThemePackId } from "@/lib/tarneeb/themes";
import type { Card, CardBackPattern, CardFaceColor, CardFanCurve, CardSymbolSize, TableTextSize } from "@/lib/tarneeb/types";

export interface SettingsLivePreviewProps {
  themePack: ThemePackId;
  cardBackOverride: CardBackPattern | null;
  cardFaceColor: CardFaceColor;
  cardFaceStyle?: CardFaceStyle;
  fourColorDeck?: boolean;
  cardPipSize: CardSymbolSize;
  cardEmblemSize: CardSymbolSize;
  cardFanCurve: CardFanCurve;
  tableTextSize: TableTextSize;
}

const PREVIEW_CARDS: readonly { card: Card; isTrump?: boolean }[] = [
  { card: { id: "preview-spades-14", suit: "spades", rank: 14 }, isTrump: true },
  { card: { id: "preview-hearts-13", suit: "hearts", rank: 13 } },
  { card: { id: "preview-diamonds-10", suit: "diamonds", rank: 10 } },
];

const FAN_SPREAD_DEG: Record<CardFanCurve, number> = {
  gentle: 4,
  balanced: 8,
  deep: 13,
};

const FAN_EDGE_DROP: Record<CardFanCurve, number> = {
  gentle: 1,
  balanced: 3,
  deep: 5,
};

export function SettingsLivePreview({
  themePack,
  cardBackOverride,
  cardFaceColor,
  cardFaceStyle = "auto",
  fourColorDeck = false,
  cardPipSize,
  cardEmblemSize,
  cardFanCurve,
  tableTextSize,
}: SettingsLivePreviewProps) {
  const remoteConfig = useRemoteGameConfig();
  const pack = applyThemePackOverride(
    getThemePack(themePack),
    remoteConfig.config.progression.cosmeticCustomization.themePackOverrides,
  );
  const cardBackPattern = effectiveCardBack(pack, cardBackOverride);
  const cardFace = resolveCardFace(pack, cardFaceColor, fourColorDeck);
  const spreadDeg = FAN_SPREAD_DEG[cardFanCurve];
  const edgeDrop = FAN_EDGE_DROP[cardFanCurve];
  const isLargeText = tableTextSize === "large";

  return (
    <View
      accessible
      accessibilityLabel={`معاينة حية لثيم ${pack.label}`}
      style={[styles.feltFrame, { backgroundColor: pack.table, borderColor: pack.border }]}
    >
      <TableFeltSurface pack={pack} borderRadius={22} showWatermark={false} />
      <View pointerEvents="none" style={[styles.feltInnerRim, { borderColor: pack.border }]} />

      <View style={styles.metaColumn}>
        <View style={[styles.playerPill, isLargeText && styles.playerPillLarge, { borderColor: pack.accent }]}>
          <View style={[styles.playerDot, { backgroundColor: pack.accent }]} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={[styles.playerPillText, isLargeText && styles.playerPillTextLarge]}>
            أنت · 4 لطوش
          </Text>
        </View>
        <View style={styles.liveMetaRow}>
          <View style={styles.liveDot} />
          <Text numberOfLines={1} maxFontSizeMultiplier={1.25} style={styles.packLabel}>{pack.label}</Text>
        </View>
      </View>

      <View style={styles.cardsFanRow}>
        {PREVIEW_CARDS.map((item, index) => {
          const offset = index - 1;
          const angle = offset * spreadDeg;
          const translateY = index === 1 ? -2 : edgeDrop;
          return (
            <View
              key={item.card.id}
              style={[
                styles.fanCardSlot,
                index > 0 && styles.fanCardOverlap,
                {
                  zIndex: index + 1,
                  transform: [{ translateY }, { rotate: `${angle}deg` }, { scale: 0.9 }],
                },
              ]}
            >
              <PlayingCard
                card={item.card}
                compact
                dealFlip={false}
                isTrump={item.isTrump}
                cardFace={cardFace}
                cardFaceStyle={cardFaceStyle}
                cardBackPattern={cardBackPattern}
                pipSize={cardPipSize}
                emblemSize={cardEmblemSize}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.backSlot}>
        <CardBack pattern={cardBackPattern} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  feltFrame: {
    height: 104,
    borderRadius: 24,
    borderWidth: 2,
    paddingHorizontal: 10,
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    overflow: "hidden",
  },
  feltInnerRim: {
    position: "absolute",
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 20,
    borderWidth: 1,
    opacity: 0.28,
  },
  metaColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 6,
  },
  playerPill: {
    maxWidth: "100%",
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    backgroundColor: "rgba(0,0,0,0.42)",
  },
  playerPillLarge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  playerDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  playerPillText: {
    flexShrink: 1,
    color: APP_COLORS.cream,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: "right",
    writingDirection: "rtl",
  },
  playerPillTextLarge: {
    fontSize: 14,
    lineHeight: 19,
  },
  liveMetaRow: {
    maxWidth: "100%",
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.28)",
  },
  liveDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: APP_COLORS.gold,
  },
  packLabel: {
    flexShrink: 1,
    color: APP_COLORS.goldPale,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
  },
  cardsFanRow: {
    direction: "ltr",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  fanCardSlot: {
    alignItems: "center",
    justifyContent: "center",
  },
  fanCardOverlap: {
    marginLeft: -20,
  },
  backSlot: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 2,
  },
});
