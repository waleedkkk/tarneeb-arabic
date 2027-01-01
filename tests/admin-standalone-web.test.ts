import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import { parseTabFromPathname, tabToPathname } from "../admin-web/src/lib/routing";
import { MAX_ADMIN_ENTRY_GZIP_BYTES, buildAdminWeb } from "../scripts/build-admin-web.mjs";

const root = process.cwd();
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not allocate port"));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

function classify(changedLines: string): string {
  return execFileSync("bash", [join(root, "scripts/classify-deploy-mode.sh"), "--event", "push"], {
    input: changedLines,
    encoding: "utf8",
  }).trim();
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Standalone /admin web app contracts", () => {
  it("builds under budget with zero react-native/expo-router leakage and all 10 lazy chunks split", async () => {
    const outDir = makeTempDir("tarneeb-admin-build-");
    const manifest = await buildAdminWeb(outDir);

    expect(manifest.entryJs).toMatch(/^assets\/admin-[A-Z0-9]+\.js$/);
    expect(manifest.entryCss).toMatch(/^assets\/admin-[A-Z0-9]+\.css$/);
    expect(manifest.initialJsGzipBytes).toBeGreaterThan(0);
    expect(manifest.initialJsGzipBytes).toBeLessThan(140 * 1024);
    expect(manifest.initialJsGzipBytes).toBeLessThanOrEqual(MAX_ADMIN_ENTRY_GZIP_BYTES);

    const html = readFileSync(join(outDir, "index.html"), "utf8");
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('<div id="admin-root">');
    expect(html).toContain(`/admin/${manifest.entryJs}`);
    expect(html).toContain('<link rel="modulepreload"');

    const expectedLazyNames = [
      "AnalyticsTab",
      "AuditTab",
      "RoomsTab",
      "PlayerDetailDrawer",
      "GameConfigTab",
      "UiBrandingTab",
      "AudioMediaTab",
      "ProgressionTab",
      "ContentPersonasTab",
      "SystemHistoryTab",
    ];
    for (const lazyName of expectedLazyNames) {
      expect(
        manifest.chunks.some((chunk: string) => chunk.includes(`chunk-${lazyName}-`)),
        `Expected lazy chunk for ${lazyName}`,
      ).toBe(true);
      expect(
        manifest.initialJsFiles.some((file: string) => file.includes(lazyName)),
        `Lazy chunk ${lazyName} must not enter initialJsFiles`,
      ).toBe(false);
    }

    // Verify no react-native, expo-router, or zod leaked into initial static JS files
    for (const file of manifest.initialJsFiles) {
      const content = readFileSync(join(outDir, file), "utf8");
      expect(content, file).not.toContain("react-native");
      expect(content, file).not.toContain("expo-router");
      expect(content, file).not.toContain("ZodError");
    }

    for (const file of manifest.chunks.filter((c: string) => c.endsWith(".js"))) {
      const content = readFileSync(join(outDir, file), "utf8");
      expect(content, file).not.toContain("react-native");
      expect(content, file).not.toContain("expo-router");
    }
  }, 30_000);

  it("maps /admin URL paths to tab IDs and back consistently", () => {
    expect(parseTabFromPathname("/admin")).toBe("users");
    expect(parseTabFromPathname("/admin/")).toBe("users");
    expect(parseTabFromPathname("/admin/analytics")).toBe("analytics");
    expect(parseTabFromPathname("/admin/audio")).toBe("audio");
    expect(parseTabFromPathname("/admin/nonexistent")).toBe("users");

    expect(tabToPathname("users")).toBe("/admin");
    expect(tabToPathname("analytics")).toBe("/admin/analytics");
    expect(tabToPathname("audio")).toBe("/admin/audio");
  });

  it("isolates /admin from the game service worker and precache manifest", () => {
    const sw = readFileSync(join(root, "public/sw.js"), "utf8");
    const precache = readFileSync(join(root, "scripts/generate-precache-manifest.mjs"), "utf8");
    const nav = readFileSync(join(root, "lib/admin-navigation.ts"), "utf8");

    expect(sw).toMatch(/NETWORK_ONLY_PREFIXES\s*=\s*\[[^\]]*"\/admin"/);
    expect(precache).toMatch(/NETWORK_ONLY_PREFIXES\s*=\s*\[[^\]]*"\/admin"/);
    expect(nav).toContain('window.location.assign("/admin")');
    expect(nav).toContain("resolveStandaloneAdminUrl");
  });

  it("serves standalone /admin, SPA deep links, immutable assets, blocks traversal, and preserves game root", async () => {
    const adminDir = makeTempDir("tarneeb-serve-admin-");
    const gameDir = makeTempDir("tarneeb-serve-game-");
    mkdirSync(gameDir, { recursive: true });
    writeFileSync(join(gameDir, "index.html"), "<!doctype html><html><body>GAME_SHELL</body></html>", "utf8");

    const manifest = await buildAdminWeb(adminDir);
    const port = await getFreePort();
    const proc = spawn("node", [join(root, "scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        ADMIN_DIST_DIR: adminDir,
        WEB_DIST_DIR: gameDir,
        WEB_PORT: String(port),
        WEB_HOST: "127.0.0.1",
      },
      stdio: "ignore",
    });

    try {
      const base = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          const r = await fetch(`${base}/`);
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {
          // retry until listening
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(ready).toBe(true);

      const gameRes = await fetch(`${base}/`, { headers: { Accept: "text/html" } });
      expect(gameRes.status).toBe(200);
      expect(await gameRes.text()).toContain("GAME_SHELL");

      const adminRes = await fetch(`${base}/admin`, { headers: { Accept: "text/html" } });
      expect(adminRes.status).toBe(200);
      const adminHtml = await adminRes.text();
      expect(adminHtml).toContain(`/admin/${manifest.entryJs}`);
      expect(adminHtml).toContain("/admin/fonts/IBMPlexSansArabic_400Regular.woff2");
      expect(adminHtml).not.toContain("fonts.googleapis.com");
      expect(adminHtml).not.toContain("GAME_SHELL");

      const deepRes = await fetch(`${base}/admin/analytics`, { headers: { Accept: "text/html" } });
      expect(deepRes.status).toBe(200);
      expect(await deepRes.text()).toContain(`/admin/${manifest.entryJs}`);

      const fontRes = await fetch(`${base}/admin/fonts/IBMPlexSansArabic_400Regular.woff2`);
      expect(fontRes.status).toBe(200);
      expect(fontRes.headers.get("content-type") ?? "").toContain("font/woff2");
      expect(fontRes.headers.get("cache-control") ?? "").toContain("immutable");

      const assetRes = await fetch(`${base}/admin/${manifest.entryJs}`);
      expect(assetRes.status).toBe(200);
      expect(assetRes.headers.get("cache-control") ?? "").toContain("immutable");

      const traversalRes = await fetch(`${base}/admin/%2e%2e/package.json`);
      expect([400, 404]).toContain(traversalRes.status);
    } finally {
      proc.kill("SIGTERM");
    }
  }, 30_000);

  it("classifies admin-only pushes as admin-fast and configures admin-deploy-vps in ci.yml", () => {
    expect(classify("admin-web/src/App.tsx\n")).toBe("admin-fast");
    expect(classify("admin-web/src/App.tsx\napp/(tabs)/index.tsx\n")).toBe("fast");
    expect(classify("scripts/build-admin-web.mjs\n")).toBe("rebuild");

    const ci = readFileSync(join(root, ".github/workflows/ci.yml"), "utf8");
    const idx = ci.indexOf("  admin-deploy-vps:");
    expect(idx).toBeGreaterThan(-1);
    const job = ci.slice(idx);
    expect(job).toContain("needs.verify.outputs.deploy_mode == 'admin-fast'");
    expect(job).toContain("group: tarneeb-vps-production");
    expect(job).toContain("export COMPOSE_BAKE=false");
    expect(job).toContain("docker compose run -T --rm --no-deps tarneeb-app pnpm export:admin:atomic </dev/null");
    expect(job).toContain("if: always()");
    expect(job).toContain("tarneeb-vps-key");
  });
});
