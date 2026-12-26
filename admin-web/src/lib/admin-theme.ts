export type AdminThemePreference = "auto" | "emerald" | "sapphire";
export type ResolvedAdminTheme = "emerald" | "sapphire";

export const ADMIN_THEME_STORAGE_KEY = "tarneeb.admin_ui_theme.v1";
export const ADMIN_RESOLVED_THEME_STORAGE_KEY = "tarneeb.admin_ui_theme_resolved.v1";

const ADMIN_THEME_COLOR_META: Record<ResolvedAdminTheme, string> = {
  emerald: "#0E3B2E",
  sapphire: "#0B1B34",
};

export function resolveAdminTheme(
  preference: AdminThemePreference,
  gameDefaultTheme?: string | null,
): ResolvedAdminTheme {
  if (preference === "emerald" || preference === "sapphire") {
    return preference;
  }
  return gameDefaultTheme === "sapphire" ? "sapphire" : "emerald";
}

export function cycleAdminThemePreference(current: AdminThemePreference): AdminThemePreference {
  if (current === "auto") return "sapphire";
  if (current === "sapphire") return "emerald";
  return "auto";
}

export function getAdminThemePreferenceLabel(
  preference: AdminThemePreference,
  resolved: ResolvedAdminTheme,
): string {
  const resolvedLabel = resolved === "sapphire" ? "كحلي ملكي" : "زمردي";
  if (preference === "auto") return `مظهر لوحة الإدارة فقط: تلقائي (${resolvedLabel})`;
  return `مظهر لوحة الإدارة فقط: ${resolvedLabel}`;
}

export function readStoredAdminThemePreference(): AdminThemePreference {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return "auto";
  }
  try {
    const raw = window.localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
    if (raw === "emerald" || raw === "sapphire" || raw === "auto") {
      return raw;
    }
  } catch {
    // وضع التصفح الخفي — نعود للوضع التلقائي.
  }
  return "auto";
}

export function persistAdminThemePreference(preference: AdminThemePreference): void {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(ADMIN_THEME_STORAGE_KEY, preference);
  } catch {
    // تجاهل أخطاء التخزين بأمان.
  }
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
