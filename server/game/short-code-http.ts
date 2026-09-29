import type { RoomDescriptor } from "../../lib/tarneeb/network/room-descriptor";
import { ShortCodeDirectory } from "./short-code-directory";

export interface ResolveResult {
  status: 200 | 404 | 429;
  body: { descriptor: RoomDescriptor } | { error: string };
  retryAfter?: number;
}

/** يصدر رمز دعوة للواصف، أو null عند امتلاء الدليل (يترجمها المسار 503). */
export function issueJoinCode(dir: ShortCodeDirectory, descriptor: RoomDescriptor): string | null {
  return dir.issue(descriptor);
}

/**
 * منطق حل الرمز (قابل للاختبار بلا express): يتحقق من الحد أولًا ثم
 * يحل ثم يتحقق من حياة الغرفة — كل فشل يعيد نفس الشكل الموحد دون
 * تمييز سيئ/مجهول/منتهي/ميت.
 */
export function handleResolveByCode(
  dir: ShortCodeDirectory,
  allowed: (ip: string) => boolean,
  code: string,
  ip: string,
  isAlive?: (roomId: string) => boolean,
): ResolveResult {
  if (!allowed(ip)) {
    return { status: 429, body: { error: "Too many requests" }, retryAfter: 60 };
  }
  const descriptor = dir.resolve(code);
  if (!descriptor) return { status: 404, body: { error: "Room not found" } };
  if (isAlive && !isAlive(descriptor.roomId)) return { status: 404, body: { error: "Room not found" } };
  return { status: 200, body: { descriptor } };
}
