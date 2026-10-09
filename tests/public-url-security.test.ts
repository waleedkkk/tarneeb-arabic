import { describe, expect, it } from "vitest";
import { buildPublicWssUrl } from "../server/_core/public-url";

describe("public WSS URL configuration", () => {
  it("builds a secure endpoint from a fixed public HTTPS origin", () => {
    expect(buildPublicWssUrl("https://api.example.com", "/ws/rtc/v2"))
      .toBe("wss://api.example.com/ws/rtc/v2");
  });

  it("rejects insecure, credential-bearing, or path-bearing base URLs", () => {
    expect(buildPublicWssUrl("http://api.example.com", "/ws/rtc/v2")).toBeNull();
    expect(buildPublicWssUrl("https://user:pass@api.example.com", "/ws/rtc/v2")).toBeNull();
    expect(buildPublicWssUrl("https://api.example.com/base", "/ws/rtc/v2")).toBeNull();
  });

  it("rejects paths that could escape or alter the configured endpoint", () => {
    expect(buildPublicWssUrl("https://api.example.com", "//attacker.example/ws")).toBeNull();
    expect(buildPublicWssUrl("https://api.example.com", "/ws?next=https://attacker.example")).toBeNull();
  });
});
