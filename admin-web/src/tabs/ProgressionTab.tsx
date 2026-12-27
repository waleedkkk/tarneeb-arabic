import { useEffect, useState } from "react";

import { CHALLENGES } from "../../../lib/tarneeb/progression/challenges";
import { REWARDS } from "../../../lib/tarneeb/progression/rewards";
import { xpForNextLevel } from "../../../lib/tarneeb/progression/xp";
import type {
  GameAdminConfig,
  RewardUnlockOverrides,
} from "../../../shared/game-admin-config";
import { SubTabBar } from "../components/SubTabBar";
import { ToggleSwitch } from "../components/ToggleSwitch";
import type { AdminJumpRequest } from "../lib/quick-search";

export type ProgressionSubTab = "xp" | "rewards" | "challenges";

const PROGRESSION_SUB_TABS: readonly { id: ProgressionSubTab; label: string }[] = [
  { id: "xp", label: "اقتصاد الخبرة" },
  { id: "rewards", label: "فتح المكافآت" },
  { id: "challenges", label: "التحديات" },
];

function isProgressionSubTab(value?: string): value is ProgressionSubTab {
  return value === "xp" || value === "rewards" || value === "challenges";
}

const XP_SCALES = [0.75, 1, 1.25, 1.5, 2, 3] as const;

export interface ProgressionTabProps {
  progression: GameAdminConfig["progression"];
  busy: boolean;
  jumpRequest?: AdminJumpRequest | null;
  onChangeProgression: (
    updater: (current: GameAdminConfig["progression"]) => GameAdminConfig["progression"],
  ) => void;
  onOpenTableCards: () => void;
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

export function ProgressionTab({
  progression,
  busy,
  jumpRequest,
  onChangeProgression,
  onOpenTableCards,
  onSave,
}: ProgressionTabProps) {
  const [subTab, setSubTab] = useState<ProgressionSubTab>(() =>
    isProgressionSubTab(jumpRequest?.subTab) ? jumpRequest.subTab : "xp",
  );
  const [expandedChallengeId, setExpandedChallengeId] = useState<string | null>(null);
  const [showAllRewards, setShowAllRewards] = useState(false);

  useEffect(() => {
    if (!jumpRequest) return;
    if (isProgressionSubTab(jumpRequest.subTab)) {
      setSubTab(jumpRequest.subTab);
    }
    if (!jumpRequest.sectionId) return;
    const targetId = jumpRequest.sectionId;
    const timer = window.setTimeout(() => {
      const el = document.getElementById(targetId);
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("adm-jump-highlight");
      window.setTimeout(() => el.classList.remove("adm-jump-highlight"), 1800);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [jumpRequest]);

  const xp = progression.xpEconomy;
  const rewardOverrides = progression.unlockMatrix.rewardOverrides;
  const challengesCfg = progression.challenges;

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
    <div className="adm-stack">
      <SubTabBar
        items={PROGRESSION_SUB_TABS}
        activeId={subTab}
        onSelect={(id) => setSubTab(id as ProgressionSubTab)}
        ariaLabel="أقسام التقدّم والمكافآت"
      />

      {/* 1. اقتصاد الخبرة */}
      {subTab === "xp" ? (
      <section id="sec-xp-economy" className="adm-card">
        <h2 className="adm-card-title">اقتصاد الخبرة والترقية (XP Economy)</h2>
        <p className="adm-hint">
          يتحكم بمكافآت الجولات والمباريات ومضاعفات الصعوبة وسلسلة الأيام ومنحنى المستويات.
        </p>

        <div className="adm-grid-auto">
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
        </div>

        <span className="adm-sub-label">مضاعفات الصعوبة والغرف (0.5 – 3.0)</span>
        <div className="adm-grid-auto">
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
        </div>

        <span className="adm-sub-label">سلسلة الأيام ومنحنى الترقية</span>
        <div className="adm-grid-auto">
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
        </div>

        <div className="adm-item-box">
          <span className="adm-sub-label">معاينة XP المطلوب للمستوى التالي:</span>
          <div className="adm-badge-row">
            <span className="adm-badge adm-badge-gold">م2: {xpForNextLevel(2, xp)} XP</span>
            <span className="adm-badge adm-badge-gold">م10: {xpForNextLevel(10, xp)} XP</span>
            <span className="adm-badge adm-badge-gold">م30: {xpForNextLevel(30, xp)} XP</span>
          </div>
        </div>
      </section>
      ) : null}

      {/* 2. مصفوفة فتح المكافآت */}
      {subTab === "rewards" ? (
      <section id="sec-unlock-matrix" className="adm-card">
        <h2 className="adm-card-title">مصفوفة فتح المكافآت ({REWARDS.length} مكافأة)</h2>
        <p className="adm-hint">
          عدّل مستوى الفتح، اجعل المكافأة مجانية للجميع، أو عطّلها مؤقتًا من الواجهة.
        </p>
        <div className="adm-stack">
          {displayedRewards.map((reward) => {
            const ov = rewardOverrides[reward.id as keyof RewardUnlockOverrides];
            const effectiveLevel = ov?.level ?? reward.level;
            const isFree = ov?.freeForAll === true;
            const isDisabled = ov?.disabled === true;
            return (
              <div key={reward.id} className="adm-item-box">
                <div className="adm-row-between">
                  <strong>{ov?.label || reward.label}</strong>
                  <span className="adm-hint adm-ltr">({reward.id})</span>
                </div>
                <div className="adm-grid-2">
                  <NumberField
                    label="مستوى الفتح"
                    value={String(effectiveLevel)}
                    onChange={(t) =>
                      updateReward(reward.id, { level: parseIntField(t, 1, 100, effectiveLevel) })
                    }
                  />
                  <label className="adm-field">
                    <span className="adm-hint">اسم مخصّص (اختياري)</span>
                    <input
                      className="adm-input"
                      placeholder={reward.label}
                      value={ov?.label ?? ""}
                      onChange={(e) => updateReward(reward.id, { label: e.target.value })}
                    />
                  </label>
                </div>
                <div className="adm-actions-wrap" style={{ alignItems: "center" }}>
                  <div style={{ minWidth: 160 }}>
                    <ToggleSwitch
                      label="مجاني للجميع"
                      checked={isFree}
                      onChange={(v) => updateReward(reward.id, { freeForAll: v })}
                    />
                  </div>
                  <div style={{ minWidth: 130 }}>
                    <ToggleSwitch
                      label="معطّل"
                      danger
                      checked={isDisabled}
                      onChange={(v) => updateReward(reward.id, { disabled: v })}
                    />
                  </div>
                  {ov ? (
                    <button
                      type="button"
                      className="adm-btn adm-btn-danger adm-btn-sm"
                      onClick={() => updateReward(reward.id, null)}
                    >
                      إعادة الافتراضي
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        <div>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={() => setShowAllRewards((v) => !v)}
          >
            {showAllRewards ? "عرض أول 6 مكافآت فقط" : `عرض جميع المكافآت (${REWARDS.length})`}
          </button>
        </div>
        <div className="adm-theme-link-row">
          <div className="adm-theme-link-info">
            <span className="adm-sub-label">تخصيص ألوان الطاولات وصور ظهور الورق</span>
            <p className="adm-hint">
              نُقلت إلى تبويب «الواجهات والمظهر ← الطاولة والبطاقات» لتكون كل إعدادات المظهر في مكان واحد.
            </p>
          </div>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            onClick={onOpenTableCards}
          >
            فتح «الطاولة والبطاقات»
          </button>
        </div>
      </section>
      ) : null}

      {/* 3. التحديات اليومية والأسبوعية */}
      {subTab === "challenges" ? (
      <section id="sec-challenges" className="adm-card">
        <h2 className="adm-card-title">التحديات اليومية والأسبوعية</h2>
        <div className="adm-field">
          <span className="adm-sub-label">مضاعف XP للتحديات: ×{challengesCfg.xpScale}</span>
          <div className="adm-chip-row">
            {XP_SCALES.map((scale) => (
              <button
                key={scale}
                type="button"
                className={`adm-chip${challengesCfg.xpScale === scale ? " adm-chip-active" : ""}`}
                onClick={() =>
                  onChangeProgression((cur) => ({
                    ...cur,
                    challenges: { ...cur.challenges, xpScale: scale },
                  }))
                }
              >
                ×{scale}
              </button>
            ))}
          </div>
        </div>
        <p className="adm-hint">
          المثبّتة يوميًا: {challengesCfg.pinnedDailyIds.length}/3 · الأسبوعي المثبّت:{" "}
          {challengesCfg.pinnedWeeklyId ?? "تلقائي"}
        </p>

        <div className="adm-stack">
          {CHALLENGES.map((ch) => {
            const isWeekly = ch.tier === "weekly";
            const isPinned = isWeekly
              ? challengesCfg.pinnedWeeklyId === ch.id
              : challengesCfg.pinnedDailyIds.includes(ch.id);
            const isDisabled = challengesCfg.disabledIds.includes(ch.id);
            const ov = challengesCfg.overrides[ch.id];
            const open = expandedChallengeId === ch.id;
            return (
              <div key={ch.id} className="adm-item-box">
                <button
                  type="button"
                  className="adm-accordion-head"
                  aria-expanded={open}
                  onClick={() => setExpandedChallengeId(open ? null : ch.id)}
                >
                  <span className="adm-accordion-title">
                    {isWeekly ? "أسبوعي · " : ""}
                    {ov?.title || ch.title}
                  </span>
                  <span className="adm-hint">{open ? "▲" : "▼"}</span>
                </button>
                <div className="adm-chip-row">
                  <button
                    type="button"
                    className={`adm-chip${isPinned ? " adm-chip-active" : ""}`}
                    onClick={() => {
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
                  >
                    {isPinned ? "مثبّت ★" : "تثبيت"}
                  </button>
                  <button
                    type="button"
                    className={`adm-chip${isDisabled ? " adm-chip-danger" : ""}`}
                    onClick={() => toggleChallengeDisabled(ch.id)}
                  >
                    {isDisabled ? "معطّل" : "مفعّل"}
                  </button>
                </div>
                {open ? (
                  <div className="adm-stack">
                    <input
                      className="adm-input"
                      placeholder={ch.title}
                      value={ov?.title ?? ""}
                      onChange={(e) => updateChallengeOverride(ch.id, { title: e.target.value })}
                    />
                    <div className="adm-grid-2">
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
                    </div>
                    {ov ? (
                      <div>
                        <button
                          type="button"
                          className="adm-btn adm-btn-danger adm-btn-sm"
                          onClick={() => updateChallengeOverride(ch.id, null)}
                        >
                          مسح التعديل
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
      ) : null}

      <div>
        <button type="button" className="adm-btn adm-btn-primary" disabled={busy} onClick={onSave}>
          حفظ إعدادات التقدّم والمكافآت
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

export default ProgressionTab;
