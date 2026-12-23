import { haptic } from "@/lib/haptics";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useGame } from "@/lib/tarneeb/game-context";
import { getChallenge } from "@/lib/tarneeb/progression/challenges";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { LEVEL_UP_WITH_MATCH_END_DELAY_MS, shouldDeferLevelUpSound } from "@/lib/tarneeb/sound-events";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { useEffect, useRef } from "react";
import { CelebrationParticles } from "@/components/tarneeb/celebration-particles";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";

export function LevelUpModal() {
  const { celebration, dismissCelebration } = useProgression();
  const { settings, state, playLevelUp } = useGame();
  const hapticKeyRef = useRef<string | null>(null);
  const soundKeyRef = useRef<string | null>(null);

  const celebrationKey = celebration
    ? `${celebration.leveledUpTo ?? "none"}:${celebration.completedChallengeIds.join(",")}`
    : null;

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

  if (!celebration) return null;

  const heading = celebration.leveledUpTo
    ? `ارتقيت إلى المستوى ${celebration.leveledUpTo}!`
    : "أنجزت تحدياً جديداً!";

  return (
    <Modal transparent visible animationType="fade" onRequestClose={dismissCelebration}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق إشعار التقدّم"
          style={styles.backdrop}
          onPress={dismissCelebration}
        />
        <CelebrationParticles
          active={Boolean(celebration)}
          variant="levelUp"
          animationSpeed={settings.animationSpeed}
          triggerKey={celebrationKey ?? undefined}
        />
        <View style={[WEB_MODAL_SHEET_FRAME, styles.card]}>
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
          <Text style={styles.title}>{heading}</Text>

          <View style={styles.list}>
            {celebration.unlockedRewards.map((reward) => (
              <View key={reward.id} style={styles.itemRow}>
                <Text style={styles.itemDot}>✦</Text>
                <Text style={styles.itemText}>فتحت: {reward.label}</Text>
              </View>
            ))}

            {celebration.completedChallengeIds.map((id) => {
              const title = getChallenge(id)?.title ?? id;
              return (
                <View key={id} style={styles.itemRow}>
                  <Text style={styles.itemDot}>✓</Text>
                  <Text style={styles.itemText}>أكملت تحدي: {title}</Text>
                </View>
              );
            })}
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="متابعة وإغلاق إشعار التقدّم"
            onPress={dismissCelebration}
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>متابعة</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    direction: "ltr",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9,34,27,0.8)",
  },
  card: {
    width: "100%",
    maxWidth: 360,
    borderRadius: 24,
    padding: 22,
    backgroundColor: APP_COLORS.ink,
    borderWidth: 1.5,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
    direction: "ltr",
  },
  crestIcon: {
    width: 78,
    height: 78,
    marginBottom: 8,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 22,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
    writingDirection: "rtl",
    marginBottom: 14,
  },
  list: {
    width: "100%",
    gap: 8,
    marginBottom: 18,
  },
  itemRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.28)",
  },
  itemDot: {
    color: APP_COLORS.gold,
    fontSize: 14,
    fontWeight: "900",
  },
  itemText: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  button: {
    alignSelf: "stretch",
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    color: APP_COLORS.night,
    fontSize: 15,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  pressed: {
    opacity: 0.85,
  },
});
