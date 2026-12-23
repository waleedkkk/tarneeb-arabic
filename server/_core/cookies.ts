import type { CookieOptions, Request } from "express";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const PUBLIC_SUFFIX_HOSTS = new Set([
  "duckdns.org",
  "github.io",
  "netlify.app",
  "vercel.app",
  "pages.dev",
  "onrender.com",
  "fly.dev",
  "herokuapp.com",
]);

function isIpAddress(host: string) {
  // Basic IPv4 check and IPv6 presence detection.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  return host.includes(":");
}

function isSecureRequest(req: Request) {
  // Express honors forwarded protocol only for the explicitly trusted proxies.
  return req.secure;
}

/**
 * Extract parent domain for cookie sharing across subdomains.
 * e.g., "3000-xxx.manuspre.computer" -> ".manuspre.computer"
 * Skips localhost, IPs, and public-suffix domains (e.g., duckdns.org) where
 * setting a parent domain causes browsers to silently reject the cookie.
 */
function getParentDomain(hostname?: string): string | undefined {
  if (!hostname || typeof hostname !== "string") {
    return undefined;
  }
  const normalized = hostname.trim().toLowerCase();
  if (LOCAL_HOSTS.has(normalized) || isIpAddress(normalized)) {
    return undefined;
  }

  const parts = normalized.split(".");
  if (parts.length < 3) {
    return undefined;
  }

  const parent = parts.slice(-2).join(".");
  if (PUBLIC_SUFFIX_HOSTS.has(parent)) {
    return undefined;
  }

  return "." + parent;
}

export function getSessionCookieOptions(
  req: Request,
): Pick<CookieOptions, "domain" | "httpOnly" | "path" | "sameSite" | "secure"> {
  const hostname = req.hostname;
  const domain = getParentDomain(hostname);
  const secure = isSecureRequest(req);

  return {
    domain,
    httpOnly: true,
    path: "/",
    sameSite: domain && secure ? "none" : "lax",
    secure,
  };
}
