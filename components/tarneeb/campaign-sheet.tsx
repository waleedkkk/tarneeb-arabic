import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useCampaign } from "@/lib/tarneeb/campaign/campaign-context";
import type { CampaignStageDef, CampaignStageId } from "@/lib/tarneeb/campaign/stages";
import type { CampaignStars } from "@/lib/tarneeb/campaign/state";
import { getEffectivePersona, getPersonaAvatarSource } from "@/lib/tarneeb/personas";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset } from "@/lib/tarneeb/ui-art";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { RoyalBadgeArt, RoyalSvgIcon } from "./royal-icons";

export interface CampaignSheetProps {
  visible: boolean;
  onClose: () => void;
  onStartStage: (stageId: CampaignStageId) => void;
}

function renderStarsText(stars: CampaignStars): string {
  return `${"★".repeat(stars)}${"☆".repeat(3 - stars)}`;
}

export function CampaignSheet({ visible, onClose, onStartStage }: CampaignSheetProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { state, stages, summary, isUnlocked } = useCampaign();

  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق رحلة المجلس"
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
              <Text style={[styles.title, { color: accentText }]}>رحلة المجلس</Text>
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
                واجه الشخصيات السبع وزعماء المجلس الثلاثة لتحصل على لقب «بطل المجلس»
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
            <View
              style={[
                styles.summaryPill,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.14)",
                },
              ]}
            >
              <Text style={[styles.summaryValue, { color: accentText }]}>{summary.clearedStages}/{summary.totalStages}</Text>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>مراحل مكتملة</Text>
            </View>
            <View
              style={[
                styles.summaryPill,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.14)",
                },
              ]}
            >
              <Text style={[styles.summaryValue, { color: accentText }]}>★ {summary.totalStars}/{summary.maxStars}</Text>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>مجموع النجوم</Text>
            </View>
            <View
              style={[
                styles.summaryPill,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.14)",
                },
                summary.completed && [
                  styles.summaryPillChampion,
                  { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold },
                ],
              ]}
            >
              <View style={styles.summaryChampionRow}>
                <RoyalBadgeArt source={getHubIconAsset(summary.completed ? "campaign" : "locked")} size={16} />
                <Text
                  style={[
                    styles.summaryValue,
                    { color: accentText },
                    summary.completed && [styles.summaryChampionText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.gold }],
                  ]}
                >
                  {summary.completed ? "مفتوح" : "مقفل"}
                </Text>
              </View>
              <Text style={[styles.summaryLabel, { color: appTheme.colors.mint }]}>بطل المجلس</Text>
            </View>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
            {stages.map((stage) => {
              const record = state.stages[stage.id];
              const unlocked = isUnlocked(stage.id);
              const isCurrent = unlocked && record.stars === 0;
              return (
                <StageCard
                  key={stage.id}
                  stage={stage}
                  stars={record.stars}
                  unlocked={unlocked}
                  isCurrent={isCurrent}
                  onPress={() => onStartStage(stage.id)}
                />
              );
            })}
          </ScrollView>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="العودة للرئيسية"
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

function StageCard({
  stage,
  stars,
  unlocked,
  isCurrent,
  onPress,
}: {
  stage: CampaignStageDef;
  stars: CampaignStars;
  unlocked: boolean;
  isCurrent: boolean;
  onPress: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const persona = getEffectivePersona(stage.featuredPersonaId);
  const avatarSource = persona.avatarSource ?? getPersonaAvatarSource(persona.avatarUri);
  const cleared = stars >= 1;

  return (
    <View
      style={[
        styles.stageCard,
        {
          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
          borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.15)",
          borderWidth: isTactile ? 1.5 : 1,
          borderBottomWidth: isTactile ? 3 : 1,
        },
        stage.boss && [
          styles.stageCardBoss,
          { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
        ],
        isCurrent && [styles.stageCardCurrent, { borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold }],
        !unlocked && styles.stageCardLocked,
      ]}
    >
      <View style={styles.stageTopRow}>
        <View style={styles.avatarWrap}>
          {avatarSource ? (
            <Image source={avatarSource} style={[styles.avatar, { borderColor: appTheme.surfaces.accentBorder }]} resizeMode="cover" />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: appTheme.colors.pine, borderColor: appTheme.surfaces.accentBorder }]}>
              <Text style={[styles.avatarFallbackText, { color: accentText }]}>{persona.name.slice(0, 1)}</Text>
            </View>
          )}
          <View
            style={[
              styles.stageNumberBadge,
              { backgroundColor: appTheme.colors.ink, borderColor: appTheme.colors.gold },
              stage.boss && [styles.stageNumberBadgeBoss, { backgroundColor: appTheme.colors.gold }],
            ]}
          >
            {stage.boss ? (
              <RoyalBadgeArt source={getHubIconAsset("crown")} fallback="👑" size={15} />
            ) : (
              <Text style={[styles.stageNumberText, { color: accentText }]}>{stage.index}</Text>
            )}
          </View>
        </View>

        <View style={styles.stageInfo}>
          <View style={styles.stageTitleRow}>
            <Text style={[styles.stageTitle, { color: appTheme.colors.cream }]} numberOfLines={1}>
              {stage.index}. {stage.title}
            </Text>
            {unlocked ? (
              <Text
                style={[
                  styles.starsText,
                  { color: isTactile ? "rgba(51,41,34,0.28)" : "rgba(255,248,231,0.45)" },
                  cleared && [styles.starsTextEarned, { color: isTactile ? appTheme.colors.goldBright : appTheme.colors.gold }],
                ]}
              >
                {renderStarsText(stars)}
              </Text>
            ) : (
              <RoyalSvgIcon name="lock" size={14} color={appTheme.colors.mint} />
            )}
          </View>
          <Text style={[styles.stageOpponents, { color: accentText }]} numberOfLines={1}>
            الخصوم: {stage.opponentLabel}
          </Text>
          <Text style={[styles.stageTip, { color: appTheme.colors.mint }]} numberOfLines={2}>
            {stage.tip}
          </Text>
        </View>
      </View>

      <View style={styles.stageBottomRow}>
        <View style={styles.metaPills}>
          <Text
            style={[
              styles.metaPill,
              {
                color: appTheme.colors.mintPale,
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
              },
            ]}
          >
            {stage.aiLevel}
          </Text>
          <Text
            style={[
              styles.metaPill,
              {
                color: appTheme.colors.mintPale,
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
              },
            ]}
          >
            هدف {stage.targetScore}
          </Text>
          <Text
            style={[
              styles.metaPill,
              styles.metaPillXp,
              { color: accentText, backgroundColor: appTheme.surfaces.accentSoft },
            ]}
          >
            {cleared ? (stars < 3 ? `+${stage.starBonusXp} XP/نجمة` : "مكتملة ✓") : `+${stage.firstClearXp} XP`}
          </Text>
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            unlocked
              ? `${cleared ? "إعادة" : "بدء"} المرحلة ${stage.index}: ${stage.title}`
              : `المرحلة ${stage.index} مغلقة`
          }
          disabled={!unlocked}
          onPress={onPress}
          style={({ pressed }) => [
            styles.playButton,
            { backgroundColor: appTheme.colors.gold },
            isTactile && unlocked && !cleared && { borderWidth: 1.5, borderBottomWidth: 3, borderColor: appTheme.style.cardBorderColor },
            cleared && [
              styles.playButtonReplay,
              { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.colors.gold },
            ],
            !unlocked && [
              styles.playButtonLocked,
              {
                backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255,248,231,0.08)",
                borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.16)",
              },
            ],
            pressed && unlocked && styles.pressed,
          ]}
        >
          <Text
            style={[
              styles.playButtonText,
              { color: cleared ? accentText : appTheme.colors.night },
              !unlocked && [styles.playButtonTextLocked, { color: appTheme.colors.mint }],
            ]}
          >
            {!unlocked ? "مغلقة" : cleared ? "إعادة" : "ابدأ"}
          </Text>
        </Pressable>
      </View>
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
    maxHeight: "88%",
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
    marginBottom: 12,
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 12,
  },
  headerTitles: {
    flex: 1,
    alignItems: "stretch",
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
    fontSize: 12,
    lineHeight: 18,
    marginTop: 3,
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
    marginBottom: 12,
  },
  summaryPill: {
    flex: 1,
    borderRadius: 13,
    paddingVertical: 8,
    paddingHorizontal: 6,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
    alignItems: "center",
  },
  summaryPillChampion: {
    backgroundColor: "rgba(227,179,65,0.18)",
    borderColor: "rgba(227,179,65,0.65)",
  },
  summaryChampionRow: {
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
  summaryChampionText: {
    color: APP_COLORS.gold,
  },
  summaryLabel: {
    color: APP_COLORS.mint,
    fontSize: 10,
    marginTop: 2,
    writingDirection: "rtl",
  },
  listContent: {
    gap: 10,
    paddingBottom: 10,
  },
  stageCard: {
    borderRadius: 16,
    padding: 12,
    backgroundColor: "rgba(255,248,231,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.15)",
    gap: 10,
  },
  stageCardBoss: {
    backgroundColor: "rgba(227,179,65,0.10)",
    borderColor: "rgba(227,179,65,0.48)",
  },
  stageCardCurrent: {
    borderColor: APP_COLORS.gold,
    borderWidth: 1.5,
  },
  stageCardLocked: {
    opacity: 0.56,
  },
  stageTopRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
  },
  avatarWrap: {
    position: "relative",
    width: 48,
    height: 48,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.55)",
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: APP_COLORS.pine,
    borderWidth: 1.5,
    borderColor: "rgba(227,179,65,0.55)",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: APP_COLORS.goldPale,
    fontSize: 18,
    fontWeight: "900",
  },
  stageNumberBadge: {
    position: "absolute",
    bottom: -2,
    left: -2,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: APP_COLORS.ink,
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  stageNumberBadgeBoss: {
    backgroundColor: APP_COLORS.gold,
  },
  stageNumberText: {
    color: APP_COLORS.goldPale,
    fontSize: 10,
    fontWeight: "900",
  },
  stageInfo: {
    flex: 1,
    alignItems: "stretch",
  },
  stageTitleRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  stageTitle: {
    flex: 1,
    color: APP_COLORS.cream,
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  starsText: {
    color: "rgba(255,248,231,0.45)",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1,
  },
  starsTextEarned: {
    color: APP_COLORS.gold,
  },
  stageOpponents: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  stageTip: {
    color: APP_COLORS.mint,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  stageBottomRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaPills: {
    flex: 1,
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 6,
  },
  metaPill: {
    color: APP_COLORS.mintPale,
    backgroundColor: "rgba(255,248,231,0.08)",
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: "800",
    writingDirection: "rtl",
  },
  metaPillXp: {
    color: APP_COLORS.goldPale,
    backgroundColor: "rgba(227,179,65,0.16)",
  },
  playButton: {
    minWidth: 74,
    minHeight: 34,
    paddingHorizontal: 12,
    borderRadius: 11,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  playButtonReplay: {
    backgroundColor: "rgba(227,179,65,0.22)",
    borderWidth: 1,
    borderColor: APP_COLORS.gold,
  },
  playButtonLocked: {
    backgroundColor: "rgba(255,248,231,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.16)",
  },
  playButtonText: {
    color: APP_COLORS.night,
    fontSize: 12,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  playButtonTextLocked: {
    color: APP_COLORS.mint,
  },
  doneButton: {
    minHeight: 44,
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
