/**
 * حمولة المصافحة اليدوية لغرف WebRTC دون إنترنت: `tarneeb://rtc-manual/v1#…`
 * حيث الحمولة JSON مُرمَّزة base64url ( SDP كامل non-trickle + roomId +
 * peerId + secret). السر يُسلَّم عبر QR نفسه — نفس نموذج ثقة مفتاح غرف TCP.
 *
 * ترميز base64url يدوي فوق TextEncoder حتى يعمل على Hermes والمتصفحات
 * دون الاعتماد على btoa/atob.
 */

export const MANUAL_RTC_PAYLOAD_SCHEME = "tarneeb://rtc-manual/";

/** بصمة المسار اليدوي: أي نص يبدأ ببادئة الحمولة (قبل فكها والتحقق الكامل). */
export function isManualRtcPayload(value: string): boolean {
  return value.trim().startsWith("tarneeb://rtc-manual/v1#");
}
const MANUAL_RTC_PAYLOAD_VERSION = 1;
const MANUAL_RTC_PAYLOAD_PREFIX = "tarneeb://rtc-manual/v1#";
const MIN_SECRET_LENGTH = 8;
/** سقف عملي لحجم QR قابل للمسح (SDP المضيف المحلي أصغر منه بكثير عادةً). */
const MAX_ENCODED_CHARS = 4096;

export interface ManualRtcHandshakeFields {
  kind: "offer" | "answer";
  sdp: string;
  roomId: string;
  peerId: string;
  secret: string;
}

export interface ManualRtcPayload extends ManualRtcHandshakeFields {
  version: 1;
}

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function bytesToBase64Url(bytes: Uint8Array): string {
  let output = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = index + 1 < bytes.length ? bytes[index + 1] : 0;
    const third = index + 2 < bytes.length ? bytes[index + 2] : 0;
    output += BASE64URL_ALPHABET[first >> 2];
    output += BASE64URL_ALPHABET[((first & 0x03) << 4) | (second >> 4)];
    if (index + 1 < bytes.length) output += BASE64URL_ALPHABET[((second & 0x0f) << 2) | (third >> 6)];
    if (index + 2 < bytes.length) output += BASE64URL_ALPHABET[third & 0x3f];
  }
  return output;
}

function base64UrlToBytes(text: string): Uint8Array {
  if (!text || text.length % 4 === 1) throw new Error("الحمولة تالفة أو مقطوعة.");
  const values: number[] = [];
  for (const char of text) {
    const value = BASE64URL_ALPHABET.indexOf(char);
    if (value < 0) throw new Error("الحمولة تالفة أو مقطوعة.");
    values.push(value);
  }
  const byteLength = Math.floor((values.length * 6) / 8);
  const bytes = new Uint8Array(byteLength);
  let bitBuffer = 0;
  let bitCount = 0;
  let offset = 0;
  for (const value of values) {
    bitBuffer = (bitBuffer << 6) | value;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      if (offset < byteLength) bytes[offset++] = (bitBuffer >> bitCount) & 0xff;
    }
  }
  return bytes;
}

export function encodeManualRtcPayload(fields: ManualRtcHandshakeFields): string {
  const json = JSON.stringify({ version: MANUAL_RTC_PAYLOAD_VERSION, ...fields });
  const encoded = bytesToBase64Url(new TextEncoder().encode(json));
  if (encoded.length > MAX_ENCODED_CHARS) {
    throw new Error("وصف الاتصال كبير على رمز QR — عطّل VPN وأعد المحاولة.");
  }
  return `${MANUAL_RTC_PAYLOAD_PREFIX}${encoded}`;
}

function invalidPayload(): Error {
  return new Error("رمز الدعوة غير صالح. امسح رمز QR المعروض على جهاز الطرف الآخر.");
}

export function decodeManualRtcPayload(payload: string): ManualRtcPayload {
  if (!payload.startsWith(MANUAL_RTC_PAYLOAD_PREFIX)) throw invalidPayload();
  const encoded = payload.slice(MANUAL_RTC_PAYLOAD_PREFIX.length);
  if (!encoded || encoded.length > MAX_ENCODED_CHARS) throw invalidPayload();
  let json: string;
  try {
    json = new TextDecoder().decode(base64UrlToBytes(encoded));
  } catch {
    throw invalidPayload();
  }
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    throw invalidPayload();
  }
  if (typeof value !== "object" || value === null) throw invalidPayload();
  const record = value as Record<string, unknown>;
  if (record["version"] !== MANUAL_RTC_PAYLOAD_VERSION) throw invalidPayload();
  if (record["kind"] !== "offer" && record["kind"] !== "answer") throw invalidPayload();
  const sdp = record["sdp"];
  const roomId = record["roomId"];
  const peerId = record["peerId"];
  const secret = record["secret"];
  if (typeof sdp !== "string" || !sdp) throw invalidPayload();
  if (typeof roomId !== "string" || !roomId) throw invalidPayload();
  if (typeof peerId !== "string" || !peerId) throw invalidPayload();
  if (typeof secret !== "string" || secret.length < MIN_SECRET_LENGTH) throw invalidPayload();
  return { version: 1, kind: record["kind"], sdp, roomId, peerId, secret };
}
