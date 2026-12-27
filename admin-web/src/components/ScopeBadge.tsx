export type SettingScope = "live" | "default";

export interface ScopeBadgeProps {
  scope: SettingScope;
}

export function ScopeBadge({ scope }: ScopeBadgeProps) {
  if (scope === "live") {
    return (
      <span
        className="adm-badge adm-badge-gold adm-scope-badge"
        title="يُفرض فور الحفظ على جميع اللاعبين العاديين"
      >
        يُفرض حيًا
      </span>
    );
  }
  return (
    <span
      className="adm-badge adm-badge-neutral adm-scope-badge"
      title="افتراضي للاعبين الجدد مع بقاء حرية التغيير للاعب"
    >
      افتراضي للجدد
    </span>
  );
}
