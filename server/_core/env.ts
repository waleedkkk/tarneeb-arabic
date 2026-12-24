export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  adminUsernames: process.env.ADMIN_USERNAMES ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  corsAllowedOrigins: process.env.CORS_ALLOWED_ORIGINS ?? "",
  trustedProxyCidrs: process.env.TRUST_PROXY_CIDRS ?? "",
  publicServerUrl: process.env.PUBLIC_SERVER_URL ?? "",
};

export function parseAdminIdentifiers(raw: string): Set<string> {
  const result = new Set<string>();
  for (const part of raw.split(",")) {
    const normalized = part.trim().toLowerCase();
    if (normalized.length > 0) result.add(normalized);
  }
  return result;
}

export function isConfiguredOwnerOrAdmin(
  user: { openId?: string | null; username?: string | null; email?: string | null },
  env: Pick<typeof ENV, "ownerOpenId" | "adminUsernames"> = ENV,
): boolean {
  const ownerOpenId = env.ownerOpenId.trim();
  if (ownerOpenId.length > 0 && user.openId === ownerOpenId) return true;
  const adminIds = parseAdminIdentifiers(env.adminUsernames);
  if (adminIds.size === 0) return false;
  const username = user.username?.trim().toLowerCase();
  if (username && adminIds.has(username)) return true;
  const email = user.email?.trim().toLowerCase();
  if (email && adminIds.has(email)) return true;
  return false;
}

export const MIN_SESSION_SECRET_BYTES = 32;

export function validateSessionSecret(
  secret: string,
): { ok: true; key: Uint8Array } | { ok: false; reason: string } {
  if (!secret || secret.trim().length === 0) {
    return { ok: false, reason: "JWT_SECRET is not configured" };
  }
  if (Buffer.byteLength(secret, "utf8") < MIN_SESSION_SECRET_BYTES) {
    return { ok: false, reason: `JWT_SECRET must be at least ${MIN_SESSION_SECRET_BYTES} bytes for HS256` };
  }
  return { ok: true, key: new TextEncoder().encode(secret) };
}

export function assertServerSecurityConfig(env: Pick<typeof ENV, "oAuthServerUrl" | "cookieSecret"> = ENV): void {
  const hasOAuth = env.oAuthServerUrl.trim().length > 0;
  const hasSecret = env.cookieSecret.trim().length > 0;
  if (hasOAuth || hasSecret) {
    const validation = validateSessionSecret(env.cookieSecret);
    if (!validation.ok) {
      throw new Error(validation.reason);
    }
    return;
  }
  console.warn("[Auth] JWT_SECRET is not configured; authenticated endpoints are disabled.");
}
