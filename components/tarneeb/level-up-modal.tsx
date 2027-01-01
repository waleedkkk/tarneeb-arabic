import { haptic } from "@/lib/haptics";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useGame } from "@/lib/tarneeb/game-context";
import { GUEST_DEFAULT_AVATAR_KEY } from "@/lib/tarneeb/personas";
import { getChallenge } from "@/lib/tarneeb/progression/challenges";
import { resolveRewardEquipAction } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { LEVEL_UP_WITH_MATCH_END_DELAY_MS, shouldDeferLevelUpSound } from "@/lib/tarneeb/sound-events";
import { loadPlayerProfile, savePlayerProfile } from "@/lib/tarneeb/storage";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { useEffect, useRef, useState } from "react";
import { CelebrationParticles } from "@/components/tarneeb/celebration-particles";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const CELEBRATION_TOAST_AUTO_DISMISS_MS = 4200;
export const LEVEL_UP_TOAST_AUTO_DISMISS_MS = 5200;

export function getCelebrationAutoDismissMs(celebration: {
  leveledUpTo: number | null;
  unlockedRewards: readonly unknown[];
}): number {
  return celebration.leveledUpTo !== null || celebration.unlockedRewards.length > 0
    ? LEVEL_UP_TOAST_AUTO_DISMISS_MS
    : CELEBRATION_TOAST_AUTO_DISMISS_MS;
}

/**
 * إشعار احتفال عائم غير حاجب (أعلى الشاشة): لا يقطع المزايدة ولا يغطي
 * الأزرار بخلفية معتمة؛ يختفي تلقائيًا بعد 4.2–5.2 ثوانٍ أو بالنقر.
 */
export function LevelUpModal() {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { celebration, dismissCelebration, setAvatarFrame } = useProgression();
  const { settings, state, playLevelUp, updateSettings } = useGame();
  const insets = useSafeAreaInsets();
  const hapticKeyRef = useRef<string | null>(null);
  const soundKeyRef = useRef<string | null>(null);
  const celebrationKeyRef = useRef<string | null>(null);
  const shownAtRef = useRef(0);
  const dismissCelebrationRef = useRef(dismissCelebration);
  dismissCelebrationRef.current = dismissCelebration;
  const [equippedIds, setEquippedIds] = useState<Record<string, boolean>>({});

  const celebrationKey = celebration
    ? `${celebration.leveledUpTo ?? "none"}:${celebration.completedChallengeIds.join(",")}`
    : null;
  celebrationKeyRef.current = celebrationKey;

  const autoDismissMs = celebration ? getCelebrationAutoDismissMs(celebration) : CELEBRATION_TOAST_AUTO_DISMISS_MS;

  useEffect(() => {
    setEquippedIds({});
  }, [celebrationKey]);

  const handleEquipReward = (reward: { id: string; kind: "title" | "avatarFrame" | "cardBack" | "themePack" }) => {
    const action = resolveRewardEquipAction(reward);
    if (!action) return;
    if (action.kind === "avatarFrame") {
      updateSettings({ avatarFrame: action.frameId });
      setAvatarFrame(action.frameId);
    } else if (action.kind === "cardBack") {
      updateSettings({ cardBackOverride: action.cardBack });
    } else if (action.kind === "themePack") {
      updateSettings({ themePack: action.themePack });
    } else if (action.kind === "title") {
      void loadPlayerProfile()
        .then((loaded) =>
          savePlayerProfile({
            name: loaded?.name?.trim() || "أنت",
            avatarKey: loaded?.avatarKey || GUEST_DEFAULT_AVATAR_KEY,
            avatarUri: loaded?.avatarUri,
            titleKey: action.titleKey,
            updatedAt: Date.now(),
          }),
        )
        .catch(() => undefined);
    }
    if (settings.hapticsEnabled) {
      haptic.success();
    }
    setEquippedIds((prev) => ({ ...prev, [reward.id]: true }));
  };

  useEffect(() => {
    if (!celebration || !celebrationKey) {
      hapticKeyRef.current = null;
      soundKeyRef.current = null;
      return;
    }
    const key = celebrationKey;
    if (hapticKeyRef.current !== key) {
      hapticKeyRef.current = key;
      if (settings.hapticsEnabled) {
        haptic.success();
      }
    }
    if (soundKeyRef.current === key) return;
    if (shouldDeferLevelUpSound(state.phase, state.scores, state.targetScore)) {
      const levelUpTimer = setTimeout(() => {
        soundKeyRef.current = key;
        playLevelUp();
      }, LEVEL_UP_WITH_MATCH_END_DELAY_MS);
      return () => {
        clearTimeout(levelUpTimer);
      };
    }
    soundKeyRef.current = key;
    playLevelUp();
  }, [celebration, celebrationKey, playLevelUp, settings.hapticsEnabled, state.phase, state.scores, state.targetScore]);

  useEffect(() => {
    if (!celebrationKey) {
      shownAtRef.current = 0;
      return;
    }
    shownAtRef.current = Date.now();
    const autoDismissTimer = setTimeout(() => {
      dismissCelebration();
    }, autoDismissMs);
    return () => {
      clearTimeout(autoDismissTimer);
    };
  }, [autoDismissMs, celebrationKey, dismissCelebration]);

  useEffect(() => {
    return () => {
      // إذا أنهى اللاعب المزايدة خلال أقل من مدة الإغلاق التلقائي بعد رؤية
      // الإشعار، يُطوى عند الفكّ فلا يعاد عرضه في الجولة التالية.
      // حد 400ms يتجنب الإغلاق أثناء إعادة تركيب React StrictMode السريعة.
      if (celebrationKeyRef.current !== null && shownAtRef.current > 0 && Date.now() - shownAtRef.current >= 400) {
        dismissCelebrationRef.current();
      }
    };
  }, []);

  if (!celebration) return null;

  const heading = celebration.leveledUpTo
    ? `ارتقيت إلى المستوى ${celebration.leveledUpTo}!`
    : "أنجزت تحدياً جديداً!";
  const hasDetails = celebration.unlockedRewards.length > 0 || celebration.completedChallengeIds.length > 0;

  return (
    <View pointerEvents="box-none" style={[styles.overlay, { paddingTop: Math.max(insets.top + 8, 16) }]}>
      <CelebrationParticles
        active={Boolean(celebration)}
        variant="levelUp"
        animationSpeed={settings.animationSpeed}
        triggerKey={celebrationKey ?? undefined}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="إغلاق إشعار التقدّم"
        onPress={dismissCelebration}
        style={({ pressed }) => [
          WEB_MODAL_SHEET_FRAME,
          styles.card,
          {
            backgroundColor: appTheme.chrome.hudStrongBg,
            borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
            borderBottomWidth: isTactile ? 4 : 1.5,
            shadowColor: appTheme.surfaces.cardShadow,
            shadowOpacity: isTactile ? 0.14 : 0.42,
          },
          pressed && styles.pressed,
        ]}
      >
        <View style={styles.headerRow}>
          {VICTORY_CREST_ASSET ? (
            <Image
              source={VICTORY_CREST_ASSET}
              resizeMode="contain"
              style={styles.crestIcon}
              accessible={false}
              importantForAccessibility="no"
              accessibilityElementsHidden
            />
          ) : null}
          <View style={styles.headerTextCol}>
            <Text style={[styles.title, { color: accentText }]}>{heading}</Text>
            <Text style={[styles.dismissHint, { color: appTheme.colors.mintPale }]}>اضغط للإغلاق • يختفي تلقائياً</Text>
          </View>
          <View
            style={[
              styles.closePill,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.1)",
                borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.accentBorder,
              },
            ]}
            accessible={false}
            importantForAccessibility="no"
          >
            <Text maxFontSizeMultiplier={1.25} style={[styles.closeText, { color: appTheme.colors.cream }]}>✕</Text>
          </View>
        </View>

        {hasDetails ? (
          <View style={styles.list}>
            {celebration.unlockedRewards.map((reward) => {
              const equipAction = resolveRewardEquipAction(reward);
              const isEquipped = Boolean(equippedIds[reward.id]);
              return (
                <View
                  key={reward.id}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
                      borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  <Text style={[styles.itemDot, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold }]}>✦</Text>
                  <Text style={[styles.itemText, { color: appTheme.colors.cream }]}>فتحت: {reward.label}</Text>
                  {equipAction ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={isEquipped ? `تم تجهيز ${reward.label}` : `جهّز ${reward.label} الآن`}
                      disabled={isEquipped}
                      onPress={(event) => {
                        event.stopPropagation?.();
                        handleEquipReward(reward);
                      }}
                      style={({ pressed }) => [
                        styles.equipButton,
                        {
                          backgroundColor: isEquipped
                            ? appTheme.surfaces.accentSoft
                            : appTheme.colors.gold,
                          borderColor: isEquipped
                            ? appTheme.colors.gold
                            : (isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold),
                        },
                        pressed && !isEquipped && styles.pressed,
                      ]}
                    >
                      <Text
                        maxFontSizeMultiplier={1.25}
                        style={[
                          styles.equipButtonText,
                          { color: isEquipped ? accentText : appTheme.colors.night },
                        ]}
                      >
                        {isEquipped ? "✓ مُجهَّز" : "جهّز الآن"}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}

            {celebration.completedChallengeIds.map((id) => {
              const title = getChallenge(id)?.title ?? id;
              return (
                <View
                  key={id}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
                      borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  <Text style={[styles.itemDot, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold }]}>✓</Text>
                  <Text style={[styles.itemText, { color: appTheme.colors.cream }]}>أكملت تحدي: {title}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: 14,
    zIndex: 900,
    elevation: 24,
    direction: "ltr",
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: "rgba(9,34,27,0.96)",
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    shadowColor: APP_COLORS.night,
    shadowOpacity: 0.42,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 18,
    direction: "ltr",
  },
  headerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  crestIcon: {
    width: 44,
    height: 44,
  },
  headerTextCol: {
    flex: 1,
    gap: 2,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  dismissHint: {
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    opacity: 0.85,
  },
  closePill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,248,231,0.1)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.35)",
  },
  closeText: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
  },
  list: {
    width: "100%",
    gap: 6,
    marginTop: 10,
  },
  itemRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.28)",
  },
  itemDot: {
    color: APP_COLORS.gold,
    fontSize: 13,
    fontWeight: "900",
  },
  itemText: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  equipButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  equipButtonText: {
    fontSize: 11,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  pressed: {
    opacity: 0.88,
  },
});
