import { describe, expect, it, vi } from "vitest";

import {
  chooseRtcDescriptor,
  isShortCode,
  resolveShortCode,
  resolveShortCodeAny,
} from "../lib/tarneeb/network/short-code";
import type { RoomDescriptor } from "../lib/tarneeb/network/room-descriptor";

const descriptor = (roomId: string, scope: "lan" | "rtc"): RoomDescriptor => ({
  protocol: "tarneeb-room",
  version: 2,
  roomId,
  signalingUrl: scope === "lan" ? "wss://example.test/ws/lan/v2" : "wss://example.test/ws/rtc/v2",
  secret: "0123456789abcdef0123456789abcdef",
  hostPeerId: "host-1",
});

describe("أكواد الدعوة القصيرة (عميل)", () => {
  it("يقبل 6 أرقام فقط", () => {
    expect(isShortCode("102873")).toBe(true);
    expect(isShortCode(" 102873 ")).toBe(true);
    for (const bad of ["", "12345", "1234567", "abcdef", "12a456", "../../.."]) {
      expect(isShortCode(bad)).toBe(false);
    }
  });

  it("يحل الرمز إلى الواصف وnull لأي فشل دون رمي", async () => {
    const ok = vi.fn(async () =>
      new Response(JSON.stringify({ descriptor: descriptor("room-a", "lan") }), { status: 200 }),
    );
    vi.stubGlobal("fetch", ok);
    try {
      expect(await resolveShortCode("https://example.test", "lan", "102873")).toEqual(descriptor("room-a", "lan"));
      expect(ok).toHaveBeenCalledWith(
        "https://example.test/api/lan/rooms/by-code/102873",
        expect.objectContaining({ method: "GET" }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
    for (const stub of [
      vi.fn(async () => new Response(JSON.stringify({ error: "Room not found" }), { status: 404 })),
      vi.fn(async () => { throw new Error("offline"); }),
      vi.fn(async () => new Response("not-json{{{", { status: 200 })),
      vi.fn(async () => new Response(JSON.stringify({ nope: 1 }), { status: 200 })),
    ]) {
      vi.stubGlobal("fetch", stub);
      try {
        expect(await resolveShortCode("https://example.test", "lan", "102873")).toBeNull();
      } finally {
        vi.unstubAllGlobals();
      }
    }
  });

  it("الحل المشترك يجرب lan قبل rtc", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        calls.push(String(url));
        if (String(url).includes("/api/lan/")) {
          return new Response(JSON.stringify({ error: "Room not found" }), { status: 404 });
        }
        return new Response(JSON.stringify({ descriptor: descriptor("room-r", "rtc") }), { status: 200 });
      }),
    );
    try {
      const resolved = await resolveShortCodeAny("https://example.test", "102873");
      expect(resolved).toEqual({ scope: "rtc", descriptor: descriptor("room-r", "rtc") });
      expect(calls[0]).toContain("/api/lan/rooms/by-code/");
      expect(calls[1]).toContain("/api/rtc/rooms/by-code/");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("طلب معلّق يُجهض بمهلة فيعيد null بدل التعليق", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: unknown, init?: { signal?: AbortSignal }) => {
        await new Promise<void>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        });
        throw new Error("unreachable");
      }),
    );
    try {
      await expect(resolveShortCode("https://example.test", "lan", "102873")).resolves.toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 15000);

  it("اختيار واصف RTC يفضل السيرفر ويعود للمولد محليًا", () => {
    const server = descriptor("room-s", "rtc");
    const fallback = descriptor("room-f", "rtc");
    expect(chooseRtcDescriptor(server, fallback)).toBe(server);
    expect(chooseRtcDescriptor(null, fallback)).toBe(fallback);
  });
});
