import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { useAppTheme } from "@/lib/tarneeb/app-themes";
import { usePlayerAccountLive, type PlayerInboxItem } from "@/lib/tarneeb/player-account-live";
import { APP_COLORS, APP_FONTS, SPACING } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";
import { GRANTABLE_REWARD_LABELS, type GrantableRewardId } from "@/shared/admin-rbac";
import { useWebModalEscape } from "@/hooks/useWebModalEscape";

const KIND_META: Record<PlayerInboxItem["kind"], { label: string; bg: string; border: string; text: string }> = {
  notice: {
    label: "تنبيه",
    bg: "rgba(227, 179, 65, 0.14)",
    border: "rgba(227, 179, 65, 0.45)",
    text: APP_COLORS.goldPale,
  },
  warning: {
    label: "تحذير",
    bg: "rgba(232, 108, 108, 0.16)",
    border: "rgba(232, 108, 108, 0.55)",
    text: APP_COLORS.dangerSoft,
  },
  gift: {
    label: "هدية",
    bg: "rgba(74, 212, 149, 0.16)",
    border: "rgba(74, 212, 149, 0.52)",
    text: APP_COLORS.mintPale,
  },
};

function formatDateAr(value: string | Date | null): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function rewardLabel(rewardId: string | null): string {
  if (!rewardId) return "";
  return GRANTABLE_REWARD_LABELS[rewardId as GrantableRewardId] ?? rewardId;
}

export function PlayerInboxSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const appTheme = useAppTheme();
  const isTactile = appTheme.style.styleFamily === "tactile";
  const accentText = isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale;
  const { inbox, loading, refresh, markRead, claimGift } = usePlayerAccountLive();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  useWebModalEscape(visible, onClose);

  const kindMeta: Record<PlayerInboxItem["kind"], { label: string; bg: string; border: string; text: string }> = {
    notice: {
      label: KIND_META.notice.label,
      bg: appTheme.surfaces.accentSoft,
      border: appTheme.surfaces.accentBorder,
      text: accentText,
    },
    warning: {
      label: KIND_META.warning.label,
      bg: isTactile ? "rgba(185, 28, 28, 0.12)" : KIND_META.warning.bg,
      border: isTactile ? "rgba(185, 28, 28, 0.45)" : KIND_META.warning.border,
      text: appTheme.colors.dangerSoft,
    },
    gift: {
      label: KIND_META.gift.label,
      bg: isTactile ? appTheme.chrome.homeCardSolvedBg : KIND_META.gift.bg,
      border: isTactile ? appTheme.chrome.memberActiveBorder : KIND_META.gift.border,
      text: isTactile ? appTheme.colors.slate : appTheme.colors.mintPale,
    },
  };

  const handleClaim = async (item: PlayerInboxItem) => {
    setBusyId(item.id);
    setFeedback(null);
    const res = await claimGift(item.id);
    setBusyId(null);
    if (res.ok) {
      const parts: string[] = [];
      if ((res.claimedXp ?? 0) > 0) parts.push(`+${res.claimedXp} XP`);
      if (res.claimedRewardId) parts.push(rewardLabel(res.claimedRewardId));
      setFeedback({
        ok: true,
        text: parts.length > 0 ? `تم استلام الهدية: ${parts.join(" · ")}` : "تم استلام الهدية بنجاح.",
      });
    } else {
      setFeedback({ ok: false, text: res.error ?? "تعذر استلام الهدية." });
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: appTheme.chrome.modalBackdrop }]}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: appTheme.chrome.modalSheetBg,
              borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.colors.gold,
              borderTopWidth: isTactile ? 2 : 1,
            },
            WEB_MODAL_SHEET_FRAME,
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: accentText }]}>صندوق الرسائل والهدايا</Text>
            <View style={styles.headerActions}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="تحديث الرسائل"
                onPress={() => {
                  setFeedback(null);
                  void refresh();
                }}
                style={[
                  styles.refreshBtn,
                  {
                    backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
                    borderColor: isTactile ? appTheme.style.cardBorderColor : appTheme.surfaces.accentBorder,
                  },
                ]}
              >
                <Text style={[styles.refreshBtnText, { color: accentText }]}>تحديث</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="إغلاق"
                onPress={onClose}
                style={[
                  styles.closeBtn,
                  {
                    backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "rgba(255, 248, 231, 0.1)",
                    borderWidth: isTactile ? 1 : 0,
                    borderColor: appTheme.surfaces.divider,
                  },
                ]}
              >
                <Text style={[styles.closeBtnText, { color: appTheme.colors.cream }]}>إغلاق</Text>
              </TouchableOpacity>
            </View>
          </View>

          {feedback ? (
            <View
              style={[
                styles.feedback,
                feedback.ok
                  ? [
                      styles.feedbackOk,
                      isTactile && { backgroundColor: appTheme.chrome.homeCardSolvedBg, borderColor: appTheme.chrome.memberActiveBorder },
                    ]
                  : [
                      styles.feedbackErr,
                      isTactile && { backgroundColor: "rgba(185, 28, 28, 0.10)", borderColor: "rgba(185, 28, 28, 0.45)" },
                    ],
              ]}
            >
              <Text accessibilityLiveRegion="polite" style={[styles.feedbackText, { color: appTheme.colors.cream }]}>{feedback.text}</Text>
            </View>
          ) : null}

          <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
            {loading && inbox.length === 0 ? (
              <View style={styles.emptyWrap}>
                <ActivityIndicator color={appTheme.colors.gold} />
                <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>جارٍ تحميل الرسائل…</Text>
              </View>
            ) : inbox.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={[styles.emptyText, { color: appTheme.colors.mint }]}>لا توجد رسائل أو هدايا من الإدارة حاليًا.</Text>
              </View>
            ) : (
              inbox.map((item) => {
                const meta = kindMeta[item.kind];
                const isExpired =
                  item.expiresAt !== null && new Date(item.expiresAt).getTime() <= Date.now();
                const canClaim = item.kind === "gift" && !item.claimedAt && !isExpired;
                return (
                  <View
                    key={item.id}
                    style={[
                      styles.card,
                      {
                        backgroundColor: isTactile ? appTheme.surfaces.cardSurface : appTheme.colors.pine,
                        borderColor: meta.border,
                        borderWidth: isTactile ? 1.5 : 1,
                        borderBottomWidth: isTactile ? 3 : 1,
                      },
                      !item.readAt && [
                        styles.cardUnread,
                        { backgroundColor: isTactile ? appTheme.chrome.homeCardSolvedBg : "rgba(22, 98, 74, 0.85)" },
                      ],
                    ]}
                  >
                    <View style={styles.cardTop}>
                      <View style={[styles.badge, { backgroundColor: meta.bg, borderColor: meta.border }]}>
                        <Text style={[styles.badgeText, { color: meta.text }]}>{meta.label}</Text>
                      </View>
                      <Text style={[styles.dateText, { color: appTheme.colors.mint }]}>{formatDateAr(item.createdAt)}</Text>
                    </View>
                    <Text style={[styles.cardTitle, { color: appTheme.colors.cream }]}>{item.title}</Text>
                    <Text style={[styles.cardBody, { color: appTheme.colors.mintPale }]}>{item.body}</Text>

                    {item.kind === "gift" ? (
                      <View style={styles.giftMeta}>
                        {item.giftXp > 0 ? (
                          <Text style={[styles.giftPill, { color: accentText, backgroundColor: appTheme.surfaces.accentSoft }]}>+{item.giftXp} XP</Text>
                        ) : null}
                        {item.giftRewardId ? (
                          <Text style={[styles.giftPill, { color: accentText, backgroundColor: appTheme.surfaces.accentSoft }]}>{rewardLabel(item.giftRewardId)}</Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View style={styles.cardActions}>
                      {canClaim ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel={`استلام هدية ${item.title}`}
                          disabled={busyId === item.id}
                          onPress={() => void handleClaim(item)}
                          style={[
                            styles.claimBtn,
                            { backgroundColor: appTheme.colors.gold },
                            isTactile && { borderWidth: 1.5, borderBottomWidth: 3, borderColor: appTheme.style.cardBorderColor },
                          ]}
                        >
                          <Text style={[styles.claimBtnText, { color: appTheme.colors.night }]}>
                            {busyId === item.id ? "جارٍ الاستلام…" : "استلام الهدية"}
                          </Text>
                        </TouchableOpacity>
                      ) : item.kind === "gift" && item.claimedAt ? (
                        <Text style={[styles.statusMuted, { color: appTheme.colors.mint }]}>تم الاستلام</Text>
                      ) : item.kind === "gift" && isExpired ? (
                        <Text style={[styles.statusErr, { color: appTheme.colors.dangerSoft }]}>منتهية الصلاحية</Text>
                      ) : null}

                      {!item.readAt && item.kind !== "gift" ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          accessibilityLabel="تحديد كمقروء"
                          onPress={() => void markRead(item.id)}
                          style={[
                            styles.readBtn,
                            {
                              borderColor: isTactile ? appTheme.style.cardBorderColor : "rgba(255, 248, 231, 0.25)",
                              backgroundColor: isTactile ? appTheme.surfaces.cardSurfaceSubtle : "transparent",
                            },
                          ]}
                        >
                          <Text style={[styles.readBtnText, { color: appTheme.colors.cream }]}>تمت القراءة</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    direction: "ltr",
    backgroundColor: "rgba(4, 16, 12, 0.8)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "86%",
    backgroundColor: APP_COLORS.ink,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: APP_COLORS.gold,
    paddingHorizontal: SPACING.md,
    paddingTop: SPACING.md,
    paddingBottom: SPACING.lg,
    direction: "ltr",
  },
  header: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  title: {
    color: APP_COLORS.goldPale,
    fontSize: 18,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  headerActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
  },
  refreshBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: APP_COLORS.pine,
    borderWidth: 1,
    borderColor: "rgba(227, 179, 65, 0.35)",
  },
  refreshBtnText: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(255, 248, 231, 0.1)",
  },
  closeBtnText: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  feedback: {
    borderRadius: 12,
    padding: 10,
    marginBottom: SPACING.sm,
    borderWidth: 1,
  },
  feedbackOk: {
    backgroundColor: "rgba(74, 212, 149, 0.15)",
    borderColor: "rgba(74, 212, 149, 0.45)",
  },
  feedbackErr: {
    backgroundColor: "rgba(232, 108, 108, 0.16)",
    borderColor: "rgba(232, 108, 108, 0.5)",
  },
  feedbackText: {
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  list: {
    gap: 10,
    paddingBottom: SPACING.md,
  },
  emptyWrap: {
    paddingVertical: 32,
    alignItems: "center",
    gap: 8,
  },
  emptyText: {
    color: APP_COLORS.mint,
    fontSize: 13.5,
    fontFamily: APP_FONTS.regular,
    textAlign: "center",
    writingDirection: "rtl",
  },
  card: {
    backgroundColor: APP_COLORS.pine,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  cardUnread: {
    backgroundColor: "rgba(22, 98, 74, 0.85)",
  },
  cardTop: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
  },
  badge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  dateText: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontFamily: APP_FONTS.regular,
  },
  cardTitle: {
    color: APP_COLORS.cream,
    fontSize: 14.5,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "800",
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  cardBody: {
    color: APP_COLORS.mintPale,
    fontSize: 13,
    lineHeight: 20,
    fontFamily: APP_FONTS.regular,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  giftMeta: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  giftPill: {
    color: APP_COLORS.goldPale,
    backgroundColor: "rgba(227, 179, 65, 0.16)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 11.5,
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  cardActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  claimBtn: {
    backgroundColor: APP_COLORS.gold,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  claimBtnText: {
    color: APP_COLORS.night,
    fontSize: 12.5,
    fontFamily: APP_FONTS.extraBold,
    fontWeight: "900",
  },
  readBtn: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255, 248, 231, 0.25)",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  readBtnText: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  statusMuted: {
    color: APP_COLORS.mint,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
  statusErr: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12,
    fontFamily: APP_FONTS.bold,
  },
});
