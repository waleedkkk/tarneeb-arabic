import { useMemo, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import {
  BUILTIN_SELECTABLE_AVATARS,
  getPersonaAvatarSource,
  getRemoteCustomAvatars,
  type AvatarCategory,
} from "@/lib/tarneeb/personas";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";

type FilterId = "all" | AvatarCategory | "admin";

const BASE_FILTERS: readonly { id: FilterId; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "male", label: "ذكور" },
  { id: "female", label: "إناث" },
  { id: "symbolic", label: "رموز وفنّي" },
  { id: "funny", label: "كوميدي" },
];

export interface AvatarPickerGridProps {
  audience: "member" | "partner";
  selectedKey: string;
  customUri?: string;
  uploadAccessibilityLabel: string;
  onSelectKey: (key: string, inferredGender: "male" | "female" | null) => void;
  onPickLocalPhoto: () => void;
}

export function AvatarPickerGrid({
  audience,
  selectedKey,
  customUri,
  uploadAccessibilityLabel,
  onSelectKey,
  onPickLocalPhoto,
}: AvatarPickerGridProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { config } = useRemoteGameConfig();
  const [filter, setFilter] = useState<FilterId>("all");

  const remoteAvatars = useMemo(
    () => getRemoteCustomAvatars(audience),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audience, config.content.customAvatars],
  );

  const filters = useMemo(
    () =>
      remoteAvatars.length > 0
        ? [...BASE_FILTERS, { id: "admin" as const, label: `إضافات الإدارة (${remoteAvatars.length})` }]
        : BASE_FILTERS,
    [remoteAvatars.length],
  );

  const items = useMemo(() => {
    const builtinItems = BUILTIN_SELECTABLE_AVATARS.map((item) => ({
      key: item.key,
      label: item.label,
      category: item.category,
      isRemote: false,
      defaultGender: item.defaultGender,
      source: getPersonaAvatarSource(item.filename),
    }));
    const adminItems = remoteAvatars.map((item) => ({
      key: item.id,
      label: item.label,
      category: item.category,
      isRemote: true,
      defaultGender: item.category === "female" ? ("female" as const) : item.category === "male" ? ("male" as const) : null,
      source: { uri: item.imageUri },
    }));
    const all = [...adminItems, ...builtinItems];
    if (filter === "all") return all;
    if (filter === "admin") return adminItems;
    return all.filter((item) => item.category === filter);
  }, [filter, remoteAvatars]);

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterRow}
      >
        {filters.map((entry) => {
          const active = filter === entry.id;
          return (
            <TouchableOpacity
              key={entry.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              activeOpacity={0.82}
              onPress={() => setFilter(entry.id)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                },
                active && [
                  styles.filterChipActive,
                  {
                    backgroundColor: appTheme.colors.gold,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                    borderBottomWidth: isTactile ? 2.5 : 1,
                  },
                ],
              ]}
            >
              <Text style={[styles.filterChipText, { color: appTheme.colors.mintPale }, active && [styles.filterChipTextActive, { color: appTheme.colors.night }]]}>
                {entry.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.grid}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={uploadAccessibilityLabel}
          activeOpacity={0.82}
          onPress={onPickLocalPhoto}
          style={[
            styles.cell,
            {
              backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
              borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.12)",
            },
            customUri
              ? [styles.cellActive, { borderColor: appTheme.colors.gold, backgroundColor: appTheme.surfaces.accentSoft }]
              : [styles.uploadCell, { borderColor: appTheme.surfaces.accentBorder }],
          ]}
        >
          {customUri ? (
            <Image source={{ uri: customUri }} style={[styles.image, { backgroundColor: appTheme.colors.ink }]} />
          ) : (
            <Text style={[styles.uploadPlus, { backgroundColor: appTheme.surfaces.accentSoft, color: accentText }]}>＋</Text>
          )}
          <Text style={[styles.cellLabel, { color: appTheme.colors.mint }]} numberOfLines={1}>
            {customUri ? "صورتك" : "من الجهاز"}
          </Text>
        </TouchableOpacity>

        {items.map((item) => {
          const selected = !customUri && selectedKey === item.key;
          return (
            <TouchableOpacity
              key={item.key}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`صورة ${item.label}`}
              activeOpacity={0.82}
              onPress={() => onSelectKey(item.key, item.defaultGender)}
              style={[
                styles.cell,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.12)",
                },
                selected && [
                  styles.cellActive,
                  { borderColor: appTheme.colors.gold, backgroundColor: appTheme.surfaces.accentSoft },
                ],
              ]}
            >
              {item.source ? (
                <Image source={item.source} style={[styles.image, { backgroundColor: appTheme.colors.ink }]} />
              ) : (
                <View style={[styles.fallbackCircle, { backgroundColor: appTheme.colors.pine }]} />
              )}
              <Text style={[styles.cellLabel, { color: appTheme.colors.mint }, selected && [styles.cellLabelActive, { color: accentText }]]} numberOfLines={1}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  filterRow: {
    flexDirection: arabicRow(),
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(9,34,27,0.7)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.16)",
  },
  filterChipActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  filterChipText: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  filterChipTextActive: {
    color: APP_COLORS.night,
    fontWeight: "900",
  },
  grid: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "flex-start",
  },
  cell: {
    width: "22.8%",
    minWidth: 66,
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "rgba(255,248,231,0.12)",
    backgroundColor: "rgba(9,34,27,0.5)",
    gap: 4,
  },
  uploadCell: {
    borderStyle: "dashed",
    borderColor: "rgba(227,179,65,0.48)",
  },
  cellActive: {
    borderColor: APP_COLORS.gold,
    backgroundColor: "rgba(227,179,65,0.18)",
  },
  image: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: APP_COLORS.ink,
  },
  fallbackCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: APP_COLORS.pine,
  },
  uploadPlus: {
    width: 52,
    height: 52,
    lineHeight: 50,
    textAlign: "center",
    borderRadius: 26,
    backgroundColor: "rgba(227,179,65,0.12)",
    color: APP_COLORS.goldPale,
    fontSize: 24,
    fontWeight: "800",
  },
  cellLabel: {
    color: APP_COLORS.mint,
    fontSize: 10,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
    width: "100%",
  },
  cellLabelActive: {
    color: APP_COLORS.goldPale,
    fontWeight: "900",
  },
});

export { rtlTextAlign };
