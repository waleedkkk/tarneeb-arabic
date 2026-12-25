import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./styles/admin.css";

const rootEl = document.getElementById("admin-root");
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <main className="adm-shell-placeholder">
        <h1 className="adm-shell-title">لوحة الإدارة المستقلة</h1>
        <p className="adm-shell-sub">جارٍ تجهيز الواجهة الإدارية الخفيفة…</p>
      </main>
    </StrictMode>,
  );
}
