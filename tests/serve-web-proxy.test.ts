import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer, get as httpGet } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

const root = process.cwd();
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function rawHttpGet(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ statusCode: number; headers: Record<string, string | string[] | undefined>; body: Buffer }>(
    (resolve, reject) => {
      const req = httpGet(url, { headers }, (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () =>
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
      });
      req.on("error", reject);
    },
  );
}

describe("scripts/serve-web.mjs /api reverse proxy", () => {
  it("proxies /api/* GET and POST requests while compressing static .js/.ttf and keeping Range 206 uncompressed", async () => {
    const webDir = mkdtempSync(join(tmpdir(), "tarneeb-serve-web-"));
    tempDirs.push(webDir);
    const largeJs = `export const payload = "${"tarneeb-".repeat(400)}";\n`;
    const largeTtf = Buffer.alloc(4096, 0x41);
    writeFileSync(join(webDir, "index.html"), "<html><body>tarneeb-shell</body></html>");
    writeFileSync(join(webDir, "app.js"), largeJs);
    writeFileSync(join(webDir, "font.ttf"), largeTtf);

    // Mock upstream Express API server
    const apiServer = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            method: req.method,
            url: req.url,
            host: req.headers.host,
            body: Buffer.concat(chunks).toString("utf8"),
          }),
        );
      });
    });

    await new Promise<void>((resolve) => apiServer.listen(0, "127.0.0.1", () => resolve()));
    const apiAddress = apiServer.address();
    const apiPort = typeof apiAddress === "object" && apiAddress ? apiAddress.port : 0;

    // Pick a free port for serve-web.mjs
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const probeAddr = probe.address();
    const webPort = typeof probeAddr === "object" && probeAddr ? probeAddr.port : 0;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const child = spawn(process.execPath, [join(root, "scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        WEB_DIST_DIR: webDir,
        WEB_HOST: "127.0.0.1",
        WEB_PORT: String(webPort),
        API_HOST: "127.0.0.1",
        API_PORT: String(apiPort),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("serve-web.mjs did not start in time")), 5000);
        child.stdout?.on("data", (buf: Buffer) => {
          if (buf.toString("utf8").includes("Web server listening")) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`serve-web.mjs exited early with code ${code}`));
        });
      });

      const htmlRes = await fetch(`http://127.0.0.1:${webPort}/`);
      expect(htmlRes.status).toBe(200);
      expect(await htmlRes.text()).toContain("tarneeb-shell");

      const gzipJs = await rawHttpGet(`http://127.0.0.1:${webPort}/app.js`, { "Accept-Encoding": "gzip" });
      expect(gzipJs.statusCode).toBe(200);
      expect(gzipJs.headers["content-encoding"]).toBe("gzip");
      expect(gzipJs.headers.vary).toBe("Accept-Encoding");
      expect(gzipJs.body.byteLength).toBeLessThan(Buffer.byteLength(largeJs));
      expect(gunzipSync(gzipJs.body).toString("utf8")).toBe(largeJs);

      const gzipTtf = await rawHttpGet(`http://127.0.0.1:${webPort}/font.ttf`, { "Accept-Encoding": "gzip" });
      expect(gzipTtf.statusCode).toBe(200);
      expect(gzipTtf.headers["content-encoding"]).toBe("gzip");
      expect(gzipTtf.headers.vary).toBe("Accept-Encoding");
      expect(gunzipSync(gzipTtf.body).equals(largeTtf)).toBe(true);

      const brJs = await rawHttpGet(`http://127.0.0.1:${webPort}/app.js`, { "Accept-Encoding": "br, gzip" });
      expect(brJs.statusCode).toBe(200);
      expect(brJs.headers["content-encoding"]).toBe("br");
      expect(brJs.headers.vary).toBe("Accept-Encoding");
      expect(brJs.body.byteLength).toBeLessThan(Buffer.byteLength(largeJs));
      expect(brotliDecompressSync(brJs.body).toString("utf8")).toBe(largeJs);

      const rangeJs = await rawHttpGet(`http://127.0.0.1:${webPort}/app.js`, {
        "Accept-Encoding": "br, gzip",
        Range: "bytes=0-3",
      });
      expect(rangeJs.statusCode).toBe(206);
      expect(rangeJs.headers["content-encoding"]).toBeUndefined();
      expect(rangeJs.headers["content-range"]).toBe(`bytes 0-3/${Buffer.byteLength(largeJs)}`);
      expect(rangeJs.body.toString("utf8")).toBe("expo");

      const getApiRes = await fetch(`http://127.0.0.1:${webPort}/api/trpc/tarneeb.getLeaderboard?batch=1`);
      expect(getApiRes.status).toBe(200);
      const getData = (await getApiRes.json()) as { method: string; url: string; host: string };
      expect(getData.method).toBe("GET");
      expect(getData.url).toBe("/api/trpc/tarneeb.getLeaderboard?batch=1");
      expect(getData.host).toBe(`127.0.0.1:${webPort}`);

      const postApiRes = await fetch(`http://127.0.0.1:${webPort}/api/trpc/tarneeb.saveProgress`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hello: "world" }),
      });
      expect(postApiRes.status).toBe(200);
      const postData = (await postApiRes.json()) as { method: string; body: string };
      expect(postData.method).toBe("POST");
      expect(postData.body).toBe('{"hello":"world"}');

      // Non-API POST still returns 405 Method Not Allowed
      const badPost = await fetch(`http://127.0.0.1:${webPort}/index.html`, { method: "POST" });
      expect(badPost.status).toBe(405);
    } finally {
      child.kill("SIGTERM");
      await new Promise<void>((resolve) => apiServer.close(() => resolve()));
    }
  });

  it("serves empty [] for /.well-known/assetlinks.json when env var is unset or malformed", async () => {
    const webDir = mkdtempSync(join(tmpdir(), "tarneeb-assetlinks-empty-"));
    tempDirs.push(webDir);
    writeFileSync(join(webDir, "index.html"), "<html><body>spa</body></html>");

    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const probeAddr = probe.address();
    const webPort = typeof probeAddr === "object" && probeAddr ? probeAddr.port : 0;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const child = spawn(process.execPath, [join(root, "scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        WEB_DIST_DIR: webDir,
        WEB_HOST: "127.0.0.1",
        WEB_PORT: String(webPort),
        ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS: "not-a-fingerprint,12:34",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("serve-web.mjs did not start in time")), 5000);
        child.stdout?.on("data", (buf: Buffer) => {
          if (buf.toString("utf8").includes("Web server listening")) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`serve-web.mjs exited early with code ${code}`));
        });
      });

      const res = await fetch(`http://127.0.0.1:${webPort}/.well-known/assetlinks.json`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(res.headers.get("cache-control")).toBe("public, max-age=300");
      expect(await res.json()).toEqual([]);

      const headRes = await fetch(`http://127.0.0.1:${webPort}/.well-known/assetlinks.json`, { method: "HEAD" });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("content-type")).toContain("application/json");
      expect(headRes.headers.get("content-length")).toBe("2");
    } finally {
      child.kill("SIGTERM");
    }
  });

  it("serves normalized deduplicated fingerprints for /.well-known/assetlinks.json when configured", async () => {
    const webDir = mkdtempSync(join(tmpdir(), "tarneeb-assetlinks-cfg-"));
    tempDirs.push(webDir);
    writeFileSync(join(webDir, "index.html"), "<html><body>spa</body></html>");

    const fpLower = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0")).join(":");
    const fpUpper = fpLower.toUpperCase();
    const fpSecond = Array.from({ length: 32 }, (_, i) => (i + 16).toString(16).padStart(2, "0")).join(":").toUpperCase();

    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", () => resolve()));
    const probeAddr = probe.address();
    const webPort = typeof probeAddr === "object" && probeAddr ? probeAddr.port : 0;
    await new Promise<void>((resolve) => probe.close(() => resolve()));

    const child = spawn(process.execPath, [join(root, "scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        WEB_DIST_DIR: webDir,
        WEB_HOST: "127.0.0.1",
        WEB_PORT: String(webPort),
        ANDROID_APP_PACKAGE_NAME: "com.app.tarneebarabic",
        ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS: `${fpLower}, bad-token ${fpUpper}\n${fpSecond}`,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("serve-web.mjs did not start in time")), 5000);
        child.stdout?.on("data", (buf: Buffer) => {
          if (buf.toString("utf8").includes("Web server listening")) {
            clearTimeout(timer);
            resolve();
          }
        });
        child.on("exit", (code) => {
          clearTimeout(timer);
          reject(new Error(`serve-web.mjs exited early with code ${code}`));
        });
      });

      const res = await fetch(`http://127.0.0.1:${webPort}/.well-known/assetlinks.json`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/json");
      expect(res.headers.get("cache-control")).toBe("public, max-age=300");
      expect(await res.json()).toEqual([
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: {
            namespace: "android_app",
            package_name: "com.app.tarneebarabic",
            sha256_cert_fingerprints: [fpUpper, fpSecond],
          },
        },
      ]);

      const headRes = await fetch(`http://127.0.0.1:${webPort}/.well-known/assetlinks.json`, { method: "HEAD" });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("content-type")).toContain("application/json");
    } finally {
      child.kill("SIGTERM");
    }
  });
});
