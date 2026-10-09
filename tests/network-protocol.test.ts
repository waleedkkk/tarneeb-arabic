/**
 * اختبارات بروتوكول الشبكة (network-protocol)
 * تغطي: التحقق من الرسائل بـ Zod، normalizeClientMessage، normalizeServerMessage
 */

import { describe, it, expect } from "vitest";
import { createHomeState, createRound } from "../lib/tarneeb/engine";
import type { MatchState } from "../lib/tarneeb/types";
import {
  normalizeClientMessage,
  normalizeServerMessage,
  ClientMessageSchema,
  ServerMessageSchema,
  PROTOCOL_VERSION,
} from "../lib/tarneeb/network-protocol";
import { RoomChatPayloadSchema } from "../lib/tarneeb/room-chat";

describe("بروتوكول الشبكة - التحقق من الرسائل", () => {
  /** حالة حقيقية كاملة من المحرك لاختبار قبول البنية الصحيحة. */
  const minimalMatchState = (): MatchState => createRound(createHomeState(), true);

  // ─── ClientMessage ────────────────────────────────────────────────────────

  it("يقبل رسالة hello صالحة", () => {
    const msg = normalizeClientMessage({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: "room-abc",
      key: "secret",
      name: "وليد",
    });
    expect(msg).not.toBeNull();
    expect(msg?.type).toBe("hello");
  });

  it("يقبل رسالة hello قديمة بحقل protocol بدلاً من version", () => {
    const msg = normalizeClientMessage({
      type: "hello",
      protocol: PROTOCOL_VERSION,
      roomId: "room-abc",
      key: "key",
      name: "وليد",
    });
    expect(msg).not.toBeNull();
    expect(msg?.type).toBe("hello");
  });

  it("يرفض رسالة hello بدون roomId", () => {
    const msg = normalizeClientMessage({
      type: "hello",
      version: PROTOCOL_VERSION,
      key: "key",
      name: "وليد",
    });
    expect(msg).toBeNull();
  });

  it("يرفض رسالة hello باسم فارغ", () => {
    const msg = normalizeClientMessage({
      type: "hello",
      version: PROTOCOL_VERSION,
      roomId: "room-abc",
      key: "key",
      name: "",
    });
    expect(msg).toBeNull();
  });

  it("يقبل intent bid صالح", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-001",
      intent: { type: "bid", bid: 7 },
    });
    expect(msg).not.toBeNull();
    expect(msg?.type).toBe("intent");
  });

  it("يقبل intent bid بقيمة null (pass)", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-002",
      intent: { type: "bid", bid: null },
    });
    expect(msg).not.toBeNull();
  });

  it("يرفض intent bid بقيمة خارج النطاق (6)", () => {
    const result = ClientMessageSchema.safeParse({
      type: "intent",
      requestId: "req-003",
      intent: { type: "bid", bid: 6 },
    });
    expect(result.success).toBe(false);
  });

  it("يقبل intent trump صالح", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-004",
      intent: { type: "trump", suit: "spades" },
    });
    expect(msg).not.toBeNull();
  });

  it("يرفض intent trump بـ suit غير صالح", () => {
    const result = ClientMessageSchema.safeParse({
      type: "intent",
      requestId: "req-005",
      intent: { type: "trump", suit: "joker" },
    });
    expect(result.success).toBe(false);
  });

  it("يقبل intent playCard صالح", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-006",
      intent: { type: "playCard", cardId: "AS" },
    });
    expect(msg).not.toBeNull();
  });

  it("يقبل رسالة إيموجي غرفة صالحة ويرفض النص الطويل أو الإيموجي غير المدعوم", () => {
    expect(RoomChatPayloadSchema.safeParse({
      type: "chat",
      text: "كفو والله!",
      emoji: "👏",
      speakerSeat: 1,
    }).success).toBe(true);
    expect(RoomChatPayloadSchema.safeParse({ type: "chat", text: "x".repeat(81), emoji: "👏" }).success).toBe(false);
    expect(RoomChatPayloadSchema.safeParse({ type: "chat", text: "نص", emoji: "💣" }).success).toBe(false);
  });

  it("يولّد requestId تلقائياً عند غياب رسالة intent قديمة الصياغة", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      intent: "bid",
      bid: 9,
    });
    expect(msg).not.toBeNull();
    expect(msg?.type).toBe("intent");
    if (msg?.type === "intent") {
      expect(msg.requestId).toBeTruthy();
      expect(msg.intent).toEqual({ type: "bid", bid: 9 });
    }
  });

  it("يقبل رسالة ping صالحة", () => {
    const msg = normalizeClientMessage({
      type: "ping",
      timestamp: Date.now(),
    });
    expect(msg?.type).toBe("ping");
  });

  it("يقبل رسالة reconnect صالحة", () => {
    const msg = normalizeClientMessage({
      type: "reconnect",
      roomId: "room-abc",
      playerId: "player-123",
      reconnectToken: "TOKEN123",
    });
    expect(msg?.type).toBe("reconnect");
  });

  it("يُعيد null لرسالة غير معروفة", () => {
    const msg = normalizeClientMessage({ type: "unknown_type", data: {} });
    expect(msg).toBeNull();
  });

  it("يُعيد null لمدخل غير object", () => {
    expect(normalizeClientMessage(null)).toBeNull();
    expect(normalizeClientMessage("hello")).toBeNull();
    expect(normalizeClientMessage(42)).toBeNull();
  });

  // ─── ServerMessage ────────────────────────────────────────────────────────

  it("يقبل رسالة welcome قديمة بدون reconnectToken", () => {
    const msg = normalizeServerMessage({
      type: "welcome",
      seat: 0,
      roomId: "room-abc",
    });
    expect(msg).not.toBeNull();
    expect(msg?.type).toBe("welcome");
    if (msg?.type === "welcome") {
      expect(msg.reconnectToken).toBeTruthy();
    }
  });

  it("يترجم رسالة lobby القديمة إلى room_state", () => {
    const msg = normalizeServerMessage({
      type: "lobby",
      sequence: 1,
      roomId: "room-abc",
      members: [],
      canStart: false,
    });
    expect(msg?.type).toBe("room_state");
  });

  it("يترجم رسالة state القديمة إلى game_state", () => {
    const msg = normalizeServerMessage({
      type: "state",
      sequence: 5,
      state: minimalMatchState(),
    });
    expect(msg?.type).toBe("game_state");
  });

  it("يرفض رسالة state القديمة إذا كانت الحالة مشوهة البنية", () => {
    expect(
      normalizeServerMessage({ type: "state", sequence: 5, state: { phase: "bidding" } }),
    ).toBeNull();
    expect(
      normalizeServerMessage({
        type: "state",
        sequence: 5,
        state: { phase: "nope", status: "x", round: -1, players: [] },
      }),
    ).toBeNull();
  });

  it("يقبل رسالة error صالحة", () => {
    const result = ServerMessageSchema.safeParse({
      type: "error",
      code: "INVALID",
      message: "خطأ اختبار",
    });
    expect(result.success).toBe(true);
  });
});

describe("بروتوكول الشبكة - اختيار الشريك المخصص", () => {
  const genome = {
    bidBias: 0.2,
    trumpLengthBias: 0.5,
    trumpHonorBias: 0.5,
    leadRankBias: 0,
    preserveTrump: true,
    preferWinningPressure: false,
  };

  it("يقبل intent partnerChoice كاملًا (تفعيل مع جينوم)", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-partner-1",
      intent: { type: "partnerChoice", useCustom: true, partnerId: "uuid-partner-1", name: "شريكي", genome },
    });
    expect(msg?.type).toBe("intent");
    if (msg?.type === "intent") {
      expect(msg.intent).toMatchObject({ type: "partnerChoice", useCustom: true, name: "شريكي" });
    }
  });

  it("يقبل intent partnerChoice للتعطيل بدون جينوم", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-partner-2",
      intent: { type: "partnerChoice", useCustom: false },
    });
    expect(msg?.type).toBe("intent");
  });

  it("يرفض intent partnerChoice بجينوم مشوه", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-partner-3",
      intent: { type: "partnerChoice", useCustom: true, genome: { bidBias: "x" } },
    });
    expect(msg).toBeNull();
  });

  it("يرفض intent partnerChoice باسم يتجاوز الحد", () => {
    const msg = normalizeClientMessage({
      type: "intent",
      requestId: "req-partner-4",
      intent: { type: "partnerChoice", useCustom: true, name: "س".repeat(31), genome },
    });
    expect(msg).toBeNull();
  });

  it("يقبل عضو غرفة بمعرف شريك مخصص (uuid) في personaId", () => {
    const result = ServerMessageSchema.safeParse({
      type: "room_state",
      sequence: 2,
      roomId: "room-abc",
      members: [
        { seat: 0, name: "أحمد", connected: true, isVirtual: false },
        { seat: 1, name: "سارة", connected: true, isVirtual: false },
        { seat: 2, name: "شريكي", connected: false, isVirtual: true, personaId: "123e4567-e89b-12d3-a456-426614174000" },
        { seat: 3, name: "فارس", connected: false, isVirtual: true, personaId: "faris" },
      ],
      canStart: true,
    });
    expect(result.success).toBe(true);
  });

  it("يرفض عضو غرفة بـ personaId فارغ", () => {
    const result = ServerMessageSchema.safeParse({
      type: "room_state",
      sequence: 2,
      roomId: "room-abc",
      members: [{ seat: 0, name: "أحمد", connected: true, isVirtual: false, personaId: "" }],
      canStart: false,
    });
    expect(result.success).toBe(false);
  });
});
