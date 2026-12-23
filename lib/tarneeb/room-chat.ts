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

/**
 * تعقيم نص رسالة الأصدقاء القصيرة:
 * يزيل محارف التحكم وتبديل الاتجاه الخبيثة، ويدمج المسافات المتتالية،
 * ويقتصر على 1..60 حرفًا. يعيد null إن لم يبقَ نص صالح.
 */
export function sanitizeFriendChatText(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  const chars = [...cleaned];
  return chars.length > FRIEND_CHAT_MAX_LENGTH
    ? chars.slice(0, FRIEND_CHAT_MAX_LENGTH).join("").trim() || null
    : cleaned;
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
