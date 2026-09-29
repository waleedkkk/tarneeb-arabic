import { describe, expect, it } from "vitest";

import { generateShortCode } from "../server/game/short-code";
import { ShortCodeDirectory } from "../server/game/short-code-directory";
import type { RoomDescriptor } from "../lib/tarneeb/network/room-descriptor";

const descriptor = (roomId: string): RoomDescriptor => ({
  protocol: "tarneeb-room",
  version: 2,
  roomId,
  signalingUrl: "wss://example.test/ws/lan/v2",
  secret: "0123456789abcdef0123456789abcdef",
  hostPeerId: "host-1",
});

describe("دليل الرموز القصيرة للغرف", () => {
  it("يولد رمزًا من 6 أرقام فقط", () => {
    for (let i = 0; i < 20; i += 1) expect(generateShortCode()).toMatch(/^\d{6}$/);
  });

  it("الإصدار يعيد رمزًا يحل إلى نفس الواصف", () => {
    const dir = new ShortCodeDirectory();
    const code = dir.issue(descriptor("room-a"));
    expect(code).toMatch(/^\d{6}$/);
    expect(dir.resolve(code!)).toEqual(descriptor("room-a"));
  });

  it("200 رمزًا مُصدَرًا كلها فريدة", () => {
    const dir = new ShortCodeDirectory();
    const codes = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      const code = dir.issue(descriptor(`room-${i}`));
      expect(code).not.toBeNull();
      codes.add(code!);
    }
    expect(codes.size).toBe(200);
  });

  it("يرفض المدخلات غير الصالحة بصمت موحد (null)", () => {
    const dir = new ShortCodeDirectory();
    for (const bad of ["12", "abcdef", "1234567", "../../..", "", " 10287", "10287 "]) {
      expect(dir.resolve(bad)).toBeNull();
    }
  });

  it("المنتهية صلاحيتها لا تُحل", () => {
    let now = 1_000_000;
    const dir = new ShortCodeDirectory({ ttlMs: 60_000, now: () => now });
    const code = dir.issue(descriptor("room-a"));
    now += 60_001;
    expect(dir.resolve(code!)).toBeNull();
    expect(dir.size).toBe(0);
  });

  it("الممتلئ يرفض الإصدار الجديد", () => {
    const dir = new ShortCodeDirectory({ maxEntries: 2 });
    expect(dir.issue(descriptor("room-a"))).not.toBeNull();
    expect(dir.issue(descriptor("room-b"))).not.toBeNull();
    expect(dir.issue(descriptor("room-c"))).toBeNull();
  });

  it("الإلغاء برقم الغرفة يحذف الحل", () => {
    const dir = new ShortCodeDirectory();
    const code = dir.issue(descriptor("room-a"));
    dir.revokeByRoomId("room-a");
    expect(dir.resolve(code!)).toBeNull();
    expect(dir.size).toBe(0);
  });
});
