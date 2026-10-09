/**
 * اختبارات اختيار الشريك المخصص في RoomSession:
 * ضيف يرسل شريكه (intent) + مضيف يثبّت اختياره → التوزيع لحظة startMatch.
 */

import { describe, expect, it, afterEach } from "vitest";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRoomEnvelope, type RoomEnvelope } from "../lib/tarneeb/network/protocol-v2";
import type { RoomTransport, RoomTransportHandlers } from "../lib/tarneeb/network/room-transport";
import { AVAILABLE_AI_PERSONA_IDS, clearCustomPersonas, getEffectivePersona } from "../lib/tarneeb/personas";
import type { Seat } from "../lib/tarneeb/types";

const ROOM_ID = "room-partner-test";
const HOST_PEER = "host-1";
const GUEST_PEER = "guest-1";

const genome = {
  bidBias: 0.3,
  trumpLengthBias: 0.6,
  trumpHonorBias: 0.4,
  leadRankBias: 0.1,
  preserveTrump: true,
  preferWinningPressure: false,
};

function stubTransport() {
  let handlers: RoomTransportHandlers | null = null;
  const sent: RoomEnvelope[] = [];
  const transport: RoomTransport = {
    roomId: ROOM_ID,
    peerId: HOST_PEER,
    role: "host",
    status: "ready",
    setHandlers(next) { handlers = next; },
    async connect() {},
    close() {},
    send(envelope) { sent.push(envelope); return true; },
    sendTo(_peerId, envelope) { sent.push(envelope); return true; },
    getPeers() { return []; },
  };
  return { transport, sent, handlers: () => handlers };
}

async function hostWithGuest(onChatMessage?: (message: { speakerSeat: Seat; text: string; emoji: string }) => void) {
  const { transport, sent, handlers } = stubTransport();
  const session = createRoomSession({
    roomId: ROOM_ID,
    peerId: HOST_PEER,
    role: "host",
    playerName: "أحمد",
    transport,
    onChatMessage,
  });
  await session.connect();
  const onMessage = handlers()?.onMessage;
  expect(onMessage).toBeTruthy();
  let seq = 0;
  const guestSend = (message: Parameters<typeof makeRoomEnvelope>[3]) => {
    onMessage!(makeRoomEnvelope(ROOM_ID, GUEST_PEER, seq++, message));
  };
  guestSend({ type: "hello", role: "guest", name: "سارة", peerId: GUEST_PEER });
  return { session, sent, guestSend };
}

describe("اختيار الشريك المخصص في غرف الشبكة", () => {
  afterEach(() => clearCustomPersonas());

  it("يثبّت شريك الضيف المخصص في مقعده المقابل ويعشوئ البقية", async () => {
    const { session, guestSend } = await hostWithGuest();
    guestSend({
      type: "intent",
      requestId: "r-partner-1",
      intent: { type: "partnerChoice", useCustom: true, partnerId: "uuid-9", name: "شريكي", genome },
    });

    expect(session.startMatch()).toBe(true);
    const players = session.currentState.players;
    expect(players[0].isHuman).toBe(true);
    expect(players[1]).toMatchObject({ isHuman: true, name: "سارة" });
    expect(players[3]).toMatchObject({ isHuman: false, personaId: "net-1-uuid-9", name: "شريكي" });
    expect(AVAILABLE_AI_PERSONA_IDS.map(String)).toContain(String(players[2].personaId));
  });

  it("يثبّت الجينوم بالحدود الآمنة ولا يمرر قيمًا خامًا", async () => {
    const { session, guestSend } = await hostWithGuest();
    guestSend({
      type: "intent",
      requestId: "r-partner-2",
      intent: {
        type: "partnerChoice",
        useCustom: true,
        partnerId: "uuid-clamp",
        name: "شريكي",
        genome: { ...genome, bidBias: 999, leadRankBias: -999 },
      },
    });

    expect(session.startMatch()).toBe(true);
    const effective = getEffectivePersona("net-1-uuid-clamp");
    expect(effective.bidBias).toBeLessThanOrEqual(1.2);
    expect(effective.leadRankBias).toBeGreaterThanOrEqual(-0.5);
  });

  it("تعطيل الاختيار يعيد البوت العشوائي", async () => {
    const { session, guestSend } = await hostWithGuest();
    guestSend({
      type: "intent",
      requestId: "r-partner-3",
      intent: { type: "partnerChoice", useCustom: true, partnerId: "uuid-9", name: "شريكي", genome },
    });
    guestSend({
      type: "intent",
      requestId: "r-partner-4",
      intent: { type: "partnerChoice", useCustom: false },
    });

    expect(session.startMatch()).toBe(true);
    const players = session.currentState.players;
    expect(AVAILABLE_AI_PERSONA_IDS.map(String)).toContain(String(players[3].personaId));
  });

  it("اختيار المضيف نفسه يثبّت شريكه في المقعد 2", async () => {
    const { session } = await hostWithGuest();
    expect(session.setPartnerChoice(0 as Seat, {
      useCustom: true, partnerId: "uuid-host", name: "رفيقي", genome,
    })).toBe(true);

    expect(session.startMatch()).toBe(true);
    expect(session.currentState.players[2]).toMatchObject({
      isHuman: false, personaId: "net-0-uuid-host", name: "رفيقي",
    });
  });

  it("يرفض التثبيت على مقعد افتراضي أو بعد بدء المباراة", async () => {
    const { session } = await hostWithGuest();
    expect(session.setPartnerChoice(2 as Seat, {
      useCustom: true, partnerId: "uuid-x", name: "س", genome,
    })).toBe(false);
    expect(session.startMatch()).toBe(true);
    expect(session.setPartnerChoice(0 as Seat, {
      useCustom: true, partnerId: "uuid-y", name: "ص", genome,
    })).toBe(false);
  });

  it("يتحقق من إيموجي الضيف ويعيد بثه بالمقعد الحقيقي", async () => {
    const received: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const { sent, guestSend } = await hostWithGuest((message) => received.push(message));
    guestSend({ type: "chat", text: "كفو والله!", emoji: "👏", speakerSeat: 3 });
    expect(sent.some((item) => item.message.type === "chat")).toBe(false);
    expect(received).toEqual([{ speakerSeat: 1, text: "كفو والله!", emoji: "👏" }]);
  });
});
