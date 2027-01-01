import { memo, useId, type ReactElement } from "react";
import { Image, StyleSheet, View } from "react-native";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { TABLE_FELT_GRAIN_ASSET, TABLE_WATERMARK_ASSET } from "@/lib/tarneeb/card-art";
import type { ThemePack } from "@/lib/tarneeb/themes";

const TableFeltLayers = memo(function TableFeltLayers({
  tableColor,
  isLightTable,
  borderRadius,
  showWatermark,
  gradientId,
}: {
  tableColor: string;
  isLightTable: boolean;
  borderRadius: number;
  showWatermark: boolean;
  gradientId: string;
}): ReactElement {
  const effectiveRadius = isLightTable ? Math.min(borderRadius, 46) : borderRadius;
  const centerSpotlightOpacity = isLightTable ? 0.24 : 0.16;
  const outerVignetteOpacity = isLightTable ? 0.16 : 0.34;

  return (
    <View
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[
        StyleSheet.absoluteFillObject,
        styles.clip,
        { borderRadius: effectiveRadius, backgroundColor: tableColor },
      ]}
    >
      {TABLE_FELT_GRAIN_ASSET ? (
        <Image
          source={TABLE_FELT_GRAIN_ASSET}
          resizeMode="repeat"
          style={[StyleSheet.absoluteFillObject, styles.feltGrain]}
        />
      ) : null}

      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFillObject}
      >
        <Defs>
          <RadialGradient id={gradientId} cx="50%" cy="44%" r="58%" fx="50%" fy="44%">
            {/* Light packs: sunlit center 0.24 -> softer vignette 0.16; dark packs preserved (0.16 -> 0.34) */}
            <Stop offset="0%" stopColor="rgb(255,244,206)" stopOpacity={centerSpotlightOpacity} />
            <Stop offset="50%" stopColor="rgb(255,244,206)" stopOpacity={0} />
            <Stop offset="100%" stopColor="rgb(0,0,0)" stopOpacity={outerVignetteOpacity} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradientId})`} />
      </Svg>

      {showWatermark && !isLightTable && TABLE_WATERMARK_ASSET ? (
        <View pointerEvents="none" style={styles.watermarkLayer}>
          <Image
            source={TABLE_WATERMARK_ASSET}
            resizeMode="contain"
            style={styles.watermarkImage}
          />
        </View>
      ) : null}
    </View>
  );
});

export function TableFeltSurface({
  pack,
  borderRadius,
  showWatermark = false,
}: {
  pack: ThemePack;
  borderRadius: number;
  showWatermark?: boolean;
}): ReactElement {
  const rawId = useId();
  const gradientId = `felt-spotlight-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const isLightTable = pack.screenScheme === "light";

  return (
    <TableFeltLayers
      tableColor={pack.table}
      isLightTable={isLightTable}
      borderRadius={borderRadius}
      showWatermark={showWatermark}
      gradientId={gradientId}
    />
  );
}

const styles = StyleSheet.create({
  clip: {
    overflow: "hidden",
  },
  feltGrain: {
    width: "100%",
    height: "100%",
    opacity: 0.16,
  },
  watermarkLayer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
  },
  watermarkImage: {
    width: "66%",
    maxWidth: 210,
    aspectRatio: 1,
    opacity: 0.14,
  },
});
