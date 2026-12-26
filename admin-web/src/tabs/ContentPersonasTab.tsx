import { useState } from "react";

import { CAMPAIGN_STAGES } from "../../../lib/tarneeb/campaign/stages";
import { EMOTE_PACKS } from "../../../lib/tarneeb/chat/emote-packs";
import { AI_PERSONAS } from "../../../lib/tarneeb/personas-catalog";
import { PUZZLE_BANK } from "../../../lib/tarneeb/puzzles/bank";
import { CORE_PERSONA_IDS, type GameAdminConfig } from "../../../shared/game-admin-config";
import { AdminImageField } from "../components/AdminImageField";
import { ToggleSwitch } from "../components/ToggleSwitch";
import type { AdminMediaAssetItem } from "../lib/trpc";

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
  onRefreshMedia: () => Promise<void>;
  onNotify: (message: string) => void;
  onError: (message: string) => void;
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
  onRefreshMedia,
  onNotify,
  onError,
  onSave,
}: ContentPersonasTabProps) {
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);
  const [expandedPersonaId, setExpandedPersonaId] = useState<string | null>(null);
  const [expandedPackId, setExpandedPackId] = useState<string | null>(null);
  const [showAllPuzzles, setShowAllPuzzles] = useState(false);

  const [newAvatarLabel, setNewAvatarLabel] = useState("");
  const [newAvatarUrl, setNewAvatarUrl] = useState<string | null>(null);
  const [newAvatarCategory, setNewAvatarCategory] = useState<"male" | "female" | "symbolic" | "funny">("symbolic");
  const [newAvatarAudience, setNewAvatarAudience] = useState<"both" | "member" | "partner">("both");

  const campaign = content.campaign;
  const puzzles = content.puzzles;
  const personas = content.personas;
  const emotePacks = content.emotePacks;
  const customAvatars = Array.isArray(content.customAvatars) ? content.customAvatars : [];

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
    <div className="adm-stack">
      {/* 1. رحلة المجلس */}
      <section className="adm-card">
        <h2 className="adm-card-title">رحلة المجلس ({CAMPAIGN_STAGES.length} مراحل)</h2>
        <ToggleSwitch
          label="فتح جميع المراحل للجميع"
          description="يتيح للاعبين اختبار أي مرحلة دون اشتراط إتمام السابقة."
          checked={campaign.unlockAllStages}
          onChange={(v) =>
            onChangeContent((cur) => ({ ...cur, campaign: { ...cur.campaign, unlockAllStages: v } }))
          }
        />
        <div className="adm-field">
          <span className="adm-sub-label">مضاعف XP للحملة: ×{campaign.xpScale}</span>
          <div className="adm-chip-row">
            {XP_SCALES.map((scale) => (
              <button
                key={scale}
                type="button"
                className={`adm-chip${campaign.xpScale === scale ? " adm-chip-active" : ""}`}
                onClick={() =>
                  onChangeContent((cur) => ({ ...cur, campaign: { ...cur.campaign, xpScale: scale } }))
                }
              >
                ×{scale}
              </button>
            ))}
          </div>
        </div>

        <div className="adm-stack">
          {CAMPAIGN_STAGES.map((stage) => {
            const ov = campaign.stageOverrides[stage.id];
            const open = expandedStageId === stage.id;
            return (
              <div key={stage.id} className="adm-item-box">
                <button
                  type="button"
                  className="adm-accordion-head"
                  aria-expanded={open}
                  onClick={() => setExpandedStageId(open ? null : stage.id)}
                >
                  <span className="adm-accordion-title">
                    {stage.index}. {ov?.title || stage.title} {stage.boss ? "★" : ""}
                  </span>
                  <span className="adm-hint">{open ? "إخفاء ▲" : "تعديل ▼"}</span>
                </button>
                {open ? (
                  <div className="adm-stack">
                    <div className="adm-grid-2">
                      <input
                        className="adm-input"
                        placeholder={stage.title}
                        value={ov?.title ?? ""}
                        onChange={(e) => updateStage(stage.id, { title: e.target.value })}
                      />
                      <input
                        className="adm-input"
                        placeholder={stage.subtitle}
                        value={ov?.subtitle ?? ""}
                        onChange={(e) => updateStage(stage.id, { subtitle: e.target.value })}
                      />
                    </div>
                    <textarea
                      className="adm-textarea"
                      placeholder={stage.tip}
                      value={ov?.tip ?? ""}
                      onChange={(e) => updateStage(stage.id, { tip: e.target.value })}
                    />
                    <div className="adm-chip-row">
                      {([31, 41] as const).map((target) => (
                        <button
                          key={target}
                          type="button"
                          className={`adm-chip${(ov?.targetScore ?? stage.targetScore) === target ? " adm-chip-active" : ""}`}
                          onClick={() => updateStage(stage.id, { targetScore: target })}
                        >
                          هدف {target}
                        </button>
                      ))}
                      {AI_LEVELS.map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          className={`adm-chip${(ov?.aiLevel ?? stage.aiLevel) === lvl ? " adm-chip-active" : ""}`}
                          onClick={() => updateStage(stage.id, { aiLevel: lvl })}
                        >
                          {lvl}
                        </button>
                      ))}
                      {AI_STYLES.map((style) => (
                        <button
                          key={style}
                          type="button"
                          className={`adm-chip${(ov?.aiStyle ?? stage.aiStyle) === style ? " adm-chip-active" : ""}`}
                          onClick={() => updateStage(stage.id, { aiStyle: style })}
                        >
                          {style}
                        </button>
                      ))}
                    </div>
                    <div className="adm-grid-2">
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
                    </div>
                    {ov ? (
                      <div>
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          onClick={() => updateStage(stage.id, null)}
                        >
                          إعادة المرحلة الافتراضية
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* 2. الألغاز اليومية */}
      <section className="adm-card">
        <h2 className="adm-card-title">الألغاز اليومية ({PUZZLE_BANK.length} لغزًا)</h2>
        <div className="adm-grid-auto">
          <NumberField
            label="XP أول محاولة"
            value={String(puzzles.dailyXpFirstTry)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: { ...cur.puzzles, dailyXpFirstTry: parseIntField(t, 0, 300, cur.puzzles.dailyXpFirstTry) },
              }))
            }
          />
          <NumberField
            label="XP بعد محاولة خاطئة"
            value={String(puzzles.dailyXpRetry)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: { ...cur.puzzles, dailyXpRetry: parseIntField(t, 0, 200, cur.puzzles.dailyXpRetry) },
              }))
            }
          />
          <NumberField
            label="XP الأرشيف"
            value={String(puzzles.archiveXp)}
            onChange={(t) =>
              onChangeContent((cur) => ({
                ...cur,
                puzzles: { ...cur.puzzles, archiveXp: parseIntField(t, 0, 200, cur.puzzles.archiveXp) },
              }))
            }
          />
        </div>
        <p className="adm-hint">
          اللغز المثبّت لليوم: {puzzles.featuredPuzzleId ?? "تلقائي حسب التاريخ"} · المعطّل:{" "}
          {puzzles.disabledPuzzleIds.length}/{PUZZLE_BANK.length}
        </p>

        <div className="adm-stack">
          {displayedPuzzles.map((puzzle) => {
            const isFeatured = puzzles.featuredPuzzleId === puzzle.id;
            const isDisabled = puzzles.disabledPuzzleIds.includes(puzzle.id);
            return (
              <div key={puzzle.id} className="adm-item-box">
                <div className="adm-row-between">
                  <strong>
                    {puzzle.index}. {puzzle.title}
                  </strong>
                  <div className="adm-chip-row">
                    <button
                      type="button"
                      className={`adm-chip${isFeatured ? " adm-chip-active" : ""}`}
                      onClick={() =>
                        onChangeContent((cur) => ({
                          ...cur,
                          puzzles: {
                            ...cur.puzzles,
                            featuredPuzzleId: cur.puzzles.featuredPuzzleId === puzzle.id ? null : puzzle.id,
                          },
                        }))
                      }
                    >
                      {isFeatured ? "مثبّت ★" : "تثبيت اليوم"}
                    </button>
                    <button
                      type="button"
                      className={`adm-chip${isDisabled ? " adm-chip-danger" : ""}`}
                      onClick={() => togglePuzzleDisabled(puzzle.id)}
                    >
                      {isDisabled ? "معطّل" : "مفعّل"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => setShowAllPuzzles((v) => !v)}
          >
            {showAllPuzzles ? "إظهار أول 7 ألغاز فقط" : `عرض جميع الألغاز (${PUZZLE_BANK.length})`}
          </button>
        </div>
      </section>

      {/* 3. شخصيات الذكاء الاصطناعي */}
      <section className="adm-card">
        <h2 className="adm-card-title">شخصيات الذكاء الاصطناعي ({CORE_PERSONA_IDS.length} شخصيات)</h2>
        {enabledCoreCount < 3 ? (
          <div className="adm-banner adm-banner-error">
            <span>
              تحذير: عدد الشخصيات المفعّلة أقل من 3 — سيتم الرجوع تلقائيًا لكل الشخصيات عند اختيار خصوم المباراة.
            </span>
          </div>
        ) : null}

        <div className="adm-stack">
          {CORE_PERSONA_IDS.map((id) => {
            const base = AI_PERSONAS[id];
            const ov = personas.overrides[id];
            const isEnabled = ov?.enabled !== false;
            const open = expandedPersonaId === id;
            return (
              <div key={id} className="adm-item-box">
                <button
                  type="button"
                  className="adm-accordion-head"
                  aria-expanded={open}
                  onClick={() => setExpandedPersonaId(open ? null : id)}
                >
                  <span className="adm-accordion-title">
                    {ov?.name || base.name} · {ov?.title || base.title}
                  </span>
                  <span className="adm-hint">
                    {isEnabled ? "مفعّل" : "معطّل"} · {open ? "▲" : "▼"}
                  </span>
                </button>
                {open ? (
                  <div className="adm-stack">
                    <ToggleSwitch
                      label="متاح في المباريات العشوائية"
                      checked={isEnabled}
                      onChange={(v) => updatePersona(id, { enabled: v })}
                    />
                    <div className="adm-grid-auto">
                      <label className="adm-field">
                        <span className="adm-hint">الاسم</span>
                        <input
                          className="adm-input"
                          placeholder={base.name}
                          value={ov?.name ?? ""}
                          onChange={(e) => updatePersona(id, { name: e.target.value })}
                        />
                      </label>
                      <label className="adm-field">
                        <span className="adm-hint">اللقب</span>
                        <input
                          className="adm-input"
                          placeholder={base.title}
                          value={ov?.title ?? ""}
                          onChange={(e) => updatePersona(id, { title: e.target.value })}
                        />
                      </label>
                      <NumberField
                        label="انحياز المزايدة (-1.5..1.5)"
                        value={String(ov?.bidBias ?? base.bidBias)}
                        onChange={(t) =>
                          updatePersona(id, { bidBias: parseBias(t, ov?.bidBias ?? base.bidBias) })
                        }
                      />
                    </div>
                    <textarea
                      className="adm-textarea"
                      placeholder={base.description}
                      value={ov?.description ?? ""}
                      onChange={(e) => updatePersona(id, { description: e.target.value })}
                    />
                    <AdminImageField
                      label="صورة رمزية مخصّصة (اختياري)"
                      value={ov?.customAvatarUrl ?? null}
                      placeholder="https://... أو /api/media/..."
                      mediaAssets={mediaAssets}
                      busy={busy}
                      clearLabel="استعادة الصورة الأصلية"
                      onChange={(url) => updatePersona(id, { customAvatarUrl: url })}
                      onRefreshMedia={onRefreshMedia}
                      onNotify={onNotify}
                      onError={onError}
                    />
                    {ov ? (
                      <div>
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          onClick={() => updatePersona(id, null)}
                        >
                          إعادة الشخصية الافتراضية
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* 4. حزم العبارات السريعة */}
      <section className="adm-card">
        <h2 className="adm-card-title">حزم العبارات السريعة ({EMOTE_PACKS.length} حزم)</h2>
        <p className="adm-hint">حزمة «المجلس» أساسية ولا يمكن تعطيلها لضمان توفر الدردشة دائمًا.</p>
        <div className="adm-stack">
          {EMOTE_PACKS.map((pack) => {
            const ov = emotePacks.overrides[pack.id];
            const open = expandedPackId === pack.id;
            const isCouncil = pack.id === "council";
            const isDisabled = !isCouncil && ov?.disabled === true;
            const chips =
              ov?.customChips ?? pack.chips.map((c) => ({ label: c.label, text: c.text, emoji: c.emoji }));
            return (
              <div key={pack.id} className="adm-item-box">
                <button
                  type="button"
                  className="adm-accordion-head"
                  aria-expanded={open}
                  onClick={() => setExpandedPackId(open ? null : pack.id)}
                >
                  <span className="adm-accordion-title">
                    {pack.icon} {ov?.title || pack.title} (م{ov?.unlockLevel ?? pack.unlockLevel})
                  </span>
                  <span className="adm-hint">
                    {isDisabled ? "معطّلة" : "مفعّلة"} · {open ? "▲" : "▼"}
                  </span>
                </button>
                {open ? (
                  <div className="adm-stack">
                    <div className="adm-grid-2">
                      <label className="adm-field">
                        <span className="adm-hint">عنوان الحزمة</span>
                        <input
                          className="adm-input"
                          placeholder={pack.title}
                          value={ov?.title ?? ""}
                          onChange={(e) => updatePack(pack.id, { title: e.target.value })}
                        />
                      </label>
                      <NumberField
                        label="مستوى الفتح"
                        value={String(ov?.unlockLevel ?? pack.unlockLevel)}
                        onChange={(t) =>
                          updatePack(pack.id, {
                            unlockLevel: parseIntField(t, 1, 100, ov?.unlockLevel ?? pack.unlockLevel),
                          })
                        }
                      />
                    </div>
                    <ToggleSwitch
                      label={isCouncil ? "تعطيل (ممنوع لحزمة المجلس الأساسية)" : "تعطيل الحزمة"}
                      danger
                      disabled={isCouncil}
                      checked={isDisabled}
                      onChange={(v) => updatePack(pack.id, { disabled: v })}
                    />
                    <span className="adm-sub-label">العبارات ({chips.length}/8)</span>
                    <div className="adm-stack">
                      {chips.map((chip, idx) => (
                        <div key={`${pack.id}-chip-${idx}`} className="adm-emote-row">
                          <input
                            className="adm-input adm-emote-emoji"
                            value={chip.emoji}
                            onChange={(e) => {
                              const next = chips.map((c, i) => (i === idx ? { ...c, emoji: e.target.value } : c));
                              updatePack(pack.id, { customChips: next });
                            }}
                          />
                          <input
                            className="adm-input adm-emote-label"
                            placeholder="الزر"
                            value={chip.label}
                            onChange={(e) => {
                              const next = chips.map((c, i) => (i === idx ? { ...c, label: e.target.value } : c));
                              updatePack(pack.id, { customChips: next });
                            }}
                          />
                          <input
                            className="adm-input adm-emote-text"
                            placeholder="النص الكامل"
                            value={chip.text}
                            onChange={(e) => {
                              const next = chips.map((c, i) => (i === idx ? { ...c, text: e.target.value } : c));
                              updatePack(pack.id, { customChips: next });
                            }}
                          />
                          {chips.length > 1 ? (
                            <button
                              type="button"
                              className="adm-btn adm-btn-danger adm-btn-sm"
                              aria-label="حذف العبارة"
                              onClick={() => {
                                const next = chips.filter((_, i) => i !== idx);
                                updatePack(pack.id, { customChips: next });
                              }}
                            >
                              ×
                            </button>
                          ) : null}
                        </div>
                      ))}
                    </div>
                    <div className="adm-actions-wrap">
                      {chips.length < 8 ? (
                        <button
                          type="button"
                          className="adm-btn adm-btn-secondary adm-btn-sm"
                          onClick={() =>
                            updatePack(pack.id, {
                              customChips: [...chips, { emoji: "👏", label: "جديد", text: "لعب رائع!" }],
                            })
                          }
                        >
                          + إضافة عبارة
                        </button>
                      ) : null}
                      {ov ? (
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          onClick={() => updatePack(pack.id, null)}
                        >
                          إعادة الافتراضي
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>

      {/* مكتبة صور الأفتار للأعضاء والشريك المخصص */}
      <section className="adm-card">
        <h2 className="adm-card-title">مكتبة صور الأفتار الإضافية ({customAvatars.length})</h2>
        <p className="adm-hint">
          أضف صور أفتار جديدة للأعضاء أو للشريك المخصص. تظهر الصور المفعّلة تلقائيًا داخل منتقي الصور في اللعبة.
        </p>

        {customAvatars.length > 0 ? (
          <div className="adm-stack">
            {customAvatars.map((avatar) => (
              <div key={avatar.id} className="adm-item-box">
                <div className="adm-row-between">
                  <div className="adm-media-row" style={{ flex: 1 }}>
                    <img src={avatar.imageUrl} alt={avatar.label} className="adm-media-thumb" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <strong>{avatar.label}</strong>
                      <div className="adm-badge-row" style={{ marginTop: 4 }}>
                        <span className="adm-badge adm-badge-neutral">
                          {avatar.category === "male"
                            ? "ذكر"
                            : avatar.category === "female"
                              ? "أنثى"
                              : avatar.category === "funny"
                                ? "كوميدي"
                                : "رمزي"}
                        </span>
                        <span className="adm-badge adm-badge-gold">
                          {avatar.audience === "both"
                            ? "الأعضاء والشريك"
                            : avatar.audience === "member"
                              ? "الأعضاء فقط"
                              : "الشريك فقط"}
                        </span>
                        {!avatar.enabled ? (
                          <span className="adm-badge adm-badge-danger">معطّلة</span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={avatar.enabled}
                    aria-label={`تفعيل أفتار ${avatar.label}`}
                    className="adm-switch"
                    onClick={() =>
                      onChangeContent((cur) => ({
                        ...cur,
                        customAvatars: (cur.customAvatars ?? []).map((item) =>
                          item.id === avatar.id ? { ...item, enabled: !item.enabled } : item,
                        ),
                      }))
                    }
                  >
                    <span className="adm-switch-thumb" />
                  </button>
                </div>
                <div className="adm-actions-wrap">
                  <button
                    type="button"
                    className="adm-btn adm-btn-danger adm-btn-sm"
                    disabled={busy}
                    onClick={() =>
                      onChangeContent((cur) => ({
                        ...cur,
                        customAvatars: (cur.customAvatars ?? []).filter((item) => item.id !== avatar.id),
                      }))
                    }
                  >
                    حذف الأفتار
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="adm-empty">لا توجد صور أفتار مضافة من الإدارة بعد (المكتبة المدمجة تضم 42 صورة متنوعة).</p>
        )}

        <div className="adm-item-box">
          <h3 className="adm-sub-label">إضافة صورة أفتار جديدة</h3>
          <input
            className="adm-input"
            maxLength={32}
            placeholder="اسم الصورة (مثال: الصقر الذهبي)"
            value={newAvatarLabel}
            onChange={(e) => setNewAvatarLabel(e.target.value)}
          />
          <AdminImageField
            label="ملف أو رابط صورة الأفتار"
            value={newAvatarUrl}
            placeholder="ارفع صورة أو الصق رابط https://"
            mediaAssets={mediaAssets}
            busy={busy}
            clearLabel="إزالة الاختيار"
            onChange={(url) => setNewAvatarUrl(url)}
            onRefreshMedia={onRefreshMedia}
            onNotify={onNotify}
            onError={onError}
          />
          <div className="adm-field">
            <span className="adm-sub-label">التصنيف</span>
            <div className="adm-chip-row">
              {([
                { value: "male", label: "ذكر" },
                { value: "female", label: "أنثى" },
                { value: "symbolic", label: "رمزي" },
                { value: "funny", label: "كوميدي" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`adm-chip${newAvatarCategory === opt.value ? " adm-chip-active" : ""}`}
                  onClick={() => setNewAvatarCategory(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="adm-field">
            <span className="adm-sub-label">جهة الظهور</span>
            <div className="adm-chip-row">
              {([
                { value: "both", label: "كلاهما" },
                { value: "member", label: "الأعضاء فقط" },
                { value: "partner", label: "الشريك المخصص فقط" },
              ] as const).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`adm-chip${newAvatarAudience === opt.value ? " adm-chip-active" : ""}`}
                  onClick={() => setNewAvatarAudience(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div>
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              disabled={busy}
              onClick={() => {
                const label = newAvatarLabel.trim();
                if (!label) {
                  onError("أدخل اسم صورة الأفتار أولًا.");
                  return;
                }
                if (!newAvatarUrl) {
                  onError("ارفع صورة أو أدخل رابطًا صالحًا أولًا.");
                  return;
                }
                if (customAvatars.length >= 40) {
                  onError("وصلت إلى الحد الأقصى (40 صورة أفتار مضافة).");
                  return;
                }
                const id = `adm-av-${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
                onChangeContent((cur) => ({
                  ...cur,
                  customAvatars: [
                    ...(cur.customAvatars ?? []),
                    {
                      id,
                      label,
                      imageUrl: newAvatarUrl,
                      category: newAvatarCategory,
                      audience: newAvatarAudience,
                      enabled: true,
                    },
                  ],
                }));
                setNewAvatarLabel("");
                setNewAvatarUrl(null);
                onNotify("أُضيفت صورة الأفتار — اضغط «حفظ المحتوى والشخصيات» لاعتمادها.");
              }}
            >
              إضافة الأفتار للمكتبة
            </button>
          </div>
        </div>
      </section>

      <div>
        <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
          حفظ المحتوى والشخصيات
        </button>
      </div>
    </div>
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
    <label className="adm-field">
      <span className="adm-hint">{label}</span>
      <input
        className="adm-input adm-ltr"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

export default ContentPersonasTab;
