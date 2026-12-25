import { ADMIN_TABS, type AdminTabId } from "../../../components/admin/admin-format";

export const VALID_ADMIN_TABS: readonly AdminTabId[] = ADMIN_TABS.map((tab) => tab.id);

export function parseTabFromPathname(pathname: string): AdminTabId {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/admin" || clean === "/") return "users";
  const prefix = "/admin/";
  if (!clean.startsWith(prefix)) return "users";
  const segment = clean.slice(prefix.length).split("/")[0]?.trim() as AdminTabId | undefined;
  if (segment && VALID_ADMIN_TABS.includes(segment)) {
    return segment;
  }
  return "users";
}

export function tabToPathname(tab: AdminTabId): string {
  return tab === "users" ? "/admin" : `/admin/${tab}`;
}

export function syncBrowserPath(tab: AdminTabId, replace = false): void {
  if (typeof window === "undefined") return;
  const target = tabToPathname(tab);
  if (window.location.pathname === target) return;
  if (replace) {
    window.history.replaceState({ tab }, "", target);
  } else {
    window.history.pushState({ tab }, "", target);
  }
}
