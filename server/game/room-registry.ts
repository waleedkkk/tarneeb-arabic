/**
 * سجل البنية الحية للغرف (الدفعة 3 — LiveOps).
 *
 * `server/_core/index.ts` هو جذر التركيب الوحيد: ينشئ مديري الغرف
 * والبوابات ويسجّلها هنا عند الإقلاع، فتصل إليها دوال الإدارة في
 * `server/admin-db.ts` (مثل `listActiveRooms` و`closeActiveRoom`)
 * دون استيراد دائري مع `index.ts`.
 *
 * كل الحقول اختيارية/nullable عمدًا: خارج عملية السيرفر (الاختبارات،
 * أو استدعاء قبل الإقلاع) تكون القيم `null` وتعيد دوال الإدارة قوائم
 * فارغة بدل رمي استثناء. الاستيرادات `type`-only فقط — لا دورة تشغيلية.
 */
import type { GameAdminConfig } from "../../shared/game-admin-config";
import type { LobbySimulator } from "./lobby-simulator";
import type { RoomManager } from "./room-manager";
import type { RtcSignalingServer } from "./rtc-signaling-server";
import type { ShortCodeDirectory } from "./short-code-directory";

/**
 * مصدر غرف نشطة واحد: أي مخزن يقدّم سردًا وإغلاقًا وعدّادًا.
 * (RoomManager وLanRoomStore وRtcSignalingServer تحقق هذا العقد بنيويًا.)
 */
export interface ActiveRoomSource {
  listActiveRooms(): import("./active-rooms").ActiveRoomSummary[];
  forceCloseRoom(roomId: string, message: string): boolean;
  readonly roomCount: number;
}

export interface LiveRoomInfrastructure {
  /** مدير غرف WS العادية (/ws). */
  roomManager: RoomManager | null;
  /** مخزن غرف LAN (المفردة المصدَّرة من lan-room-gateway). */
  lanRoomStore: import("./lan-room-gateway").LanRoomStore | null;
  /** خادم إشارة RTC (يملك مخزنه داخليًا). */
  rtcServer: RtcSignalingServer | null;
  /** دليل رموز الدعوة القصيرة لغرف LAN. */
  lanShortCodes: ShortCodeDirectory | null;
  /** دليل رموز الدعوة القصيرة لغرف RTC. */
  rtcShortCodes: ShortCodeDirectory | null;
  /** محاكي الردهة الحيّة للعرض الإداري والتحديث الفوري للإعدادات. */
  lobbySimulator: LobbySimulator | null;
  /** خطّاف اختياري لتحديث ذاكرة الإعدادات الحية في جذر التركيب فور الحفظ. */
  onLobbyConfigUpdated?: ((next: GameAdminConfig) => void) | null;
  /** يعيد معرّفات الحسابات المسجّلة المتصلة حاليًا عبر /ws/lobby لحالة حضور الأصدقاء. */
  getOnlineUserIds?: (() => Set<number>) | null;
}

export const liveRoomInfrastructure: LiveRoomInfrastructure = {
  roomManager: null,
  lanRoomStore: null,
  rtcServer: null,
  lanShortCodes: null,
  rtcShortCodes: null,
  lobbySimulator: null,
  onLobbyConfigUpdated: null,
  getOnlineUserIds: null,
};

/** يسجّل جذر التركيب (server/_core/index.ts) البنية الحية عند الإقلاع. */
export function registerLiveRoomInfrastructure(partial: Partial<LiveRoomInfrastructure>): void {
  Object.assign(liveRoomInfrastructure, partial);
}

/** للاختبارات فقط: يعيد السجل إلى الحالة الفارغة. */
export function resetLiveRoomInfrastructureForTests(): void {
  liveRoomInfrastructure.roomManager = null;
  liveRoomInfrastructure.lanRoomStore = null;
  liveRoomInfrastructure.rtcServer = null;
  liveRoomInfrastructure.lanShortCodes = null;
  liveRoomInfrastructure.rtcShortCodes = null;
  liveRoomInfrastructure.lobbySimulator = null;
  liveRoomInfrastructure.onLobbyConfigUpdated = null;
  liveRoomInfrastructure.getOnlineUserIds = null;
}
