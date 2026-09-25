import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = process.cwd();
const generator = join(root, "scripts", "generate-precache-manifest.mjs");
const serviceWorker = readFileSync(join(root, "public", "sw.js"), "utf8");
const packageJson = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
  scripts: Record<string, string>;
  packageManager: string;
};
const webServer = readFileSync(join(root, "scripts", "serve-web.mjs"), "utf8");
const temporaryDirectories: string[] = [];

function createExport() {
  const directory = mkdtempSync(join(tmpdir(), "tarneeb-precache-"));
  temporaryDirectories.push(directory);
  mkdirSync(join(directory, "_expo"), { recursive: true });
  mkdirSync(join(directory, "api"), { recursive: true });
  mkdirSync(join(directory, "assets"), { recursive: true });
  mkdirSync(join(directory, "icons"), { recursive: true });
  writeFileSync(join(directory, "index.html"), "<html>shell</html>");
  writeFileSync(join(directory, "sw.js"), serviceWorker);
  writeFileSync(join(directory, "settings.html"), "<html>settings</html>");
  writeFileSync(join(directory, "manifest.webmanifest"), '{"name":"Tarneeb"}\n');
  writeFileSync(join(directory, "_expo", ".routes.json"), '{"redirects":[]}\n');
  writeFileSync(join(directory, "assets", "app.12345678.js"), "console.log('app');\n");
  writeFileSync(join(directory, "assets", "deal.mp3"), "audio");
  writeFileSync(join(directory, "icons", "close.hash@2x.png"), "png");
  writeFileSync(join(directory, "api", "config.json"), '{"network":true}');
  return directory;
}

function generate(directory: string) {
  execFileSync(process.execPath, [generator, directory], { encoding: "utf8" });
  return {
    manifest: JSON.parse(readFileSync(join(directory, "precache-manifest.json"), "utf8")) as {
      version: string;
      shell: string[];
      assets: string[];
    },
    serviceWorker: readFileSync(join(directory, "sw.js"), "utf8"),
  };
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { force: true, recursive: true });
});

describe("deterministic PWA precache manifest", () => {
  it("emits sorted shell/assets and patches the exported worker version", () => {
    const directory = createExport();
    const first = generate(directory);
    expect(first.manifest.shell).toEqual(["/index.html"]);
    expect(first.manifest.assets).toEqual([
      "/_expo/.routes.json",
      "/assets/app.12345678.js",
      "/assets/deal.mp3",
      "/icons/close.hash@2x.png",
      "/manifest.webmanifest",
    ]);
    expect(first.manifest.version).toMatch(/^[a-f0-9]{64}$/);
    expect(first.serviceWorker).toContain(`const CACHE_VERSION = "${first.manifest.version}";`);
  });

  it("keeps server and web output directories separate", () => {
    expect(packageJson.packageManager).toBe("pnpm@9.12.0");
    expect(packageJson.scripts.build).toContain("--outdir=dist");
    expect(packageJson.scripts["export:web"]).toContain("--output-dir web-dist");
    expect(packageJson.scripts["export:web"]).toContain("generate-precache-manifest.mjs web-dist");
    expect(webServer).toContain('WEB_DIST_DIR ?? "web-dist"');
  });

  it("is idempotent and changes only when exported content changes", () => {
    const directory = createExport();
    const first = generate(directory);
    const second = generate(directory);
    expect(second).toEqual(first);
    writeFileSync(join(directory, "assets", "app.12345678.js"), "console.log('changed');\n");
    const changed = generate(directory);
    expect(changed.manifest.version).not.toBe(first.manifest.version);
    expect(changed.serviceWorker).toContain(`const CACHE_VERSION = "${changed.manifest.version}";`);
  });
});
