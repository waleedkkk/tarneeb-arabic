/**
 * ملخص غرفة نشطة واحدة كما يراها المشرف (الدفعة 3 — LiveOps).
 *
 * قاعدة أمان صارمة: هذا هو **كل** ما يجوز أن يغادر السيرفر عن غرفة —
 * لا `reconnectToken` ولا عنوان IP ولا سر انضمام ولا هاش سر ولا مفاتيح
 * جلسة. `shortCodeHint` اختياري وهو رمز الاكتشاف العام فقط (joinCode)،
 * وليس سر الانضمام.
 */
export type ActiveRoomKind = "ws" | "lan" | "rtc";

export interface ActiveRoomSummary {
  /** معرّف الغرفة الداخلي. */
  id: string;
  kind: ActiveRoomKind;
  /** عدد اللاعبين/المشاركين الحاليين في الغرفة. */
  playerCount: number;
  /**
   * طور الغرفة: غرف WS تحمل `status` من RoomManager
   * ("waiting" | "in_game" | "finished")، وغرف LAN/RTC تحمل
   * "waiting" (بلا مضيف متصل بعد) أو "active" (المضيف متصل).
   */
  phase: string;
  /** لحظة إنشاء الغرفة (مللي ثانية منذ Epoch). */
  createdAt: number;
  /** لحظة آخر نشاط معروف في الغرفة (مللي ثانية منذ Epoch). */
  lastActivityAt: number;
  /** رمز الاكتشاف العام للغرفة إن وجد — ليس سرًا. */
  shortCodeHint?: string;
  /** هل الغرفة محاكاة من LobbySimulator (للإدارة فقط — لا يظهر للعملاء). */
  isSimulated?: boolean;
  /** عدد اللاعبين البشر المتصلين في الغرفة (للإدارة فقط). */
  humanCount?: number;
  /** عدد البوتات في الغرفة (للإدارة فقط). */
  botCount?: number;
  /** خصوصية غرفة الردهة إن وجدت. */
  visibility?: "public" | "private";
  /** عنوان الغرفة للعرض الإداري فقط. */
  title?: string;
}

export interface ActiveRoomsTotals {
  ws: number;
  lan: number;
  rtc: number;
  simulated: number;
  total: number;
}

export interface ActiveRoomsResult {
  rooms: ActiveRoomSummary[];
  totals: ActiveRoomsTotals;
}

/** الرسالة العربية الموحدة التي تُرسل للمقابس عند إغلاق غرفة إداريًا. */
export const ROOM_CLOSED_MESSAGE = "تم إغلاق الغرفة من إدارة اللعبة.";

/** كود إغلاق WebSocket المستخدم عند إغلاق غرفة إداريًا (1008: سياسة منتهكة). */
export const ROOM_CLOSED_WS_CODE = 1008;

/** كود رسالة الخطأ الذي يراه العميل عند إغلاق غرفته إداريًا. */
export const ROOM_CLOSED_ERROR_CODE = "ROOM_CLOSED";

/**
 * هل بلغ عدد الغرف النشطة الحد الأقصى؟ عند المساواة يُرفض الإنشاء الجديد
 * (الحد هو الحد الأقصى المسموح، لا حدًا يُتجاوز بواحد).
 */
export function isRoomLimitReached(totalActiveRooms: number, maxConcurrentRooms: number): boolean {
  return totalActiveRooms >= maxConcurrentRooms;
}
