import React from "react";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { arabicRow } from "@/lib/rtl-style";
import { cardLabel, rankLabel } from "@/lib/tarneeb/engine";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import type { Card, Seat, Suit, TrickLogEntry } from "@/lib/tarneeb/types";
import { RoyalBadgeArt } from "./royal-icons";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";

interface TrickHistoryModalProps {
  visible: boolean;
  onClose: () => void;
  tricks: TrickLogEntry[];
  trumpSuit: Suit | null;
  isSun?: boolean;
  currentRound: number;
}

const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

const SUIT_NAMES: Record<Suit, string> = {
  spades: "بستوني",
  hearts: "كبة",
  diamonds: "ديناري",
  clubs: "سباتي",
};

const SUIT_COLORS: Record<Suit, string> = {
  spades: "#1A1A1A",
  hearts: APP_COLORS.danger,
  diamonds: APP_COLORS.danger,
  clubs: "#1A1A1A",
};

const SEAT_LABELS: Record<Seat, string> = {
  0: "أنت (جنوب)",
  1: "اليمين (شرق)",
  2: "الشريك (شمال)",
  3: "اليسار (غرب)",
};

function MiniCard({
  card,
  isWinner,
  isTrumpCut,
}: {
  card: Card;
  isWinner: boolean;
  isTrumpCut: boolean;
}) {
  const symbol = SUIT_SYMBOLS[card.suit];
  const color = SUIT_COLORS[card.suit];

  return (
    <View style={[styles.miniCard, isWinner && styles.miniCardWinner]}>
      {isWinner && (
        <View style={styles.winnerBadge}>
          <RoyalBadgeArt source={getHubIconAsset("crown")} fallback="👑" size={15} />
        </View>
      )}
      <Text style={[styles.miniCardRank, { color }]}>{rankLabel(card.rank)}</Text>
      <Text style={[styles.miniCardSuit, { color }]}>{symbol}</Text>
      {isTrumpCut && <View style={styles.trumpPip} />}
    </View>
  );
}

export function TrickHistoryModal({
  visible,
  onClose,
  tricks,
  trumpSuit,
  isSun = false,
  currentRound,
}: TrickHistoryModalProps) {
  useWebModalEscape(visible, onClose);
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const isRedTrump = trumpSuit === "hearts" || trumpSuit === "diamonds";
  const trumpHeaderColor = isRedTrump
    ? isTactile
      ? appTheme.colors.danger
      : "#F87171"
    : appTheme.colors.cream;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, { backgroundColor: appTheme.chrome.modalBackdrop }]}>
        <View
          style={[
            WEB_MODAL_SHEET_FRAME,
            styles.modalCard,
            { backgroundColor: appTheme.chrome.modalSheetBg },
            isTactile && {
              borderColor: appTheme.style.cardBorderColor,
              borderWidth: appTheme.style.cardBorderWidth,
              borderBottomWidth: appTheme.style.cardBottomLedgeWidth,
            },
          ]}
        >
          {/* Header */}
          <View
            style={[
              styles.header,
              { backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.deepGreen },
              isTactile && { borderBottomColor: appTheme.surfaces.divider },
            ]}
          >
            <View style={styles.headerTitles}>
              <Text style={[styles.title, { color: appTheme.colors.cream }]}>سجل لطوش الجولة {currentRound}</Text>
              {trumpSuit ? (
                <Text style={[styles.trumpSubtitle, { color: appTheme.colors.mintPale }]}>
                  الطرنيب:{" "}
                  <Text style={{ color: trumpHeaderColor, fontWeight: "900" }}>
                    {SUIT_SYMBOLS[trumpSuit]} {SUIT_NAMES[trumpSuit]}
                  </Text>
                </Text>
              ) : isSun ? (
                <Text style={[styles.trumpSubtitle, { color: appTheme.colors.goldPale }]}>
                  ☀ صن (بلا طرنيب)
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onClose}
              style={[
                styles.closeBtn,
                isTactile && {
                  backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: appTheme.style.cardBorderColor,
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="إغلاق سجل اللطوش"
            >
              <Text style={[styles.closeBtnText, { color: appTheme.colors.cream }]}>×</Text>
            </TouchableOpacity>
          </View>

          {/* Body */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {tricks.length === 0 ? (
              <View style={styles.emptyState}>
                <Text style={styles.emptyIcon}>🃏</Text>
                <Text style={[styles.emptyTitle, { color: appTheme.colors.goldPale }]}>لا توجد لطوش مكتملة بعد</Text>
                <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>
                   ستظهر الأوراق الملعوبة وورقة الحسم وفائز اللطش بعد لعب أربع بطاقات في كل لطش.
                </Text>
              </View>
            ) : (
              tricks.map((trick, index) => {
                const trickNumber = trick.trickNumber || index + 1;
                const winnerIsTeam0 = trick.winnerId === 0 || trick.winnerId === 2;
                const leadPlay = trick.plays[0];
                const lastPlay = trick.plays.at(-1);
                const winnerPlay = trick.plays.find((play) => play.playerId === trick.winnerId);
                const leadSuit = leadPlay?.card.suit;
                const isFinalTrick = trickNumber === 13;
                const followerNames = trick.plays.slice(1).map((play) => play.playerName).join(" ← ");

                return (
                  <View
                    key={`trick-${trickNumber}`}
                    style={[
                      styles.trickRowCard,
                      isTactile && {
                        backgroundColor: appTheme.surfaces.cardSurface,
                        borderColor: appTheme.style.cardBorderColor,
                        borderWidth: appTheme.style.cardBorderWidth,
                        borderBottomWidth: 3,
                      },
                    ]}
                  >
                    <View style={styles.trickRowHeader}>
                      <View style={[styles.trickNumberBadge, { backgroundColor: appTheme.colors.gold }]}>
                        <Text style={[styles.trickNumberText, { color: isTactile ? appTheme.colors.night : appTheme.colors.moss }]}>
                          اللطش {trickNumber} من 13{isFinalTrick ? " — الأخيرة" : ""}
                        </Text>
                      </View>
                      <View
                        style={[
                          styles.winnerPill,
                          winnerIsTeam0
                            ? [
                                styles.winnerPillTeam0,
                                isTactile && {
                                  backgroundColor: appTheme.chrome.homeCardSolvedBg,
                                  borderColor: appTheme.colors.slate,
                                },
                              ]
                            : [
                                styles.winnerPillTeam1,
                                isTactile && {
                                  backgroundColor: "rgba(185, 28, 28, 0.10)",
                                  borderColor: appTheme.colors.danger,
                                },
                              ],
                        ]}
                      >
                        <Text style={[styles.winnerPillText, { color: appTheme.colors.cream }]}>
                          فائز اللطش: {trick.winnerName} ({winnerIsTeam0 ? "فريقك" : "الخصم"})
                        </Text>
                      </View>
                    </View>

                    {leadPlay && (
                      <View style={styles.trickSummary}>
                        <Text style={[styles.trickSummaryText, { color: appTheme.colors.mintPale }]}>
                          الافتتاح: {leadPlay.playerName} · الملاحق: {followerNames || "لا يوجد"}
                        </Text>
                        <Text style={[styles.trickSummaryText, { color: appTheme.colors.mintPale }]}>
                          آخر ورقة: {lastPlay ? `${lastPlay.playerName} (${cardLabel(lastPlay.card)})` : "غير متوفرة"} · ورقة الحسم: {winnerPlay ? `${winnerPlay.playerName} (${cardLabel(winnerPlay.card)})` : trick.winnerName}
                        </Text>
                      </View>
                    )}

                    <View style={styles.playsRow}>
                      {trick.plays.map((play, pIdx) => {
                        const isWinnerCard = play.playerId === trick.winnerId;
                        const isTrumpCut = Boolean(
                          pIdx > 0 &&
                          trumpSuit &&
                          leadSuit &&
                          leadSuit !== trumpSuit &&
                          play.card.suit === trumpSuit
                        );
                        const seatLabel = SEAT_LABELS[play.playerId as Seat] ?? play.playerName;
                        const roleLabel = pIdx === 0 ? "الافتتاح" : isTrumpCut ? "قطع طرنيب" : "ملاحق";

                        return (
                          <View key={`play-${pIdx}`} style={styles.playSlot}>
                            <MiniCard
                              card={play.card}
                              isWinner={isWinnerCard}
                              isTrumpCut={isTrumpCut}
                            />
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.playPlayerName,
                                isWinnerCard && styles.playPlayerNameWinner,
                                {
                                  color: isWinnerCard
                                    ? isTactile
                                      ? appTheme.colors.goldDeep
                                      : appTheme.colors.goldPale
                                    : appTheme.colors.mintPale,
                                },
                              ]}
                            >
                              {play.playerName}
                            </Text>
                            <Text numberOfLines={1} style={[styles.playSeatLabel, isTactile && { color: appTheme.colors.mint }]}>
                              {seatLabel}
                            </Text>
                            <Text style={[styles.playRoleLabel, { color: appTheme.colors.goldPale }]}>{roleLabel}</Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          {/* Footer */}
          <View
            style={[
              styles.footer,
              { backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine },
              isTactile && { borderTopColor: appTheme.surfaces.divider },
            ]}
          >
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="العودة للمباراة"
              style={[
                styles.doneBtn,
                { backgroundColor: appTheme.colors.gold },
                isTactile && {
                  borderWidth: appTheme.style.cardBorderWidth,
                  borderBottomWidth: 3,
                  borderColor: appTheme.style.cardBorderColor,
                  borderBottomColor: appTheme.colors.goldDeep,
                },
              ]}
            >
              <Text style={[styles.doneBtnText, { color: isTactile ? appTheme.colors.night : appTheme.colors.moss }]}>العودة للمباراة</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 440,
    maxHeight: "82%",
    backgroundColor: APP_COLORS.ink,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "rgba(227, 179, 65, 0.45)",
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 24,
  },
  header: {
    flexDirection: arabicRow(),
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.14)",
    backgroundColor: "#134939",
  },
  headerTitles: {
    flex: 1,
    alignItems: "flex-start",
  },
  title: {
    color: APP_COLORS.cream,
    fontSize: 18,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  trumpSubtitle: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    marginTop: 3,
    writingDirection: "rtl",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255, 255, 255, 0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: APP_COLORS.cream,
    fontSize: 22,
    lineHeight: 25,
    fontWeight: "700",
  },
  body: {
    // ارتفاعات محددة بدل flex:1 — داخل بطاقة بلا ارتفاع ثابت ينهار
    // الـ ScrollView لصفر على أندرويد فينهار الجسم كاملًا (سجل فارغ).
    minHeight: 240,
    maxHeight: 430,
  },
  bodyContent: {
    padding: 14,
    gap: 12,
  },
  emptyState: {
    paddingVertical: 36,
    alignItems: "center",
    gap: 8,
  },
  emptyIcon: {
    fontSize: 42,
  },
  emptyTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  emptyText: {
    color: APP_COLORS.mint,
    fontSize: 12,
    textAlign: "center",
    lineHeight: 18,
    paddingHorizontal: 20,
    writingDirection: "rtl",
  },
  trickRowCard: {
    backgroundColor: "rgba(255, 255, 255, 0.07)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.12)",
    padding: 10,
    gap: 10,
  },
  trickRowHeader: {
    flexDirection: arabicRow(),
    justifyContent: "space-between",
    alignItems: "center",
  },
  trickSummary: {
    gap: 3,
    paddingHorizontal: 2,
  },
  trickSummaryText: {
    color: APP_COLORS.mintPale,
    fontSize: 10,
    lineHeight: 15,
    writingDirection: "rtl",
  },
  trickNumberBadge: {
    backgroundColor: APP_COLORS.gold,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  trickNumberText: {
    color: APP_COLORS.moss,
    fontWeight: "900",
    fontSize: 12,
  },
  winnerPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  winnerPillTeam0: {
    backgroundColor: "rgba(88, 214, 141, 0.18)",
    borderColor: "#58D68D",
  },
  winnerPillTeam1: {
    backgroundColor: "rgba(248, 113, 113, 0.18)",
    borderColor: "#F87171",
  },
  winnerPillText: {
    color: APP_COLORS.cream,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  playsRow: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "flex-end",
    paddingTop: 4,
  },
  playSlot: {
    alignItems: "center",
    width: 66,
  },
  miniCard: {
    width: 44,
    height: 60,
    backgroundColor: APP_COLORS.parchment,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "#D2D6DC",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 4,
    position: "relative",
  },
  miniCardWinner: {
    borderColor: APP_COLORS.gold,
    borderWidth: 2,
    backgroundColor: "#FFFFF0",
    shadowColor: APP_COLORS.gold,
    shadowOpacity: 0.6,
    shadowRadius: 6,
    elevation: 8,
  },
  winnerBadge: {
    position: "absolute",
    top: -10,
    alignSelf: "center",
  },
  winnerBadgeIcon: {
    fontSize: 12,
  },
  miniCardRank: {
    fontSize: 13,
    fontWeight: "900",
  },
  miniCardSuit: {
    fontSize: 16,
    marginTop: -2,
  },
  trumpPip: {
    position: "absolute",
    bottom: 2,
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: APP_COLORS.gold,
  },
  playPlayerName: {
    color: APP_COLORS.mintPale,
    fontSize: 10,
    fontWeight: "700",
    marginTop: 4,
    textAlign: "center",
  },
  playPlayerNameWinner: {
    fontWeight: "900",
  },
  playSeatLabel: {
    color: "#8FA69A",
    fontSize: 9,
    marginTop: 1,
    textAlign: "center",
  },
  playRoleLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 8,
    marginTop: 1,
    textAlign: "center",
  },
  footer: {
    padding: 12,
    borderTopWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.12)",
    backgroundColor: "#134939",
  },
  doneBtn: {
    backgroundColor: APP_COLORS.gold,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: "center",
  },
  doneBtnText: {
    color: APP_COLORS.moss,
    fontWeight: "900",
    fontSize: 14,
  },
});
