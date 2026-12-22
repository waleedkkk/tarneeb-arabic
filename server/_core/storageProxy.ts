import type { Express, Request, RequestHandler } from "express";
import { ENV } from "./env";
import { sdk } from "./sdk";

export const MAX_STORAGE_KEY_LENGTH = 256;
const STORAGE_PREFIX = "/manus-storage/";
const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9._-]+$/;
const CONTROL_OR_SPACE_REGEX = /[\x00-\x1f\x7f\s]/;

export interface StorageProxyOptions {
  authenticate?: (req: Request) => Promise<unknown>;
  getForgeConfig?: () => { url: string; key: string };
  fetchImpl?: typeof fetch;
}

export function sanitizeStorageKey(rawKey: unknown): string | null {
  if (typeof rawKey !== "string" || rawKey.length === 0 || rawKey.length > MAX_STORAGE_KEY_LENGTH) {
    return null;
  }
  if (
    rawKey.startsWith("/") ||
    rawKey.endsWith("/") ||
    rawKey.includes("%") ||
    rawKey.includes("\\") ||
    rawKey.includes("?") ||
    rawKey.includes("#") ||
    CONTROL_OR_SPACE_REGEX.test(rawKey)
  ) {
    return null;
  }
  const segments = rawKey.split("/");
  for (const segment of segments) {
    if (!segment || segment === "." || segment === ".." || !SAFE_SEGMENT_REGEX.test(segment)) {
      return null;
    }
  }
  return segments.join("/");
}

export function isSafeSignedRedirectUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== "string" || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && parsed.username === "" && parsed.password === "";
  } catch {
    return false;
  }
}

function extractRawStorageKey(req: Request): string | undefined {
  const originalUrl = req.originalUrl ?? req.url ?? "";
  const withoutFragmentOrQuery = originalUrl.split(/[?#]/, 1)[0] ?? "";
  if (withoutFragmentOrQuery.startsWith(STORAGE_PREFIX)) {
    return withoutFragmentOrQuery.slice(STORAGE_PREFIX.length);
  }
  return (req.params as Record<string, string>)[0];
}

export function createStorageProxyHandler(options: StorageProxyOptions = {}): RequestHandler {
  const authenticate = options.authenticate ?? ((req: Request) => sdk.authenticateRequest(req));
  const getForgeConfig = options.getForgeConfig ?? (() => ({ url: ENV.forgeApiUrl, key: ENV.forgeApiKey }));
  const fetchImpl = options.fetchImpl ?? fetch;

  return async (req, res) => {
    try {
      await authenticate(req);
    } catch {
      res.status(401).send("Authentication required");
      return;
    }

    const rawKey = extractRawStorageKey(req);
    const paramKey = (req.params as Record<string, string>)[0];
    const sanitizedRaw = sanitizeStorageKey(rawKey);
    const sanitizedParam = sanitizeStorageKey(paramKey);
    if (!sanitizedRaw || !sanitizedParam || sanitizedRaw !== sanitizedParam) {
      res.status(400).send("Invalid storage key");
      return;
    }

    const { url: forgeApiUrl, key: forgeApiKey } = getForgeConfig();
    if (!forgeApiUrl || !forgeApiKey) {
      res.status(503).send("Storage proxy not configured");
      return;
    }

    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        forgeApiUrl.replace(/\/+$/, "") + "/",
      );
      forgeUrl.searchParams.set("path", sanitizedRaw);

      const forgeResp = await fetchImpl(forgeUrl, {
        headers: { Authorization: `Bearer ${forgeApiKey}` },
      });

      if (!forgeResp.ok) {
        console.error(`[StorageProxy] forge error: ${forgeResp.status}`);
        res.status(502).send("Storage backend error");
        return;
      }

      const { url } = (await forgeResp.json()) as { url?: unknown };
      if (!isSafeSignedRedirectUrl(url)) {
        res.status(502).send("Invalid signed URL from backend");
        return;
      }

      res.set("Cache-Control", "no-store");
      res.redirect(307, url as string);
    } catch (err) {
      console.error("[StorageProxy] failed:", err instanceof Error ? err.name : "error");
      res.status(502).send("Storage proxy error");
    }
  };
}

export function registerStorageProxy(app: Express, options?: StorageProxyOptions) {
  app.get("/manus-storage/*", createStorageProxyHandler(options));
}
