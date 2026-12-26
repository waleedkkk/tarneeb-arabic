export type ResolvedAdminTheme = "emerald" | "sapphire" | "ishraqa";

export const ADMIN_RESOLVED_THEME_STORAGE_KEY = "tarneeb.admin_ui_theme_resolved.v1";

const ADMIN_THEME_COLOR_META: Record<ResolvedAdminTheme, string> = {
  emerald: "#0E3B2E",
  sapphire: "#0B1B34",
  ishraqa: "#FAF4E8",
};

export function resolveAdminTheme(gameDefaultTheme?: string | null): ResolvedAdminTheme {
  if (gameDefaultTheme === "ishraqa") return "ishraqa";
  return gameDefaultTheme === "sapphire" ? "sapphire" : "emerald";
}

export function readStoredResolvedAdminTheme(): ResolvedAdminTheme {
  if (typeof window === "undefined") {
    return "emerald";
  }
  const serverTheme = (
    window as unknown as { __TAR_NEEB_SERVER_THEME__?: { defaultAppTheme?: unknown } }
  ).__TAR_NEEB_SERVER_THEME__?.defaultAppTheme;
  if (typeof serverTheme === "string" && serverTheme.length > 0) {
    return resolveAdminTheme(serverTheme);
  }
  if (typeof document !== "undefined") {
    const domTheme = document.documentElement.getAttribute("data-admin-theme");
    if (domTheme && domTheme.length > 0) {
      return resolveAdminTheme(domTheme);
    }
  }
  if (typeof window.localStorage === "undefined") {
    return "emerald";
  }
  try {
    return resolveAdminTheme(window.localStorage.getItem(ADMIN_RESOLVED_THEME_STORAGE_KEY));
  } catch {
    // وضع التصفح الخفي — نعود للزمردي افتراضيًا.
  }
  return "emerald";
}

export function applyAdminThemeToDocument(resolved: ResolvedAdminTheme): void {
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-admin-theme", resolved);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute("content", ADMIN_THEME_COLOR_META[resolved]);
    }
  }
  if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
    try {
      window.localStorage.setItem(ADMIN_RESOLVED_THEME_STORAGE_KEY, resolved);
    } catch {
      // تجاهل أخطاء التخزين بأمان.
    }
  }
}
