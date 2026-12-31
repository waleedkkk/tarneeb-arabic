import { teamOf } from "./engine";
import type { MatchState, Seat, Team } from "./types";

const SEATS: Seat[] = [0, 1, 2, 3];

/** المهلة الظاهرة للمستخدم قبل إيقاف محاولة الانضمام للغرفة. */
export const LOCAL_ROOM_JOIN_TIMEOUT_MS = 12_000;

export function roomConnectionCountdownCopy(millisecondsRemaining: number) {
  const seconds = Math.max(0, Math.ceil(millisecondsRemaining / 1000));
  return seconds === 0 ? "انتهت مهلة الاتصال" : `تنتهي المحاولة خلال ${seconds} ث`;
}

/**
 * قرار سؤال حفظ الاسم: يُسأل اللاعب فقط عندما كتب اسمًا في الردهة ولا
 * يوجد اسم محفوظ في الحساب — وإلا فلا سؤال ولا حفظ.
 */
export function shouldPromptProfileSave(
  profileName: string | null | undefined,
  typedName: string,
): boolean {
  return typedName.trim().length > 0 && !(profileName?.trim());
}

export interface RoomConnectionDetails {
  host: string;
  port: number;
  roomId: string;
  key: string;
}

/**
 * تحقق صارم من بيانات الغرفة: الهوية (roomId) والسر (key) معًا — لا يكفي
 * أحدهما وحده أبدًا، ولا يُقبل مفتاح فارغ. تُستخدم في المضيف فقط.
 */
export function checkRoomCredentials(
  message: { roomId?: unknown; key?: unknown },
  details: RoomConnectionDetails,
): boolean {
  return (
    message.roomId === details.roomId &&
    typeof message.key === "string" &&
    message.key.length > 0 &&
    message.key === details.key
  );
}

export function rotateSeat(seat: Seat, viewerSeat: Seat): Seat {
  return ((seat - viewerSeat + 4) % 4) as Seat;
}

function rotateRecord<T>(record: Record<Seat, T>, viewerSeat: Seat): Record<Seat, T> {
  return SEATS.reduce<Record<Seat, T>>((next, sourceSeat) => {
    next[rotateSeat(sourceSeat, viewerSeat)] = record[sourceSeat];
    return next;
  }, {} as Record<Seat, T>);
}

/** يرسل المضيف لكل لاعب يده فقط ويجعل فريقه يظهر دائمًا في جهة اللاعب. */
export function stateForViewer(source: MatchState, viewerSeat: Seat): MatchState {
  const viewerTeam = teamOf(viewerSeat);
  const remapSeat = (seat: Seat) => rotateSeat(seat, viewerSeat);
  const remapTeam = (team: Team): Team => (team === viewerTeam ? 0 : 1);
  const players = SEATS.map((localSeat) => {
    const sourceSeat = ((viewerSeat + localSeat) % 4) as Seat;
    const player = source.players[sourceSeat];
    return { ...player, id: localSeat, seat: localSeat, team: teamOf(localSeat), hand: localSeat === 0 ? player.hand : [] };
  });

  return {
    ...source,
    players,
    bidding: {
      ...source.bidding,
      currentPlayer: remapSeat(source.bidding.currentPlayer),
      highestBidder: source.bidding.highestBidder === null ? null : remapSeat(source.bidding.highestBidder),
      activeSeats: rotateRecord(source.bidding.activeSeats, viewerSeat),
      bids: source.bidding.bids.map((bid) => ({ ...bid, playerId: remapSeat(bid.playerId) })),
    },
    trick: { ...source.trick, leaderId: remapSeat(source.trick.leaderId), plays: source.trick.plays.map((play) => ({ ...play, playerId: remapSeat(play.playerId) })) },
    lastTrick: source.lastTrick ? { ...source.lastTrick, leaderId: remapSeat(source.lastTrick.leaderId), winnerId: remapSeat(source.lastTrick.winnerId), plays: source.lastTrick.plays.map((play) => ({ ...play, playerId: remapSeat(play.playerId) })) } : null,
    tricksWon: { 0: source.tricksWon[viewerTeam], 1: source.tricksWon[viewerTeam === 0 ? 1 : 0] },
    scores: { 0: source.scores[viewerTeam], 1: source.scores[viewerTeam === 0 ? 1 : 0] },
    roundSummary: source.roundSummary ? { ...source.roundSummary, bidderTeam: remapTeam(source.roundSummary.bidderTeam), roundTricks: { 0: source.roundSummary.roundTricks[viewerTeam], 1: source.roundSummary.roundTricks[viewerTeam === 0 ? 1 : 0] }, scoreChange: { 0: source.roundSummary.scoreChange[viewerTeam], 1: source.roundSummary.scoreChange[viewerTeam === 0 ? 1 : 0] } } : null,
    matchLog: {
      bids: source.matchLog.bids.map((bid) => ({ ...bid, playerId: remapSeat(bid.playerId) })),
      tricks: source.matchLog.tricks.map((trick) => ({
        ...trick,
        winnerId: remapSeat(trick.winnerId),
        plays: trick.plays.map((play) => ({ ...play, playerId: remapSeat(play.playerId) })),
      })),
    },
  };
}

/**
 * يبني عرضًا عادلًا للذكاء الاصطناعي بحيث لا يرى إلا يده والأوراق الظاهرة.
 * يُدار العرض بمقدار +2 ليقع اللاعب دائمًا في المقعد 2 (بنفس الفريق 0)
 * وبذلك ينطبق توقيع `chooseAiCard(state, 1 | 2 | 3, ...)` مع ضمان 0% تسريب.
 */
export function buildFairAiView(source: MatchState, actorSeat: Seat): { view: MatchState; aiSeat: 2 } {
  const viewer = stateForViewer(source, actorSeat);
  const shift = (seat: Seat): Seat => ((seat + 2) % 4) as Seat;

  const players = SEATS.map((targetSeat) => {
    const fromSeat = ((targetSeat + 2) % 4) as Seat;
    const p = viewer.players[fromSeat];
    return {
      ...p,
      id: targetSeat,
      seat: targetSeat,
      team: (targetSeat % 2) as 0 | 1,
      hand: targetSeat === 2 ? p.hand : [],
    };
  });

  const activeSeats: Record<Seat, boolean> = {
    0: viewer.bidding.activeSeats[2],
    1: viewer.bidding.activeSeats[3],
    2: viewer.bidding.activeSeats[0],
    3: viewer.bidding.activeSeats[1],
  };

  const view: MatchState = {
    ...viewer,
    players,
    bidding: {
      ...viewer.bidding,
      currentPlayer: shift(viewer.bidding.currentPlayer),
      highestBidder: viewer.bidding.highestBidder === null ? null : shift(viewer.bidding.highestBidder),
      activeSeats,
      bids: viewer.bidding.bids.map((b) => ({ ...b, playerId: shift(b.playerId) })),
    },
    trick: {
      ...viewer.trick,
      leaderId: shift(viewer.trick.leaderId),
      plays: viewer.trick.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
    },
    lastTrick: viewer.lastTrick
      ? {
          ...viewer.lastTrick,
          leaderId: shift(viewer.lastTrick.leaderId),
          winnerId: shift(viewer.lastTrick.winnerId),
          plays: viewer.lastTrick.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
        }
      : null,
    matchLog: {
      bids: viewer.matchLog.bids.map((b) => ({ ...b, playerId: shift(b.playerId) })),
      tricks: viewer.matchLog.tricks.map((t) => ({
        ...t,
        winnerId: shift(t.winnerId),
        plays: t.plays.map((play) => ({ ...play, playerId: shift(play.playerId) })),
      })),
    },
  };

  return { view, aiSeat: 2 };
}

export function roomDetailsToQrData(details: RoomConnectionDetails) {
  return `tarneeb://local?host=${encodeURIComponent(details.host)}&port=${details.port}&room=${encodeURIComponent(details.roomId)}&key=${encodeURIComponent(details.key)}`;
}

export type RoomQrValidation = { details: RoomConnectionDetails; message: null } | { details: null; message: string };

export function validateRoomQrData(value: string): RoomQrValidation {
  const normalized = value.trim();
  if (!normalized) return { details: null, message: "ضع رمز الغرفة أو امسحه من جهاز المضيف أولًا." };
  if (!normalized.startsWith("tarneeb://local?")) return { details: null, message: "هذا ليس رمز غرفة طرنيب. امسح رمز QR المعروض على جهاز المضيف." };
  const parameters = new URLSearchParams(normalized.slice("tarneeb://local?".length));
  const fieldError = validateRoomDetailsFields(
    parameters.get("host")?.trim() ?? "",
    Number(parameters.get("port")),
    parameters.get("room")?.trim() ?? "",
    parameters.get("key")?.trim() ?? "",
  );
  if (fieldError) return { details: null, message: fieldError };
  return {
    details: {
      host: parameters.get("host")?.trim() ?? "",
      port: Number(parameters.get("port")),
      roomId: parameters.get("room")?.trim() ?? "",
      key: parameters.get("key")?.trim() ?? "",
    },
    message: null,
  };
}

/**
 * تحقق مشترك من حقول الاتصال الأربعة (QR والإدخال اليدوي بنفس القواعد حرفيًا).
 * يعيد رسالة الخطأ العربية أو null عند السلامة.
 */
function validateRoomDetailsFields(host: string, port: number, roomId: string, key: string): string | null {
  const validIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) && host.split(".").every((part) => Number(part) <= 255);
  if (!validIpv4) return "رمز الغرفة لا يحتوي على عنوان شبكة محلية صالح.";
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return "رمز الغرفة يحتوي على منفذ اتصال غير صالح.";
  if (!roomId || !key) return "رمز الغرفة ناقص. اطلب من المضيف عرض رمز جديد.";
  return null;
}

/**
 * الإدخال اليدوي لبيانات الغرفة (IP + منفذ + رمز + مفتاح) — يعمل دون إنترنت
 * تمامًا: تحقق محلي خالص ثم نفس كائن الاتصال الذي ينتجه QR.
 */
export function parseManualRoomDetails(input: { host: string; port: string; roomId: string; key: string }): RoomQrValidation {
  const host = input.host.trim();
  const port = Number(input.port.trim());
  const roomId = input.roomId.trim();
  const key = input.key.trim();
  const fieldError = validateRoomDetailsFields(host, port, roomId, key);
  if (fieldError) return { details: null, message: fieldError };
  return { details: { host, port, roomId, key }, message: null };
}

export function parseRoomQrData(value: string): RoomConnectionDetails | null {
  return validateRoomQrData(value).details;
}

/**
 * تحويل الأرقام العربية/الفارسية إلى لاتينية وإزالة المسافات والشرطات.
 */
export function normalizeRoomCodeInput(input: string): string {
  if (!input) return "";
  const trimmed = input.trim();
  if (trimmed.startsWith("tarneeb://")) return trimmed;
  return trimmed
    .replace(/[٠-٩]/g, (d) => "0123456789"["٠١٢٣٤٥٦٧٨٩".indexOf(d)])
    .replace(/[۰-۹]/g, (d) => "0123456789"["۰۱۲۳۴۵۶۷۸۹".indexOf(d)])
    .replace(/[\s\-_]/g, "");
}

/**
 * توليد كود غرفة مكون من ٦ أرقام فقط:
 * أول ٣ أرقام تمثل الجزء الأخير من عنوان IP الخاص بالمضيف (padded to 3 digits)،
 * وآخر ٣ أرقام تمثل PIN عشوائي لتأكيد فرادة الكود.
 */
export function generateNumericRoomCode(hostIp: string): string {
  const parts = hostIp.trim().split(".");
  if (parts.length === 4) {
    const lastOctet = parseInt(parts[3], 10);
    if (!isNaN(lastOctet) && lastOctet >= 0 && lastOctet <= 255) {
      const octetPart = String(lastOctet).padStart(3, "0");
      const pinPart = String(Math.floor(100 + Math.random() * 900));
      return `${octetPart}${pinPart}`;
    }
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export interface DiscoveredRoomCandidate {
  name: string;
  roomId: string;
  /** سر الانضمام من إعلان mDNS (يغيب عند مضيف قديم). */
  key?: string;
  host: string;
  port: number;
}

/**
 * يحلل مدخلات رمز الغرفة (سواء كان كود ٦ أرقام، أو رابط QR، أو عنوان IP، أو مطابقة مع غرفة مكتشفة).
 */
export function resolveRoomInput(
  rawInput: string,
  options?: {
    discoveredRooms?: DiscoveredRoomCandidate[];
    clientIp?: string | null;
  },
): RoomQrValidation {
  const normalized = normalizeRoomCodeInput(rawInput);
  if (!normalized) {
    return { details: null, message: "أدخل رمز الغرفة المكون من ٦ أرقام أو امسح رمز QR." };
  }

  // 1. رابط QR كامل
  if (normalized.startsWith("tarneeb://local?")) {
    return validateRoomQrData(normalized);
  }

  // 2. مطابقة مع الغرف المكتشفة تلقائياً عبر الشبكة
  const discoveredRooms = options?.discoveredRooms ?? [];
  const matchedDiscovered = discoveredRooms.find((r) => r.roomId === normalized);
  if (matchedDiscovered) {
    return {
      details: {
        host: matchedDiscovered.host,
        port: matchedDiscovered.port,
        roomId: matchedDiscovered.roomId,
        // السر من إعلان المضيف نفسه؛ غيابه (مضيف قديم) يعني رفض المضيف
        // الجديد لاحقًا — لا يوجد بديل آمن.
        key: matchedDiscovered.key ?? "",
      },
      message: null,
    };
  }

  // 3. كود مكون من ٦ أرقام
  if (/^\d{6}$/.test(normalized)) {
    const octetPart = parseInt(normalized.slice(0, 3), 10);
    if (octetPart >= 0 && octetPart <= 255) {
      let hostIp: string | null = null;
      if (options?.clientIp) {
        const clientParts = options.clientIp.trim().split(".");
        if (clientParts.length === 4) {
          const subnet = clientParts.slice(0, 3).join(".");
          hostIp = `${subnet}.${octetPart}`;
        }
      }
      if (!hostIp) {
        // إذا كان المضيف هو نقطة اتصال هاتف (Hotspot)
        if (octetPart === 1) {
          hostIp = "192.168.43.1";
        } else {
          hostIp = `192.168.1.${octetPart}`;
        }
      }

      return {
        details: {
          host: hostIp,
          port: 42872,
          roomId: normalized,
          key: normalized,
        },
        message: null,
      };
    }
  }

  // 4. إدخال عنوان IP مباشر (اختياري مع منفذ)
  const ipMatch = normalized.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d+))?$/);
  if (ipMatch) {
    const host = ipMatch[1];
    const port = ipMatch[2] ? Number(ipMatch[2]) : 42872;
    const validIpv4 = host.split(".").every((part) => Number(part) <= 255);
    if (validIpv4) {
      return {
        details: {
          host,
          port,
          roomId: "direct",
          key: "direct",
        },
        message: null,
      };
    }
  }

  return {
    details: null,
    message: "رمز الغرفة يجب أن يتكون من ٦ أرقام (مثال: 045821) كما يظهر على شاشة المضيف.",
  };
}

