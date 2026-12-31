import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { arabicRow } from "@/lib/rtl-style";
import {
  AVATAR_FRAME_IDS,
  AVATAR_FRAMES,
  cosmeticUnlockLevel,
  isAvatarFrameUnlocked,
  type AvatarFrameId,
} from "@/lib/tarneeb/progression/cosmetics";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import type { RewardUnlockOverrides } from "@/shared/game-admin-config";

function lockCopy(level: number) {
  return !Number.isFinite(level) ? "موقوف من الإدارة" : `يُفتح بالمستوى ${level}`;
}

export function AvatarFramePicker({
  selected,
  level,
  rewardOverrides,
  grantedRewardIds,
  onSelect,
}: {
  selected: AvatarFrameId | null;
  level: number;
  rewardOverrides?: RewardUnlockOverrides;
  grantedRewardIds?: readonly string[];
  onSelect: (id: AvatarFrameId | null) => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  return (
    <View style={[styles.container, { borderTopColor: appTheme.surfaces.divider }]}>
      <Text style={[styles.title, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}>إطار الصورة</Text>
      <View style={styles.grid}>
        <FrameOption
          label="بلا إطار"
          active={selected === null}
          lockedLevel={null}
          onPress={() => onSelect(null)}
        >
          <View style={[styles.framePreview, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.pillBorder }]} />
        </FrameOption>
        {AVATAR_FRAME_IDS.map((id) => {
          const def = AVATAR_FRAMES[id];
          const unlockLevel = cosmeticUnlockLevel("avatarFrame", id, rewardOverrides);
          const unlocked = isAvatarFrameUnlocked(id, level, rewardOverrides, grantedRewardIds);
          return (
            <FrameOption
              key={id}
              label={def.label}
              active={selected === id}
              lockedLevel={!unlocked ? unlockLevel : null}
              onPress={() => onSelect(id)}
            >
              <View
                style={[
                  styles.framePreview,
                  { borderColor: def.color, backgroundColor: def.glow, borderWidth: 3 },
                ]}
              />
            </FrameOption>
          );
        })}
      </View>
      <Text style={[styles.hint, { color: appTheme.colors.mint }]}>
        يظهر الإطار حول صورتك على الطاولة وفي لوحة المتصدرين وصفحة الحساب.
      </Text>
    </View>
  );
}

function FrameOption({
  label,
  active,
  lockedLevel,
  onPress,
  children,
}: {
  label: string;
  active: boolean;
  lockedLevel: number | null;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const locked = lockedLevel !== null;
  return (
    <TouchableOpacity
      accessibilityRole="radio"
      accessibilityState={{ selected: active, disabled: locked }}
      accessibilityLabel={locked ? `${label}، ${lockCopy(lockedLevel)}` : label}
      activeOpacity={0.82}
      disabled={locked}
      onPress={onPress}
      style={[
        styles.option,
        {
          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(0,0,0,0.22)",
          borderColor: isTactile ? appTheme.surfaces.divider : "transparent",
        },
        active && [
          styles.optionActive,
          {
            borderColor: appTheme.colors.gold,
            backgroundColor: appTheme.surfaces.accentSoft,
            borderBottomWidth: isTactile ? 3 : 2,
          },
        ],
        locked && styles.optionLocked,
      ]}
    >
      {children}
      <Text
        style={[
          styles.optionLabel,
          { color: appTheme.colors.mintPale },
          active && [styles.optionLabelActive, { color: appTheme.colors.cream }],
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {locked ? <Text style={[styles.lockText, { color: appTheme.colors.mint }]}>{lockCopy(lockedLevel)}</Text> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: 8,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,248,231,0.12)",
    gap: 8,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    textAlign: "right",
    writingDirection: "rtl",
  },
  grid: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "flex-start",
  },
  option: {
    width: "30.5%",
    minHeight: 86,
    borderRadius: 12,
    padding: 8,
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: "rgba(0,0,0,0.22)",
    alignItems: "center",
    gap: 6,
  },
  optionActive: {
    borderColor: APP_COLORS.gold,
  },
  optionLocked: {
    opacity: 0.55,
  },
  optionLabel: {
    color: APP_COLORS.mintPale,
    fontSize: 11.5,
    fontWeight: "800",
    writingDirection: "rtl",
    textAlign: "center",
  },
  optionLabelActive: {
    color: APP_COLORS.cream,
  },
  lockText: {
    color: APP_COLORS.mint,
    fontSize: 10,
    fontWeight: "700",
    writingDirection: "rtl",
    textAlign: "center",
  },
  framePreview: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.3)",
    backgroundColor: APP_COLORS.deepGreen,
  },
  hint: {
    color: APP_COLORS.mint,
    fontSize: 11,
    lineHeight: 16,
    textAlign: "right",
    writingDirection: "rtl",
  },
});
