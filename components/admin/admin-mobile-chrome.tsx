import { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, { Circle, Line, Path, Polyline, Rect } from "react-native-svg";

import {
  type AdminTabGroup,
  type AdminTabIconKey,
  type AdminTabId,
  type AdminTabMeta,
} from "@/components/admin/admin-format";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS, SPACING, TOUCH_SLOP } from "@/lib/tarneeb/theme-tokens";
import { WEB_MODAL_SHEET_FRAME } from "@/lib/tarneeb/viewport-width";

export type AdminGlyphName =
  | AdminTabIconKey
  | "menuGrid"
  | "refresh"
  | "home"
  | "filter"
  | "chevronDown"
  | "chevronUp"
  | "close";

export function AdminGlyph({
  name,
  size = 16,
  color = APP_COLORS.cream,
}: {
  name: AdminGlyphName;
  size?: number;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {name === "people" && (
        <>
          <Circle cx="9" cy="8" r="3.2" />
          <Path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" />
          <Circle cx="16.5" cy="9.5" r="2.5" />
          <Path d="M16.5 14c2.4 0 4.2 1.5 4.2 4" />
        </>
      )}
      {name === "chart" && (
        <>
          <Path d="M4 19.5h16" />
          <Rect x="6" y="12" width="3" height="5.5" rx="0.8" />
          <Rect x="10.5" y="7" width="3" height="10.5" rx="0.8" />
          <Rect x="15" y="10" width="3" height="7.5" rx="0.8" />
        </>
      )}
      {name === "sliders" && (
        <>
          <Line x1="4" y1="7" x2="20" y2="7" />
          <Line x1="4" y1="12" x2="20" y2="12" />
          <Line x1="4" y1="17" x2="20" y2="17" />
          <Circle cx="9" cy="7" r="2" fill={APP_COLORS.ink} />
          <Circle cx="15" cy="12" r="2" fill={APP_COLORS.ink} />
          <Circle cx="11" cy="17" r="2" fill={APP_COLORS.ink} />
        </>
      )}
      {name === "image" && (
        <>
          <Rect x="3.5" y="5" width="17" height="14" rx="2.5" />
          <Circle cx="8.5" cy="9.5" r="1.5" />
          <Path d="M5 17l4.5-4.5 3.5 3.5 2.5-2.5 3.5 3.5" />
        </>
      )}
      {name === "sound" && (
        <>
          <Path d="M5 10v4h3.5L13 18V6L8.5 10H5z" />
          <Path d="M16.5 9a4 4 0 0 1 0 6" />
          <Path d="M19 6.5a7.5 7.5 0 0 1 0 11" />
        </>
      )}
      {name === "crown" && (
        <>
          <Path d="M4 17L5.8 8.5l4.2 3.8L12 6.5l2 5.8 4.2-3.8L20 17H4z" />
          <Line x1="5" y1="20" x2="19" y2="20" />
        </>
      )}
      {name === "book" && (
        <>
          <Path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H12v16H6.5A2.5 2.5 0 0 0 4 22V6.5z" />
          <Path d="M20 6.5A2.5 2.5 0 0 0 17.5 4H12v16h5.5A2.5 2.5 0 0 1 20 22V6.5z" />
        </>
      )}
      {name === "cards" && (
        <>
          <Rect x="4.5" y="5.5" width="10.5" height="14" rx="2" />
          <Path d="M15 7.5l4.5 1.2-2.6 10.3-1.9-.5" />
        </>
      )}
      {name === "gear" && (
        <>
          <Circle cx="12" cy="12" r="3.2" />
          <Path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 .9-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5.9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
        </>
      )}
      {name === "scroll" && (
        <>
          <Path d="M7 4h11a2 2 0 0 1 2 2v11a3 3 0 0 1-3 3H6a2 2 0 0 1-2-2V7a3 3 0 0 1 3-3z" />
          <Line x1="8.5" y1="9" x2="15.5" y2="9" />
          <Line x1="8.5" y1="13" x2="15.5" y2="13" />
          <Line x1="8.5" y1="17" x2="12.5" y2="17" />
        </>
      )}
      {name === "menuGrid" && (
        <>
          <Rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
          <Rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
          <Rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
          <Rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
        </>
      )}
      {name === "refresh" && (
        <>
          <Path d="M20 12a8 8 0 1 1-2.34-5.66L20 8.5" />
          <Polyline points="20 4 20 8.5 15.5 8.5" />
        </>
      )}
      {name === "home" && (
        <>
          <Path d="M4 11l8-6.5L20 11" />
          <Path d="M6.5 10.5V19h11v-8.5" />
        </>
      )}
      {name === "filter" && (
        <Path d="M4 6h16l-6.2 7.2V19l-3.6-1.8v-4L4 6z" />
      )}
      {name === "chevronDown" && <Polyline points="6 9 12 15 18 9" />}
      {name === "chevronUp" && <Polyline points="6 15 12 9 18 15" />}
      {name === "close" && (
        <>
          <Line x1="6" y1="6" x2="18" y2="18" />
          <Line x1="18" y1="6" x2="6" y2="18" />
        </>
      )}
    </Svg>
  );
}

export function AdminTopBar({
  roleLabel,
  adminHandle,
  activeTabLabel,
  busy,
  isConfigDirty,
  onOpenSections,
  onRefresh,
  onGoHome,
}: {
  roleLabel: string;
  adminHandle: string;
  activeTabLabel: string;
  busy: boolean;
  isConfigDirty: boolean;
  onOpenSections: () => void;
  onRefresh: () => void;
  onGoHome: () => void;
}) {
  return (
    <View style={styles.topBar}>
      <View style={styles.topRightCluster}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="قائمة أقسام لوحة الإدارة"
          hitSlop={TOUCH_SLOP}
          onPress={onOpenSections}
          style={styles.menuBtn}
        >
          <AdminGlyph name="menuGrid" size={18} color={APP_COLORS.goldPale} />
          {isConfigDirty ? <View style={styles.dirtyBadgeDot} /> : null}
        </TouchableOpacity>
        <View style={styles.titleStack}>
          <View style={styles.titleLine}>
            <Text style={styles.topTitle} numberOfLines={1}>
              لوحة الإدارة
            </Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleBadgeText} numberOfLines={1}>
                {roleLabel}
              </Text>
            </View>
          </View>
          <Text style={styles.topSubtitle} numberOfLines={1}>
            {`${adminHandle} · ${activeTabLabel}`}
          </Text>
        </View>
      </View>

      <View style={styles.topLeftCluster}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="تحديث البيانات"
          hitSlop={TOUCH_SLOP}
          disabled={busy}
          onPress={onRefresh}
          style={[styles.iconBtn, busy && styles.btnDisabled]}
        >
          {busy ? (
            <ActivityIndicator size="small" color={APP_COLORS.goldPale} />
          ) : (
            <AdminGlyph name="refresh" size={16} color={APP_COLORS.goldPale} />
          )}
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="العودة إلى اللعبة"
          hitSlop={TOUCH_SLOP}
          onPress={onGoHome}
          style={styles.homePill}
        >
          <AdminGlyph name="home" size={15} color={APP_COLORS.cream} />
          <Text style={styles.homePillText}>اللعبة</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export function AdminTabStrip({
  tabs,
  activeTab,
  onSelectTab,
}: {
  tabs: AdminTabMeta[];
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
}) {
  return (
    <View style={styles.tabStripWrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        style={styles.tabStripScroll}
        contentContainerStyle={styles.tabStripContent}
      >
        {tabs.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <TouchableOpacity
              key={tab.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => onSelectTab(tab.id)}
              style={[styles.stripPill, active && styles.stripPillActive]}
            >
              <AdminGlyph
                name={tab.icon}
                size={14}
                color={active ? APP_COLORS.night : APP_COLORS.mint}
              />
              <Text
                numberOfLines={1}
                style={[styles.stripPillText, active && styles.stripPillTextActive]}
              >
                {tab.shortLabel}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function AdminSectionsModal({
  visible,
  groups,
  activeTab,
  onSelectTab,
  onClose,
}: {
  visible: boolean;
  groups: AdminTabGroup[];
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.sheetOverlay}>
        <Pressable style={styles.sheetBackdrop} onPress={onClose} />
        <View style={[styles.sheetPanel, WEB_MODAL_SHEET_FRAME]}>
          <View style={styles.sheetHandle} />
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>أقسام لوحة الإدارة</Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="إغلاق قائمة الأقسام"
              hitSlop={TOUCH_SLOP}
              onPress={onClose}
              style={styles.sheetCloseBtn}
            >
              <AdminGlyph name="close" size={16} color={APP_COLORS.cream} />
              <Text style={styles.sheetCloseText}>إغلاق</Text>
            </TouchableOpacity>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.sheetScrollContent}
          >
            {groups.map((group) => (
              <View key={group.id} style={styles.groupBlock}>
                <Text style={styles.groupTitle}>{group.title}</Text>
                <View style={styles.groupItems}>
                  {group.items.map((item) => {
                    const active = item.id === activeTab;
                    return (
                      <TouchableOpacity
                        key={item.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        onPress={() => onSelectTab(item.id)}
                        style={[styles.sectionTile, active && styles.sectionTileActive]}
                      >
                        <View
                          style={[
                            styles.sectionIconBox,
                            active && styles.sectionIconBoxActive,
                          ]}
                        >
                          <AdminGlyph
                            name={item.icon}
                            size={17}
                            color={active ? APP_COLORS.night : APP_COLORS.goldPale}
                          />
                        </View>
                        <View style={styles.sectionCopy}>
                          <Text
                            style={[
                              styles.sectionLabel,
                              active && styles.sectionLabelActive,
                            ]}
                          >
                            {item.label}
                          </Text>
                          <Text style={styles.sectionDesc} numberOfLines={1}>
                            {item.description}
                          </Text>
                        </View>
                        {active ? (
                          <View style={styles.activePill}>
                            <Text style={styles.activePillText}>نشط</Text>
                          </View>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

interface MetricCellItem {
  label: string;
  value: number | string;
  caption?: string;
  tone?: "default" | "gold" | "danger";
}

function MetricRow({ items }: { items: MetricCellItem[] }) {
  return (
    <View style={styles.metricRow}>
      {items.map((item, idx) => (
        <View
          key={item.label}
          style={[styles.metricCell, idx > 0 && styles.metricCellDivider]}
        >
          <Text style={styles.metricLabel} numberOfLines={1}>
            {item.label}
          </Text>
          <Text
            style={[
              styles.metricValue,
              item.tone === "gold" && styles.metricValueGold,
              item.tone === "danger" && styles.metricValueDanger,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {item.value}
          </Text>
          {item.caption ? (
            <Text style={styles.metricCaption} numberOfLines={1}>
              {item.caption}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

export function AdminCompactKpiStrip({
  totalUsers,
  activeLast7Days,
  suspendedUsers,
  adminCount,
  totalRoundsRecorded,
  totalPuzzlesSolved,
  totalPartners,
  topXpValue,
  topXpCaption,
}: {
  totalUsers: number;
  activeLast7Days: number;
  suspendedUsers: number;
  adminCount: number;
  totalRoundsRecorded: number;
  totalPuzzlesSolved: number;
  totalPartners: number;
  topXpValue: string;
  topXpCaption?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  const primaryRow: MetricCellItem[] = [
    { label: "المشتركون", value: totalUsers },
    { label: "نشط 7أ", value: activeLast7Days },
    {
      label: "موقوف",
      value: suspendedUsers,
      tone: suspendedUsers > 0 ? "danger" : "default",
    },
    { label: "الجولات", value: totalRoundsRecorded },
  ];

  const secondaryRow: MetricCellItem[] = [
    { label: "المشرفون", value: adminCount, tone: "gold" },
    { label: "الألغاز", value: totalPuzzlesSolved },
    { label: "الشركاء", value: totalPartners },
    {
      label: "الأعلى خبرة",
      value: topXpValue,
      caption: topXpCaption,
      tone: "gold",
    },
  ];

  return (
    <View style={styles.kpiStripCard}>
      <MetricRow items={primaryRow} />
      {expanded ? (
        <View style={styles.kpiSecondaryWrap}>
          <MetricRow items={secondaryRow} />
        </View>
      ) : null}
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={() => setExpanded((prev) => !prev)}
        style={styles.kpiToggleBar}
      >
        <Text style={styles.kpiToggleText}>
          {expanded ? "إخفاء التفاصيل" : "المزيد من المؤشرات"}
        </Text>
        <AdminGlyph
          name={expanded ? "chevronUp" : "chevronDown"}
          size={14}
          color={APP_COLORS.mint}
        />
      </TouchableOpacity>
    </View>
  );
}

export function AdminMiniMetricStrip({
  items,
}: {
  items: { label: string; value: number | string; tone?: "default" | "gold" | "danger" }[];
}) {
  return (
    <View style={styles.kpiStripCard}>
      <MetricRow items={items} />
    </View>
  );
}

export function AdminStickySaveBar({
  busy,
  onDiscard,
  onSave,
}: {
  busy: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  return (
    <View style={styles.stickySaveBar}>
      <View style={styles.stickySaveInfo}>
        <View style={styles.stickyGoldDot} />
        <Text style={styles.stickySaveText} numberOfLines={1}>
          توجد تغييرات غير محفوظة
        </Text>
      </View>
      <View style={styles.stickySaveActions}>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={onDiscard}
          style={[styles.stickyDiscardBtn, busy && styles.btnDisabled]}
        >
          <Text style={styles.stickyDiscardText}>تراجع</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="button"
          disabled={busy}
          onPress={onSave}
          style={[styles.stickySaveBtn, busy && styles.btnDisabled]}
        >
          <Text style={styles.stickySaveBtnText}>{busy ? "جارٍ الحفظ…" : "حفظ"}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    backgroundColor: APP_COLORS.ink,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(227,179,65,0.24)",
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  topRightCluster: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 9,
    flex: 1,
    minWidth: 0,
  },
  menuBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    backgroundColor: "rgba(227,179,65,0.14)",
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  dirtyBadgeDot: {
    position: "absolute",
    top: 4,
    left: 4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_COLORS.gold,
    borderWidth: 1,
    borderColor: APP_COLORS.ink,
  },
  titleStack: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-end",
  },
  titleLine: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  topTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    flexShrink: 1,
  },
  roleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.45)",
    backgroundColor: "rgba(227,179,65,0.16)",
  },
  roleBadgeText: {
    color: APP_COLORS.goldPale,
    fontSize: 10,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  topSubtitle: {
    color: APP_COLORS.mint,
    fontSize: 11,
    marginTop: 1,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    maxWidth: "100%",
  },
  topLeftCluster: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.38)",
    backgroundColor: "rgba(227,179,65,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  homePill: {
    height: 36,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.28)",
    backgroundColor: APP_COLORS.deepGreen,
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  homePillText: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  btnDisabled: {
    opacity: 0.5,
  },
  tabStripWrap: {
    backgroundColor: APP_COLORS.deepGreen,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(180,214,199,0.15)",
  },
  tabStripScroll: {
    direction: "rtl",
  },
  tabStripContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  stripPill: {
    direction: "ltr",
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.22)",
    backgroundColor: APP_COLORS.ink,
  },
  stripPillActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  stripPillText: {
    color: APP_COLORS.mintPale,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  stripPillTextActive: {
    color: APP_COLORS.night,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
  },
  sheetOverlay: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    direction: "ltr",
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.72)",
  },
  sheetPanel: {
    width: "100%",
    maxHeight: "82%",
    backgroundColor: APP_COLORS.ink,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1.5,
    borderColor: "rgba(227,179,65,0.42)",
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 18,
    gap: 10,
  },
  sheetHandle: {
    alignSelf: "center",
    width: 36,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,248,231,0.28)",
    marginBottom: 2,
  },
  sheetHeader: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  sheetTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 17,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  sheetCloseBtn: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 4,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.28)",
    backgroundColor: APP_COLORS.deepGreen,
  },
  sheetCloseText: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  sheetScrollContent: {
    gap: 14,
    paddingBottom: SPACING.sm,
  },
  groupBlock: {
    gap: 7,
  },
  groupTitle: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "900",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    paddingHorizontal: 4,
  },
  groupItems: {
    gap: 7,
  },
  sectionTile: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 10,
    backgroundColor: APP_COLORS.deepGreen,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(180,214,199,0.18)",
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  sectionTileActive: {
    borderColor: APP_COLORS.gold,
    backgroundColor: "rgba(227,179,65,0.14)",
  },
  sectionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "rgba(227,179,65,0.12)",
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  sectionIconBoxActive: {
    backgroundColor: APP_COLORS.gold,
    borderColor: APP_COLORS.gold,
  },
  sectionCopy: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-end",
  },
  sectionLabel: {
    color: APP_COLORS.cream,
    fontSize: 13.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
  },
  sectionLabelActive: {
    color: APP_COLORS.goldPale,
  },
  sectionDesc: {
    color: APP_COLORS.mint,
    fontSize: 11,
    marginTop: 1,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    maxWidth: "100%",
  },
  activePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: APP_COLORS.gold,
  },
  activePillText: {
    color: APP_COLORS.night,
    fontSize: 10,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
  kpiStripCard: {
    backgroundColor: APP_COLORS.ink,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.24)",
    overflow: "hidden",
  },
  metricRow: {
    flexDirection: arabicRow(),
    alignItems: "stretch",
    paddingVertical: 9,
  },
  metricCell: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    gap: 1,
  },
  metricCellDivider: {
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: "rgba(180,214,199,0.18)",
  },
  metricLabel: {
    color: APP_COLORS.mint,
    fontSize: 10.5,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    textAlign: "center",
    writingDirection: "rtl",
  },
  metricValue: {
    color: APP_COLORS.cream,
    fontSize: 16,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    textAlign: "center",
  },
  metricValueGold: {
    color: APP_COLORS.goldPale,
  },
  metricValueDanger: {
    color: APP_COLORS.dangerSoft,
  },
  metricCaption: {
    color: APP_COLORS.mintPale,
    fontSize: 9.5,
    textAlign: "center",
    writingDirection: "rtl",
    maxWidth: "100%",
  },
  kpiSecondaryWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(180,214,199,0.18)",
    backgroundColor: "rgba(9,34,27,0.35)",
  },
  kpiToggleBar: {
    height: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(180,214,199,0.16)",
    backgroundColor: "rgba(255,248,231,0.03)",
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  kpiToggleText: {
    color: APP_COLORS.mint,
    fontSize: 11,
    fontWeight: "700",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  stickySaveBar: {
    backgroundColor: APP_COLORS.ink,
    borderTopWidth: 1.5,
    borderTopColor: APP_COLORS.gold,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  stickySaveInfo: {
    flex: 1,
    minWidth: 0,
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 7,
  },
  stickyGoldDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: APP_COLORS.gold,
  },
  stickySaveText: {
    color: APP_COLORS.goldPale,
    fontSize: 12.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
    writingDirection: "rtl",
    flexShrink: 1,
  },
  stickySaveActions: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 7,
  },
  stickyDiscardBtn: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.4)",
    backgroundColor: "rgba(227,179,65,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },
  stickyDiscardText: {
    color: APP_COLORS.cream,
    fontSize: 12.5,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    writingDirection: "rtl",
  },
  stickySaveBtn: {
    minHeight: 36,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: APP_COLORS.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  stickySaveBtnText: {
    color: APP_COLORS.night,
    fontSize: 12.5,
    fontWeight: "900",
    fontFamily: APP_FONTS.extraBold,
    writingDirection: "rtl",
  },
});
