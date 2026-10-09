import { describe, expect, it } from "vitest";
import type { Request } from "express";
import { getSessionCookieOptions } from "../server/_core/cookies";

describe("session cookie proxy trust", () => {
  it("does not trust a raw forwarded-proto header when Express does not trust the peer", () => {
    const request = {
      hostname: "api.example.com",
      secure: false,
      protocol: "http",
      headers: { "x-forwarded-proto": "https" },
    } as unknown as Request;
    expect(getSessionCookieOptions(request).secure).toBe(false);
  });

  it("uses Express secure state after a trusted proxy has been configured", () => {
    const request = {
      hostname: "api.example.com",
      secure: true,
      protocol: "https",
      headers: { "x-forwarded-proto": "https" },
    } as unknown as Request;
    expect(getSessionCookieOptions(request).secure).toBe(true);
  });
});
