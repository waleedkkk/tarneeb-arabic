import type { RequestHandler } from "express";

export function parseCorsAllowedOrigins(value: string): Set<string> {
  const result = new Set<string>();
  for (const entry of value.split(",")) {
    const candidate = entry.trim();
    if (!candidate || candidate === "null") continue;
    try {
      const url = new URL(candidate);
      if (
        (url.protocol === "http:" || url.protocol === "https:")
        && url.username === ""
        && url.password === ""
        && url.pathname === "/"
        && !url.search
        && !url.hash
      ) {
        result.add(url.origin);
      }
    } catch {
      // Invalid entries do not grant access.
    }
  }
  return result;
}

function isSameOrigin(requestOrigin: string, protocol: string, host: string | undefined): boolean {
  if (!host || requestOrigin === "null") return false;
  try {
    return new URL(requestOrigin).origin === `${protocol}://${host}`;
  } catch {
    return false;
  }
}

export function createCorsMiddleware(allowedOrigins: ReadonlySet<string>): RequestHandler {
  return (req, res, next) => {
    const origin = req.get("Origin");
    res.vary("Origin");

    const allowed = Boolean(origin) && (
      allowedOrigins.has(origin!) || isSameOrigin(origin!, req.protocol, req.get("host"))
    );

    if (origin && !allowed) {
      if (req.method === "OPTIONS") return res.sendStatus(403);
      return res.status(403).json({ error: "Origin not allowed" });
    }

    if (origin && allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Origin, X-Requested-With, Content-Type, Accept, Authorization, trpc-accept",
      );
      res.setHeader("Access-Control-Max-Age", "600");
    }

    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  };
}
