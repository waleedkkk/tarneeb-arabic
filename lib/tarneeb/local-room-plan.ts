import { AVAILABLE_AI_PERSONA_IDS, clampGenome, getAiPersona, registerCustomPersona, unregisterCustomPersona } from "./personas";
import type { PersonaGenome } from "./personas";
import type { CustomPartnerData } from "./storage";
import type { AiPersonaId, LocalRoomMember, NetworkPlayerConfig, PersonaRef, Seat } from "./types";

export const LOCAL_ROOM_SEATS: Seat[] = [0, 1, 2, 3];
const DEFAULT_PERSONAS: Record<Seat, AiPersonaId> = { 0: "layaan", 1: "faris", 2: "samar", 3: "rania" };

export function partnerSeat(seat: Seat): Seat {
  return ((seat + 2) % 4) as Seat;
}

export function virtualMember(seat: Seat, personaId: PersonaRef = DEFAULT_PERSONAS[seat]): LocalRoomMember {
  return { seat, name: getAiPersona(personaId).name, connected: false, isVirtual: true, personaId };
}

/** تثبيت شريك مخصص على المقعد الافتراضي المقابل للاعب البشري (المفتاح: مقعد البشري). */
export interface CustomBotAssignment {
  personaId: PersonaRef;
  name: string;
}

/** اختيار الشريك المرسل من اللاعب: شريكه المخصص (مع البيانات) أو بوت عشوائي. */
export interface PartnerChoicePayload {
  useCustom: boolean;
  partnerId?: string;
  name?: string;
  genome?: PersonaGenome;
}

/** معرف الشبكة المؤقت لشريك مخصص على المضيف — معزول لكل مقعد ولا يصطدم بسجل الفردي. */
export function networkPartnerId(seat: Seat, partnerId: string): string {
  const safe = partnerId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 36) || "partner";
  return `net-${seat}-${safe}`;
}

/**
 * يسجّل شريكًا مخصصًا قادمًا من لاعب (المضيف نفسه أو ضيف عبر intent) في
 * سجل المضيف ويعيد التعيين الجاهز للتثبيت لحظة البدء، أو null عند التعطيل
 * أو نقص البيانات. الجينوم يُثبَّت بالحدود الآمنة — لا شيء خام يصل للذكاء.
 */
export function registerNetworkCustomPartner(seat: Seat, choice: PartnerChoicePayload): CustomBotAssignment | null {
  if (!choice.useCustom || !choice.partnerId || !choice.name || !choice.genome) return null;
  const personaId = networkPartnerId(seat, choice.partnerId);
  const now = Date.now();
  const partner: CustomPartnerData = {
    id: personaId,
    name: choice.name.slice(0, 30),
    avatarKey: "male",
    genome: clampGenome(choice.genome),
    generation: 0,
    stagnantGenerations: 0,
    createdAt: now,
    updatedAt: now,
  };
  registerCustomPersona(partner);
  return { personaId, name: partner.name };
}

/** يزيل تسجيل شريك شبكة مؤقت عند إلغاء الاختيار — لا يمس شركاء الفردي. */
export function unregisterNetworkCustomPartner(personaId: string): void {
  if (personaId.startsWith("net-")) unregisterCustomPersona(personaId);
}

/**
 * التوزيع النهائي للبوتات لحظة بدء المباراة — المصدر الوحيد لشخصيات البوتات
 * في غرف الشبكة: كل مقعد افتراضي إما شريك مخصص مثبّت لزميل لاعب بشري فعّل
 * الخيار، أو شخصية ثابتة عشوائية مميزة (بلا تكرار). لا يمس البشر ولا
 * يغيّر المدخل — يعيد قائمة جديدة.
 */
export function assignBotPersonas(
  members: LocalRoomMember[],
  customs: ReadonlyMap<Seat, CustomBotAssignment> = new Map(),
  rng: () => number = Math.random,
): LocalRoomMember[] {
  const pool = [...AVAILABLE_AI_PERSONA_IDS];
  const pick = (): AiPersonaId => pool.splice(Math.floor(rng() * pool.length), 1)[0];
  return members.map((member) => {
    if (!member.isVirtual) return { ...member };
    const owner = (LOCAL_ROOM_SEATS as Seat[]).find((seat) => partnerSeat(seat) === member.seat);
    const custom = owner !== undefined ? customs.get(owner) : undefined;
    if (custom) return { ...member, name: custom.name, personaId: custom.personaId };
    const personaId = pick();
    return { ...member, name: getAiPersona(personaId).name, personaId };
  });
}

export function createFlexibleLobby(hostName: string): LocalRoomMember[] {
  return LOCAL_ROOM_SEATS.map((seat) => seat === 0
    ? { seat, name: hostName, connected: true, isVirtual: false }
    : virtualMember(seat));
}

export function connectedHumanCount(members: LocalRoomMember[]) {
  return members.filter((member) => member.connected && !member.isVirtual).length;
}

export function canStartFlexibleRoom(members: LocalRoomMember[]) {
  return connectedHumanCount(members) >= 2 && members.length === 4;
}

export function toNetworkPlayerConfig(members: LocalRoomMember[]): Record<Seat, NetworkPlayerConfig> {
  return LOCAL_ROOM_SEATS.reduce<Record<Seat, NetworkPlayerConfig>>((config, seat) => {
    const member = members.find((item) => item.seat === seat);
    if (!member) throw new Error(`المقعد ${seat + 1} غير موجود في الغرفة.`);
    if (member.connected && !member.isVirtual) {
      config[seat] = { name: member.name, isHuman: true };
      return config;
    }
    const personaId = member.personaId ?? DEFAULT_PERSONAS[seat];
    // الاسم من العضو نفسه (يثبّته assignBotPersonas) حتى تعبر أسماء الشركاء
    // المخصصين حرفيًا؛ أما الثابتة فاسم العضو يساوي اسم الشخصية أصلًا.
    config[seat] = { name: member.name, isHuman: false, personaId };
    return config;
  }, {} as Record<Seat, NetworkPlayerConfig>);
}
