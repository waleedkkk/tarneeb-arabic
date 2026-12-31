import { randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { Express, Request, Response } from "express";

import { COOKIE_NAME, ONE_YEAR_MS } from "../../shared/const.js";
import type { GameAdminConfig } from "../../shared/game-admin-config";
import {
  findCountryByDialCode,
  findCountryByIso,
  normalizePhoneNumber,
  toWesternDigits,
} from "../../lib/tarneeb/country-codes";
import type { User } from "../../drizzle/schema";
import * as db from "../db";
import { createHttpRateLimiter } from "../game/http-rate-limit";
import { getSessionCookieOptions } from "./cookies";
import { isConfiguredOwnerOrAdmin } from "./env";
import { buildUserResponse } from "./oauth";
import { sdk } from "./sdk";

const scrypt = promisify(scryptCallback);

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

const USERNAME_PATTERN = /^[a-z0-9_.\u0621-\u064A-]{3,24}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scrypt(password, salt, SCRYPT_KEYLEN)) as Buffer;
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!storedHash || typeof storedHash !== "string") return false;
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, , , , salt, expectedHex] = parts;
  if (!salt || !expectedHex || expectedHex.length % 2 !== 0) return false;
  try {
    const expected = Buffer.from(expectedHex, "hex");
    const derived = (await scrypt(password, salt, expected.length)) as Buffer;
    return derived.length === expected.length && timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export interface ValidatedRegistration {
  username: string;
  name: string;
  email: string | null;
  phone: string | null;
  phoneCountryCode: string | null;
  password: string;
}

export type RegistrationAuthPolicy = GameAdminConfig["ui"]["authPolicy"];

export function validateRegistrationInput(
  body: unknown,
  policy?: Partial<RegistrationAuthPolicy>,
): { ok: true; data: ValidatedRegistration } | { ok: false; error: string } {
  const emailReq = policy?.emailRequirement ?? "required";
  const phoneReq = policy?.phoneRequirement ?? "required";
  const fallbackIso =
    typeof policy?.fallbackCountryIso === "string" && /^[A-Z]{2}$/.test(policy.fallbackCountryIso)
      ? policy.fallbackCountryIso
      : "PS";
  const minPasswordLength =
    typeof policy?.minPasswordLength === "number" && Number.isInteger(policy.minPasswordLength)
      ? Math.min(12, Math.max(6, policy.minPasswordLength))
      : 6;

  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const rawUsername = typeof input.username === "string" ? input.username.trim() : "";
  const rawName = typeof input.name === "string" ? input.name.trim() : "";
  const rawEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const rawPhone = typeof input.phone === "string" ? input.phone.trim() : "";
  const rawDialCode = typeof input.phoneDialCode === "string" ? input.phoneDialCode.trim() : "";
  const rawCountryIso = typeof input.phoneCountryCode === "string" ? input.phoneCountryCode.trim().toUpperCase() : "";
  const rawPassword = typeof input.password === "string" ? input.password : "";

  const username = rawUsername.toLowerCase();
  if (!USERNAME_PATTERN.test(username)) {
    return {
      ok: false,
      error: "اسم المستخدم يجب أن يكون بين 3 و24 حرفًا بدون مسافات (أحرف أو أرقام أو _ . -).",
    };
  }

  let email: string | null = null;
  if (emailReq !== "hidden") {
    if (!rawEmail) {
      if (emailReq === "required") {
        return { ok: false, error: "يرجى إدخال بريد إلكتروني صحيح." };
      }
    } else if (rawEmail.length > 254 || !EMAIL_PATTERN.test(rawEmail)) {
      return { ok: false, error: "يرجى إدخال بريد إلكتروني صحيح." };
    } else {
      email = rawEmail;
    }
  }

  let phone: string | null = null;
  let phoneCountryCode: string | null = null;
  if (phoneReq !== "hidden") {
    if (!rawPhone) {
      if (phoneReq === "required") {
        return { ok: false, error: "يرجى إدخال رقم هاتف صحيح." };
      }
    } else {
      const country = rawCountryIso
        ? findCountryByIso(rawCountryIso)
        : rawDialCode
          ? findCountryByDialCode(rawDialCode) ?? findCountryByIso(fallbackIso)
          : findCountryByIso(fallbackIso);
      const effectiveDialCode = rawDialCode || country.dialCode;
      const normalizedPhone = normalizePhoneNumber(effectiveDialCode, rawPhone);
      if (!normalizedPhone.ok) {
        return { ok: false, error: normalizedPhone.error };
      }
      phone = normalizedPhone.e164;
      phoneCountryCode = country.iso;
    }
  }

  if (rawPassword.length < minPasswordLength) {
    return { ok: false, error: `كلمة المرور يجب أن تكون ${minPasswordLength} أحرف على الأقل.` };
  }
  if (rawPassword.length > 128) {
    return { ok: false, error: "كلمة المرور طويلة جدًا (الحد الأقصى 128 حرفًا)." };
  }

  const displayName = (rawName || rawUsername).slice(0, 30);

  return {
    ok: true,
    data: {
      username,
      name: displayName,
      email,
      phone,
      phoneCountryCode,
      password: rawPassword,
    },
  };
}

export function validateLoginInput(body: unknown): { ok: true; identifier: string; password: string; phoneDialCode?: string } | { ok: false; error: string } {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const identifier = typeof input.identifier === "string" ? input.identifier.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";
  const phoneDialCode = typeof input.phoneDialCode === "string" ? input.phoneDialCode.trim() : undefined;

  if (!identifier) {
    return { ok: false, error: "يرجى إدخال اسم المستخدم أو البريد الإلكتروني أو رقم الهاتف." };
  }
  if (!password) {
    return { ok: false, error: "يرجى إدخال كلمة المرور." };
  }
  return { ok: true, identifier, password, phoneDialCode };
}

export function validatePasswordChangeInput(body: unknown): { ok: true; currentPassword: string; newPassword: string } | { ok: false; error: string } {
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const currentPassword = typeof input.currentPassword === "string" ? input.currentPassword : "";
  const newPassword = typeof input.newPassword === "string" ? input.newPassword : "";
  if (!currentPassword) {
    return { ok: false, error: "يرجى إدخال كلمة المرور الحالية." };
  }
  if (newPassword.length < 6) {
    return { ok: false, error: "كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل." };
  }
  if (newPassword.length > 128) {
    return { ok: false, error: "كلمة المرور الجديدة طويلة جدًا." };
  }
  return { ok: true, currentPassword, newPassword };
}

export interface LocalAuthDeps {
  getUserByUsername: typeof db.getUserByUsername;
  getUserByEmail: typeof db.getUserByEmail;
  getUserByPhone: typeof db.getUserByPhone;
  createLocalUser: typeof db.createLocalUser;
  upsertUser: typeof db.upsertUser;
  upsertPlayerProfile: typeof db.upsertPlayerProfile;
  updateUserPasswordHash: typeof db.updateUserPasswordHash;
  clearExpiredUserSuspension?: typeof db.clearExpiredUserSuspension;
  createSessionToken: (
    openId: string,
    options: { name: string; expiresInMs: number; tokenVersion?: number },
  ) => Promise<string>;
  authenticateRequest: (req: Request) => Promise<User>;
  /** اختياري: مصدر إعدادات اللعبة العامة لحراسة التسجيل. */
  getConfig?: () => Promise<GameAdminConfig>;
}

const defaultDeps: LocalAuthDeps = {
  getUserByUsername: db.getUserByUsername,
  getUserByEmail: db.getUserByEmail,
  getUserByPhone: db.getUserByPhone,
  createLocalUser: db.createLocalUser,
  upsertUser: db.upsertUser,
  upsertPlayerProfile: db.upsertPlayerProfile,
  updateUserPasswordHash: db.updateUserPasswordHash,
  clearExpiredUserSuspension: db.clearExpiredUserSuspension,
  createSessionToken: (openId, options) => sdk.createSessionToken(openId, options),
  authenticateRequest: (req) => sdk.authenticateRequest(req),
  // استيراد ديناميكي لتفادي دورة استيراد ثابتة مع server/admin-db.ts
  // (الذي يستورد hashPassword من هنا).
  getConfig: async () => (await import("../admin-db")).getGameAdminConfig(),
};

async function findUserByIdentifier(deps: LocalAuthDeps, rawIdentifier: string, phoneDialCode?: string) {
  const trimmed = rawIdentifier.trim();
  const lowered = trimmed.toLowerCase();

  if (lowered.includes("@")) {
    return deps.getUserByEmail(lowered);
  }

  const byUsername = await deps.getUserByUsername(lowered);
  if (byUsername) return byUsername;

  const western = toWesternDigits(trimmed);
  const digitsOnly = western.replace(/\D/g, "");
  if (digitsOnly.length >= 7) {
    if (western.startsWith("+")) {
      const byExactE164 = await deps.getUserByPhone(`+${digitsOnly}`);
      if (byExactE164) return byExactE164;
    } else if (digitsOnly.startsWith("00") && digitsOnly.length >= 10) {
      const by00E164 = await deps.getUserByPhone(`+${digitsOnly.slice(2)}`);
      if (by00E164) return by00E164;
    }
    if (phoneDialCode) {
      const normalized = normalizePhoneNumber(phoneDialCode, western);
      if (normalized.ok) {
        const byDialed = await deps.getUserByPhone(normalized.e164);
        if (byDialed) return byDialed;
      }
    }
  }

  return undefined;
}

function detectCountryIsoFromHeaders(req: Request): string | null {
  const candidates = [
    req.headers["cf-ipcountry"],
    req.headers["x-vercel-ip-country"],
    req.headers["x-country-code"],
    req.headers["x-geoip-country"],
  ];
  for (const header of candidates) {
    const value = Array.isArray(header) ? header[0] : header;
    if (typeof value === "string" && /^[A-Za-z]{2}$/.test(value.trim())) {
      const upper = value.trim().toUpperCase();
      if (upper !== "XX" && upper !== "T1") return upper;
    }
  }
  return null;
}

function isDuplicateError(error: unknown): string | null {
  const message = String((error as any)?.cause?.message ?? (error as any)?.message ?? "");
  if (!message.includes("Duplicate entry") && (error as any)?.code !== "ER_DUP_ENTRY") {
    return null;
  }
  if (message.includes("username")) return "اسم المستخدم مستخدم بالفعل، اختر اسمًا آخر.";
  if (message.includes("email")) return "البريد الإلكتروني مسجّل بالفعل.";
  if (message.includes("phone")) return "رقم الهاتف مسجّل بالفعل.";
  return "الحساب مسجّل مسبقًا.";
}

export function registerLocalAuthRoutes(app: Express, deps: LocalAuthDeps = defaultDeps): void {
  const registerAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });
  const loginAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 15 });
  const passwordChangeAllowed = createHttpRateLimiter({ windowMs: 60_000, max: 10 });

  app.get("/api/auth/geo", (req: Request, res: Response) => {
    res.json({ countryIso: detectCountryIsoFromHeaders(req) });
  });

  app.post("/api/auth/register", async (req: Request, res: Response) => {
    if (!registerAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "محاولات كثيرة متتالية، انتظر دقيقة ثم حاول مجددًا." });
      return;
    }

    // حراسة التسجيل وسياسة الحقول من لوحة الإدارة: عند التعطيل يُرفض التسجيل الجديد بـ 403
    // قبل أي إنشاء. عند تعذر قراءة الإعدادات يُسمح بالتسجيل بالسياسة الافتراضية.
    let loadedConfig: GameAdminConfig | null = null;
    try {
      const getConfig = deps.getConfig ?? defaultDeps.getConfig;
      loadedConfig = getConfig ? await getConfig() : null;
      if (loadedConfig && !loadedConfig.features.registrationEnabled) {
        res.status(403).json({ error: "تم إيقاف تسجيل الحسابات الجديدة مؤقتًا من الإدارة." });
        return;
      }
    } catch {
      // تعذر قراءة الإعدادات: نكمل مسار التسجيل المعتاد.
    }

    const validated = validateRegistrationInput(req.body, loadedConfig?.ui.authPolicy);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const { username, name, email, phone, phoneCountryCode, password } = validated.data;

    try {
      const [existingUsername, existingEmail, existingPhone] = await Promise.all([
        deps.getUserByUsername(username),
        email ? deps.getUserByEmail(email) : Promise.resolve(undefined),
        phone ? deps.getUserByPhone(phone) : Promise.resolve(undefined),
      ]);

      if (existingUsername) {
        res.status(409).json({ error: "اسم المستخدم مستخدم بالفعل، اختر اسمًا آخر." });
        return;
      }
      if (existingEmail) {
        res.status(409).json({ error: "البريد الإلكتروني مسجّل بالفعل، يمكنك تسجيل الدخول مباشرة." });
        return;
      }
      if (existingPhone) {
        res.status(409).json({ error: "رقم الهاتف مسجّل بالفعل، يمكنك تسجيل الدخول مباشرة." });
        return;
      }

      const passwordHash = await hashPassword(password);
      const openId = `local:${randomUUID()}`;
      const created = await deps.createLocalUser({
        openId,
        username,
        name,
        email,
        phone,
        phoneCountryCode,
        passwordHash,
      });

      if (!created) {
        res.status(503).json({ error: "قاعدة البيانات غير متاحة حاليًا، حاول لاحقًا." });
        return;
      }

      // تهيئة ملف اللاعب السحابي فور إنشاء العضوية.
      try {
        await deps.upsertPlayerProfile({
          userId: created.id,
          name: created.name || created.username || "لاعب طرنيب",
          avatarKey: "guest",
        });
      } catch {
        // المزامنة اللاحقة ستنشئه إن تعذر الآن
      }

      const sessionToken = await deps.createSessionToken(created.openId, {
        name: created.name || created.username || created.openId,
        expiresInMs: ONE_YEAR_MS,
        tokenVersion: created.tokenVersion ?? 1,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      res.status(201).json({
        app_session_id: sessionToken,
        user: buildUserResponse(created),
      });
    } catch (error) {
      const dupMessage = isDuplicateError(error);
      if (dupMessage) {
        res.status(409).json({ error: dupMessage });
        return;
      }
      console.error("[Auth] Registration failed:", error);
      res.status(500).json({ error: "تعذر إنشاء الحساب حاليًا، حاول مجددًا." });
    }
  });

  app.post("/api/auth/login", async (req: Request, res: Response) => {
    if (!loginAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "محاولات دخول كثيرة، انتظر دقيقة ثم حاول مجددًا." });
      return;
    }

    const validated = validateLoginInput(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    try {
      let user = await findUserByIdentifier(deps, validated.identifier, validated.phoneDialCode);
      const passwordOk = user ? await verifyPassword(validated.password, user.passwordHash) : false;

      if (!user || !passwordOk) {
        res.status(401).json({ error: "بيانات الدخول غير صحيحة، تحقق من الاسم أو الهاتف وكلمة المرور." });
        return;
      }

      if (user.status === "suspended") {
        const suspendedUntil = user.suspendedUntil ? new Date(user.suspendedUntil) : null;
        if (suspendedUntil && !Number.isNaN(suspendedUntil.getTime()) && suspendedUntil.getTime() <= Date.now()) {
          try {
            const clearFn = deps.clearExpiredUserSuspension ?? db.clearExpiredUserSuspension;
            await clearFn(user.id);
          } catch {
            // غير حرج: سيُعاد مسحه في الطلب التالي
          }
          user = {
            ...user,
            status: "active",
            suspendedAt: null,
            suspendedUntil: null,
            suspensionReason: null,
          };
        } else {
          const reasonPart = user.suspensionReason?.trim()
            ? `: ${user.suspensionReason.trim()}`
            : ".";
          const untilPart =
            suspendedUntil && !Number.isNaN(suspendedUntil.getTime())
              ? ` (ينتهي في ${suspendedUntil.toISOString().slice(0, 16).replace("T", " ")} UTC)`
              : "";
          const message = `تم إيقاف هذا الحساب من قبل الإدارة${reasonPart}${untilPart}`;
          res.status(403).json({ error: message });
          return;
        }
      }

      const now = new Date();
      const shouldPromoteAdmin = isConfiguredOwnerOrAdmin(user) && user.role !== "admin";
      try {
        await deps.upsertUser({
          openId: user.openId,
          lastSignedIn: now,
          ...(shouldPromoteAdmin ? { role: "admin" as const } : {}),
        });
      } catch {
        // غير حرج
      }
      const responseUser = shouldPromoteAdmin
        ? { ...user, role: "admin" as const, lastSignedIn: now }
        : { ...user, lastSignedIn: now };

      const sessionToken = await deps.createSessionToken(user.openId, {
        name: user.name || user.username || user.openId,
        expiresInMs: ONE_YEAR_MS,
        tokenVersion: user.tokenVersion ?? 1,
      });

      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

      res.json({
        app_session_id: sessionToken,
        user: buildUserResponse(responseUser),
      });
    } catch (error) {
      console.error("[Auth] Login failed:", error);
      res.status(500).json({ error: "تعذر تسجيل الدخول حاليًا، حاول مجددًا." });
    }
  });

  app.post("/api/auth/change-password", async (req: Request, res: Response) => {
    if (!passwordChangeAllowed(req.ip ?? "unknown")) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({ error: "محاولات كثيرة، انتظر دقيقة ثم حاول مجددًا." });
      return;
    }

    let user: User;
    try {
      user = await deps.authenticateRequest(req);
    } catch {
      res.status(401).json({ error: "يجب تسجيل الدخول أولاً." });
      return;
    }

    const validated = validatePasswordChangeInput(req.body);
    if (!validated.ok) {
      res.status(400).json({ error: validated.error });
      return;
    }

    const currentValid = await verifyPassword(validated.currentPassword, user.passwordHash);
    if (!currentValid) {
      res.status(401).json({ error: "كلمة المرور الحالية غير صحيحة." });
      return;
    }

    try {
      const nextHash = await hashPassword(validated.newPassword);
      await deps.updateUserPasswordHash(user.id, nextHash);
      const nextTokenVersion = (user.tokenVersion ?? 1) + 1;
      const sessionToken = await deps.createSessionToken(user.openId, {
        name: user.name || user.username || user.openId,
        expiresInMs: ONE_YEAR_MS,
        tokenVersion: nextTokenVersion,
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });
      res.json({ success: true, app_session_id: sessionToken });
    } catch (error) {
      console.error("[Auth] Change password failed:", error);
      res.status(500).json({ error: "تعذر تحديث كلمة المرور حاليًا." });
    }
  });
}
