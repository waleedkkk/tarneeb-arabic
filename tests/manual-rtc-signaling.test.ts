import { describe, expect, it } from "vitest";

import {
  decodeManualRtcPayload,
  encodeManualRtcPayload,
  isManualRtcPayload,
  MANUAL_RTC_PAYLOAD_SCHEME,
} from "../lib/tarneeb/network/manual-rtc-signaling";

const offerFields = {
  kind: "offer" as const,
  sdp: "v=0\r\no=- 1 1 IN IP4 192.168.1.20\r\n",
  roomId: "room-qr-1",
  peerId: "host-1",
  secret: "manual-secret-12345678",
};

describe("حمولة المصافحة اليدوية (QR)", () => {
  it("ترميز وفك متبادلان بلا فقدان", () => {
    const payload = encodeManualRtcPayload(offerFields);
    expect(payload.startsWith("tarneeb://rtc-manual/")).toBe(true);
    const decoded = decodeManualRtcPayload(payload);
    expect(decoded).toEqual({ ...offerFields, version: 1 });
  });

  it("يرفض المخطط والنسخة والحمولة المقطوعة والحقول الناقصة", () => {
    expect(() => decodeManualRtcPayload("tarneeb://local?host=1.2.3.4")).toThrow();
    expect(() => decodeManualRtcPayload("tarneeb://rtc-manual/v1#!!not-base64!!")).toThrow();
    expect(() => decodeManualRtcPayload("")).toThrow();
    const noSecret = encodeManualRtcPayload({ ...offerFields, secret: "" });
    expect(() => decodeManualRtcPayload(noSecret)).toThrow();
    const noSdp = encodeManualRtcPayload({ ...offerFields, sdp: "" });
    expect(() => decodeManualRtcPayload(noSdp)).toThrow();
    expect(MANUAL_RTC_PAYLOAD_SCHEME).toBe("tarneeb://rtc-manual/");
  });

  it("يكشف حمولات المسار اليدوي من بصمتها فقط", () => {
    expect(isManualRtcPayload(encodeManualRtcPayload(offerFields))).toBe(true);
    expect(isManualRtcPayload("tarneeb://local?host=1.2.3.4")).toBe(false);
    expect(isManualRtcPayload("045821")).toBe(false);
    expect(isManualRtcPayload("")).toBe(false);
  });
});
