import { describe, expect, it, vi } from "vitest";
import { createCorsMiddleware, parseCorsAllowedOrigins } from "../server/_core/cors";

function invokeCors(options: { origin?: string; method?: string; protocol?: string; host?: string }) {
  const headers: Record<string, string> = {};
  const req = {
    method: options.method ?? "GET",
    protocol: options.protocol ?? "https",
    get: (name: string) => name.toLowerCase() === "origin"
      ? options.origin
      : name.toLowerCase() === "host"
        ? options.host
        : undefined,
  } as never;
  const res = {
    vary: vi.fn(),
    setHeader: vi.fn((name: string, value: string) => { headers[name] = value; }),
    status: vi.fn(function (this: unknown) { return this; }),
    json: vi.fn(),
    sendStatus: vi.fn(),
  } as never;
  const next = vi.fn();
  createCorsMiddleware(new Set(["https://game.example.com"]))(req, res, next);
  return { headers, res: res as unknown as Record<string, ReturnType<typeof vi.fn>>, next };
}

describe("CORS security middleware", () => {
  it("parses exact HTTP(S) origins and ignores null/invalid values", () => {
    expect(parseCorsAllowedOrigins("https://game.example.com, http://localhost:8081, https://bad.example/path, null, bad-value")).toEqual(
      new Set(["https://game.example.com", "http://localhost:8081"]),
    );
  });

  it("reflects only an explicitly allowed origin and enables credentials for it", () => {
    const { headers, next } = invokeCors({ origin: "https://game.example.com" });
    expect(headers["Access-Control-Allow-Origin"]).toBe("https://game.example.com");
    expect(headers["Access-Control-Allow-Credentials"]).toBe("true");
    expect(next).toHaveBeenCalledOnce();
  });

  it("rejects an untrusted origin without emitting CORS permission headers", () => {
    const { headers, res, next } = invokeCors({ origin: "https://attacker.example" });
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "Origin not allowed" });
    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(next).not.toHaveBeenCalled();
  });

  it("answers an allowed preflight without invoking the route", () => {
    const { res, next } = invokeCors({ origin: "https://game.example.com", method: "OPTIONS" });
    expect(res.sendStatus).toHaveBeenCalledWith(204);
    expect(next).not.toHaveBeenCalled();
  });

  it("allows same-origin requests without requiring cross-origin configuration", () => {
    const headers: Record<string, string> = {};
    const req = { method: "POST", protocol: "https", get: (name: string) => name.toLowerCase() === "origin" ? "https://game.example.com" : "game.example.com" } as never;
    const res = { vary: vi.fn(), setHeader: vi.fn((name: string, value: string) => { headers[name] = value; }), status: vi.fn().mockReturnThis(), json: vi.fn(), sendStatus: vi.fn() } as never;
    const next = vi.fn();
    createCorsMiddleware(new Set())(req, res, next);
    expect(headers["Access-Control-Allow-Origin"]).toBe("https://game.example.com");
    expect(next).toHaveBeenCalledOnce();
  });
});
