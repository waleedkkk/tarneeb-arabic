import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import {
  useOnlineLobby,
  type PublicLobbyPlayer,
} from "@/lib/tarneeb/online-lobby-context";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Image,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { getApiBaseUrl } from "@/constants/oauth";
import { getSessionToken } from "@/lib/_core/auth";
import { createFriendsClient } from "@/lib/tarneeb/friends-client";
import type { FriendEntry } from "../../shared/friends-runtime";

const INVITE_PENDING_MS = 25_000;
const INVITE_DECLINE_COOLDOWN_MS = 30_000;

export interface LobbyAvailablePlayersProps {
  visible?: boolean;
  inline?: boolean;
  onClose: () => void;
  onInvite?: (player: PublicLobbyPlayer) => void;
  roomIdOverride?: string;
}

type InviteEntry = {
  state: "pending" | "declined" | "accepted";
  untilMs: number;
  message?: string;
};

/**
 * قائمة «لاعبون متاحون الآن» — تعرض جميع اللاعبين المتاحين في الردهة بنفس
 * الشكل دون أي تمييز، مع حالة الدعوة الفورية ومهلة الانتظار بعد الرفض.
 */
export function LobbyAvailablePlayers({
  visible = true,
  inline = false,
  onClose,
  onInvite,
  roomIdOverride,
}: LobbyAvailablePlayersProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const lobby = useOnlineLobby();

  const [inviteStates, setInviteStates] = useState<Record<string, InviteEntry>>({});
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const lastHandledErrorTsRef = useRef<number | null>(null);

  const activeRoomId = roomIdOverride ?? lobby.activeRoom?.roomId ?? null;
  const [onlineFriends, setOnlineFriends] = useState<FriendEntry[]>([]);
  const friendsClient = useMemo(
    () =>
      createFriendsClient({
        apiBaseUrl: getApiBaseUrl(),
        getToken: () => getSessionToken().catch(() => null),
        webCookieAuth: Platform.OS === "web",
      }),
    [],
  );

  useWebModalEscape(Boolean(visible && !inline), onClose);

  // Reset per-room invite status when room changes
  useEffect(() => {
    setInviteStates({});
    setFeedbackMessage(null);
  }, [activeRoomId]);

  useEffect(() => {
    if (!visible || !lobby.isAuthenticated || !activeRoomId) {
      setOnlineFriends([]);
      return;
    }
    let alive = true;
    void friendsClient
      .listFriends()
      .then((snap) => {
        if (!alive) return;
        const seatedNames = new Set(
          (lobby.activeRoom?.members ?? [])
            .filter((m) => m.seatState === "occupied")
            .map((m) => m.name.trim()),
        );
        setOnlineFriends(
          snap.friends.filter((f) => f.isOnline && !seatedNames.has(f.displayName.trim())),
        );
      })
      .catch(() => {
        if (alive) setOnlineFriends([]);
      });
    return () => {
      alive = false;
    };
  }, [activeRoomId, friendsClient, lobby.activeRoom?.members, lobby.isAuthenticated, visible]);

  // Sync incoming invite responses (accept / polite decline + 30s cooldown)
  useEffect(() => {
    const resp = lobby.lastInviteResponse;
    if (!resp) return;
    if (activeRoomId && resp.roomId !== activeRoomId) return;

    const current = Date.now();
    if (resp.accepted) {
      setInviteStates((prev) => ({
        ...prev,
        [resp.targetPlayerId]: {
          state: "accepted",
          untilMs: current + INVITE_PENDING_MS,
        },
      }));
      setFeedbackMessage(resp.name ? `انضم ${resp.name} إلى الغرفة!` : "تم قبول الدعوة!");
    } else {
      setInviteStates((prev) => ({
        ...prev,
        [resp.targetPlayerId]: {
          state: "declined",
          untilMs: current + INVITE_DECLINE_COOLDOWN_MS,
          message: resp.message,
        },
      }));
      if (resp.message) {
        setFeedbackMessage(resp.name ? `${resp.name}: ${resp.message}` : resp.message);
      }
    }
  }, [activeRoomId, lobby.lastInviteResponse]);

  // Roll back optimistic pending state immediately when the server rejects an invite
  useEffect(() => {
    const err = lobby.lastInviteError;
    if (!err || err.timestamp === lastHandledErrorTsRef.current) return;
    if (activeRoomId && err.roomId && err.roomId !== activeRoomId) return;
    lastHandledErrorTsRef.current = err.timestamp;

    const current = Date.now();
    setNowMs(current);
    setFeedbackMessage(err.message);

    if (err.code === "COOLDOWN" && err.targetPlayerId) {
      const waitMs =
        typeof err.retryAfterMs === "number" && err.retryAfterMs > 0
          ? err.retryAfterMs
          : INVITE_DECLINE_COOLDOWN_MS;
      const targetId = err.targetPlayerId;
      setInviteStates((prev) => ({
        ...prev,
        [targetId]: {
          state: "declined",
          untilMs: current + waitMs,
          message: err.message,
        },
      }));
      return;
    }

    if (
      err.code === "RATE_LIMITED" ||
      err.code === "NOT_HOST" ||
      err.code === "ROOM_NOT_FOUND" ||
      err.code === "ROOM_FULL" ||
      err.code === "INVALID_INVITE" ||
      err.code === "TARGET_UNAVAILABLE"
    ) {
      setInviteStates((prev) => {
        if (err.targetPlayerId) {
          if (prev[err.targetPlayerId]?.state !== "pending") return prev;
          const next = { ...prev };
          delete next[err.targetPlayerId];
          return next;
        }
        const next: Record<string, InviteEntry> = {};
        for (const [id, entry] of Object.entries(prev)) {
          if (entry.state !== "pending") next[id] = entry;
        }
        return next;
      });
    }
  }, [activeRoomId, lobby.lastInviteError]);

  // Tick every second only while at least one player is in pending/cooldown state
  const hasActiveTimers = Object.values(inviteStates).some((entry) => entry.untilMs > nowMs);
  useEffect(() => {
    if (!visible || !hasActiveTimers) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => clearInterval(interval);
  }, [hasActiveTimers, visible]);

  const handleInvite = useCallback(
    (player: PublicLobbyPlayer) => {
      if (!activeRoomId) return;
      const now = Date.now();
      setNowMs(now);
      setFeedbackMessage(null);
      setInviteStates((prev) => ({
        ...prev,
        [player.id]: {
          state: "pending",
          untilMs: now + INVITE_PENDING_MS,
        },
      }));
      if (onInvite) {
        onInvite(player);
      } else {
        lobby.sendInvite(player.id, activeRoomId);
      }
    },
    [activeRoomId, lobby, onInvite],
  );

  const cardSurfaceStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
    borderWidth: isTactile ? 1.5 : 1,
    borderBottomWidth: isTactile ? 3 : 1,
  };

  const content = (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
    >
      {inline ? (
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="العودة"
          onPress={onClose}
          style={[
            styles.backBtn,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: appTheme.surfaces.pillBorder,
            },
          ]}
        >
          <Text style={[styles.backBtnText, { color: appTheme.colors.cream }]}>
            {lobby.activeRoom ? "العودة للغرفة ›" : "العودة للمجالس ›"}
          </Text>
        </TouchableOpacity>
      ) : null}

      {feedbackMessage ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.feedbackPill,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: appTheme.surfaces.accentBorder,
            },
          ]}
        >
          <Text style={[styles.feedbackText, { color: appTheme.colors.cream }]}>
            {feedbackMessage}
          </Text>
          <TouchableOpacity
            activeOpacity={0.8}
            hitSlop={TOUCH_SLOP}
            accessibilityRole="button"
            accessibilityLabel="إخفاء الرسالة"
            onPress={() => setFeedbackMessage(null)}
          >
            <Text style={[styles.feedbackDismiss, { color: appTheme.colors.mint }]}>×</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {onlineFriends.length > 0 && activeRoomId ? (
        <View style={{ gap: 8, marginBottom: 12 }}>
          <Text
            style={{
              color: appTheme.colors.goldPale,
              fontSize: 12,
              fontFamily: APP_FONTS.bold,
              textAlign: rtlTextAlign(),
              writingDirection: "rtl",
            }}
          >
            أصدقاؤك المتصلون ({onlineFriends.length})
          </Text>
          {onlineFriends.map((friend) => {
            const targetId = `u_${friend.userId}`;
            const entry = inviteStates[targetId];
            const remainingSec = entry ? Math.max(0, Math.ceil((entry.untilMs - nowMs) / 1_000)) : 0;
            const isAccepted = entry?.state === "accepted";
            const isPending = entry?.state === "pending" && remainingSec > 0;
            const isCooldown = entry?.state === "declined" && remainingSec > 0;
            const disabled = isAccepted || isPending || isCooldown;
            const buttonLabel = isAccepted
              ? "انضم للغرفة"
              : isPending
                ? `تمت الدعوة (${remainingSec}ث)`
                : isCooldown
                  ? `انتظر ${remainingSec}ث`
                  : "دعوة";
            return (
              <View key={`friend-invite-${friend.userId}`} style={[styles.playerCard, cardSurfaceStyle]}>
                <Image
                  source={resolveAvatarSource({
                    avatarKey: friend.avatarKey || GUEST_DEFAULT_AVATAR_KEY,
                  })}
                  style={[
                    styles.playerAvatar,
                    {
                      backgroundColor: appTheme.colors.deepGreen,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                />
                <View style={styles.playerInfo}>
                  <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                    {friend.displayName}
                  </Text>
                  <Text style={[styles.playerMeta, { color: appTheme.colors.goldPale }]} numberOfLines={1}>
                    صديق متصل · مستوى {friend.level}
                    {friend.titleLabel ? ` · ${friend.titleLabel}` : ""}
                  </Text>
                </View>
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel={`دعوة الصديق ${friend.displayName}`}
                  disabled={disabled}
                  onPress={() =>
                    handleInvite({
                      id: targetId,
                      name: friend.displayName,
                      avatarKey: friend.avatarKey,
                      level: friend.level,
                      ...(friend.titleLabel ? { title: friend.titleLabel } : {}),
                      status: "available",
                    })
                  }
                  style={[
                    styles.inviteBtn,
                    {
                      backgroundColor: disabled ? appTheme.surfaces.pillSurface : appTheme.colors.gold,
                      borderColor: disabled ? appTheme.surfaces.divider : appTheme.colors.goldPale,
                      opacity: disabled ? 0.72 : 1,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.inviteBtnText,
                      { color: disabled ? appTheme.colors.mint : appTheme.colors.night },
                    ]}
                  >
                    {buttonLabel}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ) : null}

      {(() => {
        const selfGuestId = lobby.guestPlayer?.id ?? null;
        const visiblePlayers = selfGuestId
          ? lobby.availablePlayers.filter((player) => player.id !== selfGuestId)
          : lobby.availablePlayers;
        if (visiblePlayers.length === 0) {
          return (
            <View style={[styles.emptyCard, cardSurfaceStyle]}>
              <Text style={[styles.emptyTitle, { color: appTheme.colors.cream }]}>
                لا يوجد لاعبون متاحون الآن
              </Text>
              <Text style={[styles.emptyHint, { color: appTheme.colors.mint }]}>
                يمكنك مشاركة رابط الغرفة أو الرمز مباشرة مع أصدقائك.
              </Text>
            </View>
          );
        }
        return visiblePlayers.map((player) => {
          const entry = inviteStates[player.id];
          const remainingSec = entry ? Math.max(0, Math.ceil((entry.untilMs - nowMs) / 1_000)) : 0;
          const isAccepted = entry?.state === "accepted";
          const isPending = entry?.state === "pending" && remainingSec > 0;
          const isCooldown = entry?.state === "declined" && remainingSec > 0;
          const disabled = !activeRoomId || isAccepted || isPending || isCooldown;

          const buttonLabel = isAccepted
            ? "انضم للغرفة"
            : isPending
              ? `تمت الدعوة (${remainingSec}ث)`
              : isCooldown
                ? `انتظر ${remainingSec}ث`
                : "دعوة";

          return (
            <View key={player.id} style={[styles.playerCard, cardSurfaceStyle]}>
              <Image
                source={resolveAvatarSource({
                  avatarKey: player.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY,
                })}
                style={[
                  styles.playerAvatar,
                  {
                    backgroundColor: appTheme.colors.deepGreen,
                    borderColor: appTheme.surfaces.accentBorder,
                  },
                ]}
              />
              <View style={styles.playerInfo}>
                <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                  {player.name}
                </Text>
                <Text style={[styles.playerMeta, { color: appTheme.colors.mint }]} numberOfLines={1}>
                  {typeof player.level === "number" ? `مستوى ${player.level}` : "متاح للعب"}
                  {player.title ? ` · ${player.title}` : ""}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.82}
                accessibilityRole="button"
                accessibilityLabel={`دعوة ${player.name}`}
                disabled={disabled}
                onPress={() => handleInvite(player)}
                style={[
                  styles.inviteBtn,
                  {
                    backgroundColor: disabled
                      ? appTheme.surfaces.pillSurface
                      : appTheme.colors.gold,
                    borderColor: disabled
                      ? appTheme.surfaces.divider
                      : appTheme.colors.goldPale,
                    opacity: disabled ? 0.72 : 1,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.inviteBtnText,
                    { color: disabled ? appTheme.colors.mintPale : appTheme.colors.night },
                  ]}
                >
                  {buttonLabel}
                </Text>
              </TouchableOpacity>
            </View>
          );
        });
      })()}
    </ScrollView>
  );

  if (inline) {
    return <View style={styles.inlineRoot}>{content}</View>;
  }

  return (
    <Modal
      transparent
      visible={visible}
      animationType={WEB_SAFE_MODAL_ANIMATION}
      presentationStyle="overFullScreen"
      onRequestClose={onClose}
    >
      <View style={[styles.backdrop, { backgroundColor: appTheme.chrome.desktopBackdrop }]}>
        <SafeAreaView
          style={[
            styles.modalPage,
            { backgroundColor: appTheme.colors.ink },
            WEB_MODAL_SHEET_FRAME,
          ]}
          edges={["top", "left", "right", "bottom"]}
        >
          <View style={[styles.header, { borderBottomColor: appTheme.surfaces.divider }]}>
            <Text style={[styles.headerTitle, { color: appTheme.colors.cream }]}>
              لاعبون متاحون الآن
            </Text>
            <TouchableOpacity
              activeOpacity={0.82}
              hitSlop={TOUCH_SLOP}
              accessibilityRole="button"
              accessibilityLabel="إغلاق قائمة اللاعبين"
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: appTheme.surfaces.pillBorder,
                },
              ]}
            >
              <Text style={[styles.closeGlyph, { color: appTheme.colors.cream }]}>×</Text>
            </TouchableOpacity>
          </View>
          {content}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  inlineRoot: {
    flex: 1,
    direction: "ltr",
  },
  backdrop: {
    flex: 1,
  },
  modalPage: {
    flex: 1,
    direction: "ltr",
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    gap: 10,
  },
  headerTitle: {
    flex: 1,
    fontFamily: APP_FONTS.extraBold,
    fontSize: 18,
    textAlign: rtlTextAlign(),
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  closeGlyph: {
    fontFamily: APP_FONTS.bold,
    fontSize: 22,
    lineHeight: 24,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 10,
  },
  backBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  backBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
  feedbackPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  feedbackText: {
    flex: 1,
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  feedbackDismiss: {
    fontFamily: APP_FONTS.bold,
    fontSize: 18,
    paddingHorizontal: 4,
  },
  emptyCard: {
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
    gap: 6,
  },
  emptyTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    textAlign: "center",
  },
  emptyHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: "center",
  },
  playerCard: {
    flexDirection: arabicRow(),
    alignItems: "center",
    borderRadius: 14,
    padding: 10,
    gap: 10,
  },
  playerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  playerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  playerName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
    textAlign: rtlTextAlign(),
  },
  playerMeta: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  inviteBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  inviteBtnText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 12,
  },
});
