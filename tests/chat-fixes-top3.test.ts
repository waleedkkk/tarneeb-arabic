/**
 * اختبارات إصلاحات الحوارات والدردشة — أخطر 3 نقاط ضعف (الإصلاح 2):
 * - بوابة `roomChatEnabled` في `RoomSession.sendChat` وفي استقبال المضيف
 *   لرسائل الضيوف: إيقاف الدردشة إداريًا يمنع الإرسال والبث معًا.
 * - الطرد من المضيف (`kickSeat`): رسالة `kicked` للضيف، وتحويل مقعده
 *   إلى بوت افتراضي؛ والضيف المطرود يتلقى `KICKED_BY_HOST` ويُغلق
 *   اتصاله دون إعادة اتصال.
 *
 * الإصلاح 1 (تمرير `chat` عبر بوابة LAN الآمنة) مغطى في
 * `tests/lan-room-gateway.test.ts`. الإصلاح 3 (حوار نهاية الجولة/
 * المباراة) مغطى في `tests/chat-round-moment.test.ts`.
 */
import { describe, expect, it } from "vitest";

import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRoomEnvelope, type RoomEnvelope } from "../lib/tarneeb/network/protocol-v2";
import type { RoomTransport, RoomTransportHandlers } from "../lib/tarneeb/network/room-transport";
import type { LocalRoomMember, Seat } from "../lib/tarneeb/types";

const ROOM_ID = "room-chat-fixes-test";
const HOST_PEER = "host-1";
const GUEST_PEER = "guest-1";

const MODERATION = {
  blockedWords: ["كلب"],
  friendChatMinIntervalMs: 1500,
  friendChatMaxPerWindow: 5,
};

function stubTransport(peerId: string, role: "host" | "guest") {
  let handlers: RoomTransportHandlers | null = null;
  const sent: RoomEnvelope[] = [];
  let closed = false;
  const transport: RoomTransport = {
    roomId: ROOM_ID,
    peerId,
    role,
    status: "ready",
    setHandlers(next) {
      handlers = next;
    },
    async connect() {},
    close() {
      closed = true;
    },
    send(envelope) {
      sent.push(envelope);
      return true;
    },
    sendTo(_peerId, envelope) {
      sent.push(envelope);
      return true;
    },
    getPeers() {
      return [];
    },
  };
  return { transport, sent, handlers: () => handlers, isClosed: () => closed };
}

async function hostWithGuest(options: {
  onChatMessage?: (message: { speakerSeat: Seat; text: string; emoji: string }) => void;
  onMembersChange?: (members: LocalRoomMember[]) => void;
  getRoomChatEnabled?: () => boolean;
} = {}) {
  const { transport, sent, handlers } = stubTransport(HOST_PEER, "host");
  const session = createRoomSession({
    roomId: ROOM_ID,
    peerId: HOST_PEER,
    role: "host",
    playerName: "أحمد",
    transport,
    onChatMessage: options.onChatMessage,
    onMembersChange: options.onMembersChange,
    getChatModeration: () => MODERATION,
    getRoomChatEnabled: options.getRoomChatEnabled,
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

describe("الإصلاح 2 — بوابة roomChatEnabled في RoomSession", () => {
  it("sendChat يعيد false ولا يرسل شيئًا عندما تكون الدردشة موقوفة إداريًا", async () => {
    const { session, sent } = await hostWithGuest({ getRoomChatEnabled: () => false });
    expect(session.sendChat("هلا بالجميع", "💬")).toBe(false);
    expect(sent.filter((envelope) => envelope.message.type === "chat")).toHaveLength(0);
  });

  it("المضيف يسقط دردشة ضيف ولا يبثّها عندما تكون الدردشة موقوفة", async () => {
    const received: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const { guestSend } = await hostWithGuest({
      getRoomChatEnabled: () => false,
      onChatMessage: (message) => received.push(message),
    });
    guestSend({ type: "chat", text: "هلا والله", emoji: "💬", speakerSeat: 1 });
    expect(received).toHaveLength(0);
  });

  it("الدردشة تعمل افتراضيًا عند غياب الجالب (توافق خلفي)", async () => {
    const received: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const { session, sent, guestSend } = await hostWithGuest({
      onChatMessage: (message) => received.push(message),
    });
    expect(session.sendChat("هلا بالجميع", "💬")).toBe(true);
    guestSend({ type: "chat", text: "هلا والله", emoji: "💬", speakerSeat: 1 });
    expect(received).toHaveLength(1);
    expect(sent.filter((envelope) => envelope.message.type === "chat")).toHaveLength(1);
  });
});

describe("الإصلاح 2 — الطرد من المضيف (kicked)", () => {
  it("kickSeat يرسل kicked للضيف ويحوّل مقعده إلى بوت ويعيد true", async () => {
    let latestMembers: LocalRoomMember[] = [];
    const { session, sent } = await hostWithGuest({
      onMembersChange: (members) => {
        latestMembers = members;
      },
    });
    expect(session.kickSeat(1)).toBe(true);
    const kicked = sent.filter((envelope) => envelope.message.type === "kicked");
    expect(kicked).toHaveLength(1);
    expect(kicked[0]?.message).toMatchObject({ type: "kicked", reason: "أخرجك مضيف الغرفة." });
    const kickedMember = latestMembers.find((member) => member.seat === 1);
    expect(kickedMember?.isVirtual).toBe(true);
  });

  it("kickSeat يعيد false لغير المضيف ولمقعد مجهول ولمقعد افتراضي", async () => {
    const { session } = await hostWithGuest();
    expect(session.kickSeat(9 as Seat)).toBe(false);
    expect(session.kickSeat(2)).toBe(false);
    expect(session.kickSeat(1)).toBe(true);
    // المقعد صار افتراضيًا بعد الطرد الأول، فالطرد الثاني مرفوض.
    expect(session.kickSeat(1)).toBe(false);
  });

  it("ضيف يستقبل kicked فيُستدعى onError بـ KICKED_BY_HOST ويُغلق النقل", async () => {
    const { transport, handlers, isClosed } = stubTransport(GUEST_PEER, "guest");
    const errors: string[] = [];
    const session = createRoomSession({
      roomId: ROOM_ID,
      peerId: GUEST_PEER,
      role: "guest",
      playerName: "سارة",
      transport,
      getChatModeration: () => MODERATION,
      onError: (message) => errors.push(message),
    });
    await session.connect();
    const onMessage = handlers()?.onMessage;
    expect(onMessage).toBeTruthy();
    onMessage!(makeRoomEnvelope(ROOM_ID, HOST_PEER, 0, { type: "kicked", reason: "أخرجك مضيف الغرفة." }));
    expect(errors).toContain("KICKED_BY_HOST");
    expect(isClosed()).toBe(true);
  });
});
