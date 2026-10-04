import { describe, expect, it, vi } from "vitest";

import { ManualRtcRoomTransport } from "../lib/tarneeb/network/manual-rtc-transport";
import { decodeManualRtcPayload } from "../lib/tarneeb/network/manual-rtc-signaling";
import { GatheringConnection, linkChannels } from "./helpers/rtc-fakes";

const ROOM_ID = "room-manual-1";
const HOST_ID = "host-1";
const GUEST_ID = "guest-1";
const SECRET = "manual-secret-12345678";

describe("المصافحة اليدوية QR (دون خادم)", () => {
  it("عرض ← جواب ← قبول: قناة مفتوحة ورسالة تصل للضيف", async () => {
    const hostConnection = new GatheringConnection();
    const guestConnection = new GatheringConnection();
    const host = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: HOST_ID,
      role: "host",
      secret: SECRET,
      createConnection: () => hostConnection,
    });
    const hostOpened = vi.fn();
    const hostPeerJoined: string[] = [];
    host.setHandlers({
      onOpen: hostOpened,
      onPeerJoin: (peer) => hostPeerJoined.push(peer.id),
    });
    await host.connect();
    expect(hostOpened).toHaveBeenCalled();

    const offerPayload = await host.createOfferPayload();
    const offer = decodeManualRtcPayload(offerPayload);
    expect(offer.kind).toBe("offer");
    expect(offer.roomId).toBe(ROOM_ID);

    const guest = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: GUEST_ID,
      role: "guest",
      secret: SECRET,
      createConnection: () => guestConnection,
    });
    const guestMessages: unknown[] = [];
    const guestReady: string[] = [];
    guest.setHandlers({
      onMessage: (message) => guestMessages.push(message),
      onReady: () => guestReady.push("ready"),
    });
    const guestConnect = guest.connect();
    const answerPayload = await guest.acceptOfferPayload(offerPayload);
    const answer = decodeManualRtcPayload(answerPayload);
    expect(answer.kind).toBe("answer");

    await host.acceptAnswerPayload(answerPayload);
    const hostChannel = hostConnection.createdChannels[0];
    const guestChannel = guestConnection.createdChannels[0];
    linkChannels(hostChannel, guestChannel);
    hostChannel.open();
    guestChannel.open();
    await guestConnect;

    expect(guestReady).toEqual(["ready"]);
    expect(hostPeerJoined).toContain(GUEST_ID);
    const delivered = host.send({
      protocol: "tarneeb-room",
      version: 2,
      roomId: ROOM_ID,
      senderId: HOST_ID,
      sequence: 1,
      message: { type: "ping", timestamp: 123 },
    });
    expect(delivered).toBe(true);
    expect(guestMessages.length).toBe(1);
  });

  it("يرفض جوابًا بسر خاطئ أو غرفة مختلفة", async () => {
    const host = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: HOST_ID,
      role: "host",
      secret: SECRET,
      createConnection: () => new GatheringConnection(),
    });
    await host.connect();
    const offerPayload = await host.createOfferPayload();
    const guest = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: GUEST_ID,
      role: "guest",
      secret: SECRET,
      createConnection: () => new GatheringConnection(),
    });
    const answerPayload = await guest.acceptOfferPayload(offerPayload);
    const tampered = JSON.stringify({ ...JSON.parse(Buffer.from(answerPayload.split("#")[1], "base64url").toString("utf8")), secret: "wrong-secret-00000000" });
    const tamperedPayload = `tarneeb://rtc-manual/v1#${Buffer.from(tampered, "utf8").toString("base64url")}`;
    await expect(host.acceptAnswerPayload(tamperedPayload)).rejects.toThrow();
  });

  it("مهلة اكتمال الجمع تُفشل بوضوح بدل التعليق", async () => {
    const stuck = new GatheringConnection();
    stuck.neverCompletesGathering = true;
    const host = new ManualRtcRoomTransport({
      roomId: ROOM_ID,
      peerId: HOST_ID,
      role: "host",
      secret: SECRET,
      createConnection: () => stuck,
      iceGatheringTimeoutMs: 20,
    });
    await host.connect();
    await expect(host.createOfferPayload()).rejects.toThrow();
  });
});
