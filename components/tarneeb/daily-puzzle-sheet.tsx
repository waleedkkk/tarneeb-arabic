import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { rankLabel, suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { PUZZLE_BANK } from "@/lib/tarneeb/puzzles/bank";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";
import type { PuzzleKind, PuzzleOption, PuzzleSubmissionResult, TarneebPuzzle } from "@/lib/tarneeb/puzzles/types";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import type { Card, Suit } from "@/lib/tarneeb/types";
import { SUITS } from "@/lib/tarneeb/types";
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RoyalBadgeArt } from "./royal-icons";

export interface DailyPuzzleSheetProps {
  visible: boolean;
  onClose: () => void;
}

const KIND_LABELS: Record<PuzzleKind, string> = {
  play: "لعب ورقة",
  bid: "قرار مزايدة",
  trump: "اختيار طرنيب",
};

function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

export function DailyPuzzleSheet({ visible, onClose }: DailyPuzzleSheetProps) {
  const appTheme = useAppTheme();
  const { dailyPuzzle, xpRewards, summary, isSolved, submitAnswer } = usePuzzles();
  const [tab, setTab] = useState<"daily" | "archive">("daily");
  const [activePuzzle, setActivePuzzle] = useState<TarneebPuzzle>(dailyPuzzle);
  const [isDailyMode, setIsDailyMode] = useState(true);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [result, setResult] = useState<PuzzleSubmissionResult | null>(null);
  const [wrongOptionIds, setWrongOptionIds] = useState<string[]>([]);

  useEffect(() => {
    if (visible) {
      setTab("daily");
      setActivePuzzle(dailyPuzzle);
      setIsDailyMode(true);
      setSelectedOptionId(null);
      setResult(null);
      setWrongOptionIds([]);
    }
  }, [visible, dailyPuzzle]);

  const openPuzzle = (puzzle: TarneebPuzzle, dailyMode: boolean) => {
    setActivePuzzle(puzzle);
    setIsDailyMode(dailyMode);
    setSelectedOptionId(null);
    setResult(null);
    setWrongOptionIds([]);
    setTab("daily");
  };

  const handleChoose = (option: PuzzleOption) => {
    if (result?.correct) return;
    setSelectedOptionId(option.id);
    const submission = submitAnswer(activePuzzle.id, option.id, isDailyMode);
    setResult(submission);
    if (!submission.correct) {
      setWrongOptionIds((prev) => (prev.includes(option.id) ? prev : [...prev, option.id]));
    }
  };

  const nextUnsolvedFromArchive = () => {
    const next = PUZZLE_BANK.find((p) => p.id !== activePuzzle.id && !isSolved(p.id))
      ?? PUZZLE_BANK.find((p) => p.id !== activePuzzle.id);
    if (next) openPuzzle(next, next.id === dailyPuzzle.id);
  };

  const puzzleAlreadySolved = isSolved(activePuzzle.id);
  const showSolvedState = result?.correct === true;

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق لغز اليوم"
          style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
          onPress={onClose}
        />
        <View style={[styles.sheet, { backgroundColor: appTheme.chrome.modalSheetBg }, WEB_MODAL_SHEET_FRAME]}>
          <View style={styles.handle} />
          <View style={styles.header}>
            <View style={styles.headerTitles}>
              <View style={styles.titleRow}>
                <RoyalBadgeArt source={getHubIconAsset("puzzle")} fallback="🧩" size={22} />
                <Text style={styles.title}>لغز اليوم</Text>
              </View>
              <Text style={styles.subtitle}>
                تحدٍ تكتيكي يومي في طرنيب لتقوية قرارات اللعب والمزايدة والحكم
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق"
              hitSlop={TOUCH_SLOP}
              onPress={onClose}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>×</Text>
            </Pressable>
          </View>

          <View style={styles.summaryBar}>
            <View style={styles.summaryPill}>
              <View style={styles.summaryStreakRow}>
                <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={15} />
                <Text style={styles.summaryValue}>{summary.streak}</Text>
              </View>
              <Text style={styles.summaryLabel}>سلسلة الألغاز</Text>
            </View>
            <View style={styles.summaryPill}>
              <Text style={styles.summaryValue}>{summary.solvedCount}/{summary.totalPuzzles}</Text>
              <Text style={styles.summaryLabel}>ألغاز محلولة</Text>
            </View>
            <View style={[styles.summaryPill, summary.dailySolved && styles.summaryPillDone]}>
              <Text style={styles.summaryValue}>
                {summary.dailySolved ? "تم ✓" : `+${xpRewards.dailyFirstTry} XP`}
              </Text>
              <Text style={styles.summaryLabel}>مكافأة اليوم</Text>
            </View>
          </View>

          <View style={styles.tabRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="عرض لغز اليوم"
              onPress={() => openPuzzle(dailyPuzzle, true)}
              style={[styles.tabButton, tab === "daily" && isDailyMode && styles.tabButtonActive]}
            >
              <Text style={[styles.tabText, tab === "daily" && isDailyMode && styles.tabTextActive]}>
                لغز اليوم
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="عرض أرشيف الألغاز"
              onPress={() => setTab("archive")}
              style={[styles.tabButton, (tab === "archive" || !isDailyMode) && styles.tabButtonActive]}
            >
              <Text style={[styles.tabText, (tab === "archive" || !isDailyMode) && styles.tabTextActive]}>
                أرشيف الألغاز ({PUZZLE_BANK.length})
              </Text>
            </Pressable>
          </View>

          {tab === "archive" ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.archiveList}>
              {PUZZLE_BANK.map((puzzle) => {
                const solved = isSolved(puzzle.id);
                const isToday = puzzle.id === dailyPuzzle.id;
                return (
                  <Pressable
                    key={puzzle.id}
                    accessibilityRole="button"
                    accessibilityLabel={`فتح اللغز ${puzzle.index}: ${puzzle.title}`}
                    onPress={() => openPuzzle(puzzle, isToday)}
                    style={({ pressed }) => [
                      styles.archiveRow,
                      solved && styles.archiveRowSolved,
                      isToday && styles.archiveRowToday,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.archiveMeta}>
                      <Text style={styles.archiveTitle} numberOfLines={1}>
                        {puzzle.index}. {puzzle.title} {isToday ? "· اليوم" : ""}
                      </Text>
                      <View style={styles.archivePills}>
                        <Text style={styles.smallPill}>{KIND_LABELS[puzzle.kind]}</Text>
                        <Text style={styles.smallPill}>{puzzle.difficulty}</Text>
                      </View>
                    </View>
                    <Text style={[styles.archiveStatus, solved && styles.archiveStatusDone]}>
                      {solved ? "محلول ✓" : `+${isToday ? xpRewards.dailyFirstTry : xpRewards.archive} XP`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.puzzleContent}>
              <View style={styles.puzzleMetaRow}>
                <View style={styles.puzzleBadges}>
                  <Text style={styles.kindBadge}>{KIND_LABELS[activePuzzle.kind]}</Text>
                  <Text style={styles.diffBadge}>{activePuzzle.difficulty}</Text>
                  {activePuzzle.trumpSuit && (
                    <Text style={[styles.trumpBadge, { backgroundColor: appTheme.colors.pine }, isRedSuit(activePuzzle.trumpSuit) && styles.trumpBadgeRed]}>
                      الطرنيب: {suitSymbol(activePuzzle.trumpSuit)} {suitName(activePuzzle.trumpSuit)}
                    </Text>
                  )}
                </View>
                {puzzleAlreadySolved && !showSolvedState && (
                  <Text style={styles.alreadySolvedTag}>محلول سابقًا ✓</Text>
                )}
              </View>

              <Text style={styles.puzzleTitle}>{activePuzzle.title}</Text>
              {activePuzzle.bidSummary && (
                <Text style={styles.bidSummaryPill}>{activePuzzle.bidSummary}</Text>
              )}
              <Text style={styles.situationText}>{activePuzzle.situation}</Text>

              {activePuzzle.kind === "play" && activePuzzle.tablePlays && activePuzzle.tablePlays.length > 0 && (
                <View style={[styles.feltBox, { backgroundColor: appTheme.chrome.hudPodBg }]}>
                  <Text style={styles.boxLabel}>الأوراق على الطاولة</Text>
                  <View style={styles.tablePlaysRow}>
                    {activePuzzle.tablePlays.map((play, idx) => (
                      <View
                        key={`${play.card.id}-${idx}`}
                        style={[styles.tablePlaySlot, play.isPartner && styles.tablePlaySlotPartner]}
                      >
                        <Text style={[styles.tableSeatLabel, play.isPartner && styles.tableSeatPartner]}>
                          {play.seatLabel}
                        </Text>
                        <MiniCard card={play.card} />
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {activePuzzle.kind !== "play" && (
                <View style={styles.handBox}>
                  <Text style={styles.boxLabel}>أوراقك (13 ورقة)</Text>
                  <View style={styles.suitRows}>
                    {SUITS.map((suit) => {
                      const cards = activePuzzle.hand
                        .filter((card) => card.suit === suit)
                        .sort((a, b) => b.rank - a.rank);
                      return (
                        <View key={suit} style={[styles.suitRow, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                          <Text style={[styles.suitRowHead, isRedSuit(suit) && styles.redText]}>
                            {suitSymbol(suit)} ({cards.length})
                          </Text>
                          <Text style={styles.suitRowCards}>
                            {cards.length > 0 ? cards.map((card) => rankLabel(card.rank)).join("  ") : "فراغ"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              <Text style={styles.promptText}>{activePuzzle.prompt}</Text>

              <View style={activePuzzle.kind === "play" ? styles.cardOptionsRow : styles.buttonOptionsGrid}>
                {activePuzzle.options.map((option) => {
                  const isCorrectSelected = showSolvedState && option.id === activePuzzle.correctOptionId;
                  const isWrongTried = wrongOptionIds.includes(option.id);
                  const isSelected = selectedOptionId === option.id;

                  if (activePuzzle.kind === "play" && option.card) {
                    return (
                      <Pressable
                        key={option.id}
                        accessibilityRole="button"
                        accessibilityLabel={`لعب الورقة ${option.label}`}
                        disabled={showSolvedState}
                        onPress={() => handleChoose(option)}
                        style={({ pressed }) => [
                          styles.playCardOption,
                          isCorrectSelected && styles.optionCorrect,
                          isWrongTried && styles.optionWrong,
                          pressed && !showSolvedState && styles.pressed,
                        ]}
                      >
                        <MiniCard card={option.card} large />
                      </Pressable>
                    );
                  }

                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      accessibilityLabel={`اختيار ${option.label}`}
                      disabled={showSolvedState}
                      onPress={() => handleChoose(option)}
                      style={({ pressed }) => [
                        styles.choiceButton,
                        isCorrectSelected && styles.optionCorrect,
                        isWrongTried && styles.optionWrong,
                        isSelected && !result && styles.choiceSelected,
                        pressed && !showSolvedState && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceButtonText,
                          option.suit && isRedSuit(option.suit) && styles.redChoiceText,
                          isCorrectSelected && styles.choiceCorrectText,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {result && !result.correct && (
                <View style={styles.feedbackWrong}>
                  <Text style={styles.feedbackWrongTitle}>اختيار غير دقيق — حاول مجددًا</Text>
                  <Text style={styles.feedbackBody}>💡 تلميح: {activePuzzle.hint}</Text>
                </View>
              )}

              {showSolvedState && (
                <View style={styles.feedbackCorrect}>
                  <View style={styles.feedbackCorrectHead}>
                    <Text style={styles.feedbackCorrectTitle}>إجابة صحيحة ✓</Text>
                    {result.xpAwarded > 0 && (
                      <Text style={styles.xpAwardPill}>+{result.xpAwarded} XP</Text>
                    )}
                  </View>
                  <Text style={styles.feedbackBody}>{activePuzzle.explanation}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="لغز آخر من الأرشيف"
                    onPress={nextUnsolvedFromArchive}
                    style={({ pressed }) => [styles.nextArchiveButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.nextArchiveText}>جرّب لغزًا آخر من الأرشيف</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق والعودة للرئيسية"
            onPress={onClose}
            style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
          >
            <Text style={styles.doneText}>العودة</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function MiniCard({ card, large = false }: { card: Card; large?: boolean }) {
  const red = isRedSuit(card.suit);
  return (
    <View style={[styles.miniCard, large && styles.miniCardLarge]}>
      <Text style={[styles.miniCardRank, large && styles.miniCardRankLarge, red && styles.redCardInk]}>
        {rankLabel(card.rank)}
      </Text>
      <Text style={[styles.miniCardSuit, large && styles.miniCardSuitLarge, red && styles.redCardInk]}>
        {suitSymbol(card.suit)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    padding: 12,
    direction: "ltr",
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(3,20,14,0.82)",
  },
  sheet: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "90%",
    alignSelf: "center",
    backgroundColor: "#0D2F24",
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    padding: 16,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,248,231,0.28)",
    alignSelf: "center",
    marginBottom: 10,
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 10,
  },
  headerTitles: {
    flex: 1,
    alignItems: "stretch",
  },
  titleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 7,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 20,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  subtitle: {
    color: APP_COLORS.mint,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: "rgba(255,248,231,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: {
    color: APP_COLORS.cream,
    fontSize: 22,
    lineHeight: 24,
    fontWeight: "700",
  },
  summaryBar: {
    flexDirection: arabicRow(),
    gap: 8,
    marginBottom: 10,
  },
  summaryPill: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 7,
    paddingHorizontal: 6,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
    alignItems: "center",
  },
  summaryPillDone: {
    backgroundColor: "rgba(110,231,183,0.14)",
    borderColor: "rgba(110,231,183,0.5)",
  },
  summaryStreakRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  summaryValue: {
    color: APP_COLORS.goldPale,
    fontSize: 13,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  summaryLabel: {
    color: APP_COLORS.mint,
    fontSize: 10,
    marginTop: 2,
    writingDirection: "rtl",
  },
  tabRow: {
    flexDirection: arabicRow(),
    gap: 8,
    marginBottom: 12,
  },
  tabButton: {
    flex: 1,
    minHeight: 36,
    borderRadius: 11,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  tabButtonActive: {
    backgroundColor: "rgba(227,179,65,0.2)",
    borderColor: APP_COLORS.gold,
  },
  tabText: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  tabTextActive: {
    color: APP_COLORS.goldPale,
    fontWeight: "900",
  },
  puzzleContent: {
    gap: 10,
    paddingBottom: 10,
  },
  puzzleMetaRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  puzzleBadges: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 6,
    flex: 1,
  },
  kindBadge: {
    color: APP_COLORS.night,
    backgroundColor: APP_COLORS.gold,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  diffBadge: {
    color: APP_COLORS.mintPale,
    backgroundColor: "rgba(255,248,231,0.1)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  trumpBadge: {
    color: APP_COLORS.cream,
    backgroundColor: "rgba(22,98,74,0.7)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  trumpBadgeRed: {
    color: "#FCA5A5",
  },
  alreadySolvedTag: {
    color: "#6EE7B7",
    fontSize: 11,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  puzzleTitle: {
    color: APP_COLORS.cream,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  bidSummaryPill: {
    alignSelf: "flex-end",
    color: APP_COLORS.goldPale,
    backgroundColor: "rgba(227,179,65,0.12)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.35)",
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 11,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  situationText: {
    color: APP_COLORS.mintPale,
    fontSize: 13,
    lineHeight: 20,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  feltBox: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: "rgba(20,83,61,0.65)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.3)",
    gap: 8,
  },
  handBox: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.16)",
    gap: 8,
  },
  boxLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  tablePlaysRow: {
    flexDirection: arabicRow(),
    justifyContent: "center",
    gap: 12,
    flexWrap: "wrap",
  },
  tablePlaySlot: {
    alignItems: "center",
    gap: 4,
    padding: 6,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  tablePlaySlotPartner: {
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.6)",
    backgroundColor: "rgba(227,179,65,0.12)",
  },
  tableSeatLabel: {
    color: APP_COLORS.mintPale,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  tableSeatPartner: {
    color: APP_COLORS.goldPale,
  },
  miniCard: {
    width: 48,
    height: 64,
    borderRadius: 9,
    backgroundColor: "#FFFDF7",
    borderWidth: 1,
    borderColor: "#D8CFB8",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  miniCardLarge: {
    width: 66,
    height: 88,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  miniCardRank: {
    color: "#111827",
    fontSize: 16,
    fontWeight: "900",
  },
  miniCardRankLarge: {
    fontSize: 22,
  },
  miniCardSuit: {
    color: "#111827",
    fontSize: 18,
    lineHeight: 20,
  },
  miniCardSuitLarge: {
    fontSize: 24,
    lineHeight: 26,
  },
  redCardInk: {
    color: "#C81E1E",
  },
  suitRows: {
    gap: 6,
  },
  suitRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: "rgba(14,59,46,0.5)",
  },
  suitRowHead: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
    minWidth: 52,
    textAlign: rtlTextAlign(),
  },
  redText: {
    color: "#FCA5A5",
  },
  suitRowCards: {
    flex: 1,
    color: APP_COLORS.mintPale,
    fontSize: 13,
    fontWeight: "800",
    textAlign: "left",
    writingDirection: "ltr",
  },
  promptText: {
    color: APP_COLORS.goldPale,
    fontSize: 14,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 2,
  },
  cardOptionsRow: {
    flexDirection: arabicRow(),
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  playCardOption: {
    padding: 4,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: "transparent",
  },
  buttonOptionsGrid: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
  },
  choiceButton: {
    flexBasis: "47%",
    flexGrow: 1,
    minHeight: 46,
    borderRadius: 13,
    backgroundColor: "rgba(255,248,231,0.1)",
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.45)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  choiceSelected: {
    borderColor: APP_COLORS.gold,
  },
  choiceButtonText: {
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  redChoiceText: {
    color: "#FCA5A5",
  },
  choiceCorrectText: {
    color: "#6EE7B7",
  },
  optionCorrect: {
    borderColor: "#34D399",
    backgroundColor: "rgba(52,211,153,0.2)",
  },
  optionWrong: {
    borderColor: "#F87171",
    backgroundColor: "rgba(248,113,113,0.16)",
    opacity: 0.72,
  },
  feedbackWrong: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: "rgba(211,47,47,0.16)",
    borderWidth: 1,
    borderColor: "rgba(248,113,113,0.5)",
    gap: 4,
  },
  feedbackWrongTitle: {
    color: "#FCA5A5",
    fontSize: 13,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  feedbackCorrect: {
    borderRadius: 14,
    padding: 12,
    backgroundColor: "rgba(16,185,129,0.16)",
    borderWidth: 1,
    borderColor: "rgba(52,211,153,0.6)",
    gap: 8,
  },
  feedbackCorrectHead: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  feedbackCorrectTitle: {
    color: "#6EE7B7",
    fontSize: 14,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  xpAwardPill: {
    color: APP_COLORS.night,
    backgroundColor: APP_COLORS.gold,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 11,
    fontWeight: "900",
  },
  feedbackBody: {
    color: APP_COLORS.cream,
    fontSize: 12,
    lineHeight: 19,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  nextArchiveButton: {
    minHeight: 38,
    borderRadius: 11,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  nextArchiveText: {
    color: APP_COLORS.night,
    fontSize: 12,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  archiveList: {
    gap: 8,
    paddingBottom: 10,
  },
  archiveRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 13,
    padding: 11,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
  },
  archiveRowSolved: {
    borderColor: "rgba(52,211,153,0.45)",
    backgroundColor: "rgba(16,185,129,0.09)",
  },
  archiveRowToday: {
    borderColor: APP_COLORS.gold,
  },
  archiveMeta: {
    flex: 1,
    alignItems: "stretch",
    gap: 4,
  },
  archiveTitle: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  archivePills: {
    flexDirection: arabicRow(),
    gap: 6,
  },
  smallPill: {
    color: APP_COLORS.mintPale,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  archiveStatus: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  archiveStatusDone: {
    color: "#6EE7B7",
  },
  doneButton: {
    minHeight: 42,
    borderRadius: 13,
    backgroundColor: "rgba(255,248,231,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  doneText: {
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  pressed: {
    opacity: 0.78,
  },
});
