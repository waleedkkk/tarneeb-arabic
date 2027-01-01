import { createServer, request as httpRequest } from "node:http";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { brotliCompressSync, constants as zlibConstants, gzipSync } from "node:zlib";

const root = resolve(process.env.WEB_DIST_DIR ?? "web-dist");
const adminRoot = resolve(process.env.ADMIN_DIST_DIR ?? "admin-dist");
const port = Number(process.env.WEB_PORT ?? 8081);
const host = process.env.WEB_HOST ?? "0.0.0.0";
const apiHost = process.env.API_HOST ?? "127.0.0.1";
const apiPort = Number(process.env.API_PORT ?? process.env.PORT ?? 3000);
const androidAppPackageName = (process.env.ANDROID_APP_PACKAGE_NAME ?? "com.app.tarneebarabic").trim() || "com.app.tarneebarabic";
const ANDROID_SHA256_FINGERPRINT_RE = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/i;
function parseAndroidSha256Fingerprints(raw) {
  if (typeof raw !== "string" || raw.trim() === "") return [];
  const seen = new Set();
  for (const token of raw.split(/[\s,]+/)) {
    const clean = token.trim().toUpperCase();
    if (ANDROID_SHA256_FINGERPRINT_RE.test(clean)) {
      seen.add(clean);
    }
  }
  return [...seen];
}
const androidSha256Fingerprints = parseAndroidSha256Fingerprints(process.env.ANDROID_APP_LINKS_SHA256_CERT_FINGERPRINTS);
const androidAssetLinksJson = androidSha256Fingerprints.length > 0
  ? JSON.stringify([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: androidAppPackageName,
          sha256_cert_fingerprints: androidSha256Fingerprints,
        },
      },
    ])
  : null;
const COMPRESSIBLE_EXTENSIONS = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".svg",
  ".ttf",
  ".txt",
  ".webmanifest",
  ".xml",
]);
const MIN_COMPRESS_BYTES = 1024;
const MAX_COMPRESSED_CACHE_ENTRIES = 192;
const compressedCache = new Map();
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

function acceptsEncoding(header, target) {
  const tokens = header.toLowerCase().split(",");
  for (const token of tokens) {
    const parts = token.trim().split(";").map((part) => part.trim());
    if (parts[0] !== target) continue;
    const qPart = parts.slice(1).find((part) => part.startsWith("q="));
    if (!qPart) return true;
    const quality = Number(qPart.slice(2));
    return Number.isFinite(quality) && quality > 0;
  }
  return false;
}

function selectEncoding(acceptEncodingHeader) {
  if (typeof acceptEncodingHeader !== "string" || acceptEncodingHeader.trim() === "") return null;
  if (acceptsEncoding(acceptEncodingHeader, "br")) return "br";
  if (acceptsEncoding(acceptEncodingHeader, "gzip")) return "gzip";
  return null;
}

function getCachedCompressed(cacheKey) {
  const cached = compressedCache.get(cacheKey);
  if (!cached) return null;
  compressedCache.delete(cacheKey);
  compressedCache.set(cacheKey, cached);
  return cached;
}

function compressBody(cacheKey, body, encoding) {
  const cached = getCachedCompressed(cacheKey);
  if (cached) return cached;
  const compressed =
    encoding === "br"
      ? brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 5 } })
      : gzipSync(body, { level: 6 });
  if (compressedCache.size >= MAX_COMPRESSED_CACHE_ENTRIES) {
    const oldestKey = compressedCache.keys().next().value;
    if (oldestKey !== undefined) compressedCache.delete(oldestKey);
  }
  compressedCache.set(cacheKey, compressed);
  return compressed;
}

function streamFileResponse(request, response, status, headers, filePath, options) {
  const stream = createReadStream(filePath, options);
  const destroyStream = () => {
    if (!stream.destroyed) stream.destroy();
  };
  const detach = () => {
    request.removeListener("aborted", destroyStream);
    response.removeListener("close", destroyStream);
  };
  request.once("aborted", destroyStream);
  response.once("close", destroyStream);
  stream.once("open", () => {
    if (!response.headersSent && !response.writableEnded) {
      response.writeHead(status, headers);
    }
    stream.pipe(response);
  });
  stream.once("close", detach);
  stream.once("error", () => {
    detach();
    if (!response.headersSent && !response.writableEnded) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    } else if (!response.writableEnded) {
      response.destroy();
    }
  });
}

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

function isAdminPath(pathname) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

function safeAdminPath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const sub = decoded === "/admin" || decoded === "/admin/"
    ? "index.html"
    : decoded.slice("/admin".length).replace(/^\/+/, "");
  const candidate = resolve(adminRoot, sub);
  return candidate === adminRoot || candidate.startsWith(`${adminRoot}${sep}`) ? candidate : null;
}

function cacheControl(pathname) {
  if (
    pathname.startsWith("/_expo/static/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/admin/assets/") ||
    pathname.startsWith("/admin/fonts/")
  ) {
    return "public, max-age=31536000, immutable";
  }
  if (pathname.startsWith("/admin/sounds/")) {
    return "public, max-age=86400";
  }
  return "no-cache";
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

function buildWeakEtag(info) {
  return `W/"${info.size.toString(16)}-${Math.floor(info.mtimeMs).toString(16)}"`;
}

function matchesIfNoneMatch(headerValue, etag) {
  if (typeof headerValue !== "string" || headerValue.trim() === "") return false;
  const trimmed = headerValue.trim();
  if (trimmed === "*") return true;
  const bareTarget = etag.replace(/^W\//i, "");
  return trimmed.split(",").some((token) => {
    const clean = token.trim();
    return clean === etag || clean.replace(/^W\//i, "") === bareTarget;
  });
}

async function sendFile(request, response, status, filePath, pathname, method) {
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error("not-file");
    const total = info.size;
    const ext = extname(filePath).toLowerCase();
    const contentType = types[ext] ?? "application/octet-stream";
    const cacheHeader = cacheControl(pathname);
    const etag = buildWeakEtag(info);
    const lastModified = info.mtime.toUTCString();
    const rangeHeader = typeof request.headers.range === "string" ? request.headers.range : "";
    const rangeMatch = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    const isCompressible = total >= MIN_COMPRESS_BYTES && COMPRESSIBLE_EXTENSIONS.has(ext);

    if (status === 200 && !rangeMatch && matchesIfNoneMatch(request.headers["if-none-match"], etag)) {
      const notModifiedHeaders = {
        "Cache-Control": cacheHeader,
        ETag: etag,
        "Last-Modified": lastModified,
      };
      if (isCompressible) notModifiedHeaders.Vary = "Accept-Encoding";
      response.writeHead(304, notModifiedHeaders);
      response.end();
      return;
    }

    if (rangeMatch) {
      if (total === 0) {
        response.writeHead(416, { "Content-Range": "bytes */0" });
        response.end();
        return;
      }
      const hasStart = rangeMatch[1] !== "";
      const hasEnd = rangeMatch[2] !== "";
      let start;
      let end;
      if (!hasStart && !hasEnd) {
        response.writeHead(416, { "Content-Range": `bytes */${total}` });
        response.end();
        return;
      }
      if (!hasStart) {
        const suffixLen = Number(rangeMatch[2]);
        if (!Number.isInteger(suffixLen) || suffixLen <= 0) {
          response.writeHead(416, { "Content-Range": `bytes */${total}` });
          response.end();
          return;
        }
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      } else {
        start = Number(rangeMatch[1]);
        end = hasEnd ? Math.min(total - 1, Number(rangeMatch[2])) : total - 1;
      }
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > end || start >= total) {
        response.writeHead(416, { "Content-Range": `bytes */${total}` });
        response.end();
        return;
      }
      const sliceHeaders = {
        "Accept-Ranges": "bytes",
        "Cache-Control": cacheHeader,
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": end - start + 1,
        "Content-Type": contentType,
        ETag: etag,
        "Last-Modified": lastModified,
      };
      if (method === "HEAD") {
        response.writeHead(206, sliceHeaders);
        response.end();
      } else {
        streamFileResponse(request, response, 206, sliceHeaders, filePath, { start, end });
      }
      return;
    }

    if (status === 200 && isCompressible) {
      const encoding = selectEncoding(request.headers["accept-encoding"]);
      if (encoding) {
        const sidecarPath = `${filePath}.${encoding === "br" ? "br" : "gz"}`;
        try {
          const sidecarInfo = await stat(sidecarPath);
          if (
            sidecarInfo.isFile() &&
            sidecarInfo.size > 0 &&
            sidecarInfo.size < total &&
            sidecarInfo.mtimeMs >= info.mtimeMs - 5_000
          ) {
            const sidecarHeaders = {
              "Cache-Control": cacheHeader,
              "Content-Encoding": encoding,
              "Content-Length": sidecarInfo.size,
              "Content-Type": contentType,
              ETag: etag,
              "Last-Modified": lastModified,
              Vary: "Accept-Encoding",
            };
            if (method === "HEAD") {
              response.writeHead(status, sidecarHeaders);
              response.end();
            } else {
              streamFileResponse(request, response, status, sidecarHeaders, sidecarPath);
            }
            return;
          }
        } catch {
          // لا يوجد ملف مضغوط مسبقًا — ننتقل للضغط اللحظي مع الكاش
        }
        const cacheKey = `${filePath}:${info.mtimeMs}:${info.size}:${encoding}`;
        let compressed = getCachedCompressed(cacheKey);
        if (!compressed) {
          const body = await readFile(filePath);
          compressed = compressBody(cacheKey, body, encoding);
        }
        if (compressed.byteLength < total) {
          response.writeHead(status, {
            "Cache-Control": cacheHeader,
            "Content-Encoding": encoding,
            "Content-Length": compressed.byteLength,
            "Content-Type": contentType,
            ETag: etag,
            "Last-Modified": lastModified,
            Vary: "Accept-Encoding",
          });
          if (method === "HEAD") response.end();
          else response.end(compressed);
          return;
        }
      }
    }

    const headers = {
      "Accept-Ranges": "bytes",
      "Cache-Control": cacheHeader,
      "Content-Length": total,
      "Content-Type": contentType,
      ETag: etag,
      "Last-Modified": lastModified,
    };
    if (isCompressible) headers.Vary = "Accept-Encoding";
    if (method === "HEAD") {
      response.writeHead(status, headers);
      response.end();
    } else {
      streamFileResponse(request, response, status, headers, filePath);
    }
  } catch {
    if (!response.headersSent && !response.writableEnded) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
    }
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
  if (pathname === "/.well-known/assetlinks.json") {
    if (androidAssetLinksJson) {
      const body = Buffer.from(androidAssetLinksJson, "utf8");
      response.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "Content-Length": body.byteLength,
      });
      if (request.method === "HEAD") response.end();
      else response.end(body);
      return;
    }
    const staticAssetLinks = safePath(pathname);
    if (staticAssetLinks) {
      try {
        const info = await stat(staticAssetLinks);
        if (info.isFile()) {
          await sendFile(request, response, 200, staticAssetLinks, pathname, request.method);
          return;
        }
      } catch {
        // Fallback to empty Digital Asset Links array below.
      }
    }
    const emptyBody = Buffer.from("[]", "utf8");
    response.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
      "Content-Length": emptyBody.byteLength,
    });
    if (request.method === "HEAD") response.end();
    else response.end(emptyBody);
    return;
  }
  if (isAdminPath(pathname)) {
    const adminIndexPath = resolve(adminRoot, "index.html");
    let hasAdminBuild = false;
    try {
      const idxInfo = await stat(adminIndexPath);
      hasAdminBuild = idxInfo.isFile();
    } catch {
      hasAdminBuild = false;
    }
    if (hasAdminBuild) {
      if (pathname === "/admin" || pathname === "/admin/") {
        await sendFile(request, response, 200, adminIndexPath, pathname, request.method);
        return;
      }
      const adminFilePath = safeAdminPath(pathname);
      if (!adminFilePath) {
        response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        response.end("Bad request");
        return;
      }
      let targetPath = adminFilePath;
      try {
        const info = await stat(targetPath);
        if (info.isDirectory()) targetPath = resolve(targetPath, "index.html");
        else if (!info.isFile()) throw new Error("not-file");
      } catch {
        if (!extname(targetPath) && (request.headers.accept ?? "").includes("text/html")) {
          targetPath = adminIndexPath;
        } else {
          response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          response.end("Not found");
          return;
        }
      }
      await sendFile(request, response, 200, targetPath, pathname, request.method);
      return;
    }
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

function isWsProxyPath(pathname) {
  return pathname === "/ws" || pathname === "/ws/lobby";
}

function proxyWsUpgrade(request, clientSocket, head) {
  let pathname = "/";
  try {
    pathname = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`).pathname;
  } catch {
    clientSocket.destroy();
    return;
  }

  if (!isWsProxyPath(pathname)) {
    clientSocket.destroy();
    return;
  }

  const upstream = httpRequest({
    hostname: apiHost,
    port: apiPort,
    path: request.url ?? pathname,
    method: "GET",
    headers: {
      ...request.headers,
      "x-forwarded-host": request.headers["x-forwarded-host"] ?? request.headers.host ?? "",
      "x-forwarded-proto": request.headers["x-forwarded-proto"] ?? "http",
    },
  });

  upstream.setTimeout(10_000, () => {
    upstream.destroy(new Error("Upstream WS upgrade timeout"));
  });

  const cleanup = (upstreamSocket) => {
    try {
      if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
    } catch {
      // ignore close errors
    }
    try {
      if (!clientSocket.destroyed) clientSocket.destroy();
    } catch {
      // ignore close errors
    }
  };

  upstream.on("upgrade", (upstreamResponse, upstreamSocket, upstreamHead) => {
    upstream.setTimeout(0);
    upstreamSocket.setTimeout(0);
    const statusLine = `HTTP/${upstreamResponse.httpVersion || "1.1"} ${upstreamResponse.statusCode ?? 101} ${upstreamResponse.statusMessage ?? "Switching Protocols"}\r\n`;
    const headerLines = [];
    const rawHeaders = upstreamResponse.rawHeaders ?? [];
    for (let i = 0; i < rawHeaders.length; i += 2) {
      headerLines.push(`${rawHeaders[i]}: ${rawHeaders[i + 1]}\r\n`);
    }
    clientSocket.write(`${statusLine}${headerLines.join("")}\r\n`);
    if (upstreamHead && upstreamHead.length > 0) {
      clientSocket.write(upstreamHead);
    }
    if (head && head.length > 0) {
      upstreamSocket.write(head);
    }
    upstreamSocket.pipe(clientSocket);
    clientSocket.pipe(upstreamSocket);

    upstreamSocket.on("error", () => cleanup(upstreamSocket));
    clientSocket.on("error", () => cleanup(upstreamSocket));
    upstreamSocket.on("close", () => cleanup(upstreamSocket));
    clientSocket.on("close", () => cleanup(upstreamSocket));
  });

  upstream.on("response", (upstreamResponse) => {
    if (clientSocket.writable) {
      const code = upstreamResponse.statusCode ?? 502;
      const msg = upstreamResponse.statusMessage ?? "Bad Gateway";
      clientSocket.write(`HTTP/1.1 ${code} ${msg}\r\nConnection: close\r\n\r\n`);
    }
    clientSocket.destroy();
    upstreamResponse.resume();
  });

  upstream.on("error", () => {
    if (clientSocket.writable) {
      clientSocket.write("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    }
    clientSocket.destroy();
  });

  clientSocket.on("error", () => {
    upstream.destroy();
  });

  upstream.end();
}

server.on("upgrade", proxyWsUpgrade);

server.listen(port, host, () => {
  console.log(`Web server listening on http://${host}:${port} (proxying /api, /ws, /ws/lobby -> http://${apiHost}:${apiPort})`);
});
