import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { cardLabel, suitName, suitSymbol } from "@/lib/tarneeb/engine";
import { formatTurningPointShareText, shareRoundResultText } from "@/lib/tarneeb/share-result";
import {
  analyzeRoundTactics,
  simulateTrickReplay,
  type TacticalMoment,
  type TrickReplayOutcome,
} from "@/lib/tarneeb/tactical-coach";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import type { MatchState, Seat } from "@/lib/tarneeb/types";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RoyalSvgIcon } from "./royal-icons";

export type TacticalCoachTab = "coach" | "turningPoint";

export interface TacticalCoachSheetProps {
  visible: boolean;
  onClose: () => void;
  state: MatchState;
  seat?: Seat;
  initialTab?: TacticalCoachTab;
}

function isRedSuit(suit: string): boolean {
  return suit === "hearts" || suit === "diamonds";
}

function momentBadgeLabel(moment: TacticalMoment): string {
  if (moment.tone === "lesson") return "فرصة تكتيكية";
  if (moment.tone === "turning-point") return "نقطة التحوّل";
  return "لقطة حاسمة";
}

function momentBadgeIcon(moment: TacticalMoment): "sparkle" | "trophy" | "shield" | "flame" {
  if (moment.tone === "lesson") return "sparkle";
  if (moment.tag === "clutch-win") return "flame";
  if (moment.tone === "turning-point") return "trophy";
  return "shield";
}

export function TacticalCoachSheet({
  visible,
  onClose,
  state,
  seat = 0,
  initialTab = "coach",
}: TacticalCoachSheetProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;

  const [tab, setTab] = useState<TacticalCoachTab>(initialTab);
  const [expandedReplayId, setExpandedReplayId] = useState<string | null>(null);
  const [selectedReplayCardByMoment, setSelectedReplayCardByMoment] = useState<Record<string, string>>({});
  const [shareStatus, setShareStatus] = useState<"idle" | "shared" | "copied" | "failed">("idle");

  useWebModalEscape(visible, onClose);

  const report = useMemo(() => (visible ? analyzeRoundTactics(state, seat) : null), [visible, state, seat]);

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    setShareStatus("idle");
    setSelectedReplayCardByMoment({});
  }, [visible, initialTab, state.matchId, state.round]);

  useEffect(() => {
    if (!visible || !report) {
      setExpandedReplayId(null);
      return;
    }
    const firstLesson = report.moments.find((item) => item.tone === "lesson" && item.legalOptions.length >= 2);
    setExpandedReplayId(firstLesson?.id ?? null);
  }, [visible, report]);

  const handleToggleReplay = useCallback((momentId: string) => {
    setExpandedReplayId((current) => (current === momentId ? null : momentId));
  }, []);

  const handleSelectReplayCard = useCallback((momentId: string, cardId: string) => {
    setSelectedReplayCardByMoment((current) => ({ ...current, [momentId]: cardId }));
  }, []);

  const handleShareTurningPoint = useCallback(async () => {
    if (!report) return;
    const tp = report.turningPoint;
    const shareText = formatTurningPointShareText({
      round: report.round,
      bid: report.bid,
      bidderName: report.bidderName,
      bidderTeam: report.bidderTeam,
      trumpSuit: report.trumpSuit,
      madeContract: report.madeContract,
      isMatchVictory: report.isMatchVictory,
      scores: [report.scores[0], report.scores[1]],
      roundTricks: [report.roundTricks[0], report.roundTricks[1]],
      accuracyScore: report.accuracyScore,
      turningPointTrick: tp.trickNumber,
      turningPointTitle: tp.title,
      turningPointSummary: tp.summary,
      playedCardLabel: cardLabel(tp.playedCard),
      suggestedCardLabel: tp.suggestedCard.id !== tp.playedCard.id ? cardLabel(tp.suggestedCard) : null,
    });
    const outcome = await shareRoundResultText(shareText);
    setShareStatus(outcome);
  }, [report]);

  const accuracyPct = report ? Math.min(100, Math.max(0, report.accuracyScore)) : 0;

  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق المدرّب التكتيكي"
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
          <View style={[styles.handle, { backgroundColor: appTheme.surfaces.divider }]} />

          <View style={styles.header}>
            <View style={styles.headerTitles}>
              <View style={styles.titleRow}>
                <RoyalSvgIcon name="sparkle" size={18} color={accentText} />
                <Text maxFontSizeMultiplier={1.25} style={[styles.title, { color: accentText }]}>
                  المدرّب التكتيكي
                </Text>
              </View>
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
                تحليل الجولة {state.round} · بطاقة نقطة التحوّل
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
                  backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                  borderColor: appTheme.surfaces.divider,
                },
              ]}
            >
              <Text style={[styles.closeText, { color: appTheme.colors.cream }]}>×</Text>
            </Pressable>
          </View>

          <View style={styles.tabRow} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="تحليل اللطوش"
              accessibilityState={{ selected: tab === "coach" }}
              onPress={() => setTab("coach")}
              style={[
                styles.tabButton,
                {
                  backgroundColor: tab === "coach" ? appTheme.surfaces.accentSoft : appTheme.surfaces.cardSurface,
                  borderColor: tab === "coach" ? appTheme.colors.gold : appTheme.surfaces.divider,
                  borderBottomWidth: isTactile && tab === "coach" ? 3 : 1,
                },
              ]}
            >
              <RoyalSvgIcon
                name="sparkle"
                size={14}
                color={tab === "coach" ? accentText : appTheme.colors.mint}
              />
              <Text
                maxFontSizeMultiplier={1.25}
                style={[
                  styles.tabText,
                  { color: tab === "coach" ? accentText : appTheme.colors.mintPale },
                ]}
              >
                تحليل اللطوش
              </Text>
            </Pressable>

            <Pressable
              accessibilityRole="tab"
              accessibilityLabel="بطاقة نقطة التحوّل"
              accessibilityState={{ selected: tab === "turningPoint" }}
              onPress={() => setTab("turningPoint")}
              style={[
                styles.tabButton,
                {
                  backgroundColor: tab === "turningPoint" ? appTheme.surfaces.accentSoft : appTheme.surfaces.cardSurface,
                  borderColor: tab === "turningPoint" ? appTheme.colors.gold : appTheme.surfaces.divider,
                  borderBottomWidth: isTactile && tab === "turningPoint" ? 3 : 1,
                },
              ]}
            >
              <RoyalSvgIcon
                name="share"
                size={14}
                color={tab === "turningPoint" ? accentText : appTheme.colors.mint}
              />
              <Text
                maxFontSizeMultiplier={1.25}
                style={[
                  styles.tabText,
                  { color: tab === "turningPoint" ? accentText : appTheme.colors.mintPale },
                ]}
              >
                بطاقة نقطة التحوّل
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {!report ? (
              <View
                style={[
                  styles.emptyCard,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: appTheme.surfaces.cardBorder,
                  },
                ]}
              >
                <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>
                  لا تتوفر بيانات لطوش مكتملة لتحليل هذه الجولة.
                </Text>
              </View>
            ) : tab === "coach" ? (
              <>
                <View
                  style={[
                    styles.summaryCard,
                    {
                      backgroundColor: appTheme.surfaces.cardSurface,
                      borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                      borderBottomWidth: isTactile ? 3 : 1,
                      borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  <View style={styles.summaryTopRow}>
                    <View style={styles.summaryTitleCol}>
                      <Text style={[styles.summaryHeadline, { color: appTheme.colors.cream }]}>
                        {report.headline}
                      </Text>
                      <Text style={[styles.fairNote, { color: appTheme.colors.mint }]}>
                        تحليل عادل من الأوراق الظاهرة فقط دون كشف أوراق الخصوم
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.accuracyPill,
                        {
                          backgroundColor: appTheme.colors.gold,
                          borderColor: appTheme.colors.goldDeep,
                        },
                      ]}
                    >
                      <Text maxFontSizeMultiplier={1.25} style={[styles.accuracyValue, { color: appTheme.colors.night }]}>
                        {accuracyPct}%
                      </Text>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.accuracyLabel, { color: appTheme.colors.night }]}>
                        دقة التكتيك
                      </Text>
                    </View>
                  </View>

                  <View
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={`دقة التكتيك: ${accuracyPct}%`}
                    accessibilityValue={{ min: 0, max: 100, now: accuracyPct }}
                    style={[styles.accuracyTrack, { backgroundColor: appTheme.surfaces.segmentedTrack }]}
                  >
                    <View
                      style={[
                        styles.accuracyFill,
                        {
                          width: `${accuracyPct}%`,
                          backgroundColor: isTactile ? appTheme.colors.slate : appTheme.colors.gold,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.summaryStatsRow}>
                    <Text maxFontSizeMultiplier={1.25} style={[styles.summaryMeta, { color: appTheme.colors.mintPale }]}>
                      القرارات: {report.decisionCount}
                    </Text>
                    <Text maxFontSizeMultiplier={1.25} style={[styles.summaryMeta, { color: appTheme.colors.mintPale }]}>
                      الفرص: {report.lessonCount}
                    </Text>
                    <Text maxFontSizeMultiplier={1.25} style={[styles.summaryMeta, { color: accentText }]}>
                      {report.trumpSuit ? (
                        <>
                          الطرنيب: {suitName(report.trumpSuit)}{" "}
                          <Text style={styles.ltrInline}>{suitSymbol(report.trumpSuit)}</Text>
                        </>
                      ) : (
                        "اللعب: صن ☀"
                      )}
                    </Text>
                  </View>
                </View>

                {report.moments.map((moment) => {
                  const isExpanded = expandedReplayId === moment.id;
                  const chosenId = selectedReplayCardByMoment[moment.id];
                  const replayOutcome: TrickReplayOutcome | null = chosenId
                    ? simulateTrickReplay(moment, chosenId)
                    : null;
                  const isLesson = moment.tone === "lesson";
                  const badgeBg = isLesson
                    ? appTheme.surfaces.accentSoft
                    : appTheme.surfaces.cardSurfaceSubtle;
                  const badgeBorder = isLesson
                    ? appTheme.colors.gold
                    : appTheme.surfaces.accentBorder;

                  return (
                    <View
                      key={moment.id}
                      style={[
                        styles.momentCard,
                        {
                          backgroundColor: appTheme.surfaces.cardSurface,
                          borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.cardBorder,
                          borderBottomWidth: isTactile ? 3 : 1,
                          borderBottomColor: isTactile ? appTheme.style.cardLedgeColor : appTheme.surfaces.cardBorder,
                        },
                      ]}
                    >
                      <View style={styles.momentHeader}>
                        <View style={[styles.momentBadge, { backgroundColor: badgeBg, borderColor: badgeBorder }]}>
                          <RoyalSvgIcon name={momentBadgeIcon(moment)} size={12} color={accentText} />
                          <Text maxFontSizeMultiplier={1.25} style={[styles.momentBadgeText, { color: accentText }]}>
                            {momentBadgeLabel(moment)}
                          </Text>
                        </View>
                        <Text maxFontSizeMultiplier={1.25} style={[styles.momentTrickLabel, { color: appTheme.colors.mint }]}>
                          اللطشة {moment.trickNumber} · فاز بها {moment.actualWinnerName}
                        </Text>
                      </View>

                      <Text style={[styles.momentTitle, { color: appTheme.colors.cream }]}>
                        {moment.title}
                      </Text>

                      <View style={styles.playStrip}>
                        {moment.plays.map((play) => {
                          const isWinner = play.playerId === moment.actualWinnerId;
                          const isSelf = play.playerId === moment.seat;
                          return (
                            <View
                              key={`${moment.id}-${play.playerId}`}
                              style={[
                                styles.playChip,
                                {
                                  backgroundColor: isWinner
                                    ? appTheme.surfaces.accentSoft
                                    : appTheme.surfaces.cardSurfaceSubtle,
                                  borderColor: isWinner
                                    ? appTheme.colors.gold
                                    : isSelf
                                      ? appTheme.surfaces.accentBorder
                                      : appTheme.surfaces.divider,
                                },
                              ]}
                            >
                              <Text
                                maxFontSizeMultiplier={1.25}
                                numberOfLines={1}
                                style={[styles.playChipName, { color: appTheme.colors.mint }]}
                              >
                                {play.playerName}
                              </Text>
                              <Text
                                maxFontSizeMultiplier={1.25}
                                style={[
                                  styles.playChipCard,
                                  {
                                    color: isRedSuit(play.card.suit)
                                      ? isTactile
                                        ? appTheme.colors.danger
                                        : appTheme.colors.dangerSoft
                                      : appTheme.colors.cream,
                                  },
                                ]}
                              >
                                {cardLabel(play.card)}
                              </Text>
                            </View>
                          );
                        })}
                      </View>

                      <View
                        style={[
                          styles.comparisonRow,
                          {
                            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                            borderColor: appTheme.surfaces.divider,
                          },
                        ]}
                      >
                        <View style={styles.comparisonCell}>
                          <Text maxFontSizeMultiplier={1.25} style={[styles.comparisonLabel, { color: appTheme.colors.mint }]}>
                            لعبتك
                          </Text>
                          <Text
                            maxFontSizeMultiplier={1.25}
                            style={[
                              styles.comparisonCard,
                              {
                                color: isRedSuit(moment.playedCard.suit)
                                  ? isTactile
                                    ? appTheme.colors.danger
                                    : appTheme.colors.dangerSoft
                                  : appTheme.colors.cream,
                              },
                            ]}
                          >
                            {cardLabel(moment.playedCard)}
                          </Text>
                        </View>
                        <View style={[styles.comparisonDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                        <View style={styles.comparisonCell}>
                          <Text maxFontSizeMultiplier={1.25} style={[styles.comparisonLabel, { color: accentText }]}>
                            {moment.suggestedCard.id === moment.playedCard.id ? "قرار سليم ✓" : "الاقتراح العادل"}
                          </Text>
                          <Text
                            maxFontSizeMultiplier={1.25}
                            style={[
                              styles.comparisonCard,
                              {
                                color: isRedSuit(moment.suggestedCard.suit)
                                  ? isTactile
                                    ? appTheme.colors.danger
                                    : appTheme.colors.dangerSoft
                                  : accentText,
                              },
                            ]}
                          >
                            {cardLabel(moment.suggestedCard)}
                          </Text>
                        </View>
                      </View>

                      <Text style={[styles.momentSummary, { color: appTheme.colors.cream }]}>
                        {moment.summary}
                      </Text>
                      <Text style={[styles.momentAdvice, { color: appTheme.colors.mintPale }]}>
                        {moment.advice}
                      </Text>

                      {moment.legalOptions.length >= 2 ? (
                        <View style={styles.replaySection}>
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={`أعد لعب اللطشة ${moment.trickNumber}`}
                            onPress={() => handleToggleReplay(moment.id)}
                            style={[
                              styles.replayToggle,
                              {
                                backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                                borderColor: appTheme.surfaces.accentBorder,
                              },
                            ]}
                          >
                            <RoyalSvgIcon name="replay" size={13} color={accentText} />
                            <Text maxFontSizeMultiplier={1.25} style={[styles.replayToggleText, { color: accentText }]}>
                              {isExpanded ? "إخفاء إعادة اللعب" : "أعِد لعب هذه اللطشة"}
                            </Text>
                          </Pressable>

                          {isExpanded ? (
                            <View style={styles.replayBody}>
                              <Text style={[styles.replayPrompt, { color: appTheme.colors.mint }]}>
                                اختر ورقة قانونية من يدك وجرّب نتيجتها في هذه اللطشة:
                              </Text>
                              <View style={styles.replayCardsRow}>
                                {moment.legalOptions.map((card) => {
                                  const selected = chosenId === card.id;
                                  const isSuggested = card.id === moment.suggestedCard.id && moment.tone === "lesson";
                                  return (
                                    <Pressable
                                      key={card.id}
                                      accessibilityRole="button"
                                      accessibilityLabel={`تجربة ورقة ${cardLabel(card)}`}
                                      accessibilityState={{ selected }}
                                      onPress={() => handleSelectReplayCard(moment.id, card.id)}
                                      style={[
                                        styles.replayCardChip,
                                        {
                                          backgroundColor: selected
                                            ? appTheme.colors.gold
                                            : isSuggested
                                              ? appTheme.surfaces.accentSoft
                                              : appTheme.surfaces.cardSurfaceSubtle,
                                          borderColor: selected
                                            ? appTheme.colors.goldDeep
                                            : isSuggested
                                              ? appTheme.colors.gold
                                              : appTheme.surfaces.divider,
                                        },
                                      ]}
                                    >
                                      <Text
                                        maxFontSizeMultiplier={1.25}
                                        style={[
                                          styles.replayCardText,
                                          {
                                            color: selected
                                              ? appTheme.colors.night
                                              : isRedSuit(card.suit)
                                                ? isTactile
                                                  ? appTheme.colors.danger
                                                  : appTheme.colors.dangerSoft
                                                : appTheme.colors.cream,
                                          },
                                        ]}
                                      >
                                        {cardLabel(card)}
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </View>

                              {replayOutcome ? (
                                <View
                                  style={[
                                    styles.verdictBox,
                                    {
                                      backgroundColor:
                                        replayOutcome.verdict === "optimal" || replayOutcome.verdict === "better"
                                          ? appTheme.surfaces.accentSoft
                                          : appTheme.surfaces.cardSurfaceSubtle,
                                      borderColor:
                                        replayOutcome.verdict === "optimal" || replayOutcome.verdict === "better"
                                          ? appTheme.colors.gold
                                          : replayOutcome.verdict === "worse"
                                            ? appTheme.colors.danger
                                            : appTheme.surfaces.divider,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={[
                                      styles.verdictHeadline,
                                      {
                                        color:
                                          replayOutcome.verdict === "worse"
                                            ? isTactile
                                              ? appTheme.colors.danger
                                              : appTheme.colors.dangerSoft
                                            : accentText,
                                      },
                                    ]}
                                  >
                                    {replayOutcome.headline}
                                  </Text>
                                  <Text style={[styles.verdictExplanation, { color: appTheme.colors.cream }]}>
                                    {replayOutcome.explanation}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : (
              <View style={styles.turningPointWrap}>
                <View
                  style={[
                    styles.showcaseCard,
                    {
                      backgroundColor: appTheme.surfaces.cardSurface,
                      borderColor: appTheme.colors.gold,
                      borderBottomWidth: isTactile ? 4 : 2,
                      borderBottomColor: appTheme.colors.goldDeep,
                    },
                  ]}
                >
                  <View style={styles.showcaseTop}>
                    <View
                      style={[
                        styles.showcasePill,
                        { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold },
                      ]}
                    >
                      <RoyalSvgIcon name="trophy" size={13} color={accentText} />
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcasePillText, { color: accentText }]}>
                        {report.isMatchVictory ? "لقطة الفوز بالمباراة" : `لقطة التحوّل · الجولة ${report.round}`}
                      </Text>
                    </View>
                    <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseAccuracy, { color: accentText }]}>
                      دقة {accuracyPct}%
                    </Text>
                  </View>

                  <Text style={[styles.showcaseTitle, { color: appTheme.colors.cream }]}>
                    {report.turningPoint.title}
                  </Text>

                  <View
                    style={[
                      styles.showcaseMetaStrip,
                      {
                        backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                        borderColor: appTheme.surfaces.divider,
                      },
                    ]}
                  >
                    <View style={styles.showcaseMetaItem}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaValue, { color: appTheme.colors.cream }]}>
                        {report.bid}{" "}
                        <Text style={styles.ltrInline}>{report.trumpSuit ? suitSymbol(report.trumpSuit) : "صن ☀"}</Text>
                      </Text>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaLabel, { color: appTheme.colors.mint }]}>
                        {report.madeContract ? "طلب ناجح" : "طلب منكسر"}
                      </Text>
                    </View>
                    <View style={[styles.showcaseMetaDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                    <View style={styles.showcaseMetaItem}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaValue, { color: appTheme.colors.cream }]}>
                        {report.roundTricks[0]}–{report.roundTricks[1]}
                      </Text>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaLabel, { color: appTheme.colors.mint }]}>
                        لطوش الجولة
                      </Text>
                    </View>
                    <View style={[styles.showcaseMetaDivider, { backgroundColor: appTheme.surfaces.divider }]} />
                    <View style={styles.showcaseMetaItem}>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaValue, { color: accentText }]}>
                        {report.scores[0]}–{report.scores[1]}
                      </Text>
                      <Text maxFontSizeMultiplier={1.25} style={[styles.showcaseMetaLabel, { color: appTheme.colors.mint }]}>
                        النتيجة
                      </Text>
                    </View>
                  </View>

                  <View style={styles.showcaseSnap}>
                    <Text style={[styles.showcaseSnapHeader, { color: appTheme.colors.mint }]}>
                      اللطشة {report.turningPoint.trickNumber} · ورقة اللعب{" "}
                      <Text style={[styles.ltrInline, { color: appTheme.colors.cream }]}>
                        {cardLabel(report.turningPoint.playedCard)}
                      </Text>
                    </Text>
                    <Text style={[styles.showcaseSnapBody, { color: appTheme.colors.cream }]}>
                      {report.turningPoint.summary}
                    </Text>
                    {report.turningPoint.suggestedCard.id !== report.turningPoint.playedCard.id ? (
                      <Text style={[styles.showcaseSnapHint, { color: accentText }]}>
                        الاقتراح العادل:{" "}
                        <Text style={styles.ltrInline}>{cardLabel(report.turningPoint.suggestedCard)}</Text>
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.showcaseBrand, { color: appTheme.colors.mint }]}>
                    طرنيب · مجلس اللعب العربي
                  </Text>
                </View>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="مشاركة بطاقة نقطة التحوّل"
                  onPress={handleShareTurningPoint}
                  style={[
                    styles.shareButton,
                    {
                      backgroundColor: appTheme.colors.gold,
                      borderColor: appTheme.colors.goldDeep,
                      borderBottomWidth: isTactile ? 3 : 1,
                    },
                  ]}
                >
                  <RoyalSvgIcon name="share" size={16} color={appTheme.colors.night} />
                  <Text maxFontSizeMultiplier={1.25} style={[styles.shareButtonText, { color: appTheme.colors.night }]}>
                    مشاركة بطاقة التحوّل
                  </Text>
                </Pressable>

                {shareStatus !== "idle" ? (
                  <View
                    style={[
                      styles.shareStatusPill,
                      {
                        backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                        borderColor:
                          shareStatus === "failed" ? appTheme.colors.danger : appTheme.surfaces.accentBorder,
                      },
                    ]}
                  >
                    {shareStatus !== "failed" ? (
                      <RoyalSvgIcon name="check" size={13} color={accentText} />
                    ) : null}
                    <Text
                      style={[
                        styles.shareStatusText,
                        {
                          color:
                            shareStatus === "failed"
                              ? isTactile
                                ? appTheme.colors.danger
                                : appTheme.colors.dangerSoft
                              : appTheme.colors.cream,
                        },
                      ]}
                    >
                      {shareStatus === "shared"
                        ? "تمت المشاركة ✓"
                        : shareStatus === "copied"
                          ? "تم نسخ البطاقة إلى الحافظة ✓"
                          : "تعذرت المشاركة حاليًا، حاول مجددًا."}
                    </Text>
                  </View>
                ) : null}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: "flex-end", direction: "ltr" },
  backdrop: { ...StyleSheet.absoluteFillObject },
  sheet: {
    width: "100%",
    maxHeight: "88%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 20,
    direction: "ltr",
  },
  handle: { alignSelf: "center", width: 42, height: 4, borderRadius: 999, marginBottom: 10 },
  header: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12 },
  headerTitles: { flex: 1, gap: 2 },
  titleRow: { flexDirection: arabicRow(), alignItems: "center", gap: 6 },
  title: { fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  subtitle: { fontSize: 12, writingDirection: "rtl", textAlign: rtlTextAlign() },
  closeButton: { width: 34, height: 34, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1 },
  closeText: { fontSize: 22, lineHeight: 24, fontWeight: "700" },
  tabRow: { flexDirection: arabicRow(), gap: 8, marginBottom: 12 },
  tabButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
  },
  tabText: { fontSize: 12.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: 12, paddingBottom: 18 },
  emptyCard: { borderRadius: 16, borderWidth: 1, padding: 20, alignItems: "center" },
  emptyText: { fontSize: 13, writingDirection: "rtl", textAlign: "center" },
  summaryCard: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  summaryTopRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 10 },
  summaryTitleCol: { flex: 1, gap: 4 },
  summaryHeadline: { fontSize: 14.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  fairNote: { fontSize: 11, lineHeight: 16, writingDirection: "rtl", textAlign: rtlTextAlign() },
  accuracyPill: { borderRadius: 14, borderWidth: 1, paddingHorizontal: 11, paddingVertical: 6, alignItems: "center", minWidth: 74 },
  accuracyValue: { fontSize: 18, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  accuracyLabel: { fontSize: 9.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  accuracyTrack: { width: "100%", height: 7, borderRadius: 999, overflow: "hidden", flexDirection: arabicRow() },
  accuracyFill: { height: "100%", borderRadius: 999 },
  summaryStatsRow: { flexDirection: arabicRow(), justifyContent: "space-between", alignItems: "center", gap: 8 },
  summaryMeta: { fontSize: 11.5, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  ltrInline: { writingDirection: "ltr" },
  momentCard: { borderRadius: 16, borderWidth: 1, padding: 13, gap: 9 },
  momentHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  momentBadge: { flexDirection: arabicRow(), alignItems: "center", gap: 4, borderRadius: 999, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 3 },
  momentBadgeText: { fontSize: 11, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  momentTrickLabel: { fontSize: 11, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  momentTitle: { fontSize: 14.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  playStrip: { flexDirection: arabicRow(), gap: 6 },
  playChip: { flex: 1, borderRadius: 10, borderWidth: 1, paddingVertical: 6, paddingHorizontal: 4, alignItems: "center", gap: 2 },
  playChipName: { fontSize: 9.5, writingDirection: "rtl" },
  playChipCard: { fontSize: 13.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  comparisonRow: { flexDirection: arabicRow(), alignItems: "center", borderRadius: 12, borderWidth: 1, paddingVertical: 8, paddingHorizontal: 10 },
  comparisonCell: { flex: 1, alignItems: "center", gap: 2 },
  comparisonDivider: { width: 1, height: 28, marginHorizontal: 8 },
  comparisonLabel: { fontSize: 10.5, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  comparisonCard: { fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  momentSummary: { fontSize: 12.5, lineHeight: 19, writingDirection: "rtl", textAlign: rtlTextAlign() },
  momentAdvice: { fontSize: 12, lineHeight: 18, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  replaySection: { gap: 8, marginTop: 2 },
  replayToggle: { alignSelf: "flex-end", flexDirection: arabicRow(), alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  replayToggleText: { fontSize: 11.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  replayBody: { gap: 8 },
  replayPrompt: { fontSize: 11.5, writingDirection: "rtl", textAlign: rtlTextAlign() },
  replayCardsRow: { flexDirection: arabicRow(), flexWrap: "wrap", gap: 6 },
  replayCardChip: { minWidth: 46, borderRadius: 10, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, alignItems: "center" },
  replayCardText: { fontSize: 13.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "ltr" },
  verdictBox: { borderRadius: 12, borderWidth: 1, padding: 10, gap: 4 },
  verdictHeadline: { fontSize: 12.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  verdictExplanation: { fontSize: 12, lineHeight: 18, writingDirection: "rtl", textAlign: rtlTextAlign() },
  turningPointWrap: { gap: 12 },
  showcaseCard: { borderRadius: 20, borderWidth: 1.5, padding: 16, gap: 12 },
  showcaseTop: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8 },
  showcasePill: { flexDirection: arabicRow(), alignItems: "center", gap: 5, borderRadius: 999, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 },
  showcasePillText: { fontSize: 11.5, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  showcaseAccuracy: { fontSize: 12.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  showcaseTitle: { fontSize: 17, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  showcaseMetaStrip: { flexDirection: arabicRow(), alignItems: "center", borderRadius: 14, borderWidth: 1, paddingVertical: 10, paddingHorizontal: 6 },
  showcaseMetaItem: { flex: 1, alignItems: "center", gap: 2 },
  showcaseMetaDivider: { width: 1, height: 30 },
  showcaseMetaValue: { fontSize: 16, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  showcaseMetaLabel: { fontSize: 10.5, fontWeight: "700", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
  showcaseSnap: { gap: 5 },
  showcaseSnapHeader: { fontSize: 12, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  showcaseSnapBody: { fontSize: 13, lineHeight: 20, writingDirection: "rtl", textAlign: rtlTextAlign() },
  showcaseSnapHint: { fontSize: 12, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl", textAlign: rtlTextAlign() },
  showcaseBrand: { fontSize: 11, fontWeight: "700", fontFamily: APP_FONTS.bold, textAlign: "center", writingDirection: "rtl", opacity: 0.85 },
  shareButton: {
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  shareButtonText: { fontSize: 14.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, writingDirection: "rtl" },
  shareStatusPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    paddingVertical: 7,
    paddingHorizontal: 12,
  },
  shareStatusText: { fontSize: 12, fontWeight: "800", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
});
