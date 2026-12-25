import { useEffect, type ReactNode } from "react";

import { AdminIcon } from "./Icons";

export interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Modal({ open, title, subtitle, wide, onClose, children }: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="adm-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`adm-modal-dialog${wide ? " adm-modal-dialog-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="adm-modal-header">
          <div className="adm-modal-title-wrap">
            <h2 className="adm-modal-title">{title}</h2>
            {subtitle ? <p className="adm-modal-subtitle">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            className="adm-icon-btn"
            aria-label="إغلاق"
            onClick={onClose}
          >
            <AdminIcon name="close" size={16} />
          </button>
        </div>
        <div className="adm-modal-body">{children}</div>
      </div>
    </div>
  );
}
