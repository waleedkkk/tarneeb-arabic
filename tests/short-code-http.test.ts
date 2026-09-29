import { describe, expect, it } from "vitest";

import { createHttpRateLimiter } from "../server/game/http-rate-limit";
import { handleResolveByCode, issueJoinCode } from "../server/game/short-code-http";
import { ShortCodeDirectory } from "../server/game/short-code-directory";
import { createRtcRoomRegistration } from "../server/game/rtc-signaling-server";
import type { RoomDescriptor } from "../lib/tarneeb/network/room-descriptor";

const descriptor = (roomId: string): RoomDescriptor => ({
  protocol: "tarneeb-room",
  version: 2,
  roomId,
  signalingUrl: "wss://example.test/ws/lan/v2",
  secret: "0123456789abcdef0123456789abcdef",
  hostPeerId: "host-1",
});

describe("حد معدل HTTP", () => {
  it("يسمح N ثم يرفض داخل النافذة ويعود بعدها", () => {
    let now = 0;
    const allow = createHttpRateLimiter({ windowMs: 60_000, max: 3, now: () => now });
    expect(allow("1.2.3.4")).toBe(true);
    expect(allow("1.2.3.4")).toBe(true);
    expect(allow("1.2.3.4")).toBe(true);
    expect(allow("1.2.3.4")).toBe(false);
    expect(allow("9.9.9.9")).toBe(true);
    now += 60_001;
    expect(allow("1.2.3.4")).toBe(true);
  });
});

describe("إصدار وحل رموز WSS-LAN عبر HTTP", () => {
  it("الإصدار يعيد رمزًا يحل إلى نفس الواصف", () => {
    const dir = new ShortCodeDirectory();
    const code = issueJoinCode(dir, descriptor("room-a"));
    expect(code).toMatch(/^\d{6}$/);
    const resolved = handleResolveByCode(dir, () => true, code!, "1.2.3.4");
    expect(resolved.status).toBe(200);
    expect(resolved.body).toEqual({ descriptor: descriptor("room-a") });
  });

  it("الدليل الممتلئ يعيد null فيفشل الإصدار", () => {
    const dir = new ShortCodeDirectory({ maxEntries: 0 });
    expect(issueJoinCode(dir, descriptor("room-a"))).toBeNull();
  });

  it("شكل موحد لكل فشل: سيئ/مجهول/منتهي", () => {
    const dir = new ShortCodeDirectory();
    for (const bad of ["12", "abcdef", "999999", "../../..", ""]) {
      const resolved = handleResolveByCode(dir, () => true, bad, "1.2.3.4");
      expect(resolved.status).toBe(404);
      expect(resolved.body).toEqual({ error: "Room not found" });
    }
  });

  it("تجاوز الحد يعيد 429 مع Retry-After", () => {
    const dir = new ShortCodeDirectory();
    const code = issueJoinCode(dir, descriptor("room-a"));
    const resolved = handleResolveByCode(dir, () => false, code!, "1.2.3.4");
    expect(resolved.status).toBe(429);
    expect(resolved.retryAfter).toBeGreaterThan(0);
    expect(resolved.body).toEqual({ error: "Too many requests" });
  });

  it("فحص الحياة: غرفة ميتة تُحل 404 رغم صلاحية الرمز", () => {
    const dir = new ShortCodeDirectory();
    const code = issueJoinCode(dir, descriptor("room-a"));
    expect(handleResolveByCode(dir, () => true, code!, "1.2.3.4", () => true).status).toBe(200);
    expect(handleResolveByCode(dir, () => true, code!, "1.2.3.4", () => false).status).toBe(404);
    expect(handleResolveByCode(dir, () => true, code!, "1.2.3.4", () => false).body)
      .toEqual({ error: "Room not found" });
  });
});

describe("إصدار غرف RTC من السيرفر", () => {
  const SIGNALING = "wss://example.test/ws/rtc/v2";

  it("يعيد واصفًا صالحًا ورمزًا يحل إليه", () => {
    const dir = new ShortCodeDirectory();
    const reg = createRtcRoomRegistration({ signalingUrl: SIGNALING, directory: dir });
    expect(reg.joinCode).toMatch(/^\d{6}$/);
    expect(reg.descriptor.signalingUrl).toBe(SIGNALING);
    expect(reg.descriptor.roomId).toBe(reg.roomId);
    expect(dir.resolve(reg.joinCode!)).toEqual(reg.descriptor);
  });

  it("واصفان متتاليان مختلفان ورمزان مختلفان", () => {
    const dir = new ShortCodeDirectory();
    const first = createRtcRoomRegistration({ signalingUrl: SIGNALING, directory: dir });
    const second = createRtcRoomRegistration({ signalingUrl: SIGNALING, directory: dir });
    expect(first.roomId).not.toBe(second.roomId);
    expect(first.joinCode).not.toBe(second.joinCode);
  });

  it("بدون دليل لا رمز (توافق قديم)", () => {
    const reg = createRtcRoomRegistration({ signalingUrl: SIGNALING });
    expect(reg.joinCode).toBeNull();
    expect(reg.descriptor.roomId).toBe(reg.roomId);
  });

  it("يرفض عنوان إشارة غير WSS نظيف", () => {
    const dir = new ShortCodeDirectory();
    for (const bad of ["https://example.test/ws/rtc/v2", "wss://example.test/other", "not-a-url"]) {
      expect(() => createRtcRoomRegistration({ signalingUrl: bad, directory: dir })).toThrow();
    }
  });
});
