import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useGame } from "@/lib/tarneeb/game-context";
import { buildCouncilLeaderboard } from "@/lib/tarneeb/leaderboard/council";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { resolveTitleLabelByKey } from "@/lib/tarneeb/player-titles";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { loadPlayerProfile } from "@/lib/tarneeb/storage";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { APP_COLORS, APP_FONTS, APP_SURFACES } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset, getRankMedalAsset } from "@/lib/tarneeb/ui-art";
import { useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { AvatarFrameRing } from "./avatar-frame-ring";
import { RoyalBadgeArt } from "./royal-icons";

export function LeaderboardCard({ onOpen }: { onOpen: () => void }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { state } = useProgression();
  const { settings } = useGame();
  const [profile, setProfile] = useState<{ name: string; avatarKey: string; titleKey?: string }>({
    name: "أنت",
    avatarKey: GUEST_DEFAULT_AVATAR_KEY,
  });

  useEffect(() => {
    let active = true;
    void loadPlayerProfile().then((loaded) => {
      if (!active || !loaded) return;
      setProfile({
        name: loaded.name?.trim() || "أنت",
        avatarKey: loaded.avatarKey || GUEST_DEFAULT_AVATAR_KEY,
        titleKey: loaded.titleKey,
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const council = useMemo(
    () =>
      buildCouncilLeaderboard({
        displayName: profile.name,
        avatarKey: profile.avatarKey,
        avatarFrame: settings.avatarFrame ?? state.avatarFrame ?? null,
        totalXp: state.totalXp,
        streak: state.streak,
        subtitle: resolveTitleLabelByKey(profile.titleKey) ?? undefined,
      }),
    [profile.avatarKey, profile.name, profile.titleKey, settings.avatarFrame, state.avatarFrame, state.totalXp, state.streak],
  );

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`لوحة المتصدرين: مركزك رقم ${council.selfEntry.rank} في المجلس، افتح اللوحة الكاملة`}
      onPress={onOpen}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: appTheme.surfaces.cardSurfaceElevated,
          borderRadius: appTheme.style.cardRadius,
          borderWidth: appTheme.style.cardBorderWidth,
          borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorderStrong,
          borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorderStrong,
          shadowColor: appTheme.surfaces.cardShadow,
          shadowOpacity: isTactile ? 0.08 : 0.36,
        },
        pressed && styles.pressed,
      ]}
    >
      {appTheme.style.showTopSheen ? (
        <View pointerEvents="none" style={[styles.topSheen, { backgroundColor: appTheme.surfaces.cardTopSheen }]} />
      ) : null}
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          <View style={styles.titleRow}>
            <RoyalBadgeArt source={getHubIconAsset("leaderboard")} fallback="🏅" size={18} />
            <Text style={[styles.title, { color: accentText }]}>لوحة المتصدرين</Text>
          </View>
          {council.nextRival ? (
            <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
              {`تبقّى ${council.xpToNextRival} XP لتجاوز ${council.nextRival.displayName}`}
            </Text>
          ) : (
            <View style={styles.subtitleRow}>
              <RoyalBadgeArt source={VICTORY_CREST_ASSET} fallback="🏆" size={15} />
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>أنت في صدارة المجلس!</Text>
            </View>
          )}
        </View>
        <View
          style={[
            styles.rankBadge,
            {
              backgroundColor: appTheme.surfaces.accentSoft,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            },
          ]}
        >
          <Text maxFontSizeMultiplier={1.25} style={[styles.rankBadgeValue, { color: accentText }]}>#{council.selfEntry.rank}</Text>
          <Text maxFontSizeMultiplier={1.25} style={[styles.rankBadgeLabel, { color: appTheme.colors.mint }]}>في المجلس</Text>
        </View>
      </View>

      <View style={styles.topThreeRow}>
        {council.entries.slice(0, 3).map((entry) => {
          const avatarSource = resolveAvatarSource({ avatarKey: entry.avatarKey });
          return (
            <View
              key={entry.id}
              style={[
                styles.podiumChip,
                {
                  backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.pillBorder,
                },
              ]}
            >
              <RoyalBadgeArt
                source={getRankMedalAsset(entry.rank)}
                fallback={entry.rank === 1 ? "🥇" : entry.rank === 2 ? "🥈" : "🥉"}
                size={20}
                fallbackStyle={styles.podiumRank}
              />
              <AvatarFrameRing frame={entry.avatarFrame} style={styles.podiumAvatarRing}>
                {avatarSource ? (
                  <Image source={avatarSource} style={styles.podiumAvatar} resizeMode="cover" />
                ) : (
                  <View style={[styles.podiumAvatarFallback, { backgroundColor: appTheme.colors.pine }]}>
                    <Text maxFontSizeMultiplier={1.25} style={[styles.podiumAvatarFallbackText, { color: accentText }]}>
                      {entry.displayName.slice(0, 1)}
                    </Text>
                  </View>
                )}
              </AvatarFrameRing>
              <Text maxFontSizeMultiplier={1.25} style={[styles.podiumName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                {entry.displayName}
              </Text>
              {entry.subtitle ? (
                <Text maxFontSizeMultiplier={1.25} style={[styles.podiumSubtitle, { color: appTheme.colors.mint }]} numberOfLines={1}>
                  {entry.subtitle}
                </Text>
              ) : null}
              <Text maxFontSizeMultiplier={1.25} style={[styles.podiumXp, { color: accentText }]}>{entry.totalXp} XP</Text>
            </View>
          );
        })}
      </View>

      <View style={styles.footerRow}>
        <Text style={[styles.footerLink, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold }]}>عرض ترتيب المجلس والمتصدرين عالميًا ←</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 4,
    borderRadius: 20,
    padding: 15,
    backgroundColor: APP_SURFACES.cardSurfaceElevated,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorderStrong,
    gap: 10,
    direction: "ltr",
    overflow: "hidden",
    shadowColor: APP_SURFACES.cardShadow,
    shadowOpacity: 0.36,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  topSheen: {
    position: "absolute",
    top: 0,
    left: 20,
    right: 20,
    height: 1.4,
    borderRadius: 1,
    backgroundColor: APP_SURFACES.cardTopSheen,
  },
  pressed: {
    opacity: 0.86,
    transform: [{ scale: 0.985 }],
  },
  topRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  titleBlock: {
    flex: 1,
    alignItems: "stretch",
  },
  titleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  subtitle: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  rankBadge: {
    minWidth: 68,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
  },
  rankBadgeValue: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  rankBadgeLabel: {
    color: APP_COLORS.mint,
    fontSize: 10.5,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  topThreeRow: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  podiumChip: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 6,
    backgroundColor: APP_SURFACES.cardSurfaceSubtle,
    borderWidth: 1,
    borderColor: APP_SURFACES.pillBorder,
    alignItems: "center",
  },
  podiumRank: {
    fontSize: 15,
  },
  podiumAvatarRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    marginTop: 4,
    marginBottom: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  podiumAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  podiumAvatarFallback: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  podiumAvatarFallbackText: {
    fontSize: 12,
    fontWeight: "900",
  },
  podiumName: {
    color: APP_COLORS.cream,
    fontSize: 11,
    fontWeight: "900",
    marginTop: 2,
    writingDirection: "rtl",
  },
  podiumSubtitle: {
    fontSize: 9,
    fontWeight: "700",
    marginTop: 1,
    writingDirection: "rtl",
    textAlign: "center",
  },
  podiumXp: {
    color: APP_COLORS.goldPale,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 1,
  },
  footerRow: {
    alignItems: "flex-end",
  },
  footerLink: {
    color: APP_COLORS.gold,
    fontSize: 12,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
});
