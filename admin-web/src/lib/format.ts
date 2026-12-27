export const AUDIT_LABELS: Record<string, string> = {
  chat_insights_status: "فرز رسائل الدردشة غير المفهومة",
  chat_insights_delete: "حذف رسائل الدردشة غير المفهومة",
  "user.role_changed": "تغيير صلاحية",
  "user.suspended": "إيقاف حساب",
  "user.reactivated": "إعادة تفعيل حساب",
  "user.password_reset": "إعادة تعيين كلمة مرور",
  "user.deleted": "حذف حساب",
  "user.leaderboard_visibility_changed": "تغيير ظهور بالمتصدرين",
  "user.progression_adjusted": "تعديل تقدم لاعب",
  "user.profile_updated": "تحديث ملف لاعب",
  "user.notes_updated": "تحديث ملاحظات إدارية",
  "user.chat_muted": "كتم الدردشة",
  "user.chat_unmuted": "فك كتم الدردشة",
  "user.sessions_revoked": "إنهاء جلسات اللاعب",
  "user.reward_granted": "منح امتياز VIP/مكافأة",
  "user.reward_revoked": "إلغاء منحة",
  "user.inbox_sent": "إرسال رسالة/هدية",
  "user.gift_claimed": "استلام هدية",
  "leaderboard.season_started": "بدء موسم متصدرين جديد",
  "room.closed": "إغلاق غرفة نشطة",
  "game.config_updated": "تحديث إعدادات اللعبة",
  "game.config_rolled_back": "استعادة نسخة إعدادات",
  "music.created": "إضافة مقطوعة موسيقية",
  "music.updated": "تحديث مقطوعة موسيقية",
  "music.deleted": "حذف مقطوعة موسيقية",
  "media.uploaded": "رفع ملف وسائط",
  "media.deleted": "حذف ملف وسائط",
};

export function errorMessage(cause: unknown): string {
  if (cause && typeof cause === "object" && "message" in cause) {
    const msg = String((cause as { message?: unknown }).message ?? "").trim();
    if (msg.length > 0 && msg.length < 220) return msg;
  }
  return "تعذر الاتصال بالخادم الإداري، حاول مجددًا.";
}

export function formatDate(value: Date | string | number | null | undefined): string {
  if (!value && value !== 0) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return date.toLocaleString("ar-EG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function formatUptime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const d = Math.floor(safe / 86400);
  const h = Math.floor((safe % 86400) / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}ي`);
  if (h > 0 || d > 0) parts.push(`${h}س`);
  parts.push(`${m}د`);
  return parts.join(" ");
}

export function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  let out = "Trn-";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function isFutureDate(value: Date | string | null | undefined): boolean {
  if (!value) return false;
  const d = value instanceof Date ? value : new Date(value);
  return !Number.isNaN(d.getTime()) && d.getTime() > Date.now();
}

export function downloadCsv(csv: string, filename: string): void {
  if (typeof document === "undefined" || typeof Blob === "undefined") return;
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
