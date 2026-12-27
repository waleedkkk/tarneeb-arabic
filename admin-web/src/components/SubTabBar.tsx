export interface SubTabItem {
  id: string;
  label: string;
  count?: number;
}

export interface SubTabBarProps {
  items: readonly SubTabItem[];
  activeId: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
}

export function SubTabBar({ items, activeId, onSelect, ariaLabel }: SubTabBarProps) {
  return (
    <div className="adm-subtabs-bar">
      <div className="adm-subtabs" role="tablist" aria-label={ariaLabel}>
        {items.map((item) => {
          const active = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={`adm-subtab${active ? " adm-subtab-active" : ""}`}
              onClick={() => onSelect(item.id)}
            >
              <span>{item.label}</span>
              {typeof item.count === "number" ? (
                <span className="adm-subtab-count">{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
