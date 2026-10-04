import { describe, expect, it } from "vitest";

import { ManualRtcRoomTransport } from "../lib/tarneeb/network/manual-rtc-transport";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import type { LocalRoomMember } from "../lib/tarneeb/types";
import { flushMicrotasks, GatheringConnection, linkChannels } from "./helpers/rtc-fakes";

const ROOM_ID = "room-manual-e2e";
const SECRET = "manual-secret-87654321";

/**
 * غرفة يدوية كاملة دون خادم: مضيف + ضيف فوق النقل اليدوي وجلسات حقيقية —
 * الضيف يُعرَّف تلقائيًا (hello) ويُسند لمقعد، وتتزامن قوائم الأعضاء.
 */
describe("غرفة يدوية end-to-end فوق RoomSession", () => {
  it("مصافحة QR مزدوجة تُدخل الضيف بعضو متصل بمقعد مسند", async () => {
    const hostConnection = new GatheringConnection();
    const guestConnection = new GatheringConnection();

    const hostTransport = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: "host-1",
      role: "host",
      secret: SECRET,
      createConnection: () => hostConnection,
    });
    const hostMembers: LocalRoomMember[][] = [];
    const hostSession = createRoomSession({
      roomId: ROOM_ID,
      peerId: "host-1",
      role: "host",
      playerName: "المضيف",
      transport: hostTransport,
      onMembersChange: (members) => hostMembers.push(members),
    });
    await hostSession.connect();
    const offer = await hostTransport.createOfferPayload();

    const guestTransport = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: "guest-1",
      role: "guest",
      secret: SECRET,
      createConnection: () => guestConnection,
    });
    const guestMembers: LocalRoomMember[][] = [];
    const guestSession = createRoomSession({
      roomId: ROOM_ID,
      peerId: "guest-1",
      role: "guest",
      playerName: "الضيف",
      transport: guestTransport,
      onMembersChange: (members) => guestMembers.push(members),
    });
    let answer = "";
    const guestConnect = guestSession.connect(async () => {
      answer = await guestTransport.acceptOfferPayload(offer);
    });
    for (let waited = 0; !answer && waited < 100; waited++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    expect(answer).not.toBe("");
    await hostTransport.acceptAnswerPayload(answer);

    linkChannels(hostConnection.createdChannels[0], guestConnection.createdChannels[0]);
    hostConnection.createdChannels[0].open();
    guestConnection.createdChannels[0].open();
    await guestConnect;
    await flushMicrotasks(10);

    const latestHostMembers = hostMembers[hostMembers.length - 1];
    expect(latestHostMembers).toContainEqual(
      expect.objectContaining({ name: "الضيف", connected: true, isVirtual: false }),
    );
    expect(guestSession.localPlayerSeat).toBe(1);
    const latestGuestMembers = guestMembers[guestMembers.length - 1] ?? [];
    expect(latestGuestMembers.some((member) => member.name === "الضيف" && member.connected)).toBe(true);
  });
});
