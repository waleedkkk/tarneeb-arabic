import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useOnlineLobby } from "@/lib/tarneeb/online-lobby-context";
import type { OnlineRoomMember } from "@/lib/tarneeb/network-protocol";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { TARNEEB_PUBLIC_URL } from "@/lib/tarneeb/share-result";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import type { Seat } from "@/lib/tarneeb/types";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import QRCode from "react-native-qrcode-svg";
import { OnlineRoomChat } from "./online-room-chat";

export interface OnlineRoomStagingProps {
  onLeave: () => void;
  onOpenAvailablePlayers: () => void;
}

const SEAT_PAIRS: readonly (readonly [Seat, Seat])[] = [
  [0, 2],
  [1, 3],
];

const SEAT_LABELS: Record<Seat, string> = {
  0: "المقعد ١",
  1: "المقعد ٢",
  2: "المقعد ٣",
  3: "المقعد ٤",
};

function resolveInviteOrigin(): string {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return TARNEEB_PUBLIC_URL;
}

export function buildOnlineInviteUrl(
  joinCode?: string,
  roomKey?: string,
  visibility?: "public" | "private",
): string {
  const code = (joinCode ?? "").trim().toUpperCase();
  const origin = resolveInviteOrigin();
  if (!code) return origin;
  const encodedCode = encodeURIComponent(code);
  if (visibility === "private" && roomKey && roomKey.trim()) {
    return `${origin}/?join=${encodedCode}&k=${encodeURIComponent(roomKey.trim())}`;
  }
  return `${origin}/?join=${encodedCode}`;
}

export function OnlineRoomStaging({ onLeave, onOpenAvailablePlayers }: OnlineRoomStagingProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  const { activeRoom, mySeat, roomStatus, toggleSeatReserve, swapSeat, kickSeat, startNow } = useOnlineLobby();

  const [copyFeedback, setCopyFeedback] = useState<"link" | "code" | null>(null);
  const [shareBusy, setShareBusy] = useState(false);
  const [countdownSeconds, setCountdownSeconds] = useState<number | null>(null);
  const [swapFromSeat, setSwapFromSeat] = useState<Seat | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleFeedbackClear = useCallback((kind: "link" | "code") => {
    setCopyFeedback(kind);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setCopyFeedback(null);
      feedbackTimerRef.current = null;
    }, 1800);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const autoStartAt = activeRoom?.autoStartAt ?? null;
    if (!autoStartAt) {
      setCountdownSeconds(null);
      return;
    }
    const update = () => {
      const remainingMs = autoStartAt - Date.now();
      setCountdownSeconds(remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0);
    };
    update();
    const interval = setInterval(update, 500);
    return () => clearInterval(interval);
  }, [activeRoom?.autoStartAt]);

  useEffect(() => {
    if (activeRoom?.status !== "waiting") {
      setSwapFromSeat(null);
    }
  }, [activeRoom?.roomId, activeRoom?.status]);

  const membersBySeat = useMemo(() => {
    const map = new Map<Seat, OnlineRoomMember>();
    for (const member of activeRoom?.members ?? []) {
      map.set(member.seat, member);
    }
    return map;
  }, [activeRoom?.members]);

  const occupiedCount = useMemo(() => {
    let count = 0;
    for (const seat of [0, 1, 2, 3] as Seat[]) {
      const member = membersBySeat.get(seat);
      if (member?.seatState === "occupied" && member.name.trim().length > 0) {
        count += 1;
      }
    }
    return count;
  }, [membersBySeat]);

  const isHost = mySeat !== null && activeRoom?.hostSeat === mySeat;
  const isPrivate = activeRoom?.visibility === "private";
  const joinCode = activeRoom?.joinCode?.trim().toUpperCase() ?? "";
  const inviteUrl = useMemo(
    () => buildOnlineInviteUrl(joinCode, activeRoom?.roomKey, activeRoom?.visibility),
    [activeRoom?.roomKey, activeRoom?.visibility, joinCode],
  );
  const shortInvitePath = useMemo(() => {
    if (!joinCode) return "—";
    if (isPrivate && activeRoom?.roomKey) {
      return `/?join=${joinCode}&k=${activeRoom.roomKey}`;
    }
    return `/?join=${joinCode}`;
  }, [activeRoom?.roomKey, isPrivate, joinCode]);

  const handleCopyLink = useCallback(async () => {
    if (!joinCode) return;
    try {
      await Clipboard.setStringAsync(inviteUrl);
      scheduleFeedbackClear("link");
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  }, [inviteUrl, joinCode, scheduleFeedbackClear]);

  const handleCopyCode = useCallback(async () => {
    if (!joinCode) return;
    try {
      await Clipboard.setStringAsync(joinCode);
      scheduleFeedbackClear("code");
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  }, [joinCode, scheduleFeedbackClear]);

  const handleShareLink = useCallback(async () => {
    if (!joinCode || shareBusy) return;
    setShareBusy(true);
    const title = activeRoom?.title?.trim() || "مجلس طرنيب";
    const message = `انضم إليّ في ${title} (هدف ${activeRoom?.targetScore ?? 31})\nالرمز: ${joinCode}\n${inviteUrl}`;
    try {
      if (Platform.OS === "web") {
        if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
          await navigator.share({ title, text: message, url: inviteUrl });
        } else {
          await Clipboard.setStringAsync(inviteUrl);
          scheduleFeedbackClear("link");
        }
      } else {
        await Share.share({ title, message });
      }
    } catch {
      try {
        await Clipboard.setStringAsync(inviteUrl);
        scheduleFeedbackClear("link");
      } catch {
        // Ignore cancellation or unsupported share error
      }
    } finally {
      setShareBusy(false);
    }
  }, [activeRoom?.targetScore, activeRoom?.title, inviteUrl, joinCode, scheduleFeedbackClear, shareBusy]);

  if (!activeRoom) {
    return (
      <View style={styles.emptyWrap}>
        <ActivityIndicator color={appTheme.colors.gold} />
        <Text style={[styles.emptyText, { color: appTheme.colors.mintPale }]}>جارٍ تجهيز الغرفة…</Text>
      </View>
    );
  }

  const cardSurfaceStyle = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
    borderWidth: isTactile ? 1.5 : 1,
    borderBottomWidth: isTactile ? 3 : 1,
  };

  const statusText =
    roomStatus === "reconnecting"
      ? "جارٍ إعادة الاتصال…"
      : roomStatus === "connecting"
        ? "جارٍ الاتصال بالغرفة…"
        : roomStatus === "error" || roomStatus === "closed"
          ? "انقطع الاتصال بالغرفة"
          : null;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* Room Summary Card */}
      <View style={[styles.summaryCard, cardSurfaceStyle]}>
        <View style={styles.summaryTopRow}>
          <Text style={[styles.roomTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
            {activeRoom.title?.trim() || "مجلس طرنيب"}
          </Text>
          <View
            style={[
              styles.badge,
              {
                backgroundColor: appTheme.surfaces.accentSoft,
                borderColor: appTheme.surfaces.accentBorder,
              },
            ]}
          >
            <Text style={[styles.badgeText, { color: accentText }]}>
              {isPrivate ? "خاصة" : "عامة"}
            </Text>
          </View>
        </View>

        <View style={styles.summaryMetaRow}>
          <View style={[styles.metaPill, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.surfaces.pillBorder }]}>
            <Text style={[styles.metaPillText, { color: appTheme.colors.mintPale }]}>
              هدف {activeRoom.targetScore ?? 31}
            </Text>
          </View>
          <View style={[styles.metaPill, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.surfaces.pillBorder }]}>
            <Text style={[styles.metaPillText, { color: appTheme.colors.gold }]}>
              {occupiedCount}/4 مقاعد
            </Text>
          </View>
          {isHost ? (
            <View style={[styles.metaPill, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
              <Text style={[styles.metaPillText, { color: accentText }]}>أنت المضيف</Text>
            </View>
          ) : null}
        </View>

        {statusText ? (
          <View style={[styles.statusBanner, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.colors.danger }]}>
            <Text style={[styles.statusBannerText, { color: appTheme.colors.dangerSoft }]}>{statusText}</Text>
          </View>
        ) : null}

        {countdownSeconds !== null && countdownSeconds > 0 ? (
          <View style={[styles.countdownBanner, { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
            <ActivityIndicator size="small" color={appTheme.colors.gold} />
            <Text style={[styles.countdownText, { color: accentText }]}>
              تبدأ المباراة تلقائيًا خلال {countdownSeconds} ث…
            </Text>
          </View>
        ) : null}
      </View>

      {/* 4-Seat Table Layout (grouped as partnerships: 0+2 vs 1+3) */}
      <View style={[styles.sectionCard, cardSurfaceStyle]}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: appTheme.colors.cream }]}>تشكيل الطاولة</Text>
          <Text style={[styles.sectionHint, { color: appTheme.colors.mint }]}>
            {isHost ? "يمكنك حجز المقاعد الفارغة لأصدقائك" : "الشركاء يجلسون في نفس الصف"}
          </Text>
        </View>

        {swapFromSeat !== null && isHost && activeRoom.status === "waiting" ? (
          <View
            style={[
              styles.swapBanner,
              {
                backgroundColor: appTheme.surfaces.accentSoft,
                borderColor: appTheme.surfaces.accentBorder,
              },
            ]}
          >
            <Text style={[styles.swapBannerText, { color: accentText }]}>
              اختر المقعد الآخر لتبديل {SEAT_LABELS[swapFromSeat]}
            </Text>
            <TouchableOpacity
              activeOpacity={0.82}
              hitSlop={TOUCH_SLOP}
              accessibilityRole="button"
              accessibilityLabel="إلغاء تبديل المقاعد"
              onPress={() => setSwapFromSeat(null)}
              style={[
                styles.seatActionBtn,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: appTheme.surfaces.pillBorder,
                },
              ]}
            >
              <Text style={[styles.seatActionText, { color: appTheme.colors.mintPale }]}>إلغاء</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {SEAT_PAIRS.map((pair, pairIdx) => {
          const isMyTeam = mySeat !== null && pair.includes(mySeat);
          const teamLabel = mySeat !== null ? (isMyTeam ? "فريقك" : "الفريق المقابل") : pairIdx === 0 ? "الفريق ١" : "الفريق ٢";
          return (
            <View
              key={pairIdx}
              style={[
                styles.teamGroup,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: isMyTeam ? appTheme.chrome.memberActiveBorder : appTheme.surfaces.divider,
                },
              ]}
            >
              <Text style={[styles.teamLabel, { color: isMyTeam ? accentText : appTheme.colors.mint }]}>
                {teamLabel}
              </Text>
              <View style={styles.seatPairRow}>
                {pair.map((seat) => {
                  const member = membersBySeat.get(seat);
                  const isOccupied = Boolean(member && member.seatState === "occupied" && member.name.trim().length > 0);
                  const isReserved = member?.seatState === "reserved";
                  const isMe = mySeat === seat;
                  const isSeatHost = activeRoom.hostSeat === seat;
                  const isWaiting = activeRoom.status === "waiting";
                  const canToggleReserve = isHost && !isOccupied && isWaiting;
                  const isSwapSource = swapFromSeat === seat;
                  const showSwapTarget = isHost && isWaiting && swapFromSeat !== null && !isSwapSource;
                  const canGuestSitHere = !isHost && isWaiting && !isOccupied && !isReserved && mySeat !== null;

                  return (
                    <View
                      key={seat}
                      style={[
                        styles.seatCard,
                        {
                          backgroundColor: isOccupied
                            ? appTheme.surfaces.cardSurfaceElevated
                            : appTheme.surfaces.cardSurfaceSubtle,
                          borderColor: isSwapSource
                            ? appTheme.colors.goldBright
                            : isMe
                              ? appTheme.colors.gold
                              : isReserved
                                ? appTheme.surfaces.accentBorder
                                : appTheme.surfaces.divider,
                        },
                      ]}
                    >
                      <View style={styles.seatTopRow}>
                        <Text style={[styles.seatIndexText, { color: appTheme.colors.mint }]}>
                          {SEAT_LABELS[seat]}
                        </Text>
                        <View
                          style={[
                            styles.seatDot,
                            {
                              backgroundColor: isOccupied
                                ? member?.connected
                                  ? appTheme.colors.gold
                                  : appTheme.colors.danger
                                : isReserved
                                  ? appTheme.colors.info
                                  : appTheme.colors.slate,
                            },
                          ]}
                        />
                      </View>

                      {isOccupied && member ? (
                        <View style={styles.occupiedWrap}>
                          <View style={styles.occupiedBody}>
                            <Image
                              source={resolveAvatarSource({ avatarKey: member.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY })}
                              style={[styles.seatAvatar, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.accentBorder }]}
                            />
                            <View style={styles.seatIdentity}>
                              <Text style={[styles.seatName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                                {member.name}
                              </Text>
                              <View style={styles.seatTagsRow}>
                                {isMe ? (
                                  <Text style={[styles.inlineTag, { color: accentText }]}>أنت</Text>
                                ) : null}
                                {isSeatHost ? (
                                  <Text style={[styles.inlineTag, { color: appTheme.colors.gold }]}>المضيف</Text>
                                ) : null}
                                {typeof member.level === "number" ? (
                                  <Text style={[styles.seatMetaText, { color: appTheme.colors.mint }]}>
                                    مستوى {member.level}
                                  </Text>
                                ) : null}
                              </View>
                              {member.title ? (
                                <Text style={[styles.seatTitleText, { color: appTheme.colors.mintPale }]} numberOfLines={1}>
                                  {member.title}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                          {isHost && isWaiting ? (
                            <View style={styles.seatActionsRow}>
                              {isSwapSource ? (
                                <TouchableOpacity
                                  activeOpacity={0.82}
                                  hitSlop={TOUCH_SLOP}
                                  accessibilityRole="button"
                                  accessibilityLabel="إلغاء تحديد المقعد"
                                  onPress={() => setSwapFromSeat(null)}
                                  style={[
                                    styles.seatActionBtn,
                                    {
                                      backgroundColor: appTheme.surfaces.accentSoft,
                                      borderColor: appTheme.surfaces.accentBorder,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.seatActionText, { color: accentText }]}>إلغاء</Text>
                                </TouchableOpacity>
                              ) : showSwapTarget ? (
                                <TouchableOpacity
                                  activeOpacity={0.82}
                                  hitSlop={TOUCH_SLOP}
                                  accessibilityRole="button"
                                  accessibilityLabel={`تبديل مع ${SEAT_LABELS[seat]}`}
                                  onPress={() => {
                                    if (swapFromSeat !== null) {
                                      swapSeat(swapFromSeat, seat);
                                    }
                                    setSwapFromSeat(null);
                                  }}
                                  style={[
                                    styles.seatActionBtn,
                                    {
                                      backgroundColor: appTheme.colors.gold,
                                      borderColor: appTheme.colors.goldPale,
                                    },
                                  ]}
                                >
                                  <Text style={[styles.seatActionText, { color: appTheme.colors.night }]}>تبديل هنا</Text>
                                </TouchableOpacity>
                              ) : (
                                <>
                                  <TouchableOpacity
                                    activeOpacity={0.82}
                                    hitSlop={TOUCH_SLOP}
                                    accessibilityRole="button"
                                    accessibilityLabel={`تبديل ${SEAT_LABELS[seat]}`}
                                    onPress={() => setSwapFromSeat(seat)}
                                    style={[
                                      styles.seatActionBtn,
                                      {
                                        backgroundColor: appTheme.surfaces.pillSurface,
                                        borderColor: appTheme.surfaces.pillBorder,
                                      },
                                    ]}
                                  >
                                    <Text style={[styles.seatActionText, { color: appTheme.colors.mintPale }]}>تبديل</Text>
                                  </TouchableOpacity>
                                  {!isMe && !isSeatHost ? (
                                    <TouchableOpacity
                                      activeOpacity={0.82}
                                      hitSlop={TOUCH_SLOP}
                                      accessibilityRole="button"
                                      accessibilityLabel={`إخراج ${member.name}`}
                                      onPress={() => kickSeat(seat)}
                                      style={[
                                        styles.seatActionBtn,
                                        {
                                          backgroundColor: appTheme.surfaces.pillSurface,
                                          borderColor: appTheme.colors.danger,
                                        },
                                      ]}
                                    >
                                      <Text style={[styles.seatActionText, { color: isTactile ? appTheme.colors.danger : appTheme.colors.dangerSoft }]}>إخراج</Text>
                                    </TouchableOpacity>
                                  ) : null}
                                </>
                              )}
                            </View>
                          ) : null}
                        </View>
                      ) : (
                        <View style={styles.emptySeatBody}>
                          <View
                            style={[
                              styles.emptySeatCircle,
                              {
                                borderColor: isReserved ? appTheme.surfaces.accentBorder : appTheme.surfaces.divider,
                                backgroundColor: appTheme.surfaces.pillSurface,
                              },
                            ]}
                          >
                            <Text style={[styles.emptySeatGlyph, { color: isReserved ? accentText : appTheme.colors.mint }]}>
                              {isReserved ? "🔒" : "+"}
                            </Text>
                          </View>
                          <Text style={[styles.emptySeatLabel, { color: isReserved ? accentText : appTheme.colors.mint }]}>
                            {isReserved ? "مقعد محجوز" : "مقعد مفتوح"}
                          </Text>
                          {showSwapTarget ? (
                            <TouchableOpacity
                              activeOpacity={0.82}
                              hitSlop={TOUCH_SLOP}
                              accessibilityRole="button"
                              accessibilityLabel={`نقل إلى ${SEAT_LABELS[seat]}`}
                              onPress={() => {
                                if (swapFromSeat !== null) {
                                  swapSeat(swapFromSeat, seat);
                                }
                                setSwapFromSeat(null);
                              }}
                              style={[
                                styles.reserveBtn,
                                {
                                  backgroundColor: appTheme.colors.gold,
                                  borderColor: appTheme.colors.goldPale,
                                },
                              ]}
                            >
                              <Text style={[styles.reserveBtnText, { color: appTheme.colors.night }]}>
                                تبديل هنا
                              </Text>
                            </TouchableOpacity>
                          ) : canToggleReserve ? (
                            <TouchableOpacity
                              activeOpacity={0.82}
                              hitSlop={TOUCH_SLOP}
                              accessibilityRole="button"
                              accessibilityLabel={
                                isReserved
                                  ? `فتح ${SEAT_LABELS[seat]}`
                                  : `حجز ${SEAT_LABELS[seat]} لصديق`
                              }
                              onPress={() => toggleSeatReserve(seat, !isReserved)}
                              style={[
                                styles.reserveBtn,
                                {
                                  backgroundColor: isReserved
                                    ? appTheme.surfaces.accentSoft
                                    : appTheme.surfaces.pillSurface,
                                  borderColor: isReserved
                                    ? appTheme.surfaces.accentBorder
                                    : appTheme.surfaces.pillBorder,
                                },
                              ]}
                            >
                              <Text style={[styles.reserveBtnText, { color: isReserved ? accentText : appTheme.colors.mintPale }]}>
                                {isReserved ? "فتح المقعد" : "حجز المقعد"}
                              </Text>
                            </TouchableOpacity>
                          ) : canGuestSitHere ? (
                            <TouchableOpacity
                              activeOpacity={0.82}
                              hitSlop={TOUCH_SLOP}
                              accessibilityRole="button"
                              accessibilityLabel={`الانتقال إلى ${SEAT_LABELS[seat]}`}
                              onPress={() => swapSeat(mySeat!, seat)}
                              style={[
                                styles.reserveBtn,
                                {
                                  backgroundColor: appTheme.surfaces.accentSoft,
                                  borderColor: appTheme.surfaces.accentBorder,
                                },
                              ]}
                            >
                              <Text style={[styles.reserveBtnText, { color: accentText }]}>
                                اجلس هنا
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>

      {/* Invite & QR Card */}
      <View style={[styles.sectionCard, cardSurfaceStyle]}>
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: appTheme.colors.cream }]}>دعوة الأصدقاء</Text>
          <Text style={[styles.sectionHint, { color: appTheme.colors.mint }]}>
            {isPrivate ? "رابط سري خاص بغرفتك" : "شارك الرابط أو الرمز للدخول الفوري"}
          </Text>
        </View>

        <View style={styles.inviteSplitRow}>
          <View style={styles.qrFrame}>
            {joinCode ? (
              <QRCode value={inviteUrl} size={136} color="#1F2421" backgroundColor="#FFFDF9" />
            ) : (
              <ActivityIndicator color="#1F2421" />
            )}
          </View>

          <View style={styles.inviteDetails}>
            <Text style={[styles.codeCaption, { color: appTheme.colors.mint }]}>رمز الغرفة</Text>
            <TouchableOpacity
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel="نسخ رمز الغرفة"
              onPress={() => void handleCopyCode()}
              style={[
                styles.codeBox,
                {
                  backgroundColor: appTheme.surfaces.pillSurface,
                  borderColor: appTheme.surfaces.accentBorder,
                },
              ]}
            >
              <Text style={[styles.codeValue, { color: accentText }]}>{joinCode || "—"}</Text>
              <Text style={[styles.codeCopyHint, { color: appTheme.colors.mint }]}>
                {copyFeedback === "code" ? "تم نسخ الرمز ✓" : "اضغط للنسخ"}
              </Text>
            </TouchableOpacity>

            <Text style={[styles.linkPreview, { color: appTheme.colors.mintPale }]} numberOfLines={2}>
              {shortInvitePath}
            </Text>
          </View>
        </View>

        <View style={styles.inviteActionsRow}>
          <TouchableOpacity
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="نسخ رابط الدعوة"
            onPress={() => void handleCopyLink()}
            disabled={!joinCode}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: appTheme.surfaces.pillSurface,
                borderColor: appTheme.surfaces.pillBorder,
                opacity: joinCode ? 1 : 0.55,
              },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: appTheme.colors.cream }]}>
              {copyFeedback === "link" ? "تم النسخ ✓" : "نسخ الرابط"}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="مشاركة رابط الدعوة"
            onPress={() => void handleShareLink()}
            disabled={!joinCode || shareBusy}
            style={[
              styles.secondaryBtn,
              {
                backgroundColor: appTheme.surfaces.accentSoft,
                borderColor: appTheme.surfaces.accentBorder,
                opacity: joinCode && !shareBusy ? 1 : 0.55,
              },
            ]}
          >
            <Text style={[styles.secondaryBtnText, { color: accentText }]}>مشاركة الرابط</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="دعوة لاعبين متاحين من الردهة"
          onPress={onOpenAvailablePlayers}
          style={[
            styles.lobbyInviteBtn,
            {
              backgroundColor: appTheme.surfaces.cardSurfaceElevated,
              borderColor: appTheme.surfaces.accentBorder,
            },
          ]}
        >
          <Text style={[styles.lobbyInviteBtnText, { color: appTheme.colors.cream }]}>دعوة من الردهة</Text>
        </TouchableOpacity>
      </View>

      {/* Pre-game Table Chat */}
      <OnlineRoomChat />

      {/* Start / Leave Footer Actions */}
      <View style={styles.footerActions}>
        {isHost ? (
          <TouchableOpacity
            activeOpacity={0.86}
            accessibilityRole="button"
            accessibilityLabel="ابدأ المباراة الآن"
            onPress={() => startNow()}
            disabled={!activeRoom.canStart}
            style={[
              styles.primaryBtn,
              {
                backgroundColor: appTheme.colors.gold,
                borderColor: appTheme.colors.goldPale,
                opacity: activeRoom.canStart ? 1 : 0.55,
              },
            ]}
          >
            <Text style={[styles.primaryBtnText, { color: appTheme.colors.night }]}>
              ابدأ المباراة الآن
            </Text>
            <Text style={[styles.primaryBtnHint, { color: appTheme.colors.night }]}>
              {activeRoom.canStart
                ? "تنطلق الطاولة فورًا بالمقاعد الحالية"
                : "بانتظار جاهزية الغرفة للبدء"}
            </Text>
          </TouchableOpacity>
        ) : (
          <View
            style={[
              styles.waitingCard,
              {
                backgroundColor: appTheme.surfaces.accentSoft,
                borderColor: appTheme.surfaces.accentBorder,
              },
            ]}
          >
            <ActivityIndicator size="small" color={appTheme.colors.gold} />
            <Text style={[styles.waitingText, { color: accentText }]}>
              بانتظار بدء المضيف للمباراة…
            </Text>
          </View>
        )}

        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="مغادرة الغرفة"
          onPress={() => onLeave()}
          style={[
            styles.leaveBtn,
            {
              backgroundColor: appTheme.surfaces.pillSurface,
              borderColor: appTheme.colors.danger,
            },
          ]}
        >
          <Text style={[styles.leaveBtnText, { color: appTheme.colors.dangerSoft }]}>
            مغادرة الغرفة
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    direction: "ltr",
  },
  content: {
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 12,
  },
  emptyWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    padding: 24,
  },
  emptyText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
    textAlign: "center",
  },
  summaryCard: {
    borderRadius: 16,
    padding: 14,
    gap: 10,
  },
  summaryTopRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  roomTitle: {
    flex: 1,
    fontFamily: APP_FONTS.extraBold,
    fontSize: 18,
    textAlign: rtlTextAlign(),
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  badgeText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  summaryMetaRow: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
  },
  metaPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  metaPillText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
  },
  statusBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusBannerText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  countdownBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  countdownText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
  sectionCard: {
    borderRadius: 16,
    padding: 12,
    gap: 10,
  },
  sectionHeaderRow: {
    gap: 2,
  },
  sectionTitle: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 15,
    textAlign: rtlTextAlign(),
  },
  sectionHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  teamGroup: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
    gap: 6,
  },
  teamLabel: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  seatPairRow: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  seatCard: {
    flex: 1,
    minWidth: 0,
    borderRadius: 12,
    borderWidth: 1,
    padding: 8,
    gap: 6,
  },
  seatTopRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  seatIndexText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
  },
  seatDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  swapBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  swapBannerText: {
    flex: 1,
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  occupiedWrap: {
    gap: 6,
  },
  occupiedBody: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  seatActionsRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  seatActionBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  seatActionText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 10,
  },
  seatAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
  },
  seatIdentity: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  seatName: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
    textAlign: rtlTextAlign(),
  },
  seatTagsRow: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 4,
    alignItems: "center",
  },
  inlineTag: {
    fontFamily: APP_FONTS.bold,
    fontSize: 10,
  },
  seatMetaText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 10,
  },
  seatTitleText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 10,
    textAlign: rtlTextAlign(),
  },
  emptySeatBody: {
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 4,
  },
  emptySeatCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  emptySeatGlyph: {
    fontFamily: APP_FONTS.bold,
    fontSize: 15,
  },
  emptySeatLabel: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
    textAlign: "center",
  },
  reserveBtn: {
    borderRadius: 8,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 2,
  },
  reserveBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 11,
  },
  inviteSplitRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 12,
  },
  qrFrame: {
    width: 152,
    height: 152,
    borderRadius: 14,
    backgroundColor: "#FFFDF9",
    alignItems: "center",
    justifyContent: "center",
    padding: 8,
  },
  inviteDetails: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  codeCaption: {
    fontFamily: APP_FONTS.bold,
    fontSize: 12,
    textAlign: rtlTextAlign(),
  },
  codeBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: "center",
    gap: 2,
  },
  codeValue: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 20,
    letterSpacing: 2,
    writingDirection: "ltr",
  },
  codeCopyHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
  },
  linkPreview: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    writingDirection: "ltr",
    textAlign: "left",
  },
  inviteActionsRow: {
    flexDirection: arabicRow(),
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
  lobbyInviteBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  lobbyInviteBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
  },
  footerActions: {
    gap: 8,
  },
  primaryBtn: {
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 2,
  },
  primaryBtnText: {
    fontFamily: APP_FONTS.extraBold,
    fontSize: 16,
  },
  primaryBtnHint: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    opacity: 0.85,
  },
  waitingCard: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  waitingText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 13,
  },
  leaveBtn: {
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  leaveBtnText: {
    fontFamily: APP_FONTS.bold,
    fontSize: 14,
  },
});
