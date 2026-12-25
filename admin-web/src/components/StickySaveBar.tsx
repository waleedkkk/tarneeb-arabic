export interface StickySaveBarProps {
  busy: boolean;
  onDiscard: () => void;
  onSave: () => void;
}

export function StickySaveBar({ busy, onDiscard, onSave }: StickySaveBarProps) {
  return (
    <div className="adm-savebar" role="region" aria-label="حفظ التعديلات">
      <span className="adm-savebar-text">لديك تعديلات غير محفوظة في إعدادات اللعبة</span>
      <div className="adm-savebar-actions">
        <button type="button" className="adm-btn adm-btn-secondary adm-btn-sm" disabled={busy} onClick={onDiscard}>
          تجاهل
        </button>
        <button type="button" className="adm-btn adm-btn-primary adm-btn-sm" disabled={busy} onClick={onSave}>
          {busy ? "جارٍ الحفظ…" : "حفظ التغييرات"}
        </button>
      </div>
    </div>
  );
}
