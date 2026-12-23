import { createServer, request as httpRequest } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";

const root = resolve(process.env.WEB_DIST_DIR ?? "web-dist");
const port = Number(process.env.WEB_PORT ?? 8081);
const host = process.env.WEB_HOST ?? "0.0.0.0";
const apiHost = process.env.API_HOST ?? "127.0.0.1";
const apiPort = Number(process.env.API_PORT ?? process.env.PORT ?? 3000);
const types = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ttf": "font/ttf",
  ".wav": "audio/wav",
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

function isApiPath(pathname) {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function proxyApiRequest(request, response) {
  const upstream = httpRequest(
    {
      hostname: apiHost,
      port: apiPort,
      path: request.url ?? "/api",
      method: request.method,
      headers: {
        ...request.headers,
        "x-forwarded-host": request.headers["x-forwarded-host"] ?? request.headers.host ?? "",
        "x-forwarded-proto": request.headers["x-forwarded-proto"] ?? "http",
      },
    },
    (upstreamResponse) => {
      response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
      upstreamResponse.pipe(response);
    },
  );

  upstream.setTimeout(30_000, () => {
    upstream.destroy(new Error("Upstream API timeout"));
  });

  upstream.on("error", () => {
    if (!response.headersSent) {
      response.writeHead(502, { "Content-Type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ error: "API server unavailable" }));
    } else {
      response.end();
    }
  });

  request.on("aborted", () => {
    upstream.destroy();
  });

  request.pipe(upstream);
}

async function sendFile(request, response, status, filePath, pathname, method) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not-file");
    const body = await readFile(filePath);
    const total = body.byteLength;
    const contentType = types[extname(filePath)] ?? "application/octet-stream";
    const rangeHeader = typeof request.headers.range === "string" ? request.headers.range : "";
    const rangeMatch = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (rangeMatch && total > 0) {
      const start = rangeMatch[1] === "" ? Math.max(0, total - Number(rangeMatch[2])) : Number(rangeMatch[1]);
      const end = rangeMatch[2] === "" ? total - 1 : Math.min(total - 1, Number(rangeMatch[2]));
      if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= total) {
        response.writeHead(416, { "Content-Range": `bytes */${total}` });
        response.end();
        return;
      }
      const slice = body.subarray(start, end + 1);
      response.writeHead(206, {
        "Accept-Ranges": "bytes",
        "Cache-Control": cacheControl(pathname),
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": slice.byteLength,
        "Content-Type": contentType,
      });
      if (method === "HEAD") response.end();
      else response.end(slice);
      return;
    }
    response.writeHead(status, {
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheControl(pathname),
      "Content-Length": total,
      "Content-Type": contentType,
    });
    if (method === "HEAD") response.end();
    else response.end(body);
  } catch {
    response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    response.end("Not found");
  }
}

const server = createServer(async (request, response) => {
  const requestUrl = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  const pathname = requestUrl.pathname;
  if (isApiPath(pathname)) {
    proxyApiRequest(request, response);
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { Allow: "GET, HEAD" });
    response.end();
    return;
  }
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
  await sendFile(request, response, 200, filePath, pathname, request.method);
});

server.listen(port, host, () => {
  console.log(`Web server listening on http://${host}:${port} (proxying /api -> http://${apiHost}:${apiPort})`);
});
