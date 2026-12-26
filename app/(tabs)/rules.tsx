import { arabicRow } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { APP_COLORS, APP_FONTS, APP_SURFACES, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { RoyalScreenBackdrop, RoyalScreenHeader } from "@/components/ui/royal-screen-shell";
import { SectionCard } from "@/components/ui/section-card";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";

type DiagramKind = "rankLadder" | "trumpCutDemo" | "scoringDemo";

interface RuleEntry {
  title: string;
  text: string;
  diagram?: DiagramKind;
}

const RULES: readonly RuleEntry[] = [
  {
    title: "التوزيع وقوة الأوراق",
    text: "تلعب أربعة مقاعد بفريقين متقابلين. يحصل كل لاعب على 13 ورقة في بداية الجولة، وتُرتّب الأوراق في كل نوع من الأقوى إلى الأضعف.",
    diagram: "rankLadder",
  },
  {
    title: "المزايدة",
    text: "يتنافس اللاعبون على طلب من 7 إلى 13 لطشة. أعلى طلب يحدد المتعهد، ثم يختار المتعهد نوع الطرنيب الذي يتحكم باللطوش.",
  },
  {
    title: "اتباع النوع",
    text: "عند قيادة نوعٍ ما في اللطشة، يجب لعب ورقة من النوع نفسه عند توفرها. إن لم تتوفر، يمكنك القطع بورقة طرنيب أو لعب أي ورقة أخرى.",
  },
  {
    title: "حسم اللطشة",
    text: "تفوز باللطشة أعلى ورقة من النوع المقاد، إلا إذا لُعبت ورقة طرنيب؛ عندها تفوز أعلى ورقة من الطرنيب.",
    diagram: "trumpCutDemo",
  },
  {
    title: "النقاط",
    text: "إذا حقق فريق المتعهد طلبه، يضيف عدد لطشاته إلى رصيده. أما إذا أخفق فيُخصم منه مقدار الطلب، ويحصل الفريق الآخر على لطشاته.",
    diagram: "scoringDemo",
  },
];

interface RankChip {
  label: string;
  suit?: string;
  isRed?: boolean;
  isAce?: boolean;
  isEllipsis?: boolean;
}

const RANK_LADDER_ITEMS: readonly RankChip[] = [
  { label: "A", suit: "♠", isAce: true },
  { label: "K", suit: "♥", isRed: true },
  { label: "Q", suit: "♣" },
  { label: "J", suit: "♦", isRed: true },
  { label: "10", suit: "♠" },
  { label: "…", isEllipsis: true },
  { label: "2", suit: "♥", isRed: true },
];

function RankLadderDiagram() {
  const appTheme = useAppTheme();
  return (
    <View accessible style={styles.rankLadder} accessibilityLabel="ترتيب قوة الأوراق من الأقوى A إلى الأضعف 2">
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]} />
      <View style={styles.diagramHeader}>
        <Text style={styles.diagramCueStrong}>الأقوى ←</Text>
        <Text style={[styles.diagramCueWeak, { color: appTheme.colors.mint }]}>الأضعف</Text>
      </View>
      <View style={styles.rankLadderRow}>
        {RANK_LADDER_ITEMS.map((item) =>
          item.isEllipsis ? (
            <Text key="ellipsis" style={styles.rankEllipsis}>
              {item.label}
            </Text>
          ) : (
            <View key={item.label} style={[styles.rankChip, item.isAce && styles.rankChipAce]}>
              <Text style={[styles.ltrToken, styles.rankChipText, item.isRed ? styles.suitRed : styles.suitBlack]}>
                {item.label}
              </Text>
              {item.suit ? (
                <Text style={[styles.ltrToken, styles.rankChipSuit, item.isRed ? styles.suitRed : styles.suitBlack]}>
                  {item.suit}
                </Text>
              ) : null}
            </View>
          ),
        )}
      </View>
    </View>
  );
}

function TrumpCutDiagram() {
  const appTheme = useAppTheme();
  return (
    <View accessible style={styles.trumpCutDemo} accessibilityLabel="مثال القطع بالطرنيب: ورقة 2 بستوني تفوز على آص كبة">
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: appTheme.surfaces.cardSurfaceSubtle }]} />
      <View style={styles.diagramHeader}>
        <Text style={styles.diagramCueStrong}>مثال القطع بالطرنيب</Text>
        <View style={styles.trumpPill}>
          <Text style={styles.trumpPillText}>الطرنيب</Text>
          <Text style={[styles.ltrToken, styles.trumpPillSuit]}>♠</Text>
        </View>
      </View>
      <View style={styles.trumpCutRow}>
        <View style={styles.cutSide}>
          <View style={styles.demoCard}>
            <Text style={[styles.ltrToken, styles.demoCardFace, styles.suitRed]}>A♥</Text>
          </View>
          <Text style={[styles.cutRole, { color: appTheme.colors.mint }]}>مقاد</Text>
        </View>

        <View style={styles.vsBadge}>
          <Text style={styles.vsText}>←</Text>
        </View>

        <View style={styles.cutSide}>
          <View style={[styles.demoCard, styles.demoCardWinner]}>
            <Text style={[styles.ltrToken, styles.demoCardFace, styles.suitBlack]}>2♠</Text>
          </View>
          <View style={styles.cutTrumpRow}>
            <Text style={styles.cutTrumpLabel}>طرنيب</Text>
            <Text style={[styles.ltrToken, styles.cutTrumpSuit]}>♠</Text>
          </View>
          <View style={styles.winnerBadge}>
            <Text style={styles.winnerBadgeText}>يفوز ✓</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

function ScoringDiagram() {
  const appTheme = useAppTheme();
  return (
    <View
      accessible
      style={styles.scoringDemo}
      accessibilityLabel="مثال حساب النقاط: نجاح طلب 8 بـ 9 لطوش يعطي +9، وإخفاق طلب 8 بـ 6 لطوش يخصم -8 ويحصل الخصم على +7"
    >
      <View style={[styles.scoreOutcome, styles.scoreOutcomeSuccess, { backgroundColor: appTheme.chrome.hudPodBg }]}>
        <View style={styles.scoreOutcomeTop}>
          <Text style={styles.scoreOutcomeTitleSuccess}>نجاح الطلب</Text>
          <View style={[styles.scoreDeltaPill, styles.scoreDeltaPillSuccess, { backgroundColor: appTheme.chrome.hudPillBg }]}>
            <Text style={[styles.ltrToken, styles.scoreDeltaSuccessText]}>+9</Text>
          </View>
        </View>
        <Text style={styles.scoreFormula}>طلب 8 ← 9 لطوش</Text>
        <Text style={[styles.scoreSubnote, { color: appTheme.colors.mint }]}>تُضاف لطشاتك كاملة</Text>
      </View>

      <View style={[styles.scoreOutcome, styles.scoreOutcomeFail, { backgroundColor: appTheme.chrome.hudPodBg }]}>
        <View style={styles.scoreOutcomeTop}>
          <Text style={styles.scoreOutcomeTitleFail}>إخفاق الطلب</Text>
          <View style={[styles.scoreDeltaPill, styles.scoreDeltaPillFail, { backgroundColor: appTheme.chrome.hudPillBg }]}>
            <Text style={[styles.ltrToken, styles.scoreDeltaFailText]}>-8</Text>
          </View>
        </View>
        <Text style={styles.scoreFormula}>طلب 8 ← 6 لطوش</Text>
        <View style={styles.opponentNoteRow}>
          <Text style={[styles.scoreSubnote, { color: appTheme.colors.mint }]}>والخصم</Text>
          <Text style={[styles.ltrToken, styles.opponentDeltaText]}>+7</Text>
        </View>
      </View>
    </View>
  );
}

function RuleDiagram({ kind }: { kind?: DiagramKind }) {
  if (kind === "rankLadder") return <RankLadderDiagram />;
  if (kind === "trumpCutDemo") return <TrumpCutDiagram />;
  if (kind === "scoringDemo") return <ScoringDiagram />;
  return null;
}

export default function RulesScreen() {
  const appTheme = useAppTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { config } = useRemoteGameConfig();
  const extraCards = config.ui.rules.extraCards;
  const showBackButton = !config.ui.tabs.showRulesTab;
  const handleBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/");
  };
  return (
    <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={[styles.safe, { backgroundColor: appTheme.colors.ink }]}>
      <RoyalScreenBackdrop />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}
      >
        {showBackButton ? (
          <View style={styles.backRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="العودة"
              activeOpacity={0.8}
              hitSlop={TOUCH_SLOP}
              onPress={handleBack}
              style={[styles.backButton, { backgroundColor: appTheme.surfaces.cardSurface }]}
            >
              <Text style={styles.backButtonText}>رجوع ›</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        <RoyalScreenHeader
          eyebrow="دليل المجلس"
          title="قواعد لعبة الطرنيب"
          subtitle="دليل سريع ومصوّر لقواعد اللعب وحساب النقاط داخل المجلس."
        />
        {RULES.map((rule, index) => (
          <SectionCard key={rule.title} index={index}>
            <View style={styles.ruleInner}>
              <View style={styles.ruleNumberRing}>
                <View style={styles.ruleNumber}>
                  <Text style={styles.ruleNumberText}>{index + 1}</Text>
                </View>
              </View>
              <View style={styles.ruleCopy}>
                <Text style={styles.ruleTitle}>{rule.title}</Text>
                <Text style={[styles.ruleText, { color: appTheme.colors.mintPale }]}>{rule.text}</Text>
              </View>
            </View>
            <RuleDiagram kind={rule.diagram} />
          </SectionCard>
        ))}
        {extraCards.map((card, extraIdx) => (
          <SectionCard key={card.id} index={RULES.length + extraIdx}>
            <View style={styles.ruleInner}>
              <View style={styles.ruleNumberRing}>
                <View style={styles.ruleNumber}>
                  <Text style={styles.ruleNumberText}>{RULES.length + extraIdx + 1}</Text>
                </View>
              </View>
              <View style={styles.ruleCopy}>
                <Text style={styles.ruleTitle}>{card.title}</Text>
                <Text style={[styles.ruleText, { color: appTheme.colors.mintPale }]}>{card.text}</Text>
              </View>
            </View>
          </SectionCard>
        ))}
        <View style={[styles.tip, { backgroundColor: appTheme.surfaces.cardSurfaceElevated }]}>
          <View pointerEvents="none" style={styles.tipSheen} />
          <Text style={styles.tipTitle}>تلميح سريع</Text>
          <Text style={styles.tipText}>راقب الأنواع التي خرجت، واحفظ أوراق الطرنيب القوية لانتزاع اللطوش الحاسمة في اللحظة المناسبة.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { padding: 20, paddingBottom: 40 },
  ruleInner: { flexDirection: arabicRow(), gap: 12, alignItems: "flex-start" },
  ruleNumberRing: { width: 36, height: 36, borderRadius: 18, backgroundColor: APP_SURFACES.accentSoft, borderWidth: 1, borderColor: APP_SURFACES.cardBorderStrong, alignItems: "center", justifyContent: "center" },
  ruleNumber: { width: 28, height: 28, borderRadius: 14, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  ruleNumberText: { color: APP_COLORS.night, fontSize: 13.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold },
  ruleCopy: { flex: 1 },
  ruleTitle: { color: APP_COLORS.cream, fontSize: 15.5, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  ruleText: { color: APP_COLORS.mintPale, fontSize: 13, lineHeight: 20, marginTop: 3, textAlign: "right", writingDirection: "rtl" },
  ltrToken: { writingDirection: "ltr" },
  diagramHeader: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  diagramCueStrong: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  diagramCueWeak: { color: APP_COLORS.mint, fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  rankLadder: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "transparent",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  rankLadderRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 4 },
  rankChip: {
    flex: 1,
    maxWidth: 42,
    height: 46,
    borderRadius: 8,
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1,
    borderColor: "rgba(23,33,29,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  rankChipAce: { borderColor: APP_COLORS.gold, borderWidth: 1.5 },
  rankChipText: { fontSize: 13, lineHeight: 16, fontWeight: "900" },
  rankChipSuit: { fontSize: 12, lineHeight: 14 },
  rankEllipsis: { color: APP_COLORS.goldPale, fontSize: 16, fontWeight: "900", paddingHorizontal: 1 },
  suitRed: { color: APP_COLORS.danger },
  suitBlack: { color: APP_COLORS.night },
  trumpCutDemo: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "transparent",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
  },
  trumpPill: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: APP_SURFACES.accentSoft,
    borderWidth: 1,
    borderColor: APP_SURFACES.accentBorder,
  },
  trumpPillText: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  trumpPillSuit: { color: APP_COLORS.cream, fontSize: 12, fontWeight: "900" },
  trumpCutRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 8 },
  cutSide: { flex: 1, alignItems: "center", gap: 4 },
  demoCard: {
    minWidth: 56,
    height: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: APP_COLORS.parchment,
    borderWidth: 1,
    borderColor: "rgba(23,33,29,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  demoCardWinner: { borderColor: APP_COLORS.gold, borderWidth: 2 },
  demoCardFace: { fontSize: 17, fontWeight: "900" },
  cutRole: { color: APP_COLORS.mint, fontSize: 11, fontWeight: "700", writingDirection: "rtl" },
  cutTrumpRow: { flexDirection: arabicRow(), alignItems: "center", gap: 3 },
  cutTrumpLabel: { color: APP_COLORS.goldPale, fontSize: 11, fontWeight: "800", writingDirection: "rtl" },
  cutTrumpSuit: { color: APP_COLORS.goldPale, fontSize: 12, fontWeight: "900" },
  winnerBadge: {
    paddingHorizontal: 9,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
  },
  winnerBadgeText: { color: APP_COLORS.night, fontSize: 11, fontWeight: "900", writingDirection: "rtl" },
  vsBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: APP_SURFACES.pillSurface,
    borderWidth: 1,
    borderColor: APP_SURFACES.cardBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  vsText: { color: APP_COLORS.goldPale, fontSize: 14, fontWeight: "900" },
  scoringDemo: { flexDirection: arabicRow(), gap: 8, marginTop: 12 },
  scoreOutcome: { flex: 1, borderRadius: 14, padding: 9, borderWidth: 1, gap: 4 },
  scoreOutcomeSuccess: { backgroundColor: "rgba(9,34,27,0.72)", borderColor: "rgba(158,224,198,0.38)" },
  scoreOutcomeFail: { backgroundColor: "rgba(9,34,27,0.72)", borderColor: "rgba(245,152,146,0.38)" },
  scoreOutcomeTop: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "space-between", gap: 4 },
  scoreOutcomeTitleSuccess: { flexShrink: 1, color: "#9EE0C6", fontSize: 11, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  scoreOutcomeTitleFail: { flexShrink: 1, color: APP_COLORS.dangerSoft, fontSize: 11, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  scoreDeltaPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, borderWidth: 1 },
  scoreDeltaPillSuccess: { backgroundColor: "rgba(9,34,27,0.82)", borderColor: "rgba(158,224,198,0.48)" },
  scoreDeltaPillFail: { backgroundColor: "rgba(9,34,27,0.82)", borderColor: "rgba(245,152,146,0.48)" },
  scoreDeltaSuccessText: { color: "#9EE0C6", fontSize: 12, fontWeight: "900" },
  scoreDeltaFailText: { color: APP_COLORS.dangerSoft, fontSize: 12, fontWeight: "900" },
  scoreFormula: { color: APP_COLORS.cream, fontSize: 11.5, fontWeight: "800", textAlign: "right", writingDirection: "rtl" },
  scoreSubnote: { color: APP_COLORS.mint, fontSize: 10.5, textAlign: "right", writingDirection: "rtl" },
  opponentNoteRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "flex-start", gap: 4 },
  opponentDeltaText: { color: "#9EE0C6", fontSize: 11, fontWeight: "900" },
  tip: { backgroundColor: APP_SURFACES.cardSurfaceElevated, borderRadius: 20, borderWidth: 1, borderColor: APP_SURFACES.cardBorderStrong, padding: 16, marginTop: 10, overflow: "hidden" },
  tipSheen: { position: "absolute", top: 0, left: 20, right: 20, height: 1.4, borderRadius: 1, backgroundColor: APP_SURFACES.cardTopSheen },
  tipTitle: { color: APP_COLORS.goldPale, fontSize: 15, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  tipText: { color: APP_COLORS.cream, fontSize: 13, lineHeight: 20, marginTop: 4, textAlign: "right", writingDirection: "rtl" },
  backRow: { flexDirection: arabicRow(), alignItems: "center", justifyContent: "flex-start", marginBottom: 10 },
  backButton: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: APP_SURFACES.cardSurface, borderWidth: 1, borderColor: APP_SURFACES.accentBorder },
  backButtonText: { color: APP_COLORS.goldPale, fontSize: 13, fontWeight: "900", fontFamily: APP_FONTS.bold, writingDirection: "rtl" },
});

