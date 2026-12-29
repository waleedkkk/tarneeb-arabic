import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  ADMIN_SCOPE_TTL_MS,
  formatUpdatedAgoArabic,
  getScopeFreshness,
  getTabLastUpdatedAt,
  planScopeLoad,
} from "../admin-web/src/lib/scope-cache";
import {
  clearAdminServerCaches,
  getAdminServerCachesSummary,
  invalidateGameAdminConfigCache,
  setGameAdminConfigCacheForTests,
} from "../server/admin-db";
import { createSemanticChatClassifier } from "../server/chat-semantic-classifier";
import { DEFAULT_GAME_ADMIN_CONFIG } from "../shared/game-admin-config";

describe("admin client scope cache (TTL + SWR + freshness)", () => {
  it("classifies scopes into miss, fresh, and stale based on per-scope TTL", () => {
    const t0 = 1_700_000_000_000;
    expect(getScopeFreshness(undefined, "rooms", t0)).toBe("miss");
    expect(getScopeFreshness(t0, "rooms", t0 + ADMIN_SCOPE_TTL_MS.rooms - 1)).toBe("fresh");
    expect(getScopeFreshness(t0, "rooms", t0 + ADMIN_SCOPE_TTL_MS.rooms)).toBe("stale");
    expect(getScopeFreshness(t0, "config", t0 + 60_000)).toBe("fresh");
    expect(getScopeFreshness(t0, "config", t0 + ADMIN_SCOPE_TTL_MS.config)).toBe("stale");
  });

  it("plans silent background SWR revalidation for stale scopes and foreground load for misses or forced refreshes", () => {
    const t0 = 1_700_000_000_000;
    const loadedAt = new Map([
      ["rooms" as const, t0],
      ["config" as const, t0],
    ]);
    const inFlight = new Set<"rooms" | "config">();

    // Fresh: nothing to fetch
    const freshPlan = planScopeLoad(["rooms"], loadedAt, inFlight, { nowMs: t0 + 5_000 });
    expect(freshPlan.toFetch).toEqual([]);
    expect(freshPlan.isBackgroundRevalidate).toBe(false);

    // Stale: silent SWR background revalidate
    const stalePlan = planScopeLoad(["rooms"], loadedAt, inFlight, {
      nowMs: t0 + ADMIN_SCOPE_TTL_MS.rooms + 1000,
    });
    expect(stalePlan.toFetch).toEqual(["rooms"]);
    expect(stalePlan.isBackgroundRevalidate).toBe(true);

    // Miss + stale together: foreground load (not silent background)
    const mixedPlan = planScopeLoad(["rooms", "audit"], loadedAt, inFlight, {
      nowMs: t0 + ADMIN_SCOPE_TTL_MS.rooms + 1000,
    });
    expect(mixedPlan.toFetch).toEqual(["rooms", "audit"]);
    expect(mixedPlan.isBackgroundRevalidate).toBe(false);

    // Force refresh: foreground load even when fresh
    const forcedPlan = planScopeLoad(["config"], loadedAt, inFlight, {
      force: true,
      nowMs: t0 + 1_000,
    });
    expect(forcedPlan.toFetch).toEqual(["config"]);
    expect(forcedPlan.isBackgroundRevalidate).toBe(false);
  });

  it("formats tab last-updated timestamps cleanly in Arabic", () => {
    const t0 = 1_700_000_000_000;
    expect(getTabLastUpdatedAt(["users", "analytics"], { users: t0 + 5_000, analytics: t0 })).toBe(t0);
    expect(getTabLastUpdatedAt(["users"], {})).toBeNull();
    expect(formatUpdatedAgoArabic(null, t0)).toBeNull();
    expect(formatUpdatedAgoArabic(t0, t0 + 2_000)).toBe("محدَّث الآن");
    expect(formatUpdatedAgoArabic(t0, t0 + 24_000)).toBe("قبل 24ث");
    expect(formatUpdatedAgoArabic(t0, t0 + 185_000)).toBe("قبل 3د");
  });
});

describe("admin server caches summary and clear APIs", () => {
  it("reports warm config cache and clears targeted or all caches cleanly", () => {
    invalidateGameAdminConfigCache();
    expect(getAdminServerCachesSummary().items.find((i) => i.id === "config")?.warm).toBe(false);

    setGameAdminConfigCacheForTests(DEFAULT_GAME_ADMIN_CONFIG, 7);
    const warmSummary = getAdminServerCachesSummary();
    const cfgItem = warmSummary.items.find((i) => i.id === "config");
    expect(cfgItem?.warm).toBe(true);
    expect(cfgItem?.detail).toContain("v7");

    const cleared = clearAdminServerCaches("config");
    expect(cleared.scope).toBe("config");
    expect(cleared.summary.items.find((i) => i.id === "config")?.warm).toBe(false);
  });

  it("clears semantic classifier LRU cache via clearCache()", async () => {
    const vec = new Float32Array(16);
    vec[0] = 1;
    const classifier = createSemanticChatClassifier({
      embedTexts: async (texts) => texts.map(() => vec),
    });
    await classifier.classify("عبارة تجريبية للكاش", {
      semanticFallbackEnabled: true,
      semanticDailyLimit: 50,
      extraPhrases: {},
    });
    expect(classifier.getStatus().cacheSize).toBe(1);
    expect(classifier.clearCache()).toBe(1);
    expect(classifier.getStatus().cacheSize).toBe(0);
  });
});

describe("serve-web.mjs HTTP ETag and 304 Not Modified", () => {
  it("emits weak ETag and returns 304 Not Modified on matching If-None-Match for /admin/index.html", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "tarneeb-etag-"));
    const webDir = path.join(dir, "web");
    const adminDir = path.join(dir, "admin");
    const { mkdirSync } = await import("node:fs");
    mkdirSync(webDir, { recursive: true });
    mkdirSync(adminDir, { recursive: true });
    writeFileSync(path.join(webDir, "index.html"), "<html><body>game</body></html>", "utf8");
    writeFileSync(
      path.join(adminDir, "index.html"),
      `<html><body>${"admin-shell ".repeat(200)}</body></html>`,
      "utf8",
    );

    const port = 18080 + Math.floor(Math.random() * 1000);
    const child = spawn(process.execPath, [path.resolve("scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        WEB_DIST_DIR: webDir,
        ADMIN_DIST_DIR: adminDir,
        WEB_PORT: String(port),
        WEB_HOST: "127.0.0.1",
      },
      stdio: "ignore",
    });

    try {
      const waitReady = async () => {
        for (let i = 0; i < 40; i += 1) {
          try {
            const res = await fetch(`http://127.0.0.1:${port}/admin`);
            if (res.status === 200) return res;
          } catch {
            // wait for listen
          }
          await new Promise((r) => setTimeout(r, 75));
        }
        throw new Error("serve-web did not start in time");
      };

      const first = await waitReady();
      expect(first.status).toBe(200);
      expect(first.headers.get("cache-control")).toBe("no-cache");
      const etag = first.headers.get("etag");
      expect(etag).toMatch(/^W\/"[0-9a-f]+-[0-9a-f]+"$/i);
      expect(first.headers.get("last-modified")).toBeTruthy();

      const second = await fetch(`http://127.0.0.1:${port}/admin`, {
        headers: { "If-None-Match": etag! },
      });
      expect(second.status).toBe(304);
      expect(second.headers.get("etag")).toBe(etag);
      expect(await second.text()).toBe("");
    } finally {
      child.kill("SIGTERM");
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
