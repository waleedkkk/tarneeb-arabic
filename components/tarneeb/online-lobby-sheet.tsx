import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import {
  useOnlineLobby,
  type PublicLobbyPlayer,
  type PublicLobbyRoomSummary,
  type PublicLobbySeat,
} from "@/lib/tarneeb/online-lobby-context";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { loadPlayerProfile, type PlayerProfileData } from "@/lib/tarneeb/storage";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { OnlineRoomStaging } from "./online-room-staging";

export interface OnlineLobbySheetProps {
  visible: boolean;
  onClose: () => void;
  onOpenLocalRoom: () => void;
  initialJoinCode?: string | null;
  initialJoinKey?: string | null;
}

type SheetView = "list" | "create" | "join" | "players";
type LobbyFilter = "all" | "open" | "in_game";
type TargetScoreOption = 31 | 41 | 61;

const FILTER_OPTIONS: readonly { id: LobbyFilter; label: string }[] = [
  { id: "all", label: "الكل" },
  { id: "open", label: "مفتوحة" },
  { id: "in_game", label: "قيد اللعب" },
];

const TARGET_SCORE_OPTIONS: readonly TargetScoreOption[] = [31, 41, 61];

export function filterLobbyRooms(
  rooms: readonly PublicLobbyRoomSummary[],
  filter: LobbyFilter,
): PublicLobbyRoomSummary[] {
  if (filter === "open") {
    return rooms.filter((room) => room.status === "open" && room.joinable);
  }
  if (filter === "in_game") {
    return rooms.filter((room) => room.status === "in_game" || !room.joinable);
  }
  return [...rooms];
}

export function OnlineLobbySheet({
  visible,
  onClose,
  onOpenLocalRoom,
  initialJoinCode = null,
  initialJoinKey = null,
}: OnlineLobbySheetProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  const lobby = useOnlineLobby();

  const [view, setView] = useState<SheetView>("list");
  const [filter, setFilter] = useState<LobbyFilter>("all");
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [playerName, setPlayerName] = useState("");
  const userEditedNameRef = useRef(false);

  // Create form state
  const [roomTitle, setRoomTitle] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [targetScore, setTargetScore] = useState<TargetScoreOption>(31);

  // Join form state
  const [joinCode, setJoinCode] = useState("");
  const [joinKey, setJoinKey] = useState("");
  const [requiresKeyPrompt, setRequiresKeyPrompt] = useState(false);

  // Action busy / inline prompts
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [pendingJoinRoom, setPendingJoinRoom] = useState<PublicLobbyRoomSummary | null>(null);
  const [invitedIds, setInvitedIds] = useState<Record<string, boolean>>({});
  const [refreshing, setRefreshing] = useState(false);

  const prefilledJoinKeyRef = useRef<string | null>(null);
  const autoJoinAttemptedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    setInvitedIds({});
  }, [lobby.activeRoom?.roomId]);

  const handleClose = useCallback(() => {
    setLocalError(null);
    setPendingJoinRoom(null);
    setRequiresKeyPrompt(false);
    setView("list");
    onClose();
  }, [onClose]);

  useWebModalEscape(visible, handleClose);

  // Load saved profile and open lobby connection whenever sheet becomes visible
  useEffect(() => {
    if (!visible) {
      prefilledJoinKeyRef.current = null;
      autoJoinAttemptedKeyRef.current = null;
      setProfileLoaded(false);
      return;
    }
    let active = true;
    void loadPlayerProfile()
      .then((loaded) => {
        if (!active) return;
        setProfile(loaded);
        if (!userEditedNameRef.current) {
          const fallback = loaded?.name?.trim() || lobby.guestPlayer?.name?.trim() || "";
          if (fallback) setPlayerName(fallback);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setProfileLoaded(true);
      });

    if (
      lobby.lobbyStatus === "idle" ||
      lobby.lobbyStatus === "closed" ||
      lobby.lobbyStatus === "error"
    ) {
      lobby.connectLobby(lobby.guestPlayer?.name || playerName.trim() || undefined);
    }
    void lobby.refreshSnapshot();

    return () => {
      active = false;
    };
    // Intentionally scoped to visibility transitions so typing doesn't reconnect sockets
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const effectiveAvatarKey = profile?.avatarKey || lobby.guestPlayer?.avatarKey || GUEST_DEFAULT_AVATAR_KEY;

  const ensureReadyIdentity = useCallback(
    async (rawName: string): Promise<string | null> => {
      const cleanName = rawName.trim().slice(0, 30);
      if (!cleanName) {
        setLocalError("يرجى إدخال اسمك أولًا.");
        return null;
      }
      if (!lobby.isAuthenticated && !lobby.guestToken) {
        const guest = await lobby.ensureGuestSession(cleanName, effectiveAvatarKey);
        if (!guest) {
          return null;
        }
      }
      return cleanName;
    },
    [effectiveAvatarKey, lobby],
  );

  const handleJoinByCode = useCallback(
    async (rawCode?: string, rawKey?: string, rawName?: string) => {
      const codeToUse = (rawCode ?? joinCode).trim().toUpperCase();
      const keyToUse = (rawKey ?? joinKey).trim();
      const nameToUse = (rawName ?? playerName).trim() || lobby.guestPlayer?.name?.trim() || profile?.name?.trim() || "";

      if (!codeToUse) {
        setLocalError("يرجى إدخال رمز الغرفة.");
        return;
      }
      if (!nameToUse) {
        setView("join");
        setLocalError("يرجى إدخال اسمك للمتابعة.");
        return;
      }

      setBusy(true);
      setLocalError(null);
      try {
        const readyName = await ensureReadyIdentity(nameToUse);
        if (!readyName) return;
        const result = await lobby.joinByCode(codeToUse, {
          key: keyToUse || undefined,
          name: readyName,
        });
        if (!result.ok) {
          if (result.requiresKey) {
            setRequiresKeyPrompt(true);
            setView("join");
            setLocalError(result.error || "هذه الغرفة خاصة وتحتاج مفتاح دخول.");
          } else {
            setLocalError(result.error || "تعذر الانضمام إلى الغرفة.");
          }
          return;
        }
        setRequiresKeyPrompt(false);
        setView("list");
      } finally {
        setBusy(false);
      }
    },
    [ensureReadyIdentity, joinCode, joinKey, lobby, playerName, profile?.name],
  );

  // Handle deep-link auto-join via initialJoinCode / initialJoinKey
  useEffect(() => {
    if (!visible || !initialJoinCode) return;
    const normalizedCode = initialJoinCode.trim().toUpperCase();
    if (!normalizedCode) return;
    const normalizedKey = initialJoinKey?.trim() ?? "";
    const attemptKey = `${normalizedCode}:${normalizedKey}`;

    if (prefilledJoinKeyRef.current !== attemptKey) {
      prefilledJoinKeyRef.current = attemptKey;
      setJoinCode(normalizedCode);
      setJoinKey(normalizedKey);
      setRequiresKeyPrompt(Boolean(normalizedKey));
      setView("join");
    }

    if (autoJoinAttemptedKeyRef.current === attemptKey) return;
    const knownName = playerName.trim() || lobby.guestPlayer?.name?.trim() || profile?.name?.trim() || "";
    if (!knownName) return;
    // Avoid racing before saved profile loads if user only has a guest name pending
    if (!profileLoaded && !lobby.guestPlayer?.name && !playerName.trim()) return;

    autoJoinAttemptedKeyRef.current = attemptKey;
    void handleJoinByCode(normalizedCode, normalizedKey, knownName);
  }, [
    handleJoinByCode,
    initialJoinCode,
    initialJoinKey,
    lobby.guestPlayer?.name,
    playerName,
    profile?.name,
    profileLoaded,
    visible,
  ]);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await lobby.refreshSnapshot();
    } finally {
      setRefreshing(false);
    }
  }, [lobby, refreshing]);

  const handleCreateRoom = useCallback(async () => {
    setBusy(true);
    setLocalError(null);
    try {
      const readyName = await ensureReadyIdentity(playerName);
      if (!readyName) return;
      const result = await lobby.createRoom({
        title: roomTitle.trim() || undefined,
        visibility,
        targetScore,
        name: readyName,
        avatarKey: effectiveAvatarKey,
      });
      if (!result.ok) {
        setLocalError(result.error || "تعذر إنشاء الغرفة.");
        return;
      }
      setRoomTitle("");
      setView("list");
    } finally {
      setBusy(false);
    }
  }, [effectiveAvatarKey, ensureReadyIdentity, lobby, playerName, roomTitle, targetScore, visibility]);

  const executeJoinRoom = useCallback(
    async (room: PublicLobbyRoomSummary, rawName: string) => {
      setBusy(true);
      setLocalError(null);
      try {
        const readyName = await ensureReadyIdentity(rawName);
        if (!readyName) return;
        const result = await lobby.joinRoom(room.roomId, { name: readyName });
        if (!result.ok) {
          setLocalError(result.error || "تعذر الانضمام إلى الغرفة.");
          return;
        }
        setPendingJoinRoom(null);
        setView("list");
      } finally {
        setBusy(false);
      }
    },
    [ensureReadyIdentity, lobby],
  );

  const handleJoinOpenRoom = useCallback(
    (room: PublicLobbyRoomSummary) => {
      const knownName = playerName.trim() || lobby.guestPlayer?.name?.trim() || profile?.name?.trim() || "";
      if (!knownName) {
        setPendingJoinRoom(room);
        setLocalError(null);
        return;
      }
      void executeJoinRoom(room, knownName);
    },
    [executeJoinRoom, lobby.guestPlayer?.name, playerName, profile?.name],
  );

  const handleLeaveRoom = useCallback(() => {
    lobby.leaveRoom();
    setView("list");
    setLocalError(null);
  }, [lobby]);

  const handleInvitePlayer = useCallback(
    (player: PublicLobbyPlayer) => {
      lobby.sendInvite(player.id);
      setInvitedIds((prev) => ({ ...prev, [player.id]: true }));
    },
    [lobby],
  );

  const filteredRooms = useMemo(
    () => filterLobbyRooms(lobby.rooms, filter),
    [filter, lobby.rooms],
  );

  const filterCounts = useMemo(() => {
    const openCount = lobby.rooms.filter((r) => r.status === "open" && r.joinable).length;
    const inGameCount = lobby.rooms.filter((r) => r.status === "in_game" || !r.joinable).length;
    return {
      all: lobby.rooms.length,
      open: openCount,
      in_game: inGameCount,
    };
  }, [lobby.rooms]);

  const inputThemeStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.pillSurface,
    color: appTheme.colors.cream,
    borderWidth: isTactile ? 1.5 : 1,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
  };

  const cardSurfaceStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
    borderWidth: isTactile ? 1.5 : 1,
    borderBottomWidth: isTactile ? 3 : 1,
  };

  const combinedError = localError || lobby.error;
  const showingStaging = Boolean(lobby.activeRoom) && view !== "players";

  const connectionLabel =
    lobby.lobbyStatus === "open"
      ? `${lobby.onlineCount} متصل الآن · مجالس مباشرة`
      : lobby.lobbyStatus === "connecting" || lobby.lobbyStatus === "reconnecting"
        ? "جارٍ الاتصال بمجالس طرنيب…"
        : lobby.lobbyStatus === "error"
          ? "تعذر الاتصال المباشر — اسحب أو اضغط تحديث"
          : "غرف اللعب المباشرة";

  const connectionDotColor =
    lobby.lobbyStatus === "open"
      ? appTheme.colors.gold
      : lobby.lobbyStatus === "connecting" || lobby.lobbyStatus === "reconnecting"
        ? appTheme.colors.info
        : lobby.lobbyStatus === "error"
          ? appTheme.colors.danger
          : appTheme.colors.slate;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View style={[styles.backdrop, { backgroundColor: appTheme.chrome.desktopBackdrop }]}>
        <SafeAreaView
          style={[
            styles.page,
            { backgroundColor: appTheme.colors.ink },
            WEB_MODAL_SHEET_FRAME,
          ]}
          edges={["top", "left", "right", "bottom"]}
        >
          {/* Sheet Header */}
          <View style={[styles.header, { borderBottomColor: appTheme.surfaces.divider }]}>
            <View style={styles.headerCopy}>
              <Text style={[styles.headerTitle, { color: appTheme.colors.cream }]}>
                {showingStaging
                  ? "غرفة اللعب"
                  : view === "create"
                    ? "إنشاء مجلس جديد"
                    : view === "join"
                      ? "انضمام برمز"
                      : view === "players"
                        ? "لاعبون متاحون الآن"
                        : "مجالس طرنيب"}
              </Text>
              <View style={styles.statusLine}>
                <View style={[styles.statusDot, { backgroundColor: connectionDotColor }]} />
                <Text style={[styles.headerSubtitle, { color: appTheme.colors.mint }]} numberOfLines={1}>
                  {connectionLabel}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {!showingStaging && view === "list" ? (
                <TouchableOpacity
                  activeOpacity={0.82}
                  hitSlop={TOUCH_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="تحديث قائمة المجالس"
                  onPress={() => void handleRefresh()}
                  style={[
                    styles.iconActionBtn,
                    {
                      backgroundColor: appTheme.surfaces.pillSurface,
                      borderColor: appTheme.surfaces.pillBorder,
                    },
                  ]}
                >
                  {refreshing ? (
                    <ActivityIndicator size="small" color={appTheme.colors.gold} />
                  ) : (
                    <Text style={[styles.iconActionText, { color: appTheme.colors.cream }]}>↻</Text>
                  )}
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                activeOpacity={0.82}
                hitSlop={TOUCH_SLOP}
                accessibilityRole="button"
                accessibilityLabel="إغلاق مجالس طرنيب"
                onPress={handleClose}
                style={[
                  styles.iconActionBtn,
                  {
                    backgroundColor: appTheme.surfaces.pillSurface,
                    borderColor: appTheme.surfaces.pillBorder,
                  },
                ]}
              >
                <Text style={[styles.closeGlyph, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Error Banner */}
          {combinedError ? (
            <View
              style={[
                styles.errorBanner,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: appTheme.colors.danger,
                },
              ]}
            >
              <Text style={[styles.errorText, { color: appTheme.colors.dangerSoft }]}>
                {combinedError}
              </Text>
              <TouchableOpacity
                activeOpacity={0.8}
                hitSlop={TOUCH_SLOP}
                accessibilityRole="button"
                accessibilityLabel="إخفاء التنبيه"
                onPress={() => {
                  setLocalError(null);
                  lobby.clearError();
                }}
              >
                <Text style={[styles.errorDismiss, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {/* Active Room Staging */}
          {showingStaging ? (
            <OnlineRoomStaging
              onLeave={handleLeaveRoom}
              onOpenAvailablePlayers={() => setView("players")}
            />
          ) : null}

          {/* Inline Available Players Panel (opened from staging) */}
          {!showingStaging && view === "players" ? (
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <TouchableOpacity
                activeOpacity={0.82}
                accessibilityRole="button"
                onPress={() => setView("list")}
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

              {lobby.availablePlayers.length === 0 ? (
                <View style={[styles.emptyCard, cardSurfaceStyle]}>
                  <Text style={[styles.emptyTitle, { color: appTheme.colors.cream }]}>
                    لا يوجد لاعبون متاحون الآن
                  </Text>
                  <Text style={[styles.emptyHint, { color: appTheme.colors.mint }]}>
                    يمكنك مشاركة رابط الغرفة أو الرمز مباشرة مع أصدقائك.
                  </Text>
                </View>
              ) : (
                lobby.availablePlayers.map((player) => {
                  const sent = Boolean(invitedIds[player.id]);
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
                        disabled={sent || !lobby.activeRoom}
                        onPress={() => handleInvitePlayer(player)}
                        style={[
                          styles.inviteBtn,
                          {
                            backgroundColor: sent
                              ? appTheme.surfaces.pillSurface
                              : appTheme.colors.gold,
                            borderColor: sent
                              ? appTheme.surfaces.divider
                              : appTheme.colors.goldPale,
                            opacity: sent || !lobby.activeRoom ? 0.7 : 1,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.inviteBtnText,
                            { color: sent ? appTheme.colors.mintPale : appTheme.colors.night },
                          ]}
                        >
                          {sent ? "تمت الدعوة" : "دعوة"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })
              )}
            </ScrollView>
          ) : null}

          {/* Main Living Lobby List View */}
          {!showingStaging && view === "list" ? (
            <View style={styles.flex}>
              {/* Filter Tabs */}
              <View style={[styles.filterBar, { backgroundColor: appTheme.surfaces.segmentedTrack, borderColor: appTheme.surfaces.divider }]}>
                {FILTER_OPTIONS.map((opt) => {
                  const active = filter === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      activeOpacity={0.85}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      onPress={() => setFilter(opt.id)}
                      style={[
                        styles.filterTab,
                        active && {
                          backgroundColor: appTheme.colors.gold,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterTabText,
                          { color: active ? appTheme.colors.night : appTheme.colors.mintPale },
                        ]}
                      >
                        {opt.label} ({filterCounts[opt.id]})
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Quick Actions */}
              <View style={styles.topActionsRow}>
                <TouchableOpacity
                  activeOpacity={0.86}
                  accessibilityRole="button"
                  accessibilityLabel="إنشاء غرفة جديدة"
                  onPress={() => {
                    setLocalError(null);
                    setView("create");
                  }}
                  style={[
                    styles.actionPrimaryBtn,
                    {
                      backgroundColor: appTheme.colors.gold,
                      borderColor: appTheme.colors.goldPale,
                    },
                  ]}
                >
                  <Text style={[styles.actionPrimaryText, { color: appTheme.colors.night }]}>
                    إنشاء غرفة
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel="انضمام برمز الغرفة"
                  onPress={() => {
                    setLocalError(null);
                    setView("join");
                  }}
                  style={[
                    styles.actionSecondaryBtn,
                    {
                      backgroundColor: appTheme.surfaces.cardSurfaceElevated,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  <Text style={[styles.actionSecondaryText, { color: appTheme.colors.cream }]}>
                    انضمام برمز
                  </Text>
                </TouchableOpacity>
              </View>

              {/* Quick Name Prompt for First-Time Guests Joining an Open Room */}
              {pendingJoinRoom ? (
                <View style={[styles.quickNameCard, cardSurfaceStyle]}>
                  <Text style={[styles.quickNameTitle, { color: accentText }]}>
                    اكتب اسمك للانضمام إلى «{pendingJoinRoom.title}»
                  </Text>
                  <TextInput
                    value={playerName}
                    onChangeText={(value) => {
                      userEditedNameRef.current = true;
                      setPlayerName(value);
                    }}
                    placeholder="مثال: أحمد"
                    placeholderTextColor={appTheme.colors.mint}
                    style={[styles.input, inputThemeStyle]}
                    maxLength={24}
                    textAlign="right"
                  />
                  <View style={styles.quickNameActions}>
                    <TouchableOpacity
                      activeOpacity={0.86}
                      accessibilityRole="button"
                      disabled={busy || !playerName.trim()}
                      onPress={() => void executeJoinRoom(pendingJoinRoom, playerName)}
                      style={[
                        styles.actionPrimaryBtn,
                        {
                          backgroundColor: appTheme.colors.gold,
                          borderColor: appTheme.colors.goldPale,
                          opacity: busy || !playerName.trim() ? 0.55 : 1,
                        },
                      ]}
                    >
                      <Text style={[styles.actionPrimaryText, { color: appTheme.colors.night }]}>
                        {busy ? "جارٍ الدخول…" : "تأكيد الانضمام"}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      activeOpacity={0.82}
                      accessibilityRole="button"
                      onPress={() => setPendingJoinRoom(null)}
                      style={[
                        styles.actionSecondaryBtn,
                        {
                          backgroundColor: appTheme.surfaces.pillSurface,
                          borderColor: appTheme.surfaces.pillBorder,
                        },
                      ]}
                    >
                      <Text style={[styles.actionSecondaryText, { color: appTheme.colors.mintPale }]}>
                        إلغاء
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : null}

              {/* Rooms List */}
              <ScrollView
                style={styles.flex}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
              >
                {filteredRooms.length === 0 ? (
                  <View style={[styles.emptyCard, cardSurfaceStyle]}>
                    <Text style={[styles.emptyTitle, { color: appTheme.colors.cream }]}>
                      لا توجد غرف مطابقة حاليًا
                    </Text>
                    <Text style={[styles.emptyHint, { color: appTheme.colors.mint }]}>
                      أنشئ مجلسًا جديدًا أو بدّل عامل التصفية أعلاه.
                    </Text>
                  </View>
                ) : (
                  filteredRooms.map((room) => (
                    <RoomSummaryCard
                      key={room.roomId}
                      room={room}
                      busy={busy}
                      onJoin={() => handleJoinOpenRoom(room)}
                    />
                  ))
                )}

                {/* Secondary Fallback to Local LAN/Wi-Fi Room */}
                <TouchableOpacity
                  activeOpacity={0.82}
                  accessibilityRole="button"
                  accessibilityLabel="فتح غرفة محلية عبر Wi-Fi أو LAN"
                  onPress={onOpenLocalRoom}
                  style={[
                    styles.localFallbackBtn,
                    {
                      backgroundColor: appTheme.surfaces.pillSurface,
                      borderColor: appTheme.surfaces.divider,
                    },
                  ]}
                >
                  <Text style={[styles.localFallbackTitle, { color: appTheme.colors.mintPale }]}>
                    غرفة محلية (Wi-Fi / LAN)
                  </Text>
                  <Text style={[styles.localFallbackHint, { color: appTheme.colors.mint }]}>
                    للعب بدون إنترنت عبر الشبكة المحلية أو مسح QR
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            </View>
          ) : null}

          {/* Create Room Form */}
          {!showingStaging && view === "create" ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.formCard, cardSurfaceStyle]}>
                <Text style={[styles.fieldLabel, { color: accentText }]}>اسمك على الطاولة</Text>
                <TextInput
                  value={playerName}
                  onChangeText={(value) => {
                    userEditedNameRef.current = true;
                    setPlayerName(value);
                  }}
                  placeholder="مثال: أحمد"
                  placeholderTextColor={appTheme.colors.mint}
                  style={[styles.input, inputThemeStyle]}
                  maxLength={24}
                  textAlign="right"
                />

                <Text style={[styles.fieldLabel, { color: accentText }]}>اسم المجلس (اختياري)</Text>
                <TextInput
                  value={roomTitle}
                  onChangeText={setRoomTitle}
                  placeholder="مثال: مجلس الأصدقاء"
                  placeholderTextColor={appTheme.colors.mint}
                  style={[styles.input, inputThemeStyle]}
                  maxLength={30}
                  textAlign="right"
                />

                <Text style={[styles.fieldLabel, { color: accentText }]}>خصوصية الغرفة</Text>
                <View style={styles.segmentRow}>
                  {(
                    [
                      { id: "public", label: "عامة", hint: "تظهر للجميع في الردهة" },
                      { id: "private", label: "خاصة", hint: "بالدعوة والرابط السري" },
                    ] as const
                  ).map((opt) => {
                    const selected = visibility === opt.id;
                    return (
                      <TouchableOpacity
                        key={opt.id}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setVisibility(opt.id)}
                        style={[
                          styles.optionTile,
                          {
                            backgroundColor: selected
                              ? appTheme.surfaces.accentSoft
                              : appTheme.surfaces.pillSurface,
                            borderColor: selected
                              ? appTheme.colors.gold
                              : appTheme.surfaces.divider,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.optionTileTitle,
                            { color: selected ? accentText : appTheme.colors.cream },
                          ]}
                        >
                          {opt.label}
                        </Text>
                        <Text style={[styles.optionTileHint, { color: appTheme.colors.mint }]}>
                          {opt.hint}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLabel, { color: accentText }]}>هدف المباراة</Text>
                <View style={styles.segmentRow}>
                  {TARGET_SCORE_OPTIONS.map((score) => {
                    const selected = targetScore === score;
                    return (
                      <TouchableOpacity
                        key={score}
                        activeOpacity={0.82}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => setTargetScore(score)}
                        style={[
                          styles.scoreChip,
                          {
                            backgroundColor: selected
                              ? appTheme.colors.gold
                              : appTheme.surfaces.pillSurface,
                            borderColor: selected
                              ? appTheme.colors.goldPale
                              : appTheme.surfaces.divider,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.scoreChipText,
                            { color: selected ? appTheme.colors.night : appTheme.colors.cream },
                          ]}
                        >
                          {score}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  activeOpacity={0.86}
                  accessibilityRole="button"
                  disabled={busy || !playerName.trim()}
                  onPress={() => void handleCreateRoom()}
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: appTheme.colors.gold,
                      borderColor: appTheme.colors.goldPale,
                      opacity: busy || !playerName.trim() ? 0.55 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={appTheme.colors.night} />
                  ) : (
                    <Text style={[styles.submitBtnText, { color: appTheme.colors.night }]}>
                      إنشاء الغرفة
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.82}
                accessibilityRole="button"
                onPress={() => {
                  setLocalError(null);
                  setView("list");
                }}
                style={[
                  styles.backBtn,
                  {
                    backgroundColor: appTheme.surfaces.pillSurface,
                    borderColor: appTheme.surfaces.pillBorder,
                  },
                ]}
              >
                <Text style={[styles.backBtnText, { color: appTheme.colors.cream }]}>
                  العودة للمجالس ›
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : null}

          {/* Join by Code Form */}
          {!showingStaging && view === "join" ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={[styles.formCard, cardSurfaceStyle]}>
                <Text style={[styles.fieldLabel, { color: accentText }]}>اسمك على الطاولة</Text>
                <TextInput
                  value={playerName}
                  onChangeText={(value) => {
                    userEditedNameRef.current = true;
                    setPlayerName(value);
                  }}
                  placeholder="مثال: سارة"
                  placeholderTextColor={appTheme.colors.mint}
                  style={[styles.input, inputThemeStyle]}
                  maxLength={24}
                  textAlign="right"
                />

                <Text style={[styles.fieldLabel, { color: accentText }]}>رمز الغرفة</Text>
                <TextInput
                  value={joinCode}
                  onChangeText={(value) => {
                    setJoinCode(value.toUpperCase());
                    setLocalError(null);
                  }}
                  placeholder="مثال: AB12CD"
                  placeholderTextColor={appTheme.colors.mint}
                  style={[styles.input, styles.ltrCodeInput, inputThemeStyle]}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={12}
                  textAlign="center"
                />

                <Text style={[styles.fieldLabel, { color: requiresKeyPrompt ? appTheme.colors.gold : accentText }]}>
                  مفتاح الغرفة الخاصة {requiresKeyPrompt ? "(مطلوب)" : "(اختياري)"}
                </Text>
                <TextInput
                  value={joinKey}
                  onChangeText={(value) => {
                    setJoinKey(value);
                    setLocalError(null);
                  }}
                  placeholder="للغرف الخاصة فقط"
                  placeholderTextColor={appTheme.colors.mint}
                  style={[
                    styles.input,
                    styles.ltrKeyInput,
                    inputThemeStyle,
                    requiresKeyPrompt && { borderColor: appTheme.colors.gold },
                  ]}
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={64}
                  textAlign="center"
                />

                <TouchableOpacity
                  activeOpacity={0.86}
                  accessibilityRole="button"
                  disabled={busy || !joinCode.trim() || !playerName.trim()}
                  onPress={() => void handleJoinByCode()}
                  style={[
                    styles.submitBtn,
                    {
                      backgroundColor: appTheme.colors.gold,
                      borderColor: appTheme.colors.goldPale,
                      opacity: busy || !joinCode.trim() || !playerName.trim() ? 0.55 : 1,
                    },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={appTheme.colors.night} />
                  ) : (
                    <Text style={[styles.submitBtnText, { color: appTheme.colors.night }]}>
                      انضمام إلى الغرفة
                    </Text>
                  )}
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                activeOpacity={0.82}
                accessibilityRole="button"
                onPress={() => {
                  setLocalError(null);
                  setRequiresKeyPrompt(false);
                  setView("list");
                }}
                style={[
                  styles.backBtn,
                  {
                    backgroundColor: appTheme.surfaces.pillSurface,
                    borderColor: appTheme.surfaces.pillBorder,
                  },
                ]}
              >
                <Text style={[styles.backBtnText, { color: appTheme.colors.cream }]}>
                  العودة للمجالس ›
                </Text>
              </TouchableOpacity>
            </ScrollView>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function RoomSummaryCard({
  room,
  busy,
  onJoin,
}: {
  room: PublicLobbyRoomSummary;
  busy: boolean;
  onJoin: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  const isInGame = room.status === "in_game" || !room.joinable || room.occupiedCount >= 4;

  const seatsByIndex = useMemo(() => {
    const map = new Map<number, PublicLobbySeat>();
    for (const s of room.seats) map.set(s.seat, s);
    return map;
  }, [room.seats]);

  return (
    <View
      style={[
        styles.roomCard,
        {
          backgroundColor: isTactile
            ? appTheme.surfaces.cardSurface
            : appTheme.surfaces.cardSurfaceSubtle,
          borderColor: isInGame
            ? appTheme.surfaces.divider
            : appTheme.surfaces.accentBorder,
          borderWidth: isTactile ? 1.5 : 1,
          borderBottomWidth: isTactile ? 3 : 1,
        },
      ]}
    >
      {/* Card Header */}
      <View style={styles.roomCardTopRow}>
        <Text style={[styles.roomTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
          {room.title}
        </Text>
        <View style={styles.roomBadgesRow}>
          <View
            style={[
              styles.smallPill,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: appTheme.surfaces.pillBorder,
              },
            ]}
          >
            <Text style={[styles.smallPillText, { color: appTheme.colors.mintPale }]}>
              هدف {room.targetScore}
            </Text>
          </View>
          <View
            style={[
              styles.smallPill,
              {
                backgroundColor: isInGame
                  ? appTheme.surfaces.pillSurface
                  : appTheme.surfaces.accentSoft,
                borderColor: isInGame
                  ? appTheme.surfaces.divider
                  : appTheme.surfaces.accentBorder,
              },
            ]}
          >
            <Text
              style={[
                styles.smallPillText,
                { color: isInGame ? appTheme.colors.mint : accentText },
              ]}
            >
              {isInGame ? "قيد اللعب" : "مفتوحة"}
            </Text>
          </View>
        </View>
      </View>

      {/* 4 Seats Preview */}
      <View style={styles.roomSeatsRow}>
        {[0, 1, 2, 3].map((seatIdx) => {
          const seat = seatsByIndex.get(seatIdx);
          const occupied = Boolean(seat && seat.seatState === "occupied" && seat.name);
          const reserved = seat?.seatState === "reserved";
          return (
            <View key={seatIdx} style={styles.roomSeatCell}>
              {occupied && seat ? (
                <Image
                  source={resolveAvatarSource({
                    avatarKey: seat.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY,
                  })}
                  style={[
                    styles.roomSeatAvatar,
                    {
                      backgroundColor: appTheme.colors.deepGreen,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                />
              ) : (
                <View
                  style={[
                    styles.roomSeatEmpty,
                    {
                      backgroundColor: appTheme.surfaces.pillSurface,
                      borderColor: reserved
                        ? appTheme.surfaces.accentBorder
                        : appTheme.surfaces.divider,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.roomSeatEmptyGlyph,
                      { color: reserved ? accentText : appTheme.colors.mint },
                    ]}
                  >
                    {reserved ? "🔒" : "+"}
                  </Text>
                </View>
              )}
              <Text
                style={[
                  styles.roomSeatName,
                  { color: occupied ? appTheme.colors.mintPale : appTheme.colors.mint },
                ]}
                numberOfLines={1}
              >
                {occupied ? seat?.name : reserved ? "محجوز" : "متاح"}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Card Footer */}
      <View style={[styles.roomCardFooter, { borderTopColor: appTheme.surfaces.divider }]}>
        {isInGame ? (
          <>
            <View style={styles.liveStatsRow}>
              <Text style={[styles.seatCountText, { color: appTheme.colors.mint }]}>
                {room.occupiedCount}/4
              </Text>
              <Text style={[styles.liveMetaText, { color: appTheme.colors.mintPale }]}>
                جولة {room.round}
              </Text>
              <Text style={[styles.liveScoreText, { color: accentText }]}>
                {room.scores[0]} – {room.scores[1]}
              </Text>
            </View>
            <View
              style={[
                styles.displayOnlyPill,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: appTheme.surfaces.divider,
                },
              ]}
            >
              <Text style={[styles.displayOnlyText, { color: appTheme.colors.mint }]}>
                جارية الآن
              </Text>
            </View>
          </>
        ) : (
          <>
            <Text style={[styles.openCountText, { color: appTheme.colors.mintPale }]}>
              {room.occupiedCount}/4 مقاعد
            </Text>
            <TouchableOpacity
              activeOpacity={0.86}
              accessibilityRole="button"
              accessibilityLabel={`انضم الآن إلى ${room.title}`}
              disabled={busy}
              onPress={onJoin}
              style={[
                styles.joinNowBtn,
                {
                  backgroundColor: appTheme.colors.gold,
                  borderColor: appTheme.colors.goldPale,
                  opacity: busy ? 0.6 : 1,
                },
              ]}
            >
              <Text style={[styles.joinNowBtnText, { color: appTheme.colors.night }]}>
                انضم الآن
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  backdrop: {
    flex: 1,
  },
  page: {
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
  headerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 19,
    textAlign: rtlTextAlign(),
  },
  statusLine: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  headerSubtitle: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  headerActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  iconActionText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 18,
    lineHeight: 20,
  },
  closeGlyph: {
    fontFamily: APP_FONTS.bold,
    fontSize: 22,
    lineHeight: 24,
  },
  errorBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  errorDismiss: {
    fontFamily: APP_FONTS.bold,
    fontSize: 18,
    paddingHorizontal: 4,
  },
  filterBar: {
    flexDirection: arabicRow(),
    marginHorizontal: 14,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  filterTab: {
    flex: 1,
    borderRadius: 9,
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  filterTabText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  topActionsRow: {
    flexDirection: arabicRow(),
    paddingHorizontal: 14,
    marginTop: 10,
    gap: 8,
  },
  actionPrimaryBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionPrimaryText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 14,
  },
  actionSecondaryBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  actionSecondaryText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
  },
  quickNameCard: {
    marginHorizontal: 14,
    marginTop: 10,
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  quickNameTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
    textAlign: rtlTextAlign(),
  },
  quickNameActions: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  scrollContent: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 10,
  },
  roomCard: {
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  roomCardTopRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  roomTitle: {
    flex: 1,
    fontFamily: APP_FONTS.extraBold,
    fontSize: 15,
    textAlign: rtlTextAlign(),
  },
  roomBadgesRow: {
    flexDirection: arabicRow(),
    gap: 6,
    alignItems: "center",
  },
  smallPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  smallPillText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
  },
  roomSeatsRow: {
    flexDirection: arabicRow(),
    gap: 6,
  },
  roomSeatCell: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 4,
  },
  roomSeatAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  roomSeatEmpty: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  roomSeatEmptyGlyph: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
  },
  roomSeatName: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    textAlign: "center",
  },
  roomCardFooter: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 8,
    gap: 8,
  },
  liveStatsRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  seatCountText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  liveMetaText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  liveScoreText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 13,
    writingDirection: "ltr",
  },
  displayOnlyPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  displayOnlyText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
  },
  openCountText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  joinNowBtn: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  joinNowBtnText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 13,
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
  localFallbackBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: "center",
    gap: 3,
    marginTop: 6,
  },
  localFallbackTitle: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
  localFallbackHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    textAlign: "center",
  },
  formCard: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  fieldLabel: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
    textAlign: rtlTextAlign(),
  },
  input: {
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
  },
  ltrCodeInput: {
    writingDirection: "ltr",
    letterSpacing: 3,
    fontSize: 18,
  },
  ltrKeyInput: {
    writingDirection: "ltr",
    fontSize: 14,
  },
  segmentRow: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  optionTile: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    alignItems: "center",
    gap: 3,
  },
  optionTileTitle: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 14,
  },
  optionTileHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    textAlign: "center",
  },
  scoreChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  scoreChipText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 16,
  },
  submitBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  submitBtnText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 15,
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
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  inviteBtnText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 12,
  },
});
