import type { RoomDescriptor } from "../../lib/tarneeb/network/room-descriptor";
import { generateShortCode } from "./short-code";

const SHORT_CODE_PATTERN = /^\d{6}$/;
const DEFAULT_TTL_MS = 30 * 60_000;
const DEFAULT_MAX_ENTRIES = 1000;

export interface ShortCodeDirectoryOptions {
  ttlMs?: number;
  maxEntries?: number;
  now?: () => number;
}

interface ShortCodeRecord {
  descriptor: RoomDescriptor;
  roomId: string;
  expiresAt: number;
}

/**
 * دليل الرموز القصيرة: يربط رمزًا رقميًا من 6 خانات بواصف غرفة كامل.
 * الرمز اعتمادي (من يعرفه ينضم خلال حياته) — يُعوَّض بـ TTL قصير وحد
 * معدل على نقاط الحل وحذف فوري بإغلاق الغرفة.
 */
export class ShortCodeDirectory {
  private readonly records = new Map<string, ShortCodeRecord>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;

  constructor(options: ShortCodeDirectoryOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    this.cleanup();
    return this.records.size;
  }

  /** يصدر رمزًا فريدًا للواصف، أو null عند امتلاء الدليل. */
  issue(descriptor: RoomDescriptor, ttlMsOverride?: number): string | null {
    this.cleanup();
    if (this.records.size >= this.maxEntries) return null;
    let code = generateShortCode(6);
    let guard = 0;
    while (this.records.has(code)) {
      guard += 1;
      if (guard > 100) return null;
      code = generateShortCode(6);
    }
    const ttl = typeof ttlMsOverride === "number" && Number.isFinite(ttlMsOverride) && ttlMsOverride > 0
      ? ttlMsOverride
      : this.ttlMs;
    this.records.set(code, {
      descriptor,
      roomId: descriptor.roomId,
      expiresAt: this.now() + ttl,
    });
    return code;
  }

  /** يحل الرمز إلى الواصف، أو null لأي مدخل غير صالح/منتهي — شكل موحد دائمًا. */
  resolve(code: string): RoomDescriptor | null {
    if (!SHORT_CODE_PATTERN.test(code)) return null;
    const record = this.records.get(code);
    if (!record) return null;
    if (record.expiresAt <= this.now()) {
      this.records.delete(code);
      return null;
    }
    return record.descriptor;
  }

  /**
   * يجد رمز الدعوة الصادر لغرفة (للعرض الإداري فقط — تلميح اكتشاف عام،
   * وليس سرًا). يعيد null إن لم يكن للغرفة رمز صادر أو انتهى.
   */
  codeForRoomId(roomId: string): string | null {
    this.cleanup();
    for (const [code, record] of this.records) {
      if (record.roomId === roomId) return code;
    }
    return null;
  }

  /** يحذف كل رموز غرفة (عند إغلاقها أو مغادرة مضيفها). */
  revokeByRoomId(roomId: string): void {
    for (const [code, record] of this.records) {
      if (record.roomId === roomId) this.records.delete(code);
    }
  }

  private cleanup(): void {
    const now = this.now();
    for (const [code, record] of this.records) {
      if (record.expiresAt <= now) this.records.delete(code);
    }
  }
}
