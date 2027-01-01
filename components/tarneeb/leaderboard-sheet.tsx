import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { useGame } from "@/lib/tarneeb/game-context";
import {
  fetchDefaultGlobalLeaderboard,
  fetchDefaultSeasonLeaderboard,
  type GlobalLeaderboardFetchResult,
  type SeasonLeaderboardFetchResult,
} from "@/lib/tarneeb/leaderboard/client";
import { buildCouncilLeaderboard, type LeaderboardEntry } from "@/lib/tarneeb/leaderboard/council";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { resolveTitleLabelByKey } from "@/lib/tarneeb/player-titles";
import { isAvatarFrameId } from "@/lib/tarneeb/progression/cosmetics";
import { useProgression } from "@/lib/tarneeb/progression/progression-context";
import { prestigeFromLevel } from "@/lib/tarneeb/progression/xp";
import { loadPlayerProfile, type PlayerProfileData } from "@/lib/tarneeb/storage";
import { VICTORY_CREST_ASSET } from "@/lib/tarneeb/card-art";
import { APP_COLORS, APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { getHubIconAsset, getRankMedalAsset } from "@/lib/tarneeb/ui-art";
import { WEB_MODAL_SHEET_FRAME, WEB_SAFE_MODAL_ANIMATION } from "@/lib/tarneeb/viewport-width";
import type { SeasonLeaderboardEntry } from "@/shared/seasons";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { AvatarFrameRing } from "./avatar-frame-ring";
import { RoyalBadgeArt, RoyalSvgIcon } from "./royal-icons";

export interface LeaderboardSheetProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: "council" | "season" | "global";
}

function rankBadgeText(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

export function LeaderboardSheet({ visible, onClose, initialTab = "council" }: LeaderboardSheetProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { state: progression } = useProgression();
  const { settings } = useGame();
  const [tab, setTab] = useState<"council" | "season" | "global">(initialTab);
  const [profile, setProfile] = useState<PlayerProfileData | null>(null);
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalData, setGlobalData] = useState<GlobalLeaderboardFetchResult | null>(null);
  const [seasonLoading, setSeasonLoading] = useState(false);
  const [seasonData, setSeasonData] = useState<SeasonLeaderboardFetchResult | null>(null);

  const loadGlobal = useCallback(async () => {
    setGlobalLoading(true);
    const res = await fetchDefaultGlobalLeaderboard(25);
    setGlobalData(res);
    setGlobalLoading(false);
  }, []);

  const loadSeason = useCallback(async () => {
    setSeasonLoading(true);
    const res = await fetchDefaultSeasonLeaderboard(25);
    setSeasonData(res);
    setSeasonLoading(false);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setTab(initialTab);
    void loadPlayerProfile().then(setProfile).catch(() => undefined);
    void loadGlobal();
    void loadSeason();
  }, [visible, initialTab, loadGlobal, loadSeason]);

  const council = useMemo(
    () =>
      buildCouncilLeaderboard({
        displayName: profile?.name ?? "أنت",
        avatarKey: profile?.avatarKey ?? GUEST_DEFAULT_AVATAR_KEY,
        avatarFrame: settings.avatarFrame ?? progression.avatarFrame ?? null,
        totalXp: progression.totalXp,
        streak: progression.streak,
        subtitle: resolveTitleLabelByKey(profile?.titleKey) ?? undefined,
      }),
    [profile, settings.avatarFrame, progression.avatarFrame, progression.totalXp, progression.streak],
  );

  const activeEntries = tab === "council" ? council.entries : (globalData?.entries ?? []);

  return (
    <Modal transparent visible={visible} animationType={WEB_SAFE_MODAL_ANIMATION} onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="إغلاق لوحة المتصدرين"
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
                <RoyalBadgeArt source={getHubIconAsset("leaderboard")} fallback="🏅" size={22} />
                <Text style={[styles.title, { color: accentText }]}>لوحة المتصدرين</Text>
              </View>
              <Text style={[styles.subtitle, { color: appTheme.colors.mint }]}>
                تسلّق ترتيب المجلس أو نافس لاعبي طرنيب عالميًا بنقاط الخبرة (XP)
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

          <View style={styles.tabRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="ترتيب المجلس المحلي"
              onPress={() => setTab("council")}
              style={[
                styles.tabButton,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.16)",
                },
                tab === "council" && [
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
                  tab === "council" && [styles.tabTextActive, { color: accentText }],
                ]}
              >
                ترتيب المجلس
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="الموسم الحالي وقاعة الشرف"
              onPress={() => setTab("season")}
              style={[
                styles.tabButton,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.16)",
                },
                tab === "season" && [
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
                  tab === "season" && [styles.tabTextActive, { color: accentText }],
                ]}
              >
                الموسم
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="المتصدرون عالميًا"
              onPress={() => setTab("global")}
              style={[
                styles.tabButton,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.06)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.16)",
                },
                tab === "global" && [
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
                  tab === "global" && [styles.tabTextActive, { color: accentText }],
                ]}
              >
                المتصدرون عالميًا
              </Text>
            </Pressable>
          </View>

          {tab === "council" && (
            <View
              style={[
                styles.selfBanner,
                {
                  backgroundColor: appTheme.surfaces.accentSoft,
                  borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                  borderWidth: isTactile ? 1.5 : 1,
                  borderBottomWidth: isTactile ? 3 : 1,
                },
              ]}
            >
              <View style={styles.selfBannerMeta}>
                <Text style={[styles.selfBannerTitle, { color: accentText }]}>
                  مركزك في المجلس: #{council.selfEntry.rank} من {council.entries.length}
                </Text>
                {council.nextRival ? (
                  <Text style={[styles.selfBannerHint, { color: appTheme.colors.cream }]}>
                    {`تبقّى ${council.xpToNextRival} XP لتجاوز ${council.nextRival.displayName} (المركز #${council.nextRival.rank})`}
                  </Text>
                ) : (
                  <View style={styles.selfBannerHintRow}>
                    <RoyalBadgeArt source={VICTORY_CREST_ASSET} fallback="🏆" size={15} />
                    <Text style={[styles.selfBannerHint, { color: appTheme.colors.cream }]}>أنت في صدارة المجلس!</Text>
                  </View>
                )}
              </View>
              <Text style={[styles.selfBannerXp, { color: appTheme.colors.night, backgroundColor: appTheme.colors.gold }]}>
                {council.selfEntry.totalXp} XP
              </Text>
            </View>
          )}

          {tab === "season" && (
            <View
              style={[
                styles.seasonBanner,
                {
                  backgroundColor: appTheme.surfaces.accentSoft,
                  borderColor: appTheme.surfaces.accentBorder,
                },
              ]}
            >
              <View style={styles.seasonBannerTop}>
                <Text style={[styles.seasonBannerTitle, { color: accentText }]}>
                  {seasonData?.season?.name ?? "الموسم الحالي"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="تحديث تصنيف الموسم"
                  disabled={seasonLoading}
                  onPress={() => void loadSeason()}
                  style={[
                    styles.refreshButton,
                    {
                      backgroundColor: appTheme.surfaces.cardSurface,
                      borderColor: appTheme.surfaces.accentBorder,
                    },
                  ]}
                >
                  <Text style={[styles.refreshText, { color: accentText }]}>↻ تحديث</Text>
                </Pressable>
              </View>
              <Text style={[styles.seasonRewardHint, { color: appTheme.colors.mint }]}>
                {"مكافآت الختام: المركز 1 (\u2066+500 XP\u2069) · المراكز 2–3 (\u2066+300 XP\u2069) · المراكز 4–10 (\u2066+150 XP\u2069) لصندوق الهدايا"}
              </Text>
              {seasonData?.myEntry ? (
                <Text style={[styles.seasonSelfSummary, { color: appTheme.colors.cream }]}>
                  {`مركزك #${seasonData.myEntry.rank} · تصنيف ${seasonData.myEntry.rating} (${seasonData.myEntry.tierLabel}) · ${seasonData.myEntry.onlineWins}/${seasonData.myEntry.onlineMatches} فوز`}
                </Text>
              ) : null}
            </View>
          )}

          {tab === "global" && (
            <View style={styles.globalTopBar}>
              <Text style={[styles.globalStatusText, { color: appTheme.colors.mintPale }]}>
                {globalLoading
                  ? "جارٍ تحديث الترتيب العالمي…"
                  : globalData?.available
                    ? globalData.myEntry
                      ? `ترتيبك العالمي: #${globalData.myEntry.rank} · ${globalData.myEntry.totalXp} XP`
                      : formatRegisteredPlayersCount(globalData.entries.length)
                    : "الترتيب العالمي يتطلب اتصال السيرفر وقاعدة البيانات"}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="تحديث المتصدرين عالميًا"
                disabled={globalLoading}
                onPress={() => void loadGlobal()}
                style={({ pressed }) => [
                  styles.refreshButton,
                  {
                    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.1)",
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.refreshText, { color: accentText }]}>↻ تحديث</Text>
              </Pressable>
            </View>
          )}

          {tab === "season" ? (
            seasonLoading ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={appTheme.colors.gold} size="large" />
                <Text style={[styles.loadingText, { color: appTheme.colors.mint }]}>نحمّل تصنيف الموسم…</Text>
              </View>
            ) : !seasonData?.available ? (
              <View
                style={[
                  styles.emptyGlobal,
                  {
                    backgroundColor: appTheme.surfaces.cardSurface,
                    borderColor: appTheme.surfaces.divider,
                  },
                ]}
              >
                <RoyalSvgIcon name="trophy" size={34} color={accentText} />
                <Text style={[styles.emptyGlobalTitle, { color: appTheme.colors.cream }]}>
                  تصنيف الموسم غير متاح حاليًا
                </Text>
                <Text style={[styles.emptyGlobalText, { color: appTheme.colors.mint }]}>
                  {seasonData?.disabledReason ?? "تأكد من الاتصال بالخادم للاطلاع على ترتيب الموسم وقاعة الشرف."}
                </Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
                {seasonData.entries.length === 0 ? (
                  <View
                    style={[
                      styles.emptyGlobal,
                      {
                        backgroundColor: appTheme.surfaces.cardSurface,
                        borderColor: appTheme.surfaces.divider,
                      },
                    ]}
                  >
                    <Text style={[styles.emptyGlobalTitle, { color: appTheme.colors.cream }]}>
                      لم تُسجَّل نقاط في هذا الموسم بعد
                    </Text>
                    <Text style={[styles.emptyGlobalText, { color: appTheme.colors.mint }]}>
                      العب مباراة أونلاين أو اجمع XP لتدخل منافسة تصنيف Elo!
                    </Text>
                  </View>
                ) : (
                  seasonData.entries.map((entry) => (
                    <SeasonLeaderboardRow key={entry.id} entry={entry} />
                  ))
                )}

                {seasonData.hallOfFame.length > 0 ? (
                  <View style={styles.hofSection}>
                    <Text style={[styles.hofTitle, { color: accentText }]}>قاعة الشرف</Text>
                    {seasonData.hallOfFame.map((past) => (
                      <View
                        key={past.id}
                        style={[
                          styles.hofCard,
                          {
                            backgroundColor: appTheme.surfaces.cardSurfaceSubtle,
                            borderColor: appTheme.surfaces.divider,
                          },
                        ]}
                      >
                        <Text style={[styles.hofSeasonName, { color: appTheme.colors.cream }]}>
                          {past.name}
                        </Text>
                        {past.champions.length === 0 ? (
                          <Text style={[styles.hofEmpty, { color: appTheme.colors.mint }]}>
                            بلا أبطال مؤرشفين لهذا الموسم.
                          </Text>
                        ) : (
                          past.champions.slice(0, 3).map((champ) => (
                            <View key={`${past.id}-${champ.rank}`} style={styles.hofChampRow}>
                              <Text style={[styles.hofChampName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                                {`${rankBadgeText(champ.rank)} ${champ.displayName}`}
                              </Text>
                              <Text style={[styles.hofChampScore, { color: accentText }]}>
                                {champ.rating ? `${champ.rating} Elo · ${champ.totalXp} XP` : `${champ.totalXp} XP`}
                              </Text>
                            </View>
                          ))
                        )}
                      </View>
                    ))}
                  </View>
                ) : null}
              </ScrollView>
            )
          ) : tab === "global" && globalLoading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator color={appTheme.colors.gold} size="large" />
              <Text style={[styles.loadingText, { color: appTheme.colors.mint }]}>نحمّل لوحة المتصدرين العالمية…</Text>
            </View>
          ) : tab === "global" && (!globalData?.available || activeEntries.length === 0) ? (
            <View
              style={[
                styles.emptyGlobal,
                {
                  backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.05)",
                  borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.14)",
                },
              ]}
            >
              <RoyalSvgIcon name="globe" size={36} color={accentText} />
              <Text style={[styles.emptyGlobalTitle, { color: appTheme.colors.cream }]}>
                {globalData?.available ? "لا يوجد لاعبون مسجلون في اللوحة بعد" : "الترتيب العالمي غير متاح حاليًا"}
              </Text>
              <Text style={[styles.emptyGlobalText, { color: appTheme.colors.mint }]}>
                {globalData?.available
                  ? "سجّل دخولك من تبويب «حسابي» وازد نقاط خبرتك لتكون أول المتصدرين عالميًا!"
                  : "يمكنك متابعة التنافس فورًا في «ترتيب المجلس» دون إنترنت، ثم التحديث لاحقًا."}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="الانتقال إلى ترتيب المجلس"
                onPress={() => setTab("council")}
                style={({ pressed }) => [
                  styles.switchCouncilButton,
                  {
                    backgroundColor: appTheme.colors.gold,
                    ...(isTactile ? { borderWidth: 1.5, borderBottomWidth: 3, borderColor: appTheme.style.cardBorderColor } : null),
                  },
                  pressed && styles.pressed,
                ]}
              >
                <Text style={[styles.switchCouncilText, { color: appTheme.colors.night }]}>عرض ترتيب المجلس</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.listContent}>
              {activeEntries.map((entry) => (
                <LeaderboardRow key={entry.id} entry={entry} />
              ))}
            </ScrollView>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="إغلاق لوحة المتصدرين"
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

function formatRegisteredPlayersCount(count: number): string {
  if (count === 1) return "أفضل لاعب مسجّل حسب XP";
  if (count === 2) return "أفضل لاعبين مسجّلين حسب XP";
  if (count >= 3 && count <= 10) return `أفضل ${count} لاعبين مسجّلين حسب XP`;
  return `أفضل ${count} لاعبًا مسجّلًا حسب XP`;
}

function LeaderboardRow({ entry }: { entry: LeaderboardEntry }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const avatarSource = resolveAvatarSource({ avatarKey: entry.avatarKey });
  const isTop3 = entry.rank <= 3;
  const prestige = prestigeFromLevel(entry.level);

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: isTactile ? appTheme.surfaces.cardSurface : "rgba(255,248,231,0.05)",
          borderColor: isTactile ? appTheme.surfaces.divider : "rgba(255,248,231,0.12)",
        },
        isTop3 && [
          styles.rowTop,
          { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
        ],
        entry.isSelf && [
          styles.rowSelf,
          {
            backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(16,185,129,0.16)",
            borderColor: isTactile ? appTheme.chrome.memberActiveBorder : "#34D399",
          },
        ],
      ]}
    >
      <View style={styles.rankCol}>
        {isTop3 ? (
          <RoyalBadgeArt
            source={getRankMedalAsset(entry.rank)}
            fallback={rankBadgeText(entry.rank)}
            size={24}
            fallbackStyle={styles.rankTextMedal}
          />
        ) : (
          <Text style={[styles.rankText, { color: appTheme.colors.mintPale }]}>{rankBadgeText(entry.rank)}</Text>
        )}
      </View>

      <AvatarFrameRing frame={entry.avatarFrame} style={styles.avatarRing}>
        {avatarSource ? (
          <Image source={avatarSource} style={styles.avatar} resizeMode="cover" />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: appTheme.colors.pine }]}>
            <Text style={[styles.avatarFallbackText, { color: accentText }]}>{entry.displayName.slice(0, 1)}</Text>
          </View>
        )}
      </AvatarFrameRing>

      <View style={styles.nameCol}>
        <Text
          style={[
            styles.nameText,
            { color: appTheme.colors.cream },
            entry.isSelf && [styles.nameTextSelf, { color: isTactile ? appTheme.colors.slate : "#6EE7B7" }],
          ]}
          numberOfLines={1}
        >
          {entry.displayName} {entry.isSelf ? "(أنت)" : ""}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: appTheme.colors.mint }]} numberOfLines={1}>
            المستوى {entry.level}
          </Text>
          {prestige.unlocked ? (
            <Text style={[styles.prestigeInline, { color: accentText }]} numberOfLines={1}>
              {`★ ${prestige.numeral}`}
            </Text>
          ) : null}
          {entry.subtitle ? (
            <Text
              style={[
                styles.metaTitleText,
                { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale },
              ]}
              numberOfLines={1}
            >
              {`· ✦ ${entry.subtitle}`}
            </Text>
          ) : null}
          {entry.streak > 0 && (
            <View style={[styles.streakMeta, { backgroundColor: appTheme.surfaces.pillSurface }]}>
              <RoyalBadgeArt source={getHubIconAsset("streak")} fallback="🔥" size={12} />
              <Text style={[styles.metaText, { color: appTheme.colors.mint }]}>{entry.streak}</Text>
            </View>
          )}
        </View>
      </View>

      <View style={styles.xpCol}>
        <Text style={[styles.xpValue, { color: accentText }]}>{entry.totalXp}</Text>
        <Text style={[styles.xpUnit, { color: appTheme.colors.mint }]}>XP</Text>
      </View>
    </View>
  );
}

function SeasonLeaderboardRow({ entry }: { entry: SeasonLeaderboardEntry }) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const avatarSource = resolveAvatarSource({ avatarKey: entry.avatarKey });
  const isTop3 = entry.rank <= 3;
  const prestige = prestigeFromLevel(entry.level);
  const safeFrame = isAvatarFrameId(entry.avatarFrame) ? entry.avatarFrame : null;

  return (
    <View
      style={[
        styles.row,
        {
          backgroundColor: appTheme.surfaces.cardSurface,
          borderColor: appTheme.surfaces.divider,
        },
        isTop3 && [
          styles.rowTop,
          { backgroundColor: appTheme.surfaces.accentSoft, borderColor: appTheme.surfaces.accentBorder },
        ],
        entry.isSelf && {
          backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : appTheme.surfaces.accentSoft,
          borderColor: isTactile ? appTheme.chrome.memberActiveBorder : appTheme.colors.goldBright,
          borderWidth: 1.5,
        },
      ]}
    >
      <View style={styles.rankCol}>
        {isTop3 ? (
          <RoyalBadgeArt
            source={getRankMedalAsset(entry.rank)}
            fallback={rankBadgeText(entry.rank)}
            size={24}
            fallbackStyle={styles.rankTextMedal}
          />
        ) : (
          <Text style={[styles.rankText, { color: appTheme.colors.mintPale }]}>{rankBadgeText(entry.rank)}</Text>
        )}
      </View>

      <AvatarFrameRing frame={safeFrame} style={styles.avatarRing}>
        {avatarSource ? (
          <Image source={avatarSource} style={styles.avatar} resizeMode="cover" />
        ) : (
          <View style={[styles.avatarFallback, { backgroundColor: appTheme.colors.pine }]}>
            <Text style={[styles.avatarFallbackText, { color: accentText }]}>{entry.displayName.slice(0, 1)}</Text>
          </View>
        )}
      </AvatarFrameRing>

      <View style={styles.nameCol}>
        <Text
          style={[
            styles.nameText,
            { color: entry.isSelf ? (isTactile ? appTheme.colors.slate : appTheme.colors.goldBright) : appTheme.colors.cream },
          ]}
          numberOfLines={1}
        >
          {entry.displayName} {entry.isSelf ? "(أنت)" : ""}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[styles.metaText, { color: appTheme.colors.mint }]} numberOfLines={1}>
            المستوى {entry.level}
          </Text>
          {prestige.unlocked ? (
            <Text style={[styles.prestigeInline, { color: accentText }]} numberOfLines={1}>
              {`★ ${prestige.numeral}`}
            </Text>
          ) : null}
          <Text style={[styles.metaText, { color: appTheme.colors.mintPale }]} numberOfLines={1}>
            {`· ${entry.tierLabel}`}
          </Text>
          {entry.subtitle ? (
            <Text style={[styles.metaTitleText, { color: accentText }]} numberOfLines={1}>
              {`· ✦ ${entry.subtitle}`}
            </Text>
          ) : null}
          {entry.onlineMatches > 0 ? (
            <Text style={[styles.metaText, { color: appTheme.colors.mint }]} numberOfLines={1}>
              {`· ${entry.onlineWins}/${entry.onlineMatches} فوز`}
            </Text>
          ) : null}
        </View>
      </View>

      <View style={styles.eloCol}>
        <Text style={[styles.eloValue, { color: accentText }]}>{entry.rating}</Text>
        <Text style={[styles.eloSub, { color: appTheme.colors.mintPale }]}>Elo</Text>
        <Text style={[styles.eloSub, { color: appTheme.colors.mint }]}>{`${entry.seasonXp} XP`}</Text>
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
  tabRow: {
    flexDirection: arabicRow(),
    gap: 8,
    marginBottom: 10,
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
  selfBanner: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 14,
    padding: 11,
    marginBottom: 10,
    backgroundColor: "rgba(227,179,65,0.14)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.48)",
  },
  selfBannerMeta: {
    flex: 1,
    alignItems: "stretch",
  },
  selfBannerTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 13,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  selfBannerHintRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    marginTop: 2,
  },
  selfBannerHint: {
    color: APP_COLORS.cream,
    fontSize: 11,
    marginTop: 2,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  selfBannerXp: {
    color: APP_COLORS.night,
    backgroundColor: APP_COLORS.gold,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    fontSize: 12,
    fontWeight: "900",
  },
  globalTopBar: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 10,
  },
  globalStatusText: {
    flex: 1,
    color: APP_COLORS.mintPale,
    fontSize: 11,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  refreshButton: {
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: "rgba(255,248,231,0.1)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.4)",
  },
  refreshText: {
    color: APP_COLORS.goldPale,
    fontSize: 11,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  loadingWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 36,
    gap: 10,
  },
  loadingText: {
    color: APP_COLORS.mint,
    fontSize: 13,
    writingDirection: "rtl",
  },
  emptyGlobal: {
    alignItems: "center",
    paddingVertical: 24,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: "rgba(255,248,231,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.14)",
    gap: 8,
  },
  emptyGlobalIcon: {
    fontSize: 30,
  },
  emptyGlobalTitle: {
    color: APP_COLORS.cream,
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
    writingDirection: "rtl",
  },
  emptyGlobalText: {
    color: APP_COLORS.mint,
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
    writingDirection: "rtl",
  },
  switchCouncilButton: {
    marginTop: 4,
    minHeight: 38,
    paddingHorizontal: 16,
    borderRadius: 11,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  switchCouncilText: {
    color: APP_COLORS.night,
    fontSize: 12,
    fontWeight: "900",
    writingDirection: "rtl",
  },
  listContent: {
    gap: 8,
    paddingBottom: 8,
  },
  row: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: "rgba(255,248,231,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,248,231,0.12)",
  },
  rowTop: {
    backgroundColor: "rgba(227,179,65,0.08)",
    borderColor: "rgba(227,179,65,0.28)",
  },
  rowSelf: {
    backgroundColor: "rgba(16,185,129,0.16)",
    borderColor: "#34D399",
    borderWidth: 1.5,
  },
  rankCol: {
    width: 30,
    alignItems: "center",
  },
  rankText: {
    color: APP_COLORS.mintPale,
    fontSize: 13,
    fontWeight: "900",
  },
  rankTextMedal: {
    fontSize: 18,
  },
  avatarRing: {
    padding: 2,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  avatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: APP_COLORS.pine,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarFallbackText: {
    color: APP_COLORS.goldPale,
    fontSize: 15,
    fontWeight: "900",
  },
  nameCol: {
    flex: 1,
    alignItems: "stretch",
  },
  nameText: {
    color: APP_COLORS.cream,
    fontSize: 13,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  nameTextSelf: {
    color: "#6EE7B7",
  },
  metaRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    flexWrap: "wrap",
    gap: 4,
    marginTop: 2,
  },
  streakMeta: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 2,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  metaText: {
    color: APP_COLORS.mint,
    fontSize: 10,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  metaTitleText: {
    fontSize: 10,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  xpCol: {
    alignItems: "center",
    minWidth: 52,
  },
  xpValue: {
    color: APP_COLORS.goldPale,
    fontSize: 14,
    fontWeight: "900",
  },
  xpUnit: {
    color: APP_COLORS.mint,
    fontSize: 9,
    fontWeight: "800",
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
  seasonBanner: {
    borderRadius: 14,
    padding: 11,
    marginBottom: 10,
    borderWidth: 1,
    gap: 5,
  },
  seasonBannerTop: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  seasonBannerTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  seasonRewardHint: {
    fontSize: 11,
    lineHeight: 16,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  seasonSelfSummary: {
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 16,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  hofSection: {
    marginTop: 12,
    gap: 8,
  },
  hofTitle: {
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  hofCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 11,
    gap: 5,
  },
  hofSeasonName: {
    fontSize: 12,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  hofEmpty: {
    fontSize: 11,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  hofChampRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  hofChampName: {
    flex: 1,
    fontSize: 12,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  hofChampScore: {
    fontSize: 11,
    fontWeight: "900",
  },
  prestigeInline: {
    fontSize: 10,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  eloCol: {
    alignItems: "center",
    minWidth: 56,
  },
  eloValue: {
    fontSize: 14,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  eloSub: {
    fontSize: 9,
    fontWeight: "800",
  },
  pressed: {
    opacity: 0.78,
  },
});
