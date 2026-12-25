import { useEffect, useRef } from "react";

import type { AdminTabGroup, AdminTabId, AdminTabMeta } from "../../../components/admin/admin-format";
import { AdminIcon } from "./Icons";

export interface MobileTabStripProps {
  tabs: readonly AdminTabMeta[];
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
}

export function MobileTabStrip({ tabs, activeTab, onSelectTab }: MobileTabStripProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [activeTab]);

  return (
    <nav className="adm-tabstrip" aria-label="أقسام لوحة الإدارة">
      {tabs.map((tab) => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            ref={active ? activeRef : undefined}
            type="button"
            aria-current={active ? "page" : undefined}
            className={`adm-tab-pill${active ? " adm-tab-pill-active" : ""}`}
            onClick={() => onSelectTab(tab.id)}
          >
            <AdminIcon name={tab.icon} size={14} />
            <span>{tab.shortLabel}</span>
          </button>
        );
      })}
    </nav>
  );
}

export interface DesktopSidebarProps {
  groups: readonly AdminTabGroup[];
  activeTab: AdminTabId;
  onSelectTab: (tab: AdminTabId) => void;
}

export function DesktopSidebar({ groups, activeTab, onSelectTab }: DesktopSidebarProps) {
  return (
    <aside className="adm-sidebar" aria-label="التنقل الجانبي">
      {groups.map((group) => (
        <div key={group.id} className="adm-sidebar-group">
          <div className="adm-sidebar-group-title">{group.title}</div>
          {group.items.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? "page" : undefined}
                className={`adm-sidebar-item${active ? " adm-sidebar-item-active" : ""}`}
                onClick={() => onSelectTab(tab.id)}
              >
                <AdminIcon name={tab.icon} size={17} />
                <span className="adm-sidebar-item-text">
                  <span className="adm-sidebar-item-label">{tab.label}</span>
                  <span className="adm-sidebar-item-desc" title={tab.description}>
                    {tab.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </aside>
  );
}
