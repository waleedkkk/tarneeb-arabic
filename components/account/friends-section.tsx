import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { getApiBaseUrl } from "@/constants/oauth";
import { getSessionToken } from "@/lib/_core/auth";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { createFriendsClient } from "@/lib/tarneeb/friends-client";
import { GUEST_DEFAULT_AVATAR_KEY, resolveAvatarSource } from "@/lib/tarneeb/personas";
import { loadRecentPlaymates } from "@/lib/tarneeb/recent-playmates";
import { APP_FONTS, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { SectionCard } from "@/components/ui/section-card";
import { Platform } from "react-native";
import type {
  FriendEntry,
  FriendRequestEntry,
  FriendSearchResult,
  RecentPlaymate,
} from "../../shared/friends-runtime";

export interface FriendsSectionProps {
  userId: number;
}

/**
 * قسم «الأصدقاء والزملاء» للأعضاء المسجّلين (Wave 2.5):
 * - عرض الأصدقاء وحالة اتصالهم المباشر.
 * - قبول/رفض طلبات الصداقة الواردة.
 * - البحث بالاسم أو اسم المستخدم لإرسال طلب صداقة.
 * - آخر من لعبت معهم في الغرف المباشرة.
 */
export function FriendsSection({ userId }: FriendsSectionProps) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";

  const client = useMemo(
    () =>
      createFriendsClient({
        apiBaseUrl: getApiBaseUrl(),
        getToken: () => getSessionToken().catch(() => null),
        webCookieAuth: Platform.OS === "web",
      }),
    [],
  );

  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [incoming, setIncoming] = useState<FriendRequestEntry[]>([]);
  const [recentPlaymates, setRecentPlaymates] = useState<RecentPlaymate[]>([]);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<FriendSearchResult[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [snapshot, recent] = await Promise.all([
        client.listFriends().catch(() => ({ friends: [], incoming: [], outgoing: [] })),
        loadRecentPlaymates().catch(() => [] as RecentPlaymate[]),
      ]);
      setFriends(snapshot.friends);
      setIncoming(snapshot.incoming);
      setRecentPlaymates(recent);
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    void refresh();
  }, [refresh, userId]);

  const handleSearch = useCallback(
    async (rawQuery?: string) => {
      const term = (rawQuery ?? query).trim();
      if (term.length < 2) {
        setSearchResults(null);
        setStatusMessage("اكتب حرفين على الأقل للبحث.");
        return;
      }
      setSearching(true);
      setStatusMessage(null);
      try {
        const results = await client.searchPlayers(term);
        setSearchResults(results);
      } catch {
        setStatusMessage("تعذر البحث حاليًا، حاول بعد قليل.");
      } finally {
        setSearching(false);
      }
    },
    [client, query],
  );

  const handleAddFriend = useCallback(
    async (targetUserId: number) => {
      setBusyId(targetUserId);
      setStatusMessage(null);
      try {
        const res = await client.sendFriendRequest(targetUserId);
        if (!res.ok) {
          setStatusMessage(res.error ?? "تعذر إرسال طلب الصداقة.");
          return;
        }
        setStatusMessage(res.status === "accepted" ? "أصبحتما صديقين الآن!" : "تم إرسال طلب الصداقة.");
        setSearchResults((prev) =>
          prev
            ? prev.map((item) =>
                item.userId === targetUserId
                  ? { ...item, relation: res.status === "accepted" ? "friend" : "outgoing" }
                  : item,
              )
            : null,
        );
        await refresh();
      } catch {
        setStatusMessage("تعذر إرسال طلب الصداقة.");
      } finally {
        setBusyId(null);
      }
    },
    [client, refresh],
  );

  const handleRespond = useCallback(
    async (requesterId: number, action: "accept" | "decline") => {
      setBusyId(requesterId);
      setStatusMessage(null);
      try {
        const res = await client.respondFriendRequest(requesterId, action);
        if (!res.ok) {
          setStatusMessage(res.error ?? "تعذر تنفيذ الطلب.");
          return;
        }
        setStatusMessage(action === "accept" ? "تم قبول طلب الصداقة." : "تم رفض الطلب.");
        await refresh();
      } catch {
        setStatusMessage("تعذر تنفيذ الطلب.");
      } finally {
        setBusyId(null);
      }
    },
    [client, refresh],
  );

  const handleRemoveFriend = useCallback(
    async (targetUserId: number) => {
      setBusyId(targetUserId);
      setStatusMessage(null);
      try {
        await client.removeFriend(targetUserId);
        setStatusMessage("تمت إزالة الصديق.");
        await refresh();
      } catch {
        setStatusMessage("تعذر إزالة الصديق.");
      } finally {
        setBusyId(null);
      }
    },
    [client, refresh],
  );

  const rowSurface = {
    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.cardSurfaceSubtle,
    borderColor: isTactile ? appTheme.surfaces.divider : appTheme.surfaces.cardBorder,
  };

  const onlineCount = friends.filter((f) => f.isOnline).length;
  const friendNames = useMemo(
    () => new Set(friends.map((f) => f.displayName.trim())),
    [friends],
  );

  return (
    <SectionCard
      title="الأصدقاء والزملاء"
      titleStyle={{ textAlign: rtlTextAlign() }}
      action={
        <View style={[styles.headerCounts, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.surfaces.pillBorder }]}>
          <Text style={[styles.headerCountsText, { color: appTheme.colors.goldPale }]}>
            {friends.length} صديق{onlineCount > 0 ? ` · ${onlineCount} متصل` : ""}
          </Text>
        </View>
      }
    >
      <View style={styles.searchRow}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="ابحث باسم اللاعب أو المعرّف…"
          placeholderTextColor={appTheme.colors.mint}
          returnKeyType="search"
          onSubmitEditing={() => void handleSearch()}
          accessibilityLabel="البحث عن صديق"
          style={[
            styles.searchInput,
            {
              backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.surfaces.pillSurface,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.pillBorder,
              color: appTheme.colors.cream,
              textAlign: rtlTextAlign(),
            },
          ]}
        />
        <TouchableOpacity
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="تنفيذ البحث عن لاعب"
          disabled={searching}
          onPress={() => void handleSearch()}
          style={[
            styles.searchBtn,
            {
              backgroundColor: appTheme.colors.gold,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderWidth: isTactile ? 1.5 : 0,
              borderBottomWidth: isTactile ? 3 : 0,
              borderBottomColor: appTheme.colors.goldDeep,
            },
          ]}
        >
          {searching ? (
            <ActivityIndicator size="small" color={appTheme.colors.night} />
          ) : (
            <Text style={[styles.searchBtnText, { color: appTheme.colors.night }]}>بحث</Text>
          )}
        </TouchableOpacity>
      </View>

      {statusMessage ? (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.statusText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }]}
        >
          {statusMessage}
        </Text>
      ) : null}

      {searchResults !== null ? (
        <View style={styles.subSection}>
          <View style={styles.subHeader}>
            <Text style={[styles.subTitle, { color: appTheme.colors.mint }]}>نتائج البحث</Text>
            <TouchableOpacity
              hitSlop={TOUCH_SLOP}
              accessibilityRole="button"
              accessibilityLabel="إغلاق نتائج البحث"
              onPress={() => {
                setSearchResults(null);
                setQuery("");
              }}
            >
              <Text style={[styles.clearLink, { color: appTheme.colors.gold }]}>إخفاء</Text>
            </TouchableOpacity>
          </View>
          {searchResults.length === 0 ? (
            <Text style={[styles.emptyHint, { color: appTheme.colors.mint }]}>لم يُعثر على لاعبين مطابقين.</Text>
          ) : (
            searchResults.map((player) => (
              <View key={`search-${player.userId}`} style={[styles.playerRow, rowSurface]}>
                <Image
                  source={resolveAvatarSource({ avatarKey: player.avatarKey || GUEST_DEFAULT_AVATAR_KEY })}
                  style={[styles.avatar, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.accentBorder }]}
                />
                <View style={styles.playerCopy}>
                  <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                    {player.displayName}
                  </Text>
                  <Text style={[styles.playerMeta, { color: appTheme.colors.mint }]} numberOfLines={1}>
                    {player.username ? `@${player.username} · ` : ""}مستوى {player.level}
                    {player.titleLabel ? ` · ${player.titleLabel}` : ""}
                  </Text>
                </View>
                {player.relation === "none" ? (
                  <TouchableOpacity
                    activeOpacity={0.82}
                    disabled={busyId === player.userId}
                    accessibilityRole="button"
                    accessibilityLabel={`إضافة ${player.displayName} كصديق`}
                    onPress={() => void handleAddFriend(player.userId)}
                    style={[styles.smallBtn, { backgroundColor: appTheme.colors.gold }]}
                  >
                    <Text style={[styles.smallBtnText, { color: appTheme.colors.night }]}>إضافة</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.tagPill, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.surfaces.pillBorder }]}>
                    <Text style={[styles.tagPillText, { color: appTheme.colors.mint }]}>
                      {player.relation === "friend"
                        ? "صديق"
                        : player.relation === "outgoing"
                          ? "تم الإرسال"
                          : "طلب وارد"}
                    </Text>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      ) : null}

      {incoming.length > 0 ? (
        <View style={styles.subSection}>
          <Text style={[styles.subTitle, { color: appTheme.colors.goldPale }]}>
            طلبات صداقة واردة ({incoming.length})
          </Text>
          {incoming.map((req) => (
            <View key={`in-${req.userId}`} style={[styles.playerRow, rowSurface]}>
              <Image
                source={resolveAvatarSource({ avatarKey: req.avatarKey || GUEST_DEFAULT_AVATAR_KEY })}
                style={[styles.avatar, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.accentBorder }]}
              />
              <View style={styles.playerCopy}>
                <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                  {req.displayName}
                </Text>
                <Text style={[styles.playerMeta, { color: appTheme.colors.mint }]} numberOfLines={1}>
                  مستوى {req.level}{req.titleLabel ? ` · ${req.titleLabel}` : ""}
                </Text>
              </View>
              <View style={styles.actionPair}>
                <TouchableOpacity
                  activeOpacity={0.82}
                  disabled={busyId === req.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`قبول صداقة ${req.displayName}`}
                  onPress={() => void handleRespond(req.userId, "accept")}
                  style={[styles.smallBtn, { backgroundColor: appTheme.colors.gold }]}
                >
                  <Text style={[styles.smallBtnText, { color: appTheme.colors.night }]}>قبول</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  activeOpacity={0.82}
                  disabled={busyId === req.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`رفض صداقة ${req.displayName}`}
                  onPress={() => void handleRespond(req.userId, "decline")}
                  style={[styles.smallBtnOutline, { borderColor: appTheme.surfaces.cardBorder }]}
                >
                  <Text style={[styles.smallBtnOutlineText, { color: appTheme.colors.mint }]}>رفض</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <View style={styles.subSection}>
        <Text style={[styles.subTitle, { color: appTheme.colors.mint }]}>قائمة الأصدقاء</Text>
        {loading ? (
          <ActivityIndicator size="small" color={appTheme.colors.gold} style={styles.loader} />
        ) : friends.length === 0 ? (
          <Text style={[styles.emptyHint, { color: appTheme.colors.mint }]}>
            لا يوجد أصدقاء مضافون بعد. ابحث عن أصدقائك أعلاه لدعوتهم إلى طاولتك بسرعة.
          </Text>
        ) : (
          friends.map((friend) => (
            <View key={`friend-${friend.userId}`} style={[styles.playerRow, rowSurface]}>
              <View style={styles.avatarWrap}>
                <Image
                  source={resolveAvatarSource({ avatarKey: friend.avatarKey || GUEST_DEFAULT_AVATAR_KEY })}
                  style={[styles.avatar, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.accentBorder }]}
                />
                <View
                  style={[
                    styles.presenceDot,
                    {
                      backgroundColor: friend.isOnline ? appTheme.colors.gold : appTheme.colors.slate,
                      borderColor: appTheme.colors.ink,
                    },
                  ]}
                />
              </View>
              <View style={styles.playerCopy}>
                <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                  {friend.displayName}
                </Text>
                <Text style={[styles.playerMeta, { color: friend.isOnline ? appTheme.colors.goldPale : appTheme.colors.mint }]} numberOfLines={1}>
                  {friend.isOnline ? "متصل الآن" : "غير متصل"} · مستوى {friend.level}
                  {friend.titleLabel ? ` · ${friend.titleLabel}` : ""}
                </Text>
              </View>
              <TouchableOpacity
                activeOpacity={0.82}
                disabled={busyId === friend.userId}
                accessibilityRole="button"
                accessibilityLabel={`إزالة ${friend.displayName} من الأصدقاء`}
                onPress={() => void handleRemoveFriend(friend.userId)}
                style={[styles.smallBtnOutline, { borderColor: appTheme.surfaces.cardBorder }]}
              >
                <Text style={[styles.smallBtnOutlineText, { color: appTheme.colors.mint }]}>إزالة</Text>
              </TouchableOpacity>
            </View>
          ))
        )}
      </View>

      {recentPlaymates.length > 0 ? (
        <View style={styles.subSection}>
          <Text style={[styles.subTitle, { color: appTheme.colors.mint }]}>آخر من لعبت معهم</Text>
          {recentPlaymates.slice(0, 6).map((mate) => {
            const alreadyFriend = friendNames.has(mate.name.trim());
            return (
              <View key={mate.playerKey} style={[styles.playerRow, rowSurface]}>
                <Image
                  source={resolveAvatarSource({ avatarKey: mate.avatarKey || GUEST_DEFAULT_AVATAR_KEY })}
                  style={[styles.avatar, { backgroundColor: appTheme.colors.deepGreen, borderColor: appTheme.surfaces.accentBorder }]}
                />
                <View style={styles.playerCopy}>
                  <Text style={[styles.playerName, { color: appTheme.colors.cream }]} numberOfLines={1}>
                    {mate.name}
                  </Text>
                  <Text style={[styles.playerMeta, { color: appTheme.colors.mint }]} numberOfLines={1}>
                    {mate.matchesTogether} مباراة معًا
                    {typeof mate.level === "number" ? ` · مستوى ${mate.level}` : ""}
                  </Text>
                </View>
                {mate.userId !== null && !alreadyFriend ? (
                  <TouchableOpacity
                    activeOpacity={0.82}
                    disabled={busyId === mate.userId}
                    accessibilityRole="button"
                    accessibilityLabel={`إضافة ${mate.name} كصديق`}
                    onPress={() => void handleAddFriend(mate.userId!)}
                    style={[styles.smallBtn, { backgroundColor: appTheme.colors.gold }]}
                  >
                    <Text style={[styles.smallBtnText, { color: appTheme.colors.night }]}>+ صديق</Text>
                  </TouchableOpacity>
                ) : !alreadyFriend ? (
                  <TouchableOpacity
                    activeOpacity={0.82}
                    accessibilityRole="button"
                    accessibilityLabel={`البحث عن ${mate.name}`}
                    onPress={() => {
                      setQuery(mate.name);
                      void handleSearch(mate.name);
                    }}
                    style={[styles.smallBtnOutline, { borderColor: appTheme.surfaces.accentBorder }]}
                  >
                    <Text style={[styles.smallBtnOutlineText, { color: appTheme.colors.goldPale }]}>بحث</Text>
                  </TouchableOpacity>
                ) : (
                  <View style={[styles.tagPill, { backgroundColor: appTheme.surfaces.pillSurface, borderColor: appTheme.surfaces.pillBorder }]}>
                    <Text style={[styles.tagPillText, { color: appTheme.colors.mint }]}>صديق</Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : null}
    </SectionCard>
  );
}

const styles = StyleSheet.create({
  headerCounts: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  headerCountsText: {
    fontSize: 11,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  searchRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    fontFamily: APP_FONTS.regular,
    writingDirection: "rtl",
  },
  searchBtn: {
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 64,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtnText: {
    fontSize: 13,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  statusText: {
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    marginTop: 8,
  },
  subSection: {
    marginTop: 12,
    gap: 8,
  },
  subHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  subTitle: {
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  clearLink: {
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  loader: {
    marginVertical: 8,
  },
  emptyHint: {
    fontSize: 12,
    lineHeight: 19,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  playerRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  avatarWrap: {
    position: "relative",
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
  },
  presenceDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 11,
    height: 11,
    borderRadius: 6,
    borderWidth: 2,
  },
  playerCopy: {
    flex: 1,
    gap: 2,
  },
  playerName: {
    fontSize: 13,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  playerMeta: {
    fontSize: 11,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  actionPair: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  smallBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  smallBtnText: {
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  smallBtnOutline: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  smallBtnOutlineText: {
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  tagPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagPillText: {
    fontSize: 11,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
});
