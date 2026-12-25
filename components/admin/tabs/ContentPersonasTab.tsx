import { useState } from "react";
import { StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";

import { adminSharedStyles as s } from "@/components/admin/admin-styles";
import type { AdminMediaAssetItem } from "@/components/admin/tabs/AudioMediaTab";
import { arabicRow, rtlTextAlign } from "@/lib/rtl-style";
import { CAMPAIGN_STAGES } from "@/lib/tarneeb/campaign/stages";
import { EMOTE_PACKS } from "@/lib/tarneeb/chat/emote-packs";
import { AI_PERSONAS } from "@/lib/tarneeb/personas";
import { PUZZLE_BANK } from "@/lib/tarneeb/puzzles/bank";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";
import {
  CORE_PERSONA_IDS,
  type GameAdminConfig,
} from "@/shared/game-admin-config";

const SWITCH_THUMB_COLOR = APP_COLORS.cream;
const XP_SCALES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const;
const AI_LEVELS = ["مبتدئ", "متوازن", "خبير"] as const;
const AI_STYLES = ["حذر", "متوازن", "مبادر"] as const;

export interface ContentPersonasTabProps {
  content: GameAdminConfig["content"];
  mediaAssets: AdminMediaAssetItem[];
  busy: boolean;
  onChangeContent: (
    updater: (current: GameAdminConfig["content"]) => GameAdminConfig["content"],
  ) => void;
  onSave: () => void;
}

function parseIntField(text: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(text.trim(), 10);
  if (!Number.isInteger(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function parseBias(text: string, fallback: number): number {
  const n = Number.parseFloat(text.trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.round(Math.min(1.5, Math.max(-1.5, n)) * 100) / 100;
}

export function ContentPersonasTab({
  content,
  mediaAssets,
  busy,
  onChangeContent,
  onSave,
}: ContentPersonasTabProps) {
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);
  const [expandedPersonaId, setExpandedPersonaId] = useState<string | null>(null);
  const [expandedPackId, setExpandedPackId] = useState<string | null>(null);
  const [showAllPuzzles, setShowAllPuzzles] = useState(false);

  const imageAssets = mediaAssets.filter((a) => a.category === "image");
  const campaign = content.campaign;
  const puzzles = content.puzzles;
  const personas = content.personas;
  const emotePacks = content.emotePacks;

  const enabledCoreCount = CORE_PERSONA_IDS.filter(
    (id) => personas.overrides[id]?.enabled !== false,
  ).length;

  const updateStage = (
    stageId: (typeof CAMPAIGN_STAGES)[number]["id"],
    patch: NonNullable<GameAdminConfig["content"]["campaign"]["stageOverrides"][typeof stageId]> | null,
  ) => {
    onChangeContent((cur) => {
      const next = { ...cur.campaign.stageOverrides };
      if (patch === null) {
        delete next[stageId];
      } else {
        const merged = { ...(next[stageId] ?? {}), ...patch };
        if (merged.title !== undefined && merged.title.trim().length === 0) delete merged.title;
        if (merged.subtitle !== undefined && merged.subtitle.trim().length === 0) delete merged.subtitle;
        if (merged.tip !== undefined && merged.tip.trim().length === 0) delete merged.tip;
        if (Object.keys(merged).length === 0) delete next[stageId];
        else next[stageId] = merged;
      }
      return { ...cur, campaign: { ...cur.campaign, stageOverrides: next } };
    });
  };

  const togglePuzzleDisabled = (id: string) => {
    onChangeContent((cur) => {
      const list = cur.puzzles.disabledPuzzleIds;
      const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
      return { ...cur, puzzles: { ...cur.puzzles, disabledPuzzleIds: next } };
    });
  };

  const updatePersona = (
    id: (typeof CORE_PERSONA_IDS)[number],
    patch: NonNullable<GameAdminConfig["content"]["personas"]["overrides"][typeof id]> | null,
  ) => {
    onChangeContent((cur) => {
      const next = { ...cur.personas.overrides };
      if (patch === null) {
        delete next[id];
      } else {
        const merged = { ...(next[id] ?? {}), ...patch };
        if (merged.name !== undefined && merged.name.trim().length === 0) delete merged.name;
        if (merged.title !== undefined && merged.title.trim().length === 0) delete merged.title;
        if (merged.description !== undefined && merged.description.trim().length === 0) delete merged.description;
        if (Object.keys(merged).length === 0) delete next[id];
        else next[id] = merged;
      }
      return { ...cur, personas: { overrides: next } };
    });
  };

  const updatePack = (
    id: (typeof EMOTE_PACKS)[number]["id"],
    patch: NonNullable<GameAdminConfig["content"]["emotePacks"]["overrides"][typeof id]> | null,
  ) => {
    onChangeContent((cur) => {
      const next = { ...cur.emotePacks.overrides };
      if (patch === null) {
        delete next[id];
      } else {
        const merged = { ...(next[id] ?? {}), ...patch };
        if (merged.title !== undefined && merged.title.trim().length === 0) delete merged.title;
        if (id === "council") merged.disabled = false;
        if (Object.keys(merged).length === 0) delete next[id];
        else next[id] = merged;
      }
      return { ...cur, emotePacks: { overrides: next } };
    });
  };

  const displayedPuzzles = showAllPuzzles ? PUZZLE_BANK : PUZZLE_BANK.slice(0, 7);

  return (
    <View style={s.tabWrap}>
      {/* البطاقة 1: رحلة المجلس */}
      <View style={s.card}>
        <Text style={s.cardTitle}>رحلة المجلس (10 مراحل)</Text>
        <View style={s.toggleRow}>
          <Switch
            value={campaign.unlockAllStages}
            onValueChange={(v) =>
              onChangeContent((cur) => ({
                ...cur,
                campaign: { ...cur.campaign, unlockAllStages: v },
              }))
            }
            thumbColor={SWITCH_THUMB_COLOR}
            trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.gold }}
          />
          <View style={s.toggleCopy}>
            <Text style={s.toggleLabel}>فتح جميع المراحل للجميع</Text>
            <Text style={s.toggleDesc}>يتيح للاعبين اختبار أي مرحلة دون اشتراط إتمام السابقة.</Text>
          </View>
        </View>
        <Text style={s.subLabel}>مضاعف XP للحملة: ×{campaign.xpScale}</Text>
        <View style={s.row}>
          {XP_SCALES.map((scale) => (
            <TouchableOpacity
              key={scale}
              accessibilityRole="button"
              onPress={() =>
                onChangeContent((cur) => ({
                  ...cur,
                  campaign: { ...cur.campaign, xpScale: scale },
                }))
              }
              style={[s.chip, campaign.xpScale === scale && s.chipActive]}
            >
              <Text style={[s.chipText, campaign.xpScale === scale && s.chipTextActive]}>
                ×{scale}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {CAMPAIGN_STAGES.map((stage) => {
          const ov = campaign.stageOverrides[stage.id];
          const open = expandedStageId === stage.id;
          return (
            <View key={stage.id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedStageId(open ? null : stage.id)}
                style={local.accordionHead}
              >
                <Text style={s.toggleLabel}>
                  {stage.index}. {ov?.title || stage.title} {stage.boss ? "★" : ""}
                </Text>
                <Text style={s.hint}>{open ? "إخفاء ▲" : "تعديل ▼"}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={local.expandedBody}>
                  <TextInput
                    style={s.input}
                    value={ov?.title ?? ""}
                    placeholder={stage.title}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateStage(stage.id, { title: t })}
                  />
                  <TextInput
                    style={s.input}
                    value={ov?.subtitle ?? ""}
                    placeholder={stage.subtitle}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateStage(stage.id, { subtitle: t })}
                  />
                  <TextInput
                    style={[s.input, s.multiline]}
                    multiline
                    value={ov?.tip ?? ""}
                    placeholder={stage.tip}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updateStage(stage.id, { tip: t })}
                  />
                  <View style={s.row}>
                    {([31, 41] as const).map((target) => {
                      const active = (ov?.targetScore ?? stage.targetScore) === target;
                      return (
                        <TouchableOpacity
                          key={target}
                          accessibilityRole="button"
                          onPress={() => updateStage(stage.id, { targetScore: target })}
                          style={[s.chip, active && s.chipActive]}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>
                            هدف {target}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                    {AI_LEVELS.map((lvl) => {
                      const active = (ov?.aiLevel ?? stage.aiLevel) === lvl;
                      return (
                        <TouchableOpacity
                          key={lvl}
                          accessibilityRole="button"
                          onPress={() => updateStage(stage.id, { aiLevel: lvl })}
                          style={[s.chip, active && s.chipActive]}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>{lvl}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    {AI_STYLES.map((style) => {
                      const active = (ov?.aiStyle ?? stage.aiStyle) === style;
                      return (
                        <TouchableOpacity
                          key={style}
                          accessibilityRole="button"
                          onPress={() => updateStage(stage.id, { aiStyle: style })}
                          style={[s.chip, active && s.chipActive]}
                        >
                          <Text style={[s.chipText, active && s.chipTextActive]}>{style}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                  <View style={local.gridRow}>
                    <NumberField
                      label="XP أول فوز"
                      value={String(ov?.firstClearXp ?? stage.firstClearXp)}
                      onChange={(t) =>
                        updateStage(stage.id, {
                          firstClearXp: parseIntField(t, 0, 1000, ov?.firstClearXp ?? stage.firstClearXp),
                        })
                      }
                    />
                    <NumberField
                      label="XP النجمة الإضافية"
                      value={String(ov?.starBonusXp ?? stage.starBonusXp)}
                      onChange={(t) =>
                        updateStage(stage.id, {
                          starBonusXp: parseIntField(t, 0, 300, ov?.starBonusXp ?? stage.starBonusXp),
                        })
                      }
                    />
                  </View>
                  {ov ? (
                    <TouchableOpacity
                      accessibilityRole="button"
                      onPress={() => updateStage(stage.id, null)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>إعادة المرحلة الافتراضية</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* البطاقة 2: الألغاز اليومية */}
      <View style={s.card}>
        <Text style={s.cardTitle}>الألغاز اليومية (21 لغزًا)</Text>
        <View style={local.gridRow}>
          <NumberField
            label="XP أول محاولة"
            value={String(puzzles.dailyXpFirstTry)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: {
                  ...cur.puzzles,
                  dailyXpFirstTry: parseIntField(t, 0, 300, cur.puzzles.dailyXpFirstTry),
                },
              }))
            }
          />
          <NumberField
            label="XP بعد محاولة خاطئة"
            value={String(puzzles.dailyXpRetry)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: {
                  ...cur.puzzles,
                  dailyXpRetry: parseIntField(t, 0, 200, cur.puzzles.dailyXpRetry),
                },
              }))
            }
          />
          <NumberField
            label="XP الأرشيف"
            value={String(puzzles.archiveXp)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: {
                  ...cur.puzzles,
                  archiveXp: parseIntField(t, 0, 200, cur.puzzles.archiveXp),
                },
              }))
            }
          />
        </View>
        <Text style={s.hint}>
          اللغز المثبّت لليوم: {puzzles.featuredPuzzleId ?? "تلقائي حسب التاريخ"} · المعطّل:{" "}
          {puzzles.disabledPuzzleIds.length}/{PUZZLE_BANK.length}
        </Text>

        {displayedPuzzles.map((puzzle) => {
          const isFeatured = puzzles.featuredPuzzleId === puzzle.id;
          const isDisabled = puzzles.disabledPuzzleIds.includes(puzzle.id);
          return (
            <View key={puzzle.id} style={s.itemBox}>
              <View style={local.accordionHead}>
                <Text style={s.toggleLabel} numberOfLines={1}>
                  {puzzle.index}. {puzzle.title}
                </Text>
                <View style={s.row}>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() =>
                      onChangeContent((cur) => ({
                        ...cur,
                        puzzles: {
                          ...cur.puzzles,
                          featuredPuzzleId: cur.puzzles.featuredPuzzleId === puzzle.id ? null : puzzle.id,
                        },
                      }))
                    }
                    style={[s.chip, isFeatured && s.chipActive]}
                  >
                    <Text style={[s.chipText, isFeatured && s.chipTextActive]}>
                      {isFeatured ? "مثبّت ★" : "تثبيت اليوم"}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityRole="button"
                    onPress={() => togglePuzzleDisabled(puzzle.id)}
                    style={[s.chip, isDisabled && local.chipDanger]}
                  >
                    <Text style={s.chipText}>{isDisabled ? "معطّل" : "مفعّل"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        })}
        <TouchableOpacity
          accessibilityRole="button"
          onPress={() => setShowAllPuzzles((v) => !v)}
          style={s.secondaryBtn}
        >
          <Text style={s.secondaryBtnText}>
            {showAllPuzzles ? "إظهار أول 7 ألغاز فقط" : `عرض جميع الألغاز (${PUZZLE_BANK.length})`}
          </Text>
        </TouchableOpacity>
      </View>

      {/* البطاقة 3: شخصيات الذكاء الاصطناعي */}
      <View style={s.card}>
        <Text style={s.cardTitle}>شخصيات الذكاء الاصطناعي (7 شخصيات)</Text>
        {enabledCoreCount < 3 ? (
          <View style={local.warningBox}>
            <Text style={local.warningText}>
              تحذير: عدد الشخصيات المفعّلة أقل من 3 — سيتم الرجوع تلقائيًا لكل الشخصيات عند اختيار خصوم المباراة.
            </Text>
          </View>
        ) : null}

        {CORE_PERSONA_IDS.map((id) => {
          const base = AI_PERSONAS[id];
          const ov = personas.overrides[id];
          const isEnabled = ov?.enabled !== false;
          const open = expandedPersonaId === id;
          return (
            <View key={id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedPersonaId(open ? null : id)}
                style={local.accordionHead}
              >
                <Text style={s.toggleLabel}>
                  {ov?.name || base.name} · {ov?.title || base.title}
                </Text>
                <Text style={s.hint}>{isEnabled ? "مفعّل" : "معطّل"} · {open ? "▲" : "▼"}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={local.expandedBody}>
                  <View style={s.toggleRow}>
                    <Switch
                      value={isEnabled}
                      onValueChange={(v) => updatePersona(id, { enabled: v })}
                      thumbColor={SWITCH_THUMB_COLOR}
                      trackColor={{ false: APP_COLORS.danger, true: APP_COLORS.gold }}
                    />
                    <Text style={s.toggleLabel}>متاح في المباريات العشوائية</Text>
                  </View>
                  <View style={local.gridRow}>
                    <View style={local.flexField}>
                      <Text style={s.hint}>الاسم</Text>
                      <TextInput
                        style={s.input}
                        value={ov?.name ?? ""}
                        placeholder={base.name}
                        placeholderTextColor={APP_COLORS.mint}
                        onChangeText={(t) => updatePersona(id, { name: t })}
                      />
                    </View>
                    <View style={local.flexField}>
                      <Text style={s.hint}>اللقب</Text>
                      <TextInput
                        style={s.input}
                        value={ov?.title ?? ""}
                        placeholder={base.title}
                        placeholderTextColor={APP_COLORS.mint}
                        onChangeText={(t) => updatePersona(id, { title: t })}
                      />
                    </View>
                    <NumberField
                      label="انحياز المزايدة (-1.5..1.5)"
                      value={String(ov?.bidBias ?? base.bidBias)}
                      onChange={(t) =>
                        updatePersona(id, { bidBias: parseBias(t, ov?.bidBias ?? base.bidBias) })
                      }
                    />
                  </View>
                  <TextInput
                    style={[s.input, s.multiline]}
                    multiline
                    value={ov?.description ?? ""}
                    placeholder={base.description}
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) => updatePersona(id, { description: t })}
                  />
                  <Text style={s.hint}>رابط صورة رمزية مخصّصة</Text>
                  <TextInput
                    style={[s.input, s.ltrInput]}
                    value={ov?.customAvatarUrl ?? ""}
                    placeholder="https://... or /api/media/..."
                    placeholderTextColor={APP_COLORS.mint}
                    onChangeText={(t) =>
                      updatePersona(id, { customAvatarUrl: t.trim().length > 0 ? t.trim() : null })
                    }
                  />
                  {imageAssets.length > 0 ? (
                    <View style={s.row}>
                      {imageAssets.slice(0, 6).map((asset) => (
                        <TouchableOpacity
                          key={asset.id}
                          accessibilityRole="button"
                          onPress={() => updatePersona(id, { customAvatarUrl: asset.url })}
                          style={[
                            s.chip,
                            ov?.customAvatarUrl === asset.url && s.chipActive,
                          ]}
                        >
                          <Text
                            style={[
                              s.chipText,
                              ov?.customAvatarUrl === asset.url && s.chipTextActive,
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
                      onPress={() => updatePersona(id, null)}
                      style={s.dangerBtn}
                    >
                      <Text style={s.dangerBtnText}>إعادة الشخصية الافتراضية</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* البطاقة 4: حزم العبارات السريعة */}
      <View style={s.card}>
        <Text style={s.cardTitle}>حزم العبارات السريعة (4 حزم)</Text>
        <Text style={s.hint}>حزمة «المجلس» أساسية ولا يمكن تعطيلها لضمان توفر الدردشة دائمًا.</Text>
        {EMOTE_PACKS.map((pack) => {
          const ov = emotePacks.overrides[pack.id];
          const open = expandedPackId === pack.id;
          const isCouncil = pack.id === "council";
          const isDisabled = !isCouncil && ov?.disabled === true;
          const chips = ov?.customChips ?? pack.chips.map((c) => ({ label: c.label, text: c.text, emoji: c.emoji }));
          return (
            <View key={pack.id} style={s.itemBox}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => setExpandedPackId(open ? null : pack.id)}
                style={local.accordionHead}
              >
                <Text style={s.toggleLabel}>
                  {pack.icon} {ov?.title || pack.title} (م{ov?.unlockLevel ?? pack.unlockLevel})
                </Text>
                <Text style={s.hint}>{isDisabled ? "معطّلة" : "مفعّلة"} · {open ? "▲" : "▼"}</Text>
              </TouchableOpacity>
              {open ? (
                <View style={local.expandedBody}>
                  <View style={local.gridRow}>
                    <View style={local.flexField}>
                      <Text style={s.hint}>عنوان الحزمة</Text>
                      <TextInput
                        style={s.input}
                        value={ov?.title ?? ""}
                        placeholder={pack.title}
                        placeholderTextColor={APP_COLORS.mint}
                        onChangeText={(t) => updatePack(pack.id, { title: t })}
                      />
                    </View>
                    <NumberField
                      label="مستوى الفتح"
                      value={String(ov?.unlockLevel ?? pack.unlockLevel)}
                      onChange={(t) =>
                        updatePack(pack.id, {
                          unlockLevel: parseIntField(t, 1, 100, ov?.unlockLevel ?? pack.unlockLevel),
                        })
                      }
                    />
                  </View>
                  <View style={s.toggleRow}>
                    <Switch
                      disabled={isCouncil}
                      value={isDisabled}
                      onValueChange={(v) => updatePack(pack.id, { disabled: v })}
                      thumbColor={SWITCH_THUMB_COLOR}
                      trackColor={{ false: APP_COLORS.pine, true: APP_COLORS.danger }}
                    />
                    <Text style={s.toggleLabel}>
                      {isCouncil ? "تعطيل (ممنوع لحزمة المجلس الأساسية)" : "تعطيل الحزمة"}
                    </Text>
                  </View>
                  <Text style={s.subLabel}>العبارات ({chips.length}/8)</Text>
                  {chips.map((chip, idx) => (
                    <View key={`${pack.id}-chip-${idx}`} style={local.chipRow}>
                      <TextInput
                        style={[s.input, local.emojiInput]}
                        value={chip.emoji}
                        onChangeText={(t) => {
                          const next = chips.map((c, i) => (i === idx ? { ...c, emoji: t } : c));
                          updatePack(pack.id, { customChips: next });
                        }}
                      />
                      <TextInput
                        style={[s.input, local.chipLabelInput]}
                        value={chip.label}
                        placeholder="الزر"
                        placeholderTextColor={APP_COLORS.mint}
                        onChangeText={(t) => {
                          const next = chips.map((c, i) => (i === idx ? { ...c, label: t } : c));
                          updatePack(pack.id, { customChips: next });
                        }}
                      />
                      <TextInput
                        style={[s.input, local.chipTextInput]}
                        value={chip.text}
                        placeholder="النص الكامل"
                        placeholderTextColor={APP_COLORS.mint}
                        onChangeText={(t) => {
                          const next = chips.map((c, i) => (i === idx ? { ...c, text: t } : c));
                          updatePack(pack.id, { customChips: next });
                        }}
                      />
                      {chips.length > 1 ? (
                        <TouchableOpacity
                          accessibilityRole="button"
                          onPress={() => {
                            const next = chips.filter((_, i) => i !== idx);
                            updatePack(pack.id, { customChips: next });
                          }}
                          style={s.dangerBtn}
                        >
                          <Text style={s.dangerBtnText}>×</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  ))}
                  <View style={s.row}>
                    {chips.length < 8 ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() =>
                          updatePack(pack.id, {
                            customChips: [...chips, { emoji: "👏", label: "جديد", text: "لعب رائع!" }],
                          })
                        }
                        style={s.secondaryBtn}
                      >
                        <Text style={s.secondaryBtnText}>+ إضافة عبارة</Text>
                      </TouchableOpacity>
                    ) : null}
                    {ov ? (
                      <TouchableOpacity
                        accessibilityRole="button"
                        onPress={() => updatePack(pack.id, null)}
                        style={s.dangerBtn}
                      >
                        <Text style={s.dangerBtnText}>إعادة الافتراضي</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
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
        <Text style={s.primaryBtnText}>حفظ المحتوى والشخصيات</Text>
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

const local = StyleSheet.create({
  gridRow: {
    flexDirection: arabicRow(),
    flexWrap: "wrap",
    gap: 8,
  },
  numberWrap: {
    minWidth: 115,
    flexGrow: 1,
    gap: 3,
  },
  flexField: {
    flex: 1,
    minWidth: 140,
    gap: 3,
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
  warningBox: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(245,152,146,0.5)",
    backgroundColor: "rgba(211,47,47,0.18)",
    padding: 10,
  },
  warningText: {
    color: APP_COLORS.dangerSoft,
    fontSize: 12,
    lineHeight: 17,
    textAlign: rtlTextAlign(),
  },
  chipRow: {
    flexDirection: arabicRow(),
    alignItems: "center",
    gap: 6,
  },
  emojiInput: {
    width: 48,
    textAlign: "center",
  },
  chipLabelInput: {
    width: 88,
  },
  chipTextInput: {
    flex: 1,
    minWidth: 120,
  },
  chipDanger: {
    backgroundColor: "rgba(211,47,47,0.35)",
    borderColor: "rgba(245,152,146,0.6)",
  },
});
