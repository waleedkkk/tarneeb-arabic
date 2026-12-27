import { ScopeBadge, type SettingScope } from "./ScopeBadge";

export interface ToggleSwitchProps {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  danger?: boolean;
  scopeBadge?: SettingScope;
  onChange: (next: boolean) => void;
}

export function ToggleSwitch({
  label,
  description,
  checked,
  disabled = false,
  danger = false,
  scopeBadge,
  onChange,
}: ToggleSwitchProps) {
  return (
    <div className="adm-toggle-row">
      <div style={{ minWidth: 0, flex: 1 }}>
        <div className="adm-label-with-badge">
          <div className="adm-sub-label" style={{ fontSize: 13 }}>
            {label}
          </div>
          {scopeBadge ? <ScopeBadge scope={scopeBadge} /> : null}
        </div>
        {description ? (
          <p className="adm-hint" style={{ fontSize: 11.5, marginTop: 2 }}>
            {description}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        className={`adm-switch${danger ? " adm-switch-danger" : ""}`}
        onClick={() => onChange(!checked)}
      >
        <span className="adm-switch-thumb" />
      </button>
    </div>
  );
}
