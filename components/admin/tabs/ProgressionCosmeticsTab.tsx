import { useState } from "react";
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";

import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import type { AdminMediaAssetItem } from "@/components/admin/tabs/AudioMediaTab";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { CARD_BACK_LABELS } from "@/lib/tarneeb/progression/cosmetics";
import { CHALLENGES } from "@/lib/tarneeb/progression/challenges";
import { REWARDS } from "@/lib/tarneeb/progression/rewards";
import { xpForNextLevel } from "@/lib/tarneeb/progression/xp";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { THEME_PACKS } from "@/lib/tarneeb/themes";
import {
  CARD_BACK_IDS,
  HEX_COLOR_RE,
  THEME_PACK_IDS,
  type GameAdminConfig,
  type RewardUnlockOverrides,
} from "@/shared/game-admin-config";

const SWITCH_THUMB_COLOR = APP_COLORS.cream;
const XP_SCALES = [0.75, 1, 1.25, 1.5, 2, 3] as const;

export interface ProgressionCosmeticsTabProps {
  progression: GameAdminConfig["progression"];
  mediaAssets: AdminMediaAssetItem[];
  busy: boolean;
  onChangeProgression: (
    updater: (current: GameAdminConfig["progression"]) => GameAdminConfig["progression"],
  ) => void;
  onSave: () => void;
}

function parseIntField(text: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(text.trim(), 10);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function parseFloatField(text: string, min: number, max: number, fallback: number): number {
  const n = Number.parseFloat(text.trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100;
}

export function ProgressionCosmeticsTab({
  progression,
  mediaAssets,
  busy,
  onChangeProgression,
  onSave,
}: ProgressionCosmeticsTabProps) {
  const [expandedThemeId, setExpandedThemeId] = useState<string | null>(null);
  const [expandedBackId, setExpandedBackId] = useState<string | null>(null);
  const [expandedChallengeId, setExpandedChallengeId] = useState<string | null>(null);
  const [showAllRewards, setShowAllRewards] = useState(false);

  const xp = progression.xpEconomy;
  const rewardOverrides = progression.unlockMatrix.rewardOverrides;
  const themeOverrides = progression.cosmeticCustomization.themePackOverrides;
  const backOverrides = progression.cosmeticCustomization.cardBackArtOverrides;
  const challengesCfg = progression.challenges;
  const imageAssets = mediaAssets.filter((a) => a.category === "image");

  const updateXp = (patch: Partial<GameAdminConfig["progression"]["xpEconomy"]>) => {
    onChangeProgression((cur) => ({
      ...cur,
      xpEconomy: { ...cur.xpEconomy, ...patch },
    }));
  };

  const updateReward = (
    id: (typeof REWARDS)[number]["id"],
    patch: { level?: number; label?: string; disabled?: boolean; freeForAll?: boolean } | null,
  ) => {
    onChangeProgression((cur) => {
      const next: RewardUnlockOverrides = { ...cur.unlockMatrix.rewardOverrides };
      const key = id as keyof RewardUnlockOverrides;
      if (patch === null) {
        delete next[key];
      } else {
        const base = REWARDS.find((r) => r.id === id);
        const existing = next[key];
        next[key] = {
          level: patch.level ?? existing?.level ?? base?.level ?? 1,
          ...(existing?.label !== undefined ? { label: existing.label } : {}),
          ...(existing?.disabled !== undefined ? { disabled: existing.disabled } : {}),
          ...(existing?.freeForAll !== undefined ? { freeForAll: existing.freeForAll } : {}),
          ...patch,
        };
      }
      return { ...cur, unlockMatrix: { rewardOverrides: next } };
    });
  };

  const updateThemeOverride = (
    id: (typeof THEME_PACK_IDS)[number],
    field: "label" | "screen" | "table" | "border" | "accent",
    raw: string,
  ) => {
    onChangeProgression((cur) => {
      const next = { ...cur.cosmeticCustomization.themePackOverrides };
      const trimmed = raw.trim();
      const prev = { ...(next[id] ?? {}) };
      if (!trimmed) {
        delete prev[field];
      } else {
        prev[field] = trimmed;
      }
      if (Object.keys(prev).length === 0) {
        delete next[id];
      } else {
        next[id] = prev;
      }
      return {
        ...cur,
        cosmeticCustomization: { ...cur.cosmeticCustomization, themePackOverrides: next },
      };
    });
  };

  const resetThemeOverride = (id: (typeof THEME_PACK_IDS)[number]) => {
    onChangeProgression((cur) => {
      const next = { ...cur.cosmeticCustomization.themePackOverrides };
      delete next[id];
      return {
        ...cur,
        cosmeticCustomization: { ...cur.cosmeticCustomization, themePackOverrides: next },
      };
    });
  };

  const updateBackOverride = (
    id: (typeof CARD_BACK_IDS)[number],
    patch: { label?: string; customImageUrl?: string | null } | null,
  ) => {
    onChangeProgression((cur) => {
      const next = { ...cur.cosmeticCustomization.cardBackArtOverrides };
      if (patch === null) {
        delete next[id];
      } else {
        const prev = next[id] ?? { customImageUrl: null };
        next[id] = {
          ...prev,
          ...patch,
        };
      }
      return {
        ...cur,
        cosmeticCustomization: { ...cur.cosmeticCustomization, cardBackArtOverrides: next },
      };
    });
  };

  const toggleDailyPin = (id: string) => {
    onChangeProgression((cur) => {
      const list = cur.challenges.pinnedDailyIds;
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id].slice(-3);
      return { ...cur, challenges: { ...cur.challenges, pinnedDailyIds: next } };
    });
  };

  const toggleChallengeDisabled = (id: string) => {
    onChangeProgression((cur) => {
      const list = cur.challenges.disabledIds;
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      return { ...cur, challenges: { ...cur.challenges, disabledIds: next } };
    });
  };

  const updateChallengeOverride = (
    id: string,
    patch: { title?: string; target?: number; xp?: number } | null,
  ) => {
    onChangeProgression((cur) => {
      const next = { ...cur.challenges.overrides };
      if (patch === null) {
        delete next[id];
      } else {
        const merged = { ...(next[id] ?? {}), ...patch };
        if (merged.title !== undefined && merged.title.trim().length === 0) delete merged.title;
        if (Object.keys(merged).length === 0) delete next[id];
        else next[id] = merged;
      }
      return { ...cur, challenges: { ...cur.challenges, overrides: next } };
    });
  };

  const displayedRewards = showAllRewards ? REWARDS : REWARDS.slice(0, 6);

  return (
    <View style={s.tabWrap}>
      {/* البطاقة 1: اقتصاد الخبرة والترقية */}
      <View style={s.card}>
        <Text style={s.cardTitle}>اقتصاد الخبرة والترقية (XP Economy)</Text>
        <Text style={s.hint}>
          يتحكم بمكافآت الجولات والمباريات ومضاعفات الصعوبة وسلسلة الأيام ومنحنى المستويات.
        </Text>

        <View style={local.gridRow}>
          <NumberField
            label="XP إتمام الجولة"
            value={String(xp.roundCompletionXp)}
            onChange={(t) => updateXp({ roundCompletionXp: parseIntField(t, 0, 100, xp.roundCompletionXp) })}
          />
          <NumberField
            label="XP الفوز بالمباراة"
            value={String(xp.matchWinXp)}
            onChange={(t) => updateXp({ matchWinXp: parseIntField(t, 0, 300, xp.matchWinXp) })}
          />
          <NumberField
            label="بونص العقد الأساسي"
            value={String(xp.bidBaseBonusXp)}
            onChange={(t) => updateXp({ bidBaseBonusXp: parseIntField(t, 0, 100, xp.bidBaseBonusXp) })}
          />
          <NumberField
            label="بونص كل درجة فوق 7"
            value={String(xp.bidPerStepBonusXp)}
            onChange={(t) => updateXp({ bidPerStepBonusXp: parseIntField(t, 0, 50, xp.bidPerStepBonusXp) })}
          />
        </View>

        <Text style={s.subLabel}>مضاعفات الصعوبة والغرف (0.5 – 3.0)</Text>
        <View style={local.gridRow}>
          <NumberField
            label="مبتدئ"
            value={String(xp.difficultyMultiplier.beginner)}
            onChange={(t) =>
              updateXp({
                difficultyMultiplier: {
                  ...xp.difficultyMultiplier,
                  beginner: parseFloatField(t, 0.5, 3, xp.difficultyMultiplier.beginner),
                },
              })
            }
          />
          <NumberField
            label="متوازن"
            value={String(xp.difficultyMultiplier.balanced)}
            onChange={(t) =>
              updateXp({
                difficultyMultiplier: {
                  ...xp.difficultyMultiplier,
                  balanced: parseFloatField(t, 0.5, 3, xp.difficultyMultiplier.balanced),
                },
              })
            }
          />
          <NumberField
            label="خبير"
            value={String(xp.difficultyMultiplier.expert)}
            onChange={(t) =>
              updateXp({
                difficultyMultiplier: {
                  ...xp.difficultyMultiplier,
                  expert: parseFloatField(t, 0.5, 3, xp.difficultyMultiplier.expert),
                },
              })
            }
          />
          <NumberField
            label="الغرف المحلية"
            value={String(xp.roomMultiplier)}
            onChange={(t) => updateXp({ roomMultiplier: parseFloatField(t, 0.5, 3, xp.roomMultiplier) })}
          />
        </View>

        <Text style={s.subLabel}>سلسلة الأيام ومنحنى الترقية</Text>
        <View style={local.gridRow}>
          <NumberField
            label="بداية السلسلة"
            value={String(xp.streakBaseXp)}
            onChange={(t) => updateXp({ streakBaseXp: parseIntField(t, 0, 100, xp.streakBaseXp) })}
          />
          <NumberField
            label="زيادة كل يوم"
            value={String(xp.streakStepXp)}
            onChange={(t) => updateXp({ streakStepXp: parseIntField(t, 0, 50, xp.streakStepXp) })}
          />
          <NumberField
            label="سقف الأيام"
            value={String(xp.streakMaxSteps)}
            onChange={(t) => updateXp({ streakMaxSteps: parseIntField(t, 1, 14, xp.streakMaxSteps) })}
          />
          <NumberField
            label="أساس المستوى"
            value={String(xp.levelBaseXp)}
            onChange={(t) => updateXp({ levelBaseXp: parseIntField(t, 50, 500, xp.levelBaseXp) })}
          />
          <NumberField
            label="زيادة لكل مستوى"
            value={String(xp.levelStepXp)}
            onChange={(t) => updateXp({ levelStepXp: parseIntField(t, 10, 200, xp.levelStepXp) })}
          />
        </View>

        <View style={local.previewStrip}>
          <Text style={local.previewLabel}>معاينة XP المطلوب للمستوى التالي:</Text>
          <View style={s.row}>
            <Text style={local.previewBadge}>م2: {xpForNextLevel(2, xp)} XP</Text>
            <Text style={local.previewBadge}>م10: {xpForNextLevel(10, xp)} XP</Text>
            <Text style={local.previewBadge}>م30: {xpForNextLevel(30, xp)} XP</Text>
          </View>
        </View>
      </View>

      {/* البطاقة 2: مصفوفة فتح المكافآت */}
      <View style={s.card}>
        <Text style={s.cardTitle}>مصفوفة فتح المكافآت (13 مكافأة)</Text>
        <Text style={s.hint}>
          عدّل مستوى الفتح، اجعل المكافأة مجانية للجميع، أو عطّلها مؤقتًا من الواجهة.
        </Text>
        {displayedRewards.map((reward) => {
          const ov = rewardOverrides[reward.id as keyof RewardUnlockOverrides];
          const effectiveLevel = ov?.level ?? reward.level;
          const isFree = ov?.freeForAll === true;
          const isDisabled = ov?.disabled === true;
          return (
            <View key={reward.id} style={s.itemBox}>
              <View style={local.itemHead}>
                <Text style={s.toggleLabel}>{ov?.label || reward.label}</Text>
                <Text style={s.hint}>({reward.id})</Text>
              </View>
              <View style={local.gridRow}>
                <NumberField
                  label="مستوى الفتح"
                  value={String(effectiveLevel)}
                  onChange={(t) =>
                    updateReward(reward.id, { level: parseIntField(t, 1, 100, effectiveLevel) })
                  }
                />
                <View style={local.flexField}>
                  <Text style={s.hint}>اسم مخصّص (اختياري)</Text>
                  <TextInput
                    style={s.input}
                    value={ov?.label ?? ""}
                    placeholder={reward.label}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateReward(reward.id, { label: t })}
                  />
                </View>
              </View>
              <View style={s.row}>
                <View style={local.miniSwitch}>
                  <Text style={s.hint}>مجاني للجميع</Text>
                  <Switch
                    value={isFree}
                    onValueChange={(v) => updateReward(reward.id, { freeForAll: v })}
                    thumbColor={SWITCH_THUMB_COLOR}
                    trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
                  />
                </View>
                <View style={local.miniSwitch}>
                  <Text style={s.hint}>معطّل</Text>
                  <Switch
                    value={isDisabled}
                    onValueChange={(v) => updateReward(reward.id, { disabled: v })}
                    thumbColor={SWITCH_THUMB_COLOR}
                    trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.danger }}
                  />
                </View>
                {ov ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => updateReward(reward.id, null)}
                    style={s.dangerBtn}
                  >
                    <Text style={s.dangerBtnText}>إعادة الافتراضي</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setShowAllRewards((v) => !v)}
          style={s.secondaryBtn}
        >
          <Text style={s.secondaryBtnText}>
            {showAllRewards ? "عرض أول 6 مكافآت فقط" : `عرض جميع المكافآت (${REWARDS.length})`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* البطاقة 3: تخصيص الثيمات وظهور الورق */}
      <View style={s.card}>
        <Text style={s.cardTitle}>تخصيص الثيمات وظهور الورق</Text>
        <Text style={s.subLabel}>حزم الثيم (6 حزم)</Text>
        {THEME_PACK_IDS.map((id) => {
          const base = THEME_PACKS[id];
          const ov = themeOverrides[id];
          const open = expandedThemeId === id;
          const swatchColor = ov?.table && HEX_COLOR_RE.test(ov.table) ? ov.table : base.table;
          const borderColor = ov?.border && HEX_COLOR_RE.test(ov.border) ? ov.border : base.border;
          return (
            <View key={id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedThemeId(open ? null : id)}
                style={local.accordionHead}
              >
                <View style={[local.swatch, { backgroundColor: swatchColor, borderColor }]} />
                <Text style={s.toggleLabel}>{ov?.label || base.label}</Text>
                <Text style={s.hint}>{open ? "إخفاء ▲" : "تعديل ▼"}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={local.expandedBody}>
                  <TextInput
                    style={s.input}
                    value={ov?.label ?? ""}
                    placeholder={`الاسم الافتراضي: ${base.label}`}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateThemeOverride(id, "label", t)}
                  />
                  <View style={local.gridRow}>
                    <ColorField
                      label="خلفية الشاشة"
                      value={ov?.screen ?? ""}
                      placeholder={base.screen}
                      onChange={(t) => updateThemeOverride(id, "screen", t)}
                    />
                    <ColorField
                      label="لباد الطاولة"
                      value={ov?.table ?? ""}
                      placeholder={base.table}
                      onChange={(t) => updateThemeOverride(id, "table", t)}
                    />
                    <ColorField
                      label="الإطار"
                      value={ov?.border ?? ""}
                      placeholder={base.border}
                      onChange={(t) => updateThemeOverride(id, "border", t)}
                    />
                    <ColorField
                      label="اللون المميز"
                      value={ov?.accent ?? ""}
                      placeholder={base.accent}
                      onChange={(t) => updateThemeOverride(id, "accent", t)}
                    />
                  </View>
                  {ov ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => resetThemeOverride(id)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>إعادة ألوان الحزمة الأصلية</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}

        <Text style={s.subLabel}>ظهور البطاقات (8 تصاميم)</Text>
        {CARD_BACK_IDS.map((id) => {
          const ov = backOverrides[id];
          const open = expandedBackId === id;
          return (
            <View key={id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedBackId(open ? null : id)}
                style={local.accordionHead}
              >
                <Text style={s.toggleLabel}>{ov?.label || CARD_BACK_LABELS[id]}</Text>
                <Text style={s.hint}>{ov?.customImageUrl ? "صورة مخصّصة · " : ""}{open ? "إخفاء ▲" : "تعديل ▼"}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={local.expandedBody}>
                  <TextInput
                    style={s.input}
                    value={ov?.label ?? ""}
                    placeholder={`الاسم الافتراضي: ${CARD_BACK_LABELS[id]}`}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateBackOverride(id, { label: t })}
                  />
                  <TextInput
                    style={[s.input, s.ltrInput]}
                    value={ov?.customImageUrl ?? ""}
                    placeholder="https://... or /api/media/..."
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) =>
                      updateBackOverride(id, { customImageUrl: t.trim().length > 0 ? t.trim() : null })
                    }
                  />
                  {imageAssets.length > 0 ? (
                    <View style={s.row}>
                      {imageAssets.slice(0, 6).map((asset) => (
                        <TouchableOpacity
                          key={asset.id}
                          accessibilityRole="button"
                          onPress={() => updateBackOverride(id, { customImageUrl: asset.url })}
                          style={[
                            s.chip,
                            ov?.customImageUrl === asset.url && s.chipActive,
                          ]}
                        >
                          <Text
                            style={[
                              s.chipText,
                              ov?.customImageUrl === asset.url && s.chipTextActive,
                            ]}
                            numberOfLines={1}
                          >
                            {asset.originalName.slice(0, 14)}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                  {ov ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => updateBackOverride(id, null)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>مسح التخصيص</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* البطاقة 4: التحديات اليومية والأسبوعية */}
      <View style={s.card}>
        <Text style={s.cardTitle}>التحديات اليومية والأسبوعية</Text>
        <Text style={s.subLabel}>مضاعف XP للتحديات: ×{challengesCfg.xpScale}</Text>
        <View style={s.row}>
          {XP_SCALES.map((scale) => (
            <TouchableOpacity
              key={scale}
              accessibilityRole="button"
              onPress={() =>
                onChangeProgression((cur) => ({
                  ...cur,
                  challenges: { ...cur.challenges, xpScale: scale },
                }))
              }
              style={[s.chip, challengesCfg.xpScale === scale && s.chipActive]}
            >
              <Text style={[s.chipText, challengesCfg.xpScale === scale && s.chipTextActive]}>
                ×{scale}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={s.hint}>
          المثبّتة يوميًا: {challengesCfg.pinnedDailyIds.length}/3 · الأسبوعي المثبّت:{" "}
          {challengesCfg.pinnedWeeklyId ?? "تلقائي"}
        </Text>

        {CHALLENGES.map((ch) => {
          const isWeekly = ch.tier === "weekly";
          const isPinned = isWeekly
            ? challengesCfg.pinnedWeeklyId === ch.id
            : challengesCfg.pinnedDailyIds.includes(ch.id);
          const isDisabled = challengesCfg.disabledIds.includes(ch.id);
          const ov = challengesCfg.overrides[ch.id];
          const open = expandedChallengeId === ch.id;
          return (
            <View key={ch.id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedChallengeId(open ? null : ch.id)}
                style={local.accordionHead}
              >
                <Text style={s.toggleLabel} numberOfLines={1}>
                  {isWeekly ? "أسبوعي · " : ""}
                  {ov?.title || ch.title}
                </Text>
                <Text style={s.hint}>{open ? "▲" : "▼"}</Text>
              </TouchableOpacity>
              <View style={s.row}>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => {
                    if (isWeekly) {
                      onChangeProgression((cur) => ({
                        ...cur,
                        challenges: {
                          ...cur.challenges,
                          pinnedWeeklyId: cur.challenges.pinnedWeeklyId === ch.id ? null : ch.id,
                        },
                      }));
                    } else {
                      toggleDailyPin(ch.id);
                    }
                  }}
                  style={[s.chip, isPinned && s.chipActive]}
                >
                  <Text style={[s.chipText, isPinned && s.chipTextActive]}>
                    {isPinned ? "مثبّت ★" : "تثبيت"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  onPress={() => toggleChallengeDisabled(ch.id)}
                  style={[s.chip, isDisabled && local.chipDanger]}
                >
                  <Text style={s.chipText}>{isDisabled ? "معطّل" : "مفعّل"}</Text>
                </TouchableOpacity>
              </View>
              {open ? (
                <View style={local.expandedBody}>
                  <TextInput
                    style={s.input}
                    value={ov?.title ?? ""}
                    placeholder={ch.title}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateChallengeOverride(ch.id, { title: t })}
                  />
                  <View style={local.gridRow}>
                    <NumberField
                      label="الهدف"
                      value={String(ov?.target ?? ch.target)}
                      onChange={(t) =>
                        updateChallengeOverride(ch.id, {
                          target: parseIntField(t, 1, 50, ov?.target ?? ch.target),
                        })
                      }
                    />
                    <NumberField
                      label="المكافأة XP"
                      value={String(ov?.xp ?? ch.xp)}
                      onChange={(t) =>
                        updateChallengeOverride(ch.id, {
                          xp: parseIntField(t, 5, 1000, ov?.xp ?? ch.xp),
                        })
                      }
                    />
                  </View>
                  {ov ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => updateChallengeOverride(ch.id, null)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>مسح التعديل</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        disabled={busy}
        onPress={onSave}
        style={[s.primaryBtn, busy && s.disabled]}
      >
        <Text style={s.primaryBtnText}>حفظ إعدادات التقدّم والمظاهر</Text>
      </TouchableOpacity>
    </View>
  );
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={local.numberWrap}>
      <Text style={s.hint}>{label}</Text>
      <TextInput
        style={[s.input, s.ltrInput]}
        keyboardType="numeric"
        value={value}
        onChangeText={onChange}
      />
    </View>
  );
}

function ColorField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}) {
  const valid = value.length === 0 || HEX_COLOR_RE.test(value.trim());
  return (
    <View style={local.numberWrap}>
      <Text style={s.hint}>{label}</Text>
      <TextInput
        style={[s.input, s.ltrInput, !valid && local.invalidInput]}
        value={value}
        placeholder={placeholder}
        placeholderTextColor={APP_COLORS.mint}
        autoCapitalize="characters"
        onChangeText={onChange}
      />
    </View>
  );
}

const local = StyleSheet.create({
  gridRow: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
  },
  numberWrap: {
    minWidth: 105,
    flexGrow: 1,
    gap: 3,
  },
  flexField: {
    flex: 2,
    minWidth: 160,
    gap: 3,
  },
  itemHead: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  accordionHead: {
    flexDirection: arabicRow(),
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingVertical: 4,
  },
  expandedBody: {
    gap: 8,
    marginTop: 6,
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
  },
  miniSwitch: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  previewStrip: {
    marginTop: 6,
    borderRadius: 12,
    padding: 10,
    backgroundColor: APP_COLORS.deepGreen,
    borderWidth: 1,
    borderColor: "rgba(227,179,65,0.28)",
    gap: 6,
  },
  previewLabel: {
    color: APP_COLORS.goldPale,
    fontSize: 12,
    fontWeight: "800",
    fontFamily: APP_FONTS.bold,
    textAlign: rtlTextAlign(),
  },
  previewBadge: {
    color: APP_COLORS.cream,
    fontSize: 12,
    fontWeight: "700",
    backgroundColor: APP_COLORS.pine,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  chipDanger: {
    backgroundColor: "rgba(211,47,47,0.35)",
    borderColor: "rgba(245,152,146,0.6)",
  },
  invalidInput: {
    borderColor: APP_COLORS.dangerSoft,
  },
});
