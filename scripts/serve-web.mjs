import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const root = resolve(process.env.WEB_DIST_DIR ?? "web-dist");
const port = Number(process.env.WEB_PORT ?? 8081);
const host = process.env.WEB_HOST ?? "0.0.0.0";
const types = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function safePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const relative = decoded === "/" ? "index.html" : decoded.replace(/^\/+/, "");
  const candidate = resolve(root, relative);
  return candidate === root || candidate.startsWith(`${root}${sep}`) ? candidate : null;
}

function cacheControl(pathname) {
  return pathname.startsWith("/_expo/static/") || pathname.startsWith("/assets/")
    ? "public, max-age=31536000, immutable"
    : "no-cache";
}

async function sendFile(response, status, filePath, pathname, method) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not-file");
    const body = await readFile(filePath);
    response.writeHead(status, {
      "Cache-Control": cacheControl(pathname),
      "Content-Length": body.byteLength,
      "Content-Type": types[extname(filePath)] ?? "application/octet-stream",
    });
    if (method === "HEAD") response.end();
    else response.end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

const server = createServer(async (request, response) => {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }
  const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const pathname = requestUrl.pathname;
  let filePath = safePath(pathname);
  if (!filePath) {
    response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Bad request");
    return;
  }
  try {
    const info = await stat(filePath);
    if (info.isDirectory()) filePath = resolve(filePath, "index.html");
    const hasExtension = extname(filePath) !== "";
    if (!hasExtension && (request.headers.accept ?? "").includes("text/html")) filePath = resolve(root, "index.html");
  } catch {
    if (!extname(filePath) && (request.headers.accept ?? "").includes("text/html")) filePath = resolve(root, "index.html");
  }
  await sendFile(response, 200, filePath, pathname, request.method);
});

server.listen(port, host, () => {
  console.log(`Web server listening on http://${host}:${port}`);
});
