import { REWARD_IDS } from "./game-admin-config";

export type UserRole = "user" | "moderator" | "admin";

export const GRANTABLE_REWARD_IDS = [
  ...REWARD_IDS,
  "campaign-champion",
  "vip-all",
] as const;

export type GrantableRewardId = (typeof GRANTABLE_REWARD_IDS)[number];

export const GRANTABLE_REWARD_LABELS: Record<GrantableRewardId, string> = {
  "title-rising": "لقب «اللاعب الصاعد»",
  "frame-bronze": "إطار صورة برونزي",
  "back-arabesque": "ظهر ورق (نقشة عربية)",
  "title-table-owner": "لقب «صاحب الطاولة»",
  "frame-silver": "إطار صورة فضي",
  "theme-desert": "ثيم «صحراء»",
  "back-second": "ظهر ورق (سدو)",
  "frame-gold": "إطار صورة ذهبي",
  "title-master": "لقب «المعلّم»",
  "theme-second": "ثيم «الأندلس»",
  "back-third": "ظهر ورق (القصر)",
  "frame-diamond": "إطار صورة ماسي",
  "title-sheikh": "لقب «شيخ الطرنيب»",
  "campaign-champion": "لقب «بطل المجلس»",
  "vip-all": "عضوية VIP (فتح جميع المظاهر والألقاب)",
};

export const ROLE_LABELS: Record<UserRole, string> = {
  user: "لاعب",
  moderator: "مراقب",
  admin: "مشرف عام",
};

export function isStaffRole(role: string | null | undefined): role is "admin" | "moderator" {
  return role === "admin" || role === "moderator";
}

export function isSuperAdminRole(role: string | null | undefined): role is "admin" {
  return role === "admin";
}

export type AdminCapability =
  | "view_dashboard"
  | "moderate_players"
  | "close_rooms"
  | "send_notice"
  | "manage_roles"
  | "edit_user_profile"
  | "delete_users"
  | "reset_passwords"
  | "adjust_progression"
  | "manage_grants"
  | "send_gift"
  | "bulk_actions"
  | "export_csv"
  | "edit_config"
  | "rollback_config"
  | "manage_media"
  | "manage_seasons";

const MODERATOR_CAPABILITIES = new Set<AdminCapability>([
  "view_dashboard",
  "moderate_players",
  "close_rooms",
  "send_notice",
]);

export function hasAdminCapability(
  role: string | null | undefined,
  capability: AdminCapability,
): boolean {
  if (role === "admin") return true;
  if (role === "moderator") return MODERATOR_CAPABILITIES.has(capability);
  return false;
}

const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * RFC-4180 CSV cell escaping with spreadsheet formula-injection neutralization.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = value instanceof Date ? value.toISOString() : String(value);
  if (CSV_FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
