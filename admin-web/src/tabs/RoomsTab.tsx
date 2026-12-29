import { useEffect, useState } from "react";

import { Modal } from "../components/Modal";
import { ToggleSwitch } from "../components/ToggleSwitch";
import { errorMessage, formatDate } from "../lib/format";
import {
  adminApi,
  type ActiveRoomItem,
  type ActiveRoomsData,
  type GameConfigWithMeta,
  type LobbySimulationConfig,
} from "../lib/trpc";

export interface RoomsTabProps {
  activeRooms: ActiveRoomsData | null;
  busy: boolean;
  onRefresh: () => void;
  onRunAction: (
    successText: string,
    action: () => Promise<unknown>,
    opts?: { reload?: readonly ("rooms")[]; invalidate?: readonly ("audit")[] },
  ) => Promise<void>;
  config?: GameConfigWithMeta | null;
  onConfigUpdated?: (next: GameConfigWithMeta) => void;
  canEditLobby?: boolean;
}

type NumericFieldKey =
  | "simulatedInGameRoomsMin"
  | "simulatedInGameRoomsMax"
  | "simulatedOpenRoomsMin"
  | "simulatedOpenRoomsMax"
  | "simulatedAvailablePlayersMin"
  | "simulatedAvailablePlayersMax"
  | "autoFillGraceSeconds"
  | "autoFillStaggerSeconds"
  | "botInviteAcceptRatePct";

type NumericDraft = Record<NumericFieldKey, string>;

interface NumericFieldSpec {
  key: NumericFieldKey;
  label: string;
  min: number;
  max: number;
  hint: string;
}

const NUMERIC_FIELDS: readonly NumericFieldSpec[] = [
  {
    key: "simulatedInGameRoomsMin",
    label: "أدنى عدد للغرف الجارية (محاكاة)",
    min: 0,
    max: 15,
    hint: "من 0 إلى 15",
  },
  {
    key: "simulatedInGameRoomsMax",
    label: "أقصى عدد للغرف الجارية (محاكاة)",
    min: 0,
    max: 15,
    hint: "يجب أن يكون ≥ الحد الأدنى (0 إلى 15)",
  },
  {
    key: "simulatedOpenRoomsMin",
    label: "أدنى عدد للغرف المفتوحة",
    min: 0,
    max: 8,
    hint: "من 0 إلى 8",
  },
  {
    key: "simulatedOpenRoomsMax",
    label: "أقصى عدد للغرف المفتوحة",
    min: 0,
    max: 8,
    hint: "يجب أن يكون ≥ الحد الأدنى (0 إلى 8)",
  },
  {
    key: "simulatedAvailablePlayersMin",
    label: "أدنى عدد للاعبين المتاحين (محاكاة)",
    min: 0,
    max: 20,
    hint: "من 0 إلى 20",
  },
  {
    key: "simulatedAvailablePlayersMax",
    label: "أقصى عدد للاعبين المتاحين (محاكاة)",
    min: 0,
    max: 20,
    hint: "يجب أن يكون ≥ الحد الأدنى (0 إلى 20)",
  },
  {
    key: "autoFillGraceSeconds",
    label: "مهلة انتظار الامتلاء التلقائي (ثانية)",
    min: 2,
    max: 60,
    hint: "من 2 إلى 60 ثانية",
  },
  {
    key: "autoFillStaggerSeconds",
    label: "الفاصل بين كل انضمام تلقائي (ثانية)",
    min: 2,
    max: 30,
    hint: "من 2 إلى 30 ثانية",
  },
  {
    key: "botInviteAcceptRatePct",
    label: "نسبة قبول دعوات البوتات (%)",
    min: 0,
    max: 100,
    hint: "من 0 إلى 100%",
  },
];

function numericDraftFromConfig(sim: LobbySimulationConfig): NumericDraft {
  return {
    simulatedInGameRoomsMin: String(sim.simulatedInGameRoomsMin),
    simulatedInGameRoomsMax: String(sim.simulatedInGameRoomsMax),
    simulatedOpenRoomsMin: String(sim.simulatedOpenRoomsMin),
    simulatedOpenRoomsMax: String(sim.simulatedOpenRoomsMax),
    simulatedAvailablePlayersMin: String(sim.simulatedAvailablePlayersMin),
    simulatedAvailablePlayersMax: String(sim.simulatedAvailablePlayersMax),
    autoFillGraceSeconds: String(sim.autoFillGraceSeconds),
    autoFillStaggerSeconds: String(sim.autoFillStaggerSeconds),
    botInviteAcceptRatePct: String(sim.botInviteAcceptRatePct),
  };
}

function parseLines(raw: string, maxItems: number, maxLength: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim().slice(0, maxLength);
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out;
}

function parseBoundedInt(raw: string, min: number, max: number): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(value) || value < min || value > max) return null;
  return value;
}

function roomKindLabel(kind: ActiveRoomItem["kind"]): string {
  if (kind === "ws") return "غرفة ويب";
  if (kind === "lan") return "غرفة محلية";
  return "غرفة WebRTC";
}

function roomPhaseLabel(phase: string): string {
  if (phase === "waiting") return "بانتظار اللاعبين";
  if (phase === "in_game") return "مباراة جارية";
  if (phase === "finished") return "منتهية";
  return "نشطة";
}

function roomVisibilityLabel(visibility?: ActiveRoomItem["visibility"]): string | null {
  if (visibility === "public") return "عامة";
  if (visibility === "private") return "خاصة";
  return null;
}

export function RoomsTab({
  activeRooms,
  busy,
  onRefresh,
  onRunAction,
  config: configProp,
  onConfigUpdated,
  canEditLobby = true,
}: RoomsTabProps) {
  const [closeTarget, setCloseTarget] = useState<ActiveRoomItem | null>(null);
  const [closeReason, setCloseReason] = useState("");

  const [loadedConfig, setLoadedConfig] = useState<GameConfigWithMeta | null>(configProp ?? null);
  const [configLoading, setConfigLoading] = useState(configProp === undefined);
  const [savingLobby, setSavingLobby] = useState(false);
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [lobbyNotice, setLobbyNotice] = useState<string | null>(null);

  const [livingLobbyEnabled, setLivingLobbyEnabled] = useState<boolean>(
    configProp?.features.livingLobbyEnabled ?? true,
  );
  const [simulationEnabled, setSimulationEnabled] = useState<boolean>(
    configProp?.lobbySimulation.simulationEnabled ?? true,
  );
  const [botChatEnabled, setBotChatEnabled] = useState<boolean>(
    configProp?.lobbySimulation.botChatEnabled ?? true,
  );
  const [allowGuestLobby, setAllowGuestLobby] = useState<boolean>(
    configProp?.lobbySimulation.allowGuestLobby ?? true,
  );
  const [numericDraft, setNumericDraft] = useState<NumericDraft>(() =>
    configProp
      ? numericDraftFromConfig(configProp.lobbySimulation)
      : {
          simulatedInGameRoomsMin: "4",
          simulatedInGameRoomsMax: "7",
          simulatedOpenRoomsMin: "2",
          simulatedOpenRoomsMax: "4",
          simulatedAvailablePlayersMin: "6",
          simulatedAvailablePlayersMax: "10",
          autoFillGraceSeconds: "8",
          autoFillStaggerSeconds: "5",
          botInviteAcceptRatePct: "85",
        },
  );
  const [customRoomNamesDraft, setCustomRoomNamesDraft] = useState<string>(
    configProp ? configProp.lobbySimulation.customRoomNames.join("\n") : "",
  );
  const [customBotNamesDraft, setCustomBotNamesDraft] = useState<string>(
    configProp ? configProp.lobbySimulation.customBotNames.join("\n") : "",
  );

  const hydrateFromConfig = (cfg: GameConfigWithMeta) => {
    setLoadedConfig(cfg);
    setLivingLobbyEnabled(cfg.features.livingLobbyEnabled);
    setSimulationEnabled(cfg.lobbySimulation.simulationEnabled);
    setBotChatEnabled(cfg.lobbySimulation.botChatEnabled);
    setAllowGuestLobby(cfg.lobbySimulation.allowGuestLobby);
    setNumericDraft(numericDraftFromConfig(cfg.lobbySimulation));
    setCustomRoomNamesDraft(cfg.lobbySimulation.customRoomNames.join("\n"));
    setCustomBotNamesDraft(cfg.lobbySimulation.customBotNames.join("\n"));
  };

  useEffect(() => {
    if (configProp !== undefined) {
      if (configProp) hydrateFromConfig(configProp);
      setConfigLoading(false);
      return;
    }

    let cancelled = false;
    setConfigLoading(true);
    setLobbyError(null);
    void adminApi.admin.getGameConfig
      .query()
      .then((cfg) => {
        if (cancelled) return;
        hydrateFromConfig(cfg);
      })
      .catch((cause) => {
        if (cancelled) return;
        setLobbyError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [configProp]);

  const handleSaveLobbyConfig = async () => {
    if (!canEditLobby) {
      setLobbyError("تعديل إعدادات الردهة الحيّة والمحاكاة متاح للمشرف العام فقط.");
      return;
    }
    if (!loadedConfig) {
      setLobbyError("تعذّر الحفظ قبل تحميل إعدادات اللعبة.");
      return;
    }
    setLobbyError(null);
    setLobbyNotice(null);

    const parsedNumbers: Partial<Record<NumericFieldKey, number>> = {};
    for (const spec of NUMERIC_FIELDS) {
      const value = parseBoundedInt(numericDraft[spec.key], spec.min, spec.max);
      if (value === null) {
        setLobbyError(`قيمة «${spec.label}» يجب أن تكون رقمًا صحيحًا بين ${spec.min} و${spec.max}.`);
        return;
      }
      parsedNumbers[spec.key] = value;
    }

    const inGameMin = parsedNumbers.simulatedInGameRoomsMin!;
    const inGameMax = parsedNumbers.simulatedInGameRoomsMax!;
    if (inGameMax < inGameMin) {
      setLobbyError("الحد الأقصى للغرف الجارية يجب أن يكون أكبر من أو يساوي الحد الأدنى.");
      return;
    }

    const openMin = parsedNumbers.simulatedOpenRoomsMin!;
    const openMax = parsedNumbers.simulatedOpenRoomsMax!;
    if (openMax < openMin) {
      setLobbyError("الحد الأقصى للغرف المفتوحة يجب أن يكون أكبر من أو يساوي الحد الأدنى.");
      return;
    }

    const availMin = parsedNumbers.simulatedAvailablePlayersMin!;
    const availMax = parsedNumbers.simulatedAvailablePlayersMax!;
    if (availMax < availMin) {
      setLobbyError("الحد الأقصى للاعبين المتاحين يجب أن يكون أكبر من أو يساوي الحد الأدنى.");
      return;
    }

    const { version: _v, updatedAt: _u, ...baseConfig } = loadedConfig;
    const nextConfig = {
      ...baseConfig,
      features: {
        ...baseConfig.features,
        livingLobbyEnabled,
      },
      lobbySimulation: {
        simulationEnabled,
        botChatEnabled,
        allowGuestLobby,
        simulatedInGameRoomsMin: inGameMin,
        simulatedInGameRoomsMax: inGameMax,
        simulatedOpenRoomsMin: openMin,
        simulatedOpenRoomsMax: openMax,
        simulatedAvailablePlayersMin: availMin,
        simulatedAvailablePlayersMax: availMax,
        autoFillGraceSeconds: parsedNumbers.autoFillGraceSeconds!,
        autoFillStaggerSeconds: parsedNumbers.autoFillStaggerSeconds!,
        botInviteAcceptRatePct: parsedNumbers.botInviteAcceptRatePct!,
        customRoomNames: parseLines(customRoomNamesDraft, 40, 30),
        customBotNames: parseLines(customBotNamesDraft, 60, 24),
      },
    };

    setSavingLobby(true);
    try {
      const saved = await adminApi.admin.updateGameConfig.mutate(nextConfig);
      const nextMeta: GameConfigWithMeta = {
        ...saved,
        version: loadedConfig.version + 1,
        updatedAt: new Date(),
      };
      hydrateFromConfig(nextMeta);
      onConfigUpdated?.(nextMeta);
      setLobbyNotice("تم حفظ إعدادات الردهة الحيّة وتطبيقها فورًا دون إعادة تشغيل الخادم.");
      onRefresh();
    } catch (cause) {
      setLobbyError(errorMessage(cause));
    } finally {
      setSavingLobby(false);
    }
  };

  const disabledForm = busy || savingLobby || configLoading || !canEditLobby;

  return (
    <div className="adm-stack">
      <section className="adm-card" id="sec-living-lobby-config">
        <div className="adm-card-header">
          <h2 className="adm-card-title">إعدادات الردهة الحيّة والمحاكاة</h2>
          <button
            type="button"
            className="adm-btn adm-btn-primary adm-btn-sm"
            disabled={disabledForm || !loadedConfig}
            onClick={() => void handleSaveLobbyConfig()}
          >
            {savingLobby ? "جارٍ الحفظ…" : "حفظ إعدادات الردهة"}
          </button>
        </div>
        <p className="adm-hint">
          التغييرات تُطبَّق لحظيًا على محاكي الردهة والدردشة ومعدل قبول الدعوات دون الحاجة لإعادة تشغيل السيرفر.
        </p>

        {!canEditLobby ? (
          <div className="adm-banner adm-banner-loading" role="note">
            <span>تعديل إعدادات الردهة الحيّة والمحاكاة متاح للمشرف العام فقط (وضع العرض فقط).</span>
          </div>
        ) : null}

        {lobbyError ? (
          <div className="adm-banner adm-banner-error" role="alert">
            <span>{lobbyError}</span>
          </div>
        ) : null}

        {lobbyNotice ? (
          <div className="adm-banner adm-banner-notice" role="status">
            <span>{lobbyNotice}</span>
          </div>
        ) : null}

        {configLoading ? (
          <div className="adm-banner adm-banner-loading" role="status">
            <div className="adm-spinner" />
            <span>جارٍ تحميل إعدادات الردهة الحيّة…</span>
          </div>
        ) : (
          <div className="adm-stack">
            <div className="adm-item-box" data-section="lobby-toggles">
              <div data-field="livingLobbyEnabled">
                <ToggleSwitch
                  label="تفعيل الردهة الحيّة"
                  description="تشغيل أو إيقاف نظام الردهة الحيّة بالكامل."
                  checked={livingLobbyEnabled}
                  disabled={disabledForm}
                  onChange={setLivingLobbyEnabled}
                />
              </div>
              <div data-field="simulationEnabled">
                <ToggleSwitch
                  label="تفعيل المحاكاة التلقائية"
                  description="إظهار غرف ولاعبين محاكاة وملء المقاعد الفارغة تلقائيًا."
                  checked={simulationEnabled}
                  disabled={disabledForm}
                  onChange={setSimulationEnabled}
                />
              </div>
              <div data-field="botChatEnabled">
                <ToggleSwitch
                  label="تفعيل دردشة البوتات"
                  description="إرسال تحيات وردود تفاعلية قصيرة من البوتات داخل غرف الردهة."
                  checked={botChatEnabled}
                  disabled={disabledForm}
                  onChange={setBotChatEnabled}
                />
              </div>
              <div data-field="allowGuestLobby">
                <ToggleSwitch
                  label="السماح للضيوف بدخول الردهة"
                  description="تمكين اللاعبين الضيوف من إنشاء غرف أو الانضمام إلى الردهة."
                  checked={allowGuestLobby}
                  disabled={disabledForm}
                  onChange={setAllowGuestLobby}
                />
              </div>
            </div>

            <div className="adm-grid-2">
              {NUMERIC_FIELDS.map((spec) => (
                <label key={spec.key} className="adm-field" htmlFor={`lobby-${spec.key}`}>
                  <span className="adm-sub-label">{spec.label}</span>
                  <input
                    id={`lobby-${spec.key}`}
                    name={spec.key}
                    type="number"
                    min={spec.min}
                    max={spec.max}
                    step={1}
                    className="adm-input adm-ltr"
                    disabled={disabledForm}
                    value={numericDraft[spec.key]}
                    onChange={(e) =>
                      setNumericDraft((current) => ({ ...current, [spec.key]: e.target.value }))
                    }
                  />
                  <span className="adm-hint">{spec.hint}</span>
                </label>
              ))}
            </div>

            <div className="adm-grid-2">
              <label className="adm-field" htmlFor="lobby-customRoomNames">
                <span className="adm-sub-label">أسماء غرف مخصصة (اسم في كل سطر)</span>
                <textarea
                  id="lobby-customRoomNames"
                  name="customRoomNames"
                  rows={5}
                  className="adm-textarea"
                  disabled={disabledForm}
                  placeholder={"مجلس النشامى\nسهرة الخميس\nديوان القهوة"}
                  value={customRoomNamesDraft}
                  onChange={(e) => setCustomRoomNamesDraft(e.target.value)}
                />
                <span className="adm-hint">حتى 40 اسمًا، بحد أقصى 30 حرفًا لكل اسم.</span>
              </label>

              <label className="adm-field" htmlFor="lobby-customBotNames">
                <span className="adm-sub-label">أسماء لاعبين مخصصة (اسم في كل سطر)</span>
                <textarea
                  id="lobby-customBotNames"
                  name="customBotNames"
                  rows={5}
                  className="adm-textarea"
                  disabled={disabledForm}
                  placeholder={"أبو راشد\nأمير الشام\nطارق"}
                  value={customBotNamesDraft}
                  onChange={(e) => setCustomBotNamesDraft(e.target.value)}
                />
                <span className="adm-hint">حتى 60 اسمًا، بحد أقصى 24 حرفًا لكل اسم.</span>
              </label>
            </div>
          </div>
        )}
      </section>

      <section className="adm-card">
        <div className="adm-card-header">
          <h2 className="adm-card-title">الغرف المباشرة</h2>
          <button
            type="button"
            className="adm-btn adm-btn-secondary adm-btn-sm"
            disabled={busy}
            onClick={onRefresh}
          >
            {busy ? "جارٍ التحديث…" : "تحديث القائمة"}
          </button>
        </div>
        <p className="adm-hint">
          مراقبة لحظية للغرف الحقيقية والمحاكاة — بلا أي بيانات حساسة (لا رموز إعادة اتصال ولا عناوين IP ولا مفاتيح جلسة).
        </p>

        <div className="adm-mini-grid">
          <div className="adm-mini-tile">
            <span className="adm-mini-label">غرف WS</span>
            <span className="adm-mini-value">{activeRooms?.totals.ws ?? 0}</span>
          </div>
          <div className="adm-mini-tile">
            <span className="adm-mini-label">غرف LAN</span>
            <span className="adm-mini-value">{activeRooms?.totals.lan ?? 0}</span>
          </div>
          <div className="adm-mini-tile">
            <span className="adm-mini-label">غرف RTC</span>
            <span className="adm-mini-value">{activeRooms?.totals.rtc ?? 0}</span>
          </div>
          <div className="adm-mini-tile">
            <span className="adm-mini-label">غرف محاكاة</span>
            <span className="adm-mini-value">{activeRooms?.totals.simulated ?? 0}</span>
          </div>
          <div className="adm-mini-tile adm-mini-tile-gold">
            <span className="adm-mini-label">الإجمالي (حقيقية)</span>
            <span className="adm-mini-value">{activeRooms?.totals.total ?? 0}</span>
          </div>
        </div>

        {!activeRooms || activeRooms.rooms.length === 0 ? (
          <p className="adm-empty">لا توجد غرف نشطة حاليًا.</p>
        ) : (
          <div className="adm-stack">
            {activeRooms.rooms.map((room) => {
              const isSimulated = room.isSimulated === true;
              const humanCount = room.humanCount ?? room.playerCount;
              const botCount = room.botCount ?? 0;
              const visibilityLabel = roomVisibilityLabel(room.visibility);

              return (
                <div key={`${room.kind}:${room.id}`} className="adm-item-box">
                  <div className="adm-row-between">
                    <span className="adm-audit-title">
                      {room.title ? `${room.title} · ` : ""}
                      {roomKindLabel(room.kind)}
                      {visibilityLabel ? ` · ${visibilityLabel}` : ""}
                      {` · ${room.playerCount} لاعبين`}
                    </span>
                    <div className="adm-badge-row">
                      {isSimulated ? (
                        <span className="adm-badge adm-badge-neutral">محاكاة</span>
                      ) : (
                        <span className="adm-badge adm-badge-gold">
                          {`حقيقية · ${humanCount} بشر / ${botCount} بوت`}
                        </span>
                      )}
                      <span className="adm-badge adm-badge-active">
                        {roomPhaseLabel(room.phase)}
                      </span>
                    </div>
                  </div>
                  <p className="adm-hint">
                    أُنشئت {formatDate(room.createdAt)} · آخر نشاط {formatDate(room.lastActivityAt)}
                    {room.shortCodeHint ? ` · الرمز ${room.shortCodeHint}` : ""}
                  </p>
                  <div className="adm-audit-details adm-ltr">{room.id}</div>
                  {isSimulated ? (
                    <p className="adm-hint">
                      تُدار هذه الغرفة تلقائيًا عبر إعدادات الحد الأدنى والأقصى للمحاكاة ولا تُغلق يدويًا.
                    </p>
                  ) : (
                    <div>
                      <button
                        type="button"
                        className="adm-btn adm-btn-danger-solid adm-btn-sm"
                        disabled={busy}
                        onClick={() => {
                          setCloseTarget(room);
                          setCloseReason("");
                        }}
                      >
                        إغلاق الغرفة
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <Modal
          open={closeTarget !== null}
          title="إغلاق الغرفة النشطة"
          onClose={() => setCloseTarget(null)}
        >
          <p className="adm-hint">
            سيتم قطع اتصال كل اللاعبين في هذه الغرفة فورًا برسالة «تم إغلاق الغرفة من إدارة اللعبة.» وحذف الغرفة من السيرفر. يُسجَّل الإغلاق في سجل التدقيق.
          </p>
          {closeTarget ? (
            <div className="adm-audit-details adm-ltr">
              {roomKindLabel(closeTarget.kind)} · {closeTarget.id}
            </div>
          ) : null}
          <input
            className="adm-input"
            maxLength={300}
            placeholder="سبب الإغلاق (إلزامي)"
            value={closeReason}
            onChange={(e) => setCloseReason(e.target.value)}
          />
          <div className="adm-modal-footer">
            <button
              type="button"
              className="adm-btn adm-btn-secondary"
              onClick={() => setCloseTarget(null)}
            >
              تراجع
            </button>
            <button
              type="button"
              className="adm-btn adm-btn-danger-solid"
              disabled={busy || closeReason.trim().length === 0}
              onClick={() => {
                const target = closeTarget;
                const reason = closeReason.trim();
                setCloseTarget(null);
                setCloseReason("");
                if (!target || !reason) return;
                void onRunAction(
                  "تم إغلاق الغرفة وإشعار اللاعبين.",
                  () =>
                    adminApi.admin.closeActiveRoom.mutate({
                      kind: target.kind,
                      roomId: target.id,
                      reason,
                    }),
                  { reload: ["rooms"], invalidate: ["audit"] },
                );
              }}
            >
              تأكيد الإغلاق
            </button>
          </div>
        </Modal>
      </section>
    </div>
  );
}

export default RoomsTab;
