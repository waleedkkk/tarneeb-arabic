import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { rankLabel, suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { useOptionalGame } from "@/lib/tarneeb/game-context";
import { getPuzzleById, PUZZLE_BANK } from "@/lib/tarneeb/puzzles/bank";
import { usePuzzles } from "@/lib/tarneeb/puzzles/puzzle-context";
import type { PuzzleKind, PuzzleOption, PuzzleSubmissionResult, TarneebPuzzle } from "@/lib/tarneeb/puzzles/types";
import { trackTelemetryMilestone } from "@/lib/tarneeb/telemetry";
import { FOUR_COLOR_ON_DARK_TOKENS, FOUR_COLOR_SUIT_TOKENS } from "@/lib/tarneeb/themes";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import type { Card, Suit } from "@/lib/tarneeb/types";
import { SUITS } from "@/lib/tarneeb/types";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RoyalBadgeArt } from "./royal-icons";

export interface DailyPuzzleSheetProps {
  visible: boolean;
  onClose: () => void;
  initialPuzzleId?: string | null;
}

const KIND_LABELS: Record<PuzzleKind, string> = {
  play: "لعب ورقة",
  bid: "قرار مزايدة",
  trump: "اختيار طرنيب",
};

function isRedSuit(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function getPuzzleSuitColor(
  suit: Suit,
  fourColorDeck: boolean,
  onLightCard: boolean,
  isTactile: boolean,
  dangerText: string,
): string | undefined {
  if (onLightCard) {
    return fourColorDeck ? FOUR_COLOR_SUIT_TOKENS[suit] : undefined;
  }
  if (fourColorDeck && suit === "clubs") {
    return isTactile ? FOUR_COLOR_SUIT_TOKENS.clubs : FOUR_COLOR_ON_DARK_TOKENS.clubs;
  }
  if (fourColorDeck && suit === "diamonds") {
    return isTactile ? FOUR_COLOR_SUIT_TOKENS.diamonds : FOUR_COLOR_ON_DARK_TOKENS.diamonds;
  }
  return isRedSuit(suit) ? dangerText : undefined;
}

export function DailyPuzzleSheet({ visible, onClose, initialPuzzleId = null }: DailyPuzzleSheetProps) {
  const appTheme = useAppTheme();
  const fourColorDeck = useOptionalGame()?.settings.fourColorDeck ?? false;
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const goodText = isTactile ? appTheme.colors.slate : "#6EE7B7";
  const dangerText = isTactile ? appTheme.colors.dangerSoft : "#FCA5A5";
  const goodBg = isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(16,185,129,0.16)";
  const goodBorder = isTactile ? appTheme.chrome.memberActiveBorder : "rgba(52,211,153,0.6)";
  const { dailyPuzzle: dailyPuzzleMeta, xpRewards, summary, isSolved, submitAnswer } = usePuzzles();
  const dailyPuzzle = useMemo<TarneebPuzzle>(
    () => getPuzzleById(dailyPuzzleMeta.id) ?? PUZZLE_BANK[0],
    [dailyPuzzleMeta.id],
  );
  const [tab, setTab] = useState<"daily" | "archive">("daily");
  const [activePuzzle, setActivePuzzle] = useState<TarneebPuzzle>(dailyPuzzle);
  const [isDailyMode, setIsDailyMode] = useState(true);
  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [result, setResult] = useState<PuzzleSubmissionResult | null>(null);
  const [wrongOptionIds, setWrongOptionIds] = useState<string[]>([]);

  useEffect(() => {
    if (visible) {
      const target = (initialPuzzleId ? getPuzzleById(initialPuzzleId) : null) ?? dailyPuzzle;
      setTab("daily");
      setActivePuzzle(target);
      setIsDailyMode(target.id === dailyPuzzle.id);
      setSelectedOptionId(null);
      setResult(null);
      setWrongOptionIds([]);
    }
  }, [visible, initialPuzzleId, dailyPuzzle]);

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
    if (submission.correct) {
      void trackTelemetryMilestone("training_puzzle_solved");
    } else {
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
  const subtleCardBg = isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)";
  const subtleCardBorder = isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.14)";

  return (
    <Modal transparent visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق لغز اليوم"
          style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}
          onPress={onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: appTheme.chrome.modalSheetBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
              borderWidth: isTactile ? 1.5 : 1,
              borderBottomWidth: isTactile ? 4 : 1,
            },
            WEB_MODAL_SHEET_FRAME,
          ]}
        >
          <View style={[styles.handle, { backgroundColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.28)" }]} />
          <View style={styles.header}>
            <View style={styles.headerTitles}>
              <View style={styles.titleRow}>
                <RoyalBadgeArt source={getHubIconAsset("puzzle")} fallback="🧩" size={22} />
                <Text style={[styles.title, { color: accentText }]}>لغز اليوم</Text>
              </View>
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
                تحدٍ تكتيكي يومي في طرنيب لتقوية قرارات اللعب والمزايدة والحكم
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="إغلاق"
              hitSlop={TOUCH_SLOP}
              onPress={onClose}
              style={[
                styles.closeButton,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.12)",
                  borderWidth: isTactile ? 1 : 0,
                  borderColor: appTheme.surfaces.divider,
                },
              ]}
            >
              <Text style={[styles.closeText, { color: appTheme.colors.cream }]}>×</Text>
            </Pressable>
          </View>

          <View style={styles.summaryBar}>
            <View style={[styles.summaryPill, { backgroundColor: subtleCardBg, borderColor: subtleCardBorder }]}>
              <View style={styles.summaryStreakRow}>
                <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={15} />
                <Text style={[styles.summaryValue, { color: accentText }]}>{summary.streak}</Text>
              </View>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>سلسلة الألغاز</Text>
            </View>
            <View style={[styles.summaryPill, { backgroundColor: subtleCardBg, borderColor: subtleCardBorder }]}>
              <Text style={[styles.summaryValue, { color: accentText }]}>{summary.solvedCount}/{summary.totalPuzzles}</Text>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>ألغاز محلولة</Text>
            </View>
            <View
              style={[
                styles.summaryPill,
                { backgroundColor: subtleCardBg, borderColor: subtleCardBorder },
                summary.dailySolved && [styles.summaryPillDone, { backgroundColor: goodBg, borderColor: goodBorder }],
              ]}
            >
              <Text style={[styles.summaryValue, !summary.dailySolved && styles.ltrToken, { color: summary.dailySolved ? goodText : accentText }]}>
                {summary.dailySolved ? "تم ✓" : `\u2066+${xpRewards.dailyFirstTry} XP\u2069`}
              </Text>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>مكافأة اليوم</Text>
            </View>
          </View>

          <View style={styles.tabRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="عرض لغز اليوم"
              onPress={() => openPuzzle(dailyPuzzle, true)}
              style={[
                styles.tabButton,
                { backgroundColor: subtleCardBg, borderColor: subtleCardBorder },
                tab === "daily" && isDailyMode && [
                  styles.tabButtonActive,
                  {
                    backgroundColor: appTheme.surfaces.accentSoft,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                    borderBottomWidth: isTactile ? 3 : 1,
                  },
                ],
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: appTheme.colors.mintPale },
                  tab === "daily" && isDailyMode && [styles.tabTextActive, { color: accentText }],
                ]}
              >
                لغز اليوم
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="عرض أرشيف الألغاز"
              onPress={() => setTab("archive")}
              style={[
                styles.tabButton,
                { backgroundColor: subtleCardBg, borderColor: subtleCardBorder },
                (tab === "archive" || !isDailyMode) && [
                  styles.tabButtonActive,
                  {
                    backgroundColor: appTheme.surfaces.accentSoft,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
                    borderBottomWidth: isTactile ? 3 : 1,
                  },
                ],
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  { color: appTheme.colors.mintPale },
                  (tab === "archive" || !isDailyMode) && [styles.tabTextActive, { color: accentText }],
                ]}
              >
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
                      {
                        backgroundColor: subtleCardBg,
                        borderColor: subtleCardBorder,
                        borderWidth: isTactile ? 1.5 : 1,
                        borderBottomWidth: isTactile ? 3 : 1,
                      },
                      solved && [styles.archiveRowSolved, { backgroundColor: goodBg, borderColor: goodBorder }],
                      isToday && [styles.archiveRowToday, { borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold }],
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.archiveMeta}>
                      <Text style={[styles.archiveTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
                        {puzzle.index}. {puzzle.title} {isToday ? "· اليوم" : ""}
                      </Text>
                      <View style={styles.archivePills}>
                        <Text style={[styles.smallPill, { color: appTheme.colors.mintPale, backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                          {KIND_LABELS[puzzle.kind]}
                        </Text>
                        <Text style={[styles.smallPill, { color: appTheme.colors.mintPale, backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                          {puzzle.difficulty}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.archiveStatus, !solved && styles.ltrToken, { color: accentText }, solved && [styles.archiveStatusDone, { color: goodText }]]}>
                      {solved ? "محلول ✓" : `\u2066+${isToday ? xpRewards.dailyFirstTry : xpRewards.archive} XP\u2069`}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.puzzleContent}>
              <View style={styles.puzzleMetaRow}>
                <View style={styles.puzzleBadges}>
                  <Text style={[styles.kindBadge, { color: appTheme.colors.night, backgroundColor: appTheme.colors.gold }]}>
                    {KIND_LABELS[activePuzzle.kind]}
                  </Text>
                  <Text style={[styles.diffBadge, { color: appTheme.colors.mintPale, backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.1)" }]}>
                    {activePuzzle.difficulty}
                  </Text>
                  {activePuzzle.trumpSuit && (
                    <Text
                      style={[
                        styles.trumpBadge,
                        {
                          color:
                            getPuzzleSuitColor(activePuzzle.trumpSuit, fourColorDeck, false, isTactile, dangerText)
                            ?? appTheme.colors.cream,
                          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
                          borderColor: appTheme.surfaces.accentBorder,
                        },
                      ]}
                    >
                      الطرنيب: {suitSymbol(activePuzzle.trumpSuit)} {suitName(activePuzzle.trumpSuit)}
                    </Text>
                  )}
                </View>
                {puzzleAlreadySolved && !showSolvedState && (
                  <Text style={[styles.alreadySolvedTag, { color: goodText }]}>محلول سابقًا ✓</Text>
                )}
              </View>

              <Text style={[styles.puzzleTitle, { color: appTheme.colors.cream }]}>{activePuzzle.title}</Text>
              {activePuzzle.bidSummary && (
                <Text style={[styles.bidSummaryPill, { color: accentText, backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder }]}>
                  {activePuzzle.bidSummary}
                </Text>
              )}
              <Text style={[styles.situationText, { color: appTheme.colors.mintPale }]}>{activePuzzle.situation}</Text>

              {activePuzzle.kind === "play" && activePuzzle.tablePlays && activePuzzle.tablePlays.length > 0 && (
                <View
                  style={[
                    styles.feltBox,
                    {
                      backgroundColor: appTheme.chrome.hudPodBg,
                      borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                      borderWidth: isTactile ? 1.5 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.boxLabel, { color: accentText }]}>الأوراق على الطاولة</Text>
                  <View style={styles.tablePlaysRow}>
                    {activePuzzle.tablePlays.map((play, idx) => (
                      <View
                        key={`${play.card.id}-${idx}`}
                        style={[
                          styles.tablePlaySlot,
                          { backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(0,0,0,0.18)" },
                          play.isPartner && [
                            styles.tablePlaySlotPartner,
                            { borderColor: appTheme.colors.gold, backgroundColor: appTheme.surfaces.accentSoft },
                          ],
                        ]}
                      >
                        <Text style={[styles.tableSeatLabel, { color: appTheme.colors.mintPale }, play.isPartner && [styles.tableSeatPartner, { color: accentText }]]}>
                          {play.seatLabel}
                        </Text>
                        <MiniCard card={play.card} fourColorDeck={fourColorDeck} />
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {activePuzzle.kind !== "play" && (
                <View
                  style={[
                    styles.handBox,
                    {
                      backgroundColor: subtleCardBg,
                      borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.16)",
                      borderWidth: isTactile ? 1.5 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.boxLabel, { color: accentText }]}>أوراقك (13 ورقة)</Text>
                  <View style={styles.suitRows}>
                    {SUITS.map((suit) => {
                      const cards = activePuzzle.hand
                        .filter((card) => card.suit === suit)
                        .sort((a, b) => b.rank - a.rank);
                      const suitInk = getPuzzleSuitColor(suit, fourColorDeck, false, isTactile, dangerText);
                      return (
                        <View key={suit} style={[styles.suitRow, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]}>
                          <Text style={[styles.suitRowHead, { color: suitInk ?? appTheme.colors.cream }]}>
                            {suitSymbol(suit)} ({cards.length})
                          </Text>
                          <Text style={[styles.suitRowCards, { color: appTheme.colors.mintPale }]}>
                            {cards.length > 0 ? cards.map((card) => rankLabel(card.rank)).join("  ") : "فراغ"}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              <Text style={[styles.promptText, { color: accentText }]}>{activePuzzle.prompt}</Text>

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
                          isCorrectSelected && [styles.optionCorrect, { borderColor: goodBorder, backgroundColor: goodBg }],
                          isWrongTried && styles.optionWrong,
                          pressed && !showSolvedState && styles.pressed,
                        ]}
                      >
                        <MiniCard card={option.card} large fourColorDeck={fourColorDeck} />
                      </Pressable>
                    );
                  }

                  const optionSuitInk = option.suit
                    ? getPuzzleSuitColor(option.suit, fourColorDeck, false, isTactile, dangerText)
                    : undefined;

                  return (
                    <Pressable
                      key={option.id}
                      accessibilityRole="button"
                      accessibilityLabel={`اختيار ${option.label}`}
                      disabled={showSolvedState}
                      onPress={() => handleChoose(option)}
                      style={({ pressed }) => [
                        styles.choiceButton,
                        {
                          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.1)",
                          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                          borderBottomWidth: isTactile ? 3 : 1.5,
                        },
                        isCorrectSelected && [styles.optionCorrect, { borderColor: goodBorder, backgroundColor: goodBg }],
                        isWrongTried && styles.optionWrong,
                        isSelected && !result && [styles.choiceSelected, { borderColor: appTheme.colors.gold }],
                        pressed && !showSolvedState && styles.pressed,
                      ]}
                    >
                      <Text
                        style={[
                          styles.choiceButtonText,
                          { color: optionSuitInk ?? appTheme.colors.cream },
                          isCorrectSelected && [styles.choiceCorrectText, { color: goodText }],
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
                  <Text style={[styles.feedbackWrongTitle, { color: dangerText }]}>اختيار غير دقيق — حاول مجددًا</Text>
                  <Text style={[styles.feedbackBody, { color: appTheme.colors.cream }]}>💡 تلميح: {activePuzzle.hint}</Text>
                </View>
              )}

              {showSolvedState && (
                <View style={[styles.feedbackCorrect, { backgroundColor: goodBg, borderColor: goodBorder }]}>
                  <View style={styles.feedbackCorrectHead}>
                    <Text style={[styles.feedbackCorrectTitle, { color: goodText }]}>إجابة صحيحة ✓</Text>
                    {result.xpAwarded > 0 && (
                      <Text style={[styles.xpAwardPill, { color: appTheme.colors.night, backgroundColor: appTheme.colors.gold }]}>+{result.xpAwarded} XP</Text>
                    )}
                  </View>
                  <Text style={[styles.feedbackBody, { color: appTheme.colors.cream }]}>{activePuzzle.explanation}</Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="لغز آخر من الأرشيف"
                    onPress={nextUnsolvedFromArchive}
                    style={({ pressed }) => [
                      styles.nextArchiveButton,
                      {
                        backgroundColor: appTheme.colors.gold,
                        ...(isTactile ? { borderWidth: 1.5, borderBottomWidth: 3, borderColor: appTheme.style.cardBorderColor } : null),
                      },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={[styles.nextArchiveText, { color: appTheme.colors.night }]}>جرّب لغزًا آخر من الأرشيف</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق والعودة للرئيسية"
            onPress={onClose}
            style={({ pressed }) => [
              styles.doneButton,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.1)",
                borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255,248,231,0.2)",
                borderWidth: isTactile ? 1.5 : 1,
                borderBottomWidth: isTactile ? 3 : 1,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.doneText, { color: appTheme.colors.cream }]}>العودة</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function MiniCard({ card, large = false, fourColorDeck = false }: { card: Card; large?: boolean; fourColorDeck?: boolean }) {
  const red = isRedSuit(card.suit);
  const fourColorInk = getPuzzleSuitColor(card.suit, fourColorDeck, true, false, "");
  return (
    <View style={[styles.miniCard, large && styles.miniCardLarge]}>
      <Text style={[styles.miniCardRank, large && styles.miniCardRankLarge, red && styles.redCardInk, fourColorInk && { color: fourColorInk }]}>
        {rankLabel(card.rank)}
      </Text>
      <Text style={[styles.miniCardSuit, large && styles.miniCardSuitLarge, red && styles.redCardInk, fourColorInk && { color: fourColorInk }]}>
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
    writingDirection: "ltr",
  },
  ltrToken: {
    writingDirection: "ltr",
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
