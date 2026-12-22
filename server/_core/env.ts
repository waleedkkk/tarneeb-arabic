export const ENV = {
  appId: process.env.VITE_APP_ID ?? "",
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  oAuthServerUrl: process.env.OAUTH_SERVER_URL ?? "",
  ownerOpenId: process.env.OWNER_OPEN_ID ?? "",
  isProduction: process.env.NODE_ENV === "production",
  forgeApiUrl: process.env.BUILT_IN_FORGE_API_URL ?? "",
  forgeApiKey: process.env.BUILT_IN_FORGE_API_KEY ?? "",
  corsAllowedOrigins: process.env.CORS_ALLOWED_ORIGINS ?? "",
  trustedProxyCidrs: process.env.TRUST_PROXY_CIDRS ?? "",
  publicServerUrl: process.env.PUBLIC_SERVER_URL ?? "",
};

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
