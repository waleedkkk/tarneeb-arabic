import type { AdminTabGroup, AdminTabId } from "../../../components/admin/admin-format";
import { AdminIcon } from "./Icons";
import { Modal } from "./Modal";

export interface SectionsDrawerProps {
  open: boolean;
  groups: readonly AdminTabGroup[];
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
  onClose: () => void;
}

export function SectionsDrawer({
  open,
  groups,
  activeTab,
  onSelectTab,
  onClose,
}: SectionsDrawerProps) {
  return (
    <Modal open={open} title="أقسام لوحة الإدارة" subtitle="اختر القسم للانتقال السريع" onClose={onClose}>
      <div className="adm-stack">
        {groups.map((group) => (
          <div key={group.id} className="adm-stack">
            <h3 className="adm-sub-label">{group.title}</h3>
            <div className="adm-sections-grid">
              {group.items.map((item) => {
                const active = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    className={`adm-section-tile${active ? " adm-section-tile-active" : ""}`}
                    onClick={() => {
                      onSelectTab(item.id);
                      onClose();
                    }}
                  >
                    <AdminIcon name={item.icon} size={18} />
                    <span>
                      <span className="adm-section-tile-label" style={{ display: "block" }}>
                        {item.label}
                      </span>
                      <span className="adm-section-tile-desc" style={{ display: "block" }}>
                        {item.description}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
