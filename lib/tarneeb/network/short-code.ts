import { RoomDescriptorSchema, type RoomDescriptor } from "./room-descriptor";

/** رمز دعوة قصير: 6 أرقام عشرية فقط — نفس منطق غرف TCP. */
export const SHORT_CODE_RE = /^\d{6}$/;

/** يتحقق من الشكل بعد إزالة المسافات المحيطة (إدخال المستخدم متسامح، السيرفر صارم). */
export function isShortCode(value: string): boolean {
  return SHORT_CODE_RE.test(value.trim());
}

function resolveUrl(apiBaseUrl: string, scope: "lan" | "rtc", code: string): string {
  const base = apiBaseUrl.replace(/\/+$/, "");
  return `${base}/api/${scope}/rooms/by-code/${code}`;
}

function extractDescriptor(payload: unknown): RoomDescriptor | null {
  if (!payload || typeof payload !== "object") return null;
  const candidate = (payload as { descriptor?: unknown }).descriptor;
  const direct = RoomDescriptorSchema.safeParse(candidate);
  return direct.success ? direct.data : null;
}

/**
 * يحل رمزًا قصيرًا إلى واصف غرفة عبر API السيرفر. يعيد null لأي فشل
 * (404، شبكة، JSON مشوه، واصف مرفوض) ولا يرمي أبدًا.
 */
/** مهلة طلبات الحل/الإصدار — لا تعليق للواجهة أبدًا. */
export const SHORT_CODE_REQUEST_TIMEOUT_MS = 10_000;

export async function resolveShortCode(
  apiBaseUrl: string,
  scope: "lan" | "rtc",
  code: string,
): Promise<RoomDescriptor | null> {
  try {
    const response = await fetch(resolveUrl(apiBaseUrl, scope, code.trim()), {
      method: "GET",
      signal: AbortSignal.timeout(SHORT_CODE_REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    return extractDescriptor(payload);
  } catch {
    return null;
  }
}

/** يحل الرمز بتجربة `lan` أولًا ثم `rtc` — مدخل واحد لكلا المسارين. */
export async function resolveShortCodeAny(
  apiBaseUrl: string,
  code: string,
): Promise<{ scope: "lan" | "rtc"; descriptor: RoomDescriptor } | null> {
  const lan = await resolveShortCode(apiBaseUrl, "lan", code);
  if (lan) return { scope: "lan", descriptor: lan };
  const rtc = await resolveShortCode(apiBaseUrl, "rtc", code);
  if (rtc) return { scope: "rtc", descriptor: rtc };
  return null;
}

/** يفضل واصف السيرفر، ويعود للمولد محليًا عند تعذر الوصول (وضع عدم الاتصال). */
export function chooseRtcDescriptor(server: RoomDescriptor | null, fallback: RoomDescriptor): RoomDescriptor {
  return server ?? fallback;
}
