import { useEffect, useMemo, useRef, useState } from "react";

import {
  filterQuickSearchItems,
  type AdminQuickSearchItem,
} from "../lib/quick-search";
import { AdminIcon } from "./Icons";
import { Modal } from "./Modal";
import { ScopeBadge } from "./ScopeBadge";

export interface QuickSearchModalProps {
  open: boolean;
  isSuperAdmin: boolean;
  onSelect: (item: AdminQuickSearchItem) => void;
  onClose: () => void;
}

export function QuickSearchModal({
  open,
  isSuperAdmin,
  onSelect,
  onClose,
}: QuickSearchModalProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const results = useMemo(
    () => filterQuickSearchItems(query, isSuperAdmin),
    [query, isSuperAdmin],
  );

  const handleSelect = (item: AdminQuickSearchItem) => {
    onSelect(item);
    onClose();
  };

  return (
    <Modal
      open={open}
      title="بحث سريع في الإعدادات"
      subtitle="اكتب اسم الإعداد (مثال: طاولة، ظهر الورق، إشراقة، المروحة، الموسيقى) · Ctrl+K"
      onClose={onClose}
    >
      <div className="adm-stack">
        <div className="adm-quick-search-input-wrap">
          <AdminIcon name="search" size={16} />
          <input
            ref={inputRef}
            type="search"
            className="adm-input adm-quick-search-input"
            placeholder="ابحث عن أي إعداد أو قسم…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results.length > 0) {
                e.preventDefault();
                handleSelect(results[0]);
              }
            }}
          />
        </div>

        {results.length === 0 ? (
          <p className="adm-empty">لا توجد نتائج مطابقة لـ «{query.trim()}».</p>
        ) : (
          <div className="adm-quick-search-list" role="list" aria-label="نتائج البحث السريع">
            {results.slice(0, 14).map((item) => (
              <button
                key={item.id}
                type="button"
                role="listitem"
                className="adm-quick-search-item"
                onClick={() => handleSelect(item)}
              >
                <div className="adm-quick-search-text">
                  <div className="adm-label-with-badge">
                    <span className="adm-quick-search-title">{item.title}</span>
                    {item.scope ? <ScopeBadge scope={item.scope} /> : null}
                  </div>
                  <span className="adm-quick-search-meta">{item.subtitle}</span>
                </div>
                <span className="adm-hint">انتقال ←</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
