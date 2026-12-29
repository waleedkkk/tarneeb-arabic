import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  formatOfflineReadinessCopy,
  requestPersistentStorage,
  triggerFullPrecache,
} from "../lib/pwa/offline-readiness";

const ROOT = process.cwd();

describe("PWA offline readiness copy formatting", () => {
  it("formats ready state with persistent storage enabled", () => {
    const copy = formatOfflineReadinessCopy({
      status: "ready",
      cached: 172,
      total: 172,
      persisted: true,
      installed: true,
    });
    expect(copy.badgeLabel).toBe("جاهز للعب بدون إنترنت ✓");
    expect(copy.isReady).toBe(true);
    expect(copy.installLabel).toBe("مثبّت كتطبيق ✓");
    expect(copy.storageLabel).toBe("محمي من المسح التلقائي ✓");
    expect(copy.actionLabel).toBeNull();
  });

  it("offers storage protection action when ready but storage is not persisted yet", () => {
    const copy = formatOfflineReadinessCopy({
      status: "ready",
      cached: 172,
      total: 172,
      persisted: false,
      installed: false,
    });
    expect(copy.isReady).toBe(true);
    expect(copy.actionLabel).toBe("تفعيل حماية التخزين");
  });

  it("formats caching progress percentage and hides action button while running", () => {
    const copy = formatOfflineReadinessCopy({
      status: "caching",
      cached: 86,
      total: 172,
      persisted: null,
      installed: true,
    });
    expect(copy.badgeLabel).toBe("جارٍ الحفظ (50%)…");
    expect(copy.actionLabel).toBeNull();
    expect(copy.isReady).toBe(false);
  });

  it("formats partial state with eager offline preparation CTA", () => {
    const copy = formatOfflineReadinessCopy({
      status: "partial",
      cached: 24,
      total: 172,
      persisted: false,
      installed: false,
    });
    expect(copy.badgeLabel).toBe("محفوظ جزئيًا (24/172)");
    expect(copy.actionLabel).toBe("تجهيز كل الملفات أوفلاين الآن");
  });
});

describe("PWA persistent storage and eager precache triggers", () => {
  const g = globalThis as unknown as Record<string, unknown>;
  const savedWindow = g.window;

  afterEach(() => {
    if (savedWindow === undefined) delete g.window;
    else g.window = savedWindow;
  });

  it("returns null safely on SSR / Node without window", async () => {
    delete g.window;
    expect(await requestPersistentStorage()).toBeNull();
    expect(await triggerFullPrecache(true)).toBe(false);
  });

  it("skips persist() call when storage is already persisted", async () => {
    const persist = vi.fn(async () => true);
    const persisted = vi.fn(async () => true);
    g.window = {
      addEventListener: () => undefined,
      localStorage: { getItem: () => null, setItem: () => undefined },
      navigator: { storage: { persist, persisted } },
    };
    expect(await requestPersistentStorage()).toBe(true);
    expect(persisted).toHaveBeenCalledOnce();
    expect(persist).not.toHaveBeenCalled();
  });

  it("calls navigator.storage.persist() when not yet persisted and posts forced PRECACHE_ASSETS", async () => {
    const persist = vi.fn(async () => true);
    const persisted = vi.fn(async () => false);
    const postMessage = vi.fn();
    g.window = {
      addEventListener: () => undefined,
      localStorage: { getItem: () => null, setItem: () => undefined },
      navigator: {
        storage: { persist, persisted },
        serviceWorker: { controller: { postMessage } },
      },
    };
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledOnce();

    expect(await triggerFullPrecache(true)).toBe(true);
    expect(postMessage).toHaveBeenCalledWith({ type: "PRECACHE_ASSETS", force: true });
  });

  it("wires persistence and eager precache into usePwaInstall and renders PwaOfflineCard in Settings on web only", () => {
    const hookSrc = readFileSync(join(ROOT, "lib/pwa/use-pwa-install.ts"), "utf8");
    expect(hookSrc).toContain("requestPersistentStorage()");
    expect(hookSrc).toContain("triggerFullPrecache(true)");

    const settingsSrc = readFileSync(join(ROOT, "app/(tabs)/settings.tsx"), "utf8");
    expect(settingsSrc).toContain('Platform.OS === "web" && <PwaOfflineCard');
  });
});
