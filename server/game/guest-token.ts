import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ENV } from "../_core/env";

export interface GuestIdentity {
  playerId: string;
  name: string;
  avatarKey?: string;
  issuedAt: number;
}

interface GuestTokenPayload {
  v: 1;
  playerId: string;
  name: string;
  avatarKey?: string;
  issuedAt: number;
}

const GUEST_PLAYER_ID_RE = /^g_[0-9a-f]{12}$/;
const MAX_GUEST_NAME_LENGTH = 24;
const MAX_AVATAR_KEY_LENGTH = 64;

let ephemeralDevSecret: string | null = null;

function resolveSigningSecret(explicitSecret?: string): string | null {
  if (explicitSecret !== undefined) {
    const trimmed = explicitSecret.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  const configured = ENV.cookieSecret.trim();
  if (configured.length > 0) {
    return configured;
  }
  if (ENV.isProduction || process.env.NODE_ENV === "production") {
    return null;
  }
  if (!ephemeralDevSecret) {
    ephemeralDevSecret = randomBytes(32).toString("hex");
  }
  return ephemeralDevSecret;
}

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

function normalizeGuestName(raw: string): string {
  const trimmed = raw.trim().slice(0, MAX_GUEST_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : "ضيف";
}

function normalizeAvatarKey(raw?: string): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_AVATAR_KEY_LENGTH) {
    return undefined;
  }
  return trimmed;
}

export function mintGuestToken(
  input: { playerId?: string; name: string; avatarKey?: string },
  secret?: string,
): { token: string; identity: GuestIdentity } {
  const signingSecret = resolveSigningSecret(secret);
  if (!signingSecret) {
    throw new Error("Guest token signing secret is not configured");
  }

  const playerId =
    typeof input.playerId === "string" && GUEST_PLAYER_ID_RE.test(input.playerId)
      ? input.playerId
      : `g_${randomBytes(6).toString("hex")}`;
  const name = normalizeGuestName(input.name);
  const avatarKey = normalizeAvatarKey(input.avatarKey);
  const issuedAt = Date.now();

  const identity: GuestIdentity = avatarKey !== undefined
    ? { playerId, name, avatarKey, issuedAt }
    : { playerId, name, issuedAt };

  const payload: GuestTokenPayload = {
    v: 1,
    ...identity,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(payloadB64, signingSecret);

  return {
    token: `${payloadB64}.${signature}`,
    identity,
  };
}

export function verifyGuestToken(token: string, secret?: string): GuestIdentity | null {
  if (typeof token !== "string" || token.length === 0) {
    return null;
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }
  const [payloadB64, providedSig] = parts;
  if (!payloadB64 || !providedSig) {
    return null;
  }

  const signingSecret = resolveSigningSecret(secret);
  if (!signingSecret) {
    return null;
  }

  const expectedSig = signPayload(payloadB64, signingSecret);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object") {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  if (record.v !== 1) return null;
  if (typeof record.playerId !== "string" || !GUEST_PLAYER_ID_RE.test(record.playerId)) {
    return null;
  }
  if (typeof record.name !== "string" || record.name.trim().length === 0 || record.name.length > MAX_GUEST_NAME_LENGTH) {
    return null;
  }
  if (typeof record.issuedAt !== "number" || !Number.isFinite(record.issuedAt) || record.issuedAt <= 0) {
    return null;
  }

  const identity: GuestIdentity = {
    playerId: record.playerId,
    name: record.name,
    issuedAt: record.issuedAt,
  };
  if (record.avatarKey !== undefined) {
    if (
      typeof record.avatarKey !== "string" ||
      record.avatarKey.trim().length === 0 ||
      record.avatarKey.length > MAX_AVATAR_KEY_LENGTH
    ) {
      return null;
    }
    identity.avatarKey = record.avatarKey;
  }

  return identity;
}
