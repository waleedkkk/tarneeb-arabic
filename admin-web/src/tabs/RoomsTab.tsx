import { useState } from "react";

import { Modal } from "../components/Modal";
import { formatDate } from "../lib/format";
import { adminApi, type ActiveRoomItem, type ActiveRoomsData } from "../lib/trpc";

export interface RoomsTabProps {
  activeRooms: ActiveRoomsData | null;
  busy: boolean;
  onRefresh: () => void;
  onRunAction: (
    successText: string,
    action: () => Promise<unknown>,
    opts?: { reload?: readonly ("rooms")[]; invalidate?: readonly ("audit")[] },
  ) => Promise<void>;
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

export function RoomsTab({ activeRooms, busy, onRefresh, onRunAction }: RoomsTabProps) {
  const [closeTarget, setCloseTarget] = useState<ActiveRoomItem | null>(null);
  const [closeReason, setCloseReason] = useState("");

  return (
    <section className="adm-card">
      <div className="adm-card-header">
        <h2 className="adm-card-title">الغرف المباشرة</h2>
        <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={busy} onClick={onRefresh}>
          {busy ? "جارٍ التحديث…" : "تحديث القائمة"}
        </button>
      </div>
      <p className="adm-hint">
        مراقبة لحظية للغرف النشطة عبر الأنواع الثلاثة — بلا أي بيانات حساسة (لا رموز إعادة اتصال ولا عناوين IP ولا مفاتيح جلسة).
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
        <div className="adm-mini-tile adm-mini-tile-gold">
          <span className="adm-mini-label">الإجمالي</span>
          <span className="adm-mini-value">{activeRooms?.totals.total ?? 0}</span>
        </div>
      </div>

      {!activeRooms || activeRooms.rooms.length === 0 ? (
        <p className="adm-empty">لا توجد غرف نشطة حاليًا.</p>
      ) : (
        <div className="adm-stack">
          {activeRooms.rooms.map((room) => (
            <div key={`${room.kind}:${room.id}`} className="adm-item-box">
              <div className="adm-row-between">
                <span className="adm-audit-title">
                  {roomKindLabel(room.kind)} · {room.playerCount} لاعبين
                </span>
                <span className="adm-badge adm-badge-active">{roomPhaseLabel(room.phase)}</span>
              </div>
              <p className="adm-hint">
                أُنشئت {formatDate(room.createdAt)} · آخر نشاط {formatDate(room.lastActivityAt)}
                {room.shortCodeHint ? ` · الرمز ${room.shortCodeHint}` : ""}
              </p>
              <div className="adm-audit-details adm-ltr">{room.id}</div>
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
            </div>
          ))}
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
          <button type="button" className="adm-btn adm-btn-secondary" onClick={() => setCloseTarget(null)}>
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
  );
}

export default RoomsTab;
