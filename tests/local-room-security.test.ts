import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "node", select: (map: Record<string, unknown>) => map.node },
}));

import { checkRoomCredentials } from "../lib/tarneeb/local-room-utils";
import {
  LOCAL_ROOM_MAX_BUFFER_BYTES,
  LOCAL_ROOM_MAX_MESSAGE_BYTES,
  parseChunk,
} from "../lib/tarneeb/local-room-transport";

const details = { host: "192.168.1.20", port: 42872, roomId: "045821", key: "K7QW2M9ZX4AB12CD" };

describe("فصل الهوية عن السر (BUG-02)", () => {
  it("الصحيح + الصحيح مقبول", () => {
    expect(checkRoomCredentials({ roomId: "045821", key: "K7QW2M9ZX4AB12CD" }, details)).toBe(true);
  });

  it("الصحيح + الخاطئ مرفوض", () => {
    expect(checkRoomCredentials({ roomId: "045821", key: "WRONG" }, details)).toBe(false);
  });

  it("الخاطئ + الصحيح مرفوض", () => {
    expect(checkRoomCredentials({ roomId: "999999", key: "K7QW2M9ZX4AB12CD" }, details)).toBe(false);
  });

  it("الخاطئ + الخاطئ مرفوض", () => {
    expect(checkRoomCredentials({ roomId: "999999", key: "WRONG" }, details)).toBe(false);
  });

  it("المفتاح الفارغ أو الغائب مرفوض حتى مع معرف صحيح", () => {
    expect(checkRoomCredentials({ roomId: "045821", key: "" }, details)).toBe(false);
    expect(checkRoomCredentials({ roomId: "045821" }, details)).toBe(false);
    expect(checkRoomCredentials({ roomId: "direct", key: "K7QW2M9ZX4AB12CD" }, details)).toBe(false);
  });

  it("معرف الغرفة وحده لا يكفي حتى لو ساوى المفتاح القديم", () => {
    // كان هذا هو الثغرة: roomId وحده يعبر. الآن يلزم سر مستقل.
    expect(checkRoomCredentials({ roomId: "045821", key: "045821" }, details)).toBe(false);
  });
});

describe("حدود مخزن TCP (BUG-13)", () => {
  it("رسالة صالحة تحت الحد تُقبل", () => {
    const received: unknown[] = [];
    const result = parseChunk('{"type":"hello"}\n', "", (m) => received.push(m));
    expect(result).toEqual({ remainder: "", violated: false });
    expect(received).toHaveLength(1);
  });

  it("الحزم المجزأة تُجمّع وتعمل طبيعيًا", () => {
    const received: unknown[] = [];
    const first = parseChunk('{"type":"hel', "", (m) => received.push(m));
    expect(first.violated).toBe(false);
    const second = parseChunk('lo"}\n{"type":"ping"}\npar', first.remainder, (m) => received.push(m));
    expect(second.violated).toBe(false);
    expect(received).toHaveLength(2);
    expect(second.remainder).toBe("par");
  });

  it("سطر ضخم مفرد يُرفض ويُصفَّر المخزن", () => {
    const received: unknown[] = [];
    const big = `{"type":"x","pad":"${"A".repeat(LOCAL_ROOM_MAX_MESSAGE_BYTES)}"}\n`;
    const result = parseChunk(big, "", (m) => received.push(m), {
      maxMessageBytes: LOCAL_ROOM_MAX_MESSAGE_BYTES,
      maxBufferBytes: LOCAL_ROOM_MAX_BUFFER_BYTES,
    });
    expect(result.violated).toBe(true);
    expect(result.remainder).toBe("");
    expect(received).toHaveLength(0);
  });

  it("فيض بلا سطر جديد يُكتشف ويُحمى الاتصال", () => {
    const received: unknown[] = [];
    let pending = "";
    let violated = false;
    const flood = "Z".repeat(100000);
    for (let i = 0; i < 20 && !violated; i++) {
      const result = parseChunk(flood, pending, (m) => received.push(m));
      violated = result.violated;
      pending = result.remainder;
    }
    expect(violated).toBe(true);
    expect(pending).toBe("");
    expect(received).toHaveLength(0);
  });

  it("JSON التالف يُتجاهل والسطور الفارغة تُتخطى", () => {
    const received: unknown[] = [];
    const result = parseChunk('\n{"type":"ok"}\n{broken\n', "", (m) => received.push(m));
    expect(result.violated).toBe(false);
    expect(received).toHaveLength(1);
  });
});
