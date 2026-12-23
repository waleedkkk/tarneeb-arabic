import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const root = process.cwd();
const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("scripts/serve-web.mjs /api reverse proxy", () => {
  it("proxies /api/* GET and POST requests to the co-located API server while serving static files", async () => {
    const webDir = mkdtempSync(join(tmpdir(), "tarneeb-serve-web-"));
    tempDirs.push(webDir);
    writeFileSync(join(webDir, "index.html"), "<html><body>tarneeb-shell</body></html>");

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
});
