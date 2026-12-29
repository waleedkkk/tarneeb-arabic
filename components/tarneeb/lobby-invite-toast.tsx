import { useReduceMotion } from "@/components/ui/section-card";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import {
  useOnlineLobby,
  type IncomingLobbyInvite,
} from "@/lib/tarneeb/online-lobby-context";
import { APP_FONTS, SPACING, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import type { GamePhase } from "@/lib/tarneeb/types";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export const LOBBY_INVITE_TTL_MS = 25_000;

export function isActiveMatchPhase(phase: GamePhase): boolean {
  return (
    phase === "bidding" ||
    phase === "trump" ||
    phase === "playing" ||
    phase === "trickResult" ||
    phase === "roundResult"
  );
}

export function shouldShowLobbyInviteToast(
  invite: IncomingLobbyInvite | null | undefined,
  phase: GamePhase,
  nowMs: number = Date.now(),
): boolean {
  if (!invite) return false;
  if (isActiveMatchPhase(phase)) return false;
  if (typeof invite.expiresAt === "number" && nowMs >= invite.expiresAt) return false;
  return true;
}

export interface LobbyInviteToastProps {
  phase: GamePhase;
  onAccepted?: (roomId: string) => void;
  inviteOverride?: IncomingLobbyInvite | null;
}

/**
 * شريط الدعوة الواردة أعلى الشاشة: يعرض اسم المرسل وعنوان الغرفة والهدف
 * وعدّاد 25 ثانية مع زرّي «قبول» و«رفض». يُخفى تمامًا أثناء اللعب النشط.
 */
export function LobbyInviteToast({
  phase,
  onAccepted,
  inviteOverride,
}: LobbyInviteToastProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const lobby = useOnlineLobby();

  const invite = inviteOverride !== undefined ? inviteOverride : lobby.incomingInvite;
  const [fallbackExpiresAt, setFallbackExpiresAt] = useState<number>(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);

  const translateY = useSharedValue(reduceMotion ? 0 : -28);
  const opacity = useSharedValue(reduceMotion ? 1 : 0);

  const inviteId = invite?.inviteId ?? null;
  const targetExpiresAt = invite
    ? typeof invite.expiresAt === "number"
      ? invite.expiresAt
      : fallbackExpiresAt
    : 0;

  useEffect(() => {
    if (!invite) return;
    const now = Date.now();
    setNowMs(now);
    setBusy(false);
    if (typeof invite.expiresAt !== "number") {
      setFallbackExpiresAt(now + LOBBY_INVITE_TTL_MS);
    }
    if (reduceMotion) {
      translateY.value = 0;
      opacity.value = 1;
    } else {
      translateY.value = -28;
      opacity.value = 0;
      translateY.value = withTiming(0, { duration: 240, easing: Easing.out(Easing.cubic) });
      opacity.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.quad) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inviteId]);

  const effectiveInvite =
    invite && typeof invite.expiresAt !== "number" && fallbackExpiresAt > 0
      ? { ...invite, expiresAt: fallbackExpiresAt }
      : invite;

  const visible = shouldShowLobbyInviteToast(effectiveInvite, phase, nowMs);

  useEffect(() => {
    if (!visible || !inviteId) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => clearInterval(interval);
  }, [inviteId, visible]);

  const handleRespond = useCallback(
    async (accept: boolean) => {
      if (!invite || busy) return;
      setBusy(true);
      try {
        const result = await lobby.respondToInvite(invite.inviteId, accept);
        if (accept && result?.ok) {
          onAccepted?.(invite.roomId);
        }
      } finally {
        setBusy(false);
      }
    },
    [busy, invite, lobby, onAccepted],
  );

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: translateY.value }],
  }));

  if (!visible || !effectiveInvite) {
    return null;
  }

  const remainingSec = Math.max(
    0,
    Math.min(25, Math.ceil((targetExpiresAt - nowMs) / 1_000)),
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.overlay,
        { top: Math.max(insets.top + 8, 12) },
        animatedStyle,
      ]}
    >
      <View
        accessibilityRole="alert"
        style={[
          styles.banner,
          {
            backgroundColor: isTactile
              ? appTheme.surfaces.cardSurface
              : appTheme.surfaces.cardSurfaceElevated,
            borderColor: appTheme.colors.gold,
            borderWidth: isTactile ? 2 : 1.5,
            borderBottomWidth: isTactile ? 4 : 1.5,
          },
        ]}
      >
        <View style={styles.topRow}>
          <View style={styles.copyWrap}>
            <Text style={[styles.title, { color: appTheme.colors.cream }]} numberOfLines={1}>
              دعوة من {effectiveInvite.fromName}
            </Text>
            <Text style={[styles.subtitle, { color: appTheme.colors.mint }]} numberOfLines={1}>
              {effectiveInvite.roomTitle} · إلى {effectiveInvite.targetScore}
            </Text>
          </View>
          <View
            style={[
              styles.timerBadge,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: appTheme.surfaces.accentBorder,
              },
            ]}
          >
            <Text style={[styles.timerText, { color: appTheme.colors.goldPale }]}>
              {remainingSec}ث
            </Text>
          </View>
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            activeOpacity={0.85}
            hitSlop={TOUCH_SLOP}
            accessibilityRole="button"
            accessibilityLabel="قبول الدعوة"
            disabled={busy}
            onPress={() => void handleRespond(true)}
            style={[
              styles.acceptBtn,
              {
                backgroundColor: appTheme.colors.gold,
                borderColor: appTheme.colors.goldPale,
                opacity: busy ? 0.65 : 1,
              },
            ]}
          >
            <Text style={[styles.acceptText, { color: appTheme.colors.night }]}>
              {busy ? "جارٍ الدخول…" : "قبول"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            activeOpacity={0.82}
            hitSlop={TOUCH_SLOP}
            accessibilityRole="button"
            accessibilityLabel="رفض الدعوة"
            disabled={busy}
            onPress={() => void handleRespond(false)}
            style={[
              styles.declineBtn,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: appTheme.surfaces.pillBorder,
                opacity: busy ? 0.65 : 1,
              },
            ]}
          >
            <Text style={[styles.declineText, { color: appTheme.colors.cream }]}>
              رفض
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: SPACING.md,
    right: SPACING.md,
    zIndex: 90,
    direction: "ltr",
  },
  banner: {
    borderRadius: 16,
    padding: SPACING.md,
    gap: SPACING.sm,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.28,
    shadowRadius: 12,
    elevation: 8,
  },
  topRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  copyWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  title: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 14,
    textAlign: rtlTextAlign(),
  },
  subtitle: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  timerBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    minWidth: 42,
    alignItems: "center",
  },
  timerText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 12,
  },
  actionsRow: {
    flexDirection: arabicRow(),
    gap: SPACING.sm,
  },
  acceptBtn: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  acceptText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 13,
  },
  declineBtn: {
    flex: 1,
    borderRadius: 11,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  declineText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
});
