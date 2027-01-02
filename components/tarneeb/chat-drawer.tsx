import React, { useEffect, useRef, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { stripTrailingEmoji } from "@/lib/tarneeb/chat";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { RoyalSvgIcon } from "./royal-icons";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";

export type ChatSpeakerRole = "self" | "partner" | "opponent";

export interface ChatDrawerEntry {
  id: string;
  speakerSeat: number;
  speakerName: string;
  speakerRole: ChatSpeakerRole;
  text: string;
  emoji?: string;
  round: number;
  timestamp: number;
}

interface ChatDrawerProps {
  visible: boolean;
  onClose: () => void;
  entries: ChatDrawerEntry[];
  currentRound: number;
  chatMuted: boolean;
  onToggleMute?: () => void;
  /** مقاعد اللاعبين المكتومين محليًا (في الغرف الشبكية) — إخفاء عن الكاتم فقط. */
  mutedSeats?: ReadonlySet<number>;
  onTogglePlayerMute?: (seat: number) => void;
  /** ذيل اختياري (مثلاً حقل دردشة الأصدقاء في الغرف الشبكية). */
  footer?: ReactNode;
}

const ROLE_LABEL: Record<ChatSpeakerRole, string> = {
  self: "أنت",
  partner: "شريكك",
  opponent: "الخصم",
};

/** صياغة العدد العربي لرسائل درج الدردشة (رسالة واحدة، رسالتان، 3–10 رسائل، 11+ رسالة). */
export function formatChatMessageCount(count: number): string {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return "بانتظار أول تعليق";
  if (n === 1) return "رسالة واحدة";
  if (n === 2) return "رسالتان";
  if (n <= 10) return `${n} رسائل`;
  return `${n} رسالة`;
}

export function ChatDrawer({
  visible,
  onClose,
  entries,
  currentRound,
  chatMuted,
  onToggleMute,
  mutedSeats,
  onTogglePlayerMute,
  footer,
}: ChatDrawerProps) {
  useWebModalEscape(visible, onClose);
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const scrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    if (!visible || entries.length === 0) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: false });
    }, 40);
    return () => clearTimeout(timer);
  }, [visible, entries.length]);

  const sheetBorderStyle = isTactile
    ? {
        borderColor: appTheme.style.cardBorderColor,
        borderTopWidth: appTheme.style.cardBorderWidth,
        borderLeftWidth: appTheme.style.cardBorderWidth,
        borderRightWidth: appTheme.style.cardBorderWidth,
      }
    : null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Pressable
          style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
          onPress={onClose}
          accessibilityLabel="إغلاق سجل الحوار"
        />
        <View style={[styles.sheet, { backgroundColor: appTheme.chrome.modalSheetBg }, sheetBorderStyle, WEB_MODAL_SHEET_FRAME]}>
          <View style={[styles.header, isTactile && { borderBottomColor: appTheme.surfaces.divider }]}>
            <View style={styles.headerTitles}>
              <Text style={[styles.title, { color: appTheme.colors.goldPale }]}>حوار المجلس</Text>
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
                الجولة {currentRound} · {formatChatMessageCount(entries.length)}
              </Text>
            </View>
            <View style={styles.headerActions}>
              {onToggleMute && (
                <TouchableOpacity
                  activeOpacity={0.8}
                  onPress={onToggleMute}
                  accessibilityRole="button"
                  accessibilityLabel={chatMuted ? "تشغيل المحادثات" : "كتم المحادثات"}
                  style={[
                    styles.muteChip,
                    isTactile && {
                      backgroundColor: chatMuted ? appTheme.tokens.dangerSoft : appTheme.surfaces.cardSurface,
                      borderColor: chatMuted ? appTheme.tokens.danger : appTheme.style.cardBorderColor,
                      borderWidth: appTheme.style.cardBorderWidth,
                      borderBottomWidth: 2,
                    },
                    !isTactile && chatMuted && styles.muteChipActive,
                  ]}
                >
                  <RoyalSvgIcon
                    name={chatMuted ? "sound-off" : "sound-on"}
                    size={13}
                    color={chatMuted ? appTheme.colors.dangerSoft : appTheme.colors.goldPale}
                  />
                  <Text style={[styles.muteChipText, { color: appTheme.colors.cream }]}>{chatMuted ? "مكتوم" : "مفعّل"}</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={onClose}
                style={[
                  styles.closeBtn,
                  isTactile && {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: appTheme.style.cardBorderColor,
                    borderWidth: appTheme.style.cardBorderWidth,
                    borderBottomWidth: 3,
                  },
                ]}
                accessibilityRole="button"
                accessibilityLabel="إغلاق حوار المجلس"
              >
                <Text style={[styles.closeBtnText, { color: appTheme.colors.cream }]}>×</Text>
              </TouchableOpacity>
            </View>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {entries.length === 0 ? (
              <View style={styles.emptyState}>
                <RoyalSvgIcon name="chat" size={32} color={appTheme.colors.goldPale} />
                <Text style={[styles.emptyTitle, { color: appTheme.colors.cream }]}>المجلس هادئ حتى الآن</Text>
                <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>
                  ستظهر هنا تعليقات الشخصيات وردود الشريك والرسائل السريعة طوال المباراة.
                </Text>
              </View>
            ) : (
              entries.map((entry) => {
                const isSelf = entry.speakerRole === "self";
                const isPartner = entry.speakerRole === "partner";
                const isSeatMuted = mutedSeats?.has(entry.speakerSeat) ?? false;
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.messageCard,
                      isSelf
                        ? [
                            styles.messageSelf,
                            isTactile && {
                              backgroundColor: appTheme.style.dailyPuzzleBg,
                              borderColor: appTheme.colors.gold,
                              borderWidth: appTheme.style.cardBorderWidth,
                              borderBottomWidth: 3,
                            },
                          ]
                        : isPartner
                          ? [
                              styles.messagePartner,
                              { backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : appTheme.chrome.hudPodBg },
                              isTactile && {
                                borderColor: appTheme.colors.slate,
                                borderWidth: appTheme.style.cardBorderWidth,
                                borderBottomWidth: 3,
                              },
                            ]
                          : [
                              styles.messageOpponent,
                              isTactile && {
                                backgroundColor: appTheme.surfaces.cardSurface,
                                borderColor: appTheme.style.cardBorderColor,
                                borderWidth: appTheme.style.cardBorderWidth,
                                borderBottomWidth: 3,
                              },
                            ],
                      isSeatMuted && styles.messageMuted,
                    ]}
                  >
                    <View style={styles.messageHeader}>
                      <View style={styles.speakerGroup}>
                        <Text style={[styles.speakerName, { color: appTheme.colors.cream }]}>{entry.speakerName}</Text>
                        {!(isSelf && entry.speakerName.trim() === ROLE_LABEL[entry.speakerRole]) && (
                          <View
                            style={[
                              styles.rolePill,
                              isSelf
                                ? [styles.roleSelf, { backgroundColor: appTheme.colors.gold }]
                                : isPartner
                                  ? [
                                      styles.rolePartner,
                                      isTactile && { backgroundColor: appTheme.tokens.successSoft },
                                    ]
                                  : [
                                      styles.roleOpponent,
                                      isTactile && { backgroundColor: appTheme.tokens.dangerSoft },
                                    ],
                            ]}
                          >
                            <Text
                              style={[
                                styles.rolePillText,
                                {
                                  color: isSelf
                                    ? isTactile
                                      ? appTheme.colors.night
                                      : appTheme.colors.ink
                                    : isTactile
                                      ? isPartner
                                        ? appTheme.colors.slate
                                        : appTheme.colors.danger
                                      : appTheme.colors.cream,
                                },
                              ]}
                            >
                              {ROLE_LABEL[entry.speakerRole]}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.messageHeaderSide}>
                        {!isSelf && onTogglePlayerMute ? (
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => onTogglePlayerMute(entry.speakerSeat)}
                            accessibilityRole="button"
                            accessibilityLabel={isSeatMuted ? `إلغاء كتم ${entry.speakerName}` : `كتم ${entry.speakerName}`}
                            style={[
                              styles.playerMuteBtn,
                              {
                                backgroundColor: isSeatMuted ? appTheme.colors.dangerSoft : appTheme.colors.moss,
                                borderColor: isSeatMuted ? appTheme.colors.danger : isTactile ? appTheme.style.cardBorderColor : appTheme.colors.slate,
                              },
                            ]}
                          >
                            <Text style={[styles.playerMuteBtnText, { color: isSeatMuted ? appTheme.colors.night : appTheme.colors.mint }]}>{isSeatMuted ? "مكتوم" : "كتم"}</Text>
                          </TouchableOpacity>
                        ) : null}
                        <Text style={[styles.roundTag, { color: appTheme.colors.mint }]}>ج{entry.round}</Text>
                      </View>
                    </View>
                    <View style={styles.messageBodyRow}>
                      {entry.emoji ? <Text style={styles.messageEmoji}>{entry.emoji}</Text> : null}
                      <Text style={[styles.messageText, { color: appTheme.colors.cream }]}>{stripTrailingEmoji(entry.text, entry.emoji)}</Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {footer ? <View style={[styles.footer, isTactile && { borderTopColor: appTheme.surfaces.divider }]}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    direction: "ltr",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(4, 18, 13, 0.72)",
  },
  sheet: {
    maxHeight: "74%",
    backgroundColor: APP_COLORS.ink,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1.5,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.45)",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    shadowColor: "#000",
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 16,
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(227, 179, 65, 0.2)",
    gap: 10,
  },
  headerTitles: {
    flex: 1,
    alignItems: "flex-end",
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitle: {
    color: APP_COLORS.mint,
    fontSize: 11.5,
    fontWeight: "700",
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  headerActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  muteChip: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: "rgba(227, 179, 65, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.45)",
  },
  muteChipActive: {
    backgroundColor: "rgba(196, 68, 58, 0.28)",
    borderColor: APP_COLORS.dangerSoft,
  },
  muteChipText: {
    color: APP_COLORS.cream,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 248, 231, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.24)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: APP_COLORS.cream,
    fontSize: 20,
    lineHeight: 22,
    fontWeight: "700",
  },
  body: {
    maxHeight: 360,
    marginTop: 10,
  },
  bodyContent: {
    gap: 8,
    paddingBottom: 8,
  },
  emptyState: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 6,
  },
  emptyIcon: {
    fontSize: 28,
  },
  emptyTitle: {
    color: APP_COLORS.cream,
    fontSize: 15,
    fontWeight: "800",
    textAlign: "center",
    writingDirection: "rtl",
  },
  emptyText: {
    color: APP_COLORS.mint,
    fontSize: 12.5,
    lineHeight: 19,
    textAlign: "center",
    writingDirection: "rtl",
  },
  messageCard: {
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
  },
  messageSelf: {
    backgroundColor: "rgba(227, 179, 65, 0.14)",
    borderColor: "rgba(227, 179, 65, 0.48)",
  },
  messagePartner: {
    backgroundColor: "rgba(20, 72, 54, 0.72)",
    borderColor: "rgba(158, 224, 198, 0.36)",
  },
  messageOpponent: {
    backgroundColor: "rgba(38, 28, 30, 0.65)",
    borderColor: "rgba(248, 113, 113, 0.28)",
  },
  messageHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
    gap: 8,
  },
  speakerGroup: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  speakerName: {
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  rolePill: {
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 8,
  },
  roleSelf: {
    backgroundColor: APP_COLORS.gold,
  },
  rolePartner: {
    backgroundColor: "rgba(158, 224, 198, 0.2)",
  },
  roleOpponent: {
    backgroundColor: "rgba(248, 113, 113, 0.2)",
  },
  rolePillText: {
    color: APP_COLORS.cream,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  roleSelfText: {
    color: APP_COLORS.ink,
  },
  roundTag: {
    color: APP_COLORS.mint,
    fontSize: 10.5,
    fontWeight: "700",
    opacity: 0.8,
  },
  messageHeaderSide: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  playerMuteBtn: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: APP_COLORS.slate,
    backgroundColor: APP_COLORS.moss,
  },
  playerMuteBtnActive: {
    borderColor: APP_COLORS.danger,
    backgroundColor: APP_COLORS.dangerSoft,
  },
  playerMuteBtnText: {
    fontFamily: APP_FONTS.regular,
    fontSize: 11,
    color: APP_COLORS.mint,
  },
  messageMuted: {
    opacity: 0.45,
  },
  messageBodyRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  messageEmoji: {
    fontSize: 16,
  },
  messageText: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: "700",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  footer: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(227, 179, 65, 0.2)",
  },
});
