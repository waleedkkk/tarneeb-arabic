import { z } from "zod";

export const ROOM_CHAT_EMOJIS = [
  "👏",
  "🎯",
  "🔥",
  "😅",
  "😂",
  "😳",
  "☕",
  "🤝",
  "😌",
  "🌟",
  "💪",
  "😏",
  "😤",
  "⚡",
  "👑",
  "🏆",
  "✨",
  "💎",
  "💬",
] as const;

export type RoomChatEmoji = (typeof ROOM_CHAT_EMOJIS)[number];

/** الحد الأقصى لرسالة الأصدقاء القصيرة في الغرف الجماعية (LAN/WebRTC). */
export const FRIEND_CHAT_MAX_LENGTH = 60;
/** الحد الأقصى للرسائل في غرف الردهة الحية عبر الخادم. */
export const ONLINE_ROOM_CHAT_MAX_LENGTH = 160;

/**
 * تعقيم نص رسالة الأصدقاء القصيرة:
 * يزيل محارف التحكم وتبديل الاتجاه الخبيثة، ويدمج المسافات المتتالية،
 * ويقتصر على 1..maxLength حرفًا. يعيد null إن لم يبقَ نص صالح.
 */
export function sanitizeFriendChatText(raw: string, maxLength = FRIEND_CHAT_MAX_LENGTH): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  const chars = [...cleaned];
  return chars.length > maxLength
    ? chars.slice(0, maxLength).join("").trim() || null
    : cleaned;
}

/** إعدادات إشراف الدردشة كما تأتي من لوحة الإدارة (الدفعة 3). */
export interface ChatModerationSettings {
  blockedWords: readonly string[];
  friendChatMinIntervalMs: number;
  friendChatMaxPerWindow: number;
}

/** الافتراضيات الآمنة — تطابق محدد السرعة الحالي (1500ms / 5 رسائل). */
export const DEFAULT_CHAT_MODERATION: ChatModerationSettings = {
  blockedWords: [],
  friendChatMinIntervalMs: 1500,
  friendChatMaxPerWindow: 5,
};

/** الرسالة المهذبة الموحدة عند رفض رسالة تحوي عبارة غير مسموحة. */
export const CHAT_BLOCKED_MESSAGE = "الرسالة تحتوي على عبارة غير مسموحة.";

/**
 * يثبّت قيم إشراف قادمة من مصدر غير موثوق (إعداد بعيد/ذاكرة) ضمن نطاقات
 * المخطط — لا يرمي استثناءات أبدًا.
 */
export function resolveChatModeration(value: unknown): ChatModerationSettings {
  const fallback = DEFAULT_CHAT_MODERATION;
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ...fallback };
  const raw = value as Record<string, unknown>;
  const clampInt = (input: unknown, min: number, max: number, fallbackValue: number): number => {
    if (typeof input !== "number" || !Number.isInteger(input)) return fallbackValue;
    return Math.min(max, Math.max(min, input));
  };
  const blockedWords = Array.isArray(raw.blockedWords)
    ? raw.blockedWords
        .filter((word): word is string => typeof word === "string")
        .map((word) => word.trim())
        .filter((word) => word.length > 0 && word.length <= 40)
        .slice(0, 200)
    : [];
  return {
    blockedWords,
    friendChatMinIntervalMs: clampInt(raw.friendChatMinIntervalMs, 500, 15_000, fallback.friendChatMinIntervalMs),
    friendChatMaxPerWindow: clampInt(raw.friendChatMaxPerWindow, 1, 20, fallback.friendChatMaxPerWindow),
  };
}

/**
 * تطبيع عربي لغرض فلترة الكلمات المحظورة فقط (لا يُعرض للمستخدم):
 * يزيل التشكيل والتطويل، ويوحّد أ/إ/آ ← ا، ة ← ه، ى ← ي، مع خفض الحالة
 * اللاتينية. بهذا تُلتقط «كَلْـب» و«إسلام» و«حياة» كما تُكتب عادةً.
 */
export function normalizeArabicForFilter(text: string): string {
  if (typeof text !== "string") return "";
  return text
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .toLowerCase();
}

export interface FilteredChatText {
  allowed: boolean;
  /** النص بعد التعقيم (≤60 حرفًا) — يُستخدم عند السماح. */
  sanitized: string;
  /** الكلمة المحظورة المطابقة كما كتبها المشرف (لأغراض التشخيص فقط). */
  matchedWord?: string;
}

/**
 * يفحص رسالة أصدقاء ضد قائمة الكلمات المحظورة بعد التطبيع العربي.
 * المطابقة على مستوى الكلمة الكاملة (لا إنذارات خاطئة على كلمات تحوي
 * المحظورة جزءًا منها)؛ والعبارات متعددة الكلمات تُطابَق كسلسلة كاملة.
 * يعيد allowed=false مع matchedWord عند الرفض — والمرسِل يبقى في الغرفة.
 */
export function filterBlockedChatWords(
  text: string,
  blockedWords: readonly string[],
  maxLength = FRIEND_CHAT_MAX_LENGTH,
): FilteredChatText {
  const sanitized = sanitizeFriendChatText(text, maxLength) ?? "";
  if (!sanitized) return { allowed: false, sanitized: "" };
  if (!blockedWords || blockedWords.length === 0) return { allowed: true, sanitized };
  const normalized = normalizeArabicForFilter(sanitized);
  const tokens = normalized.split(/[^a-zA-Z0-9\u0600-\u06FF]+/).filter(Boolean);
  for (const rawWord of blockedWords) {
    if (typeof rawWord !== "string") continue;
    const word = normalizeArabicForFilter(rawWord.trim());
    if (!word) continue;
    if (word.includes(" ")) {
      if (normalized.includes(word)) return { allowed: false, sanitized, matchedWord: rawWord.trim() };
    } else if (tokens.includes(word)) {
      return { allowed: false, sanitized, matchedWord: rawWord.trim() };
    }
  }
  return { allowed: true, sanitized };
}

export interface ChatRateLimitResult {
  ok: boolean;
  retryAfterMs: number;
}

/**
 * محدّد سرعة خفيف للدردشة الجماعية (على العميل وعلى مضيف الغرفة):
 * يمنع الإرسال المتتابع بأقل من minIntervalMs أو تجاوز maxPerWindow في windowMs.
 */
export class FriendChatRateLimiter {
  private readonly history = new Map<string, number[]>();
  private readonly minIntervalMs: number;
  private readonly maxPerWindow: number;
  private readonly windowMs: number;

  constructor(options?: { minIntervalMs?: number; maxPerWindow?: number; windowMs?: number }) {
    this.minIntervalMs = options?.minIntervalMs ?? 1500;
    this.maxPerWindow = options?.maxPerWindow ?? 5;
    this.windowMs = options?.windowMs ?? 10_000;
  }

  allow(senderKey: string | number, now = Date.now()): ChatRateLimitResult {
    const key = String(senderKey);
    const cutoff = now - this.windowMs;
    const recent = (this.history.get(key) ?? []).filter((ts) => ts > cutoff);
    const last = recent.at(-1);
    if (last !== undefined && now - last < this.minIntervalMs) {
      return { ok: false, retryAfterMs: this.minIntervalMs - (now - last) };
    }
    if (recent.length >= this.maxPerWindow) {
      const oldest = recent[0];
      return { ok: false, retryAfterMs: Math.max(250, oldest + this.windowMs - now) };
    }
    recent.push(now);
    this.history.set(key, recent);
    return { ok: true, retryAfterMs: 0 };
  }

  clear(senderKey?: string | number): void {
    if (senderKey === undefined) {
      this.history.clear();
      return;
    }
    this.history.delete(String(senderKey));
  }
}

export const RoomChatPayloadSchema = z.object({
  type: z.literal("chat"),
  text: z.string().trim().min(1).max(80),
  emoji: z.enum(ROOM_CHAT_EMOJIS),
  speakerSeat: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]).optional(),
}).strict();

export type RoomChatPayload = z.infer<typeof RoomChatPayloadSchema>;

export function parseRoomChatPayload(value: unknown): RoomChatPayload | null {
  const parsed = RoomChatPayloadSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
