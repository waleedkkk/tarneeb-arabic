import express, { type Request } from "express";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import type { User } from "../drizzle/schema";
import {
  detectDeviceCountryIso,
  filterCountryCodes,
  findCountryByIso,
  normalizePhoneNumber,
} from "../lib/tarneeb/country-codes";
import { getSessionCookieOptions } from "../server/_core/cookies";
import {
  hashPassword,
  registerLocalAuthRoutes,
  validateRegistrationInput,
  verifyPassword,
  type LocalAuthDeps,
} from "../server/_core/local-auth";

describe("كتالوج مقدمات الدول والكشف التلقائي وتطبيع الهاتف", () => {
  it("يكشف البلد تلقائيًا من المنطقة الزمنية واللغة وترويسة السيرفر بأولوية واضحة", () => {
    expect(detectDeviceCountryIso({ timeZone: "Asia/Hebron" })).toBe("PS");
    expect(detectDeviceCountryIso({ timeZone: "Asia/Gaza" })).toBe("PS");
    expect(detectDeviceCountryIso({ timeZone: "Asia/Amman" })).toBe("JO");
    expect(detectDeviceCountryIso({ timeZone: "Asia/Riyadh" })).toBe("SA");
    expect(detectDeviceCountryIso({ timeZone: "Africa/Cairo" })).toBe("EG");
    expect(detectDeviceCountryIso({ timeZone: "Europe/London" })).toBe("GB");
    expect(detectDeviceCountryIso({ timeZone: "UTC", locales: ["ar-JO"] })).toBe("JO");
    expect(detectDeviceCountryIso({ serverCountryIso: "AE", timeZone: "Asia/Amman" })).toBe("AE");
    expect(findCountryByIso("PS").dialCode).toBe("+970");
    expect(findCountryByIso("JO").dialCode).toBe("+962");
  });

  it("يطبع الأرقام العربية والإنجليزية ويزيل الصفر البادئ والمقدمة المكررة إلى E.164", () => {
    expect(normalizePhoneNumber("+970", "٠٥٩٩-١٢٣-٤٥٦")).toEqual({
      ok: true,
      e164: "+970599123456",
      dialCode: "+970",
      localDigits: "599123456",
    });
    expect(normalizePhoneNumber("+962", "079 123 4567")).toEqual({
      ok: true,
      e164: "+962791234567",
      dialCode: "+962",
      localDigits: "791234567",
    });
    expect(normalizePhoneNumber("+970", "+970599123456")).toEqual({
      ok: true,
      e164: "+970599123456",
      dialCode: "+970",
      localDigits: "599123456",
    });
    expect(normalizePhoneNumber("+970", "123")).toMatchObject({ ok: false });
  });

  it("يدعم البحث بالاسم العربي والإنجليزي ومقدمة الدولة", () => {
    expect(filterCountryCodes("فلسطين").map((c) => c.iso)).toContain("PS");
    expect(filterCountryCodes("962").map((c) => c.iso)).toContain("JO");
    expect(filterCountryCodes("saudi").map((c) => c.iso)).toContain("SA");
  });
});

describe("تشفير كلمات المرور وخيارات الكوكيز على نطاق duckdns.org", () => {
  it("يشفّر كلمة المرور بـ scrypt بملح عشوائي ويتحقق منها بدقة", async () => {
    const hashA = await hashPassword("Tarneeb2026!");
    const hashB = await hashPassword("Tarneeb2026!");
    expect(hashA).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("Tarneeb2026!", hashA)).toBe(true);
    expect(await verifyPassword("wrong-pass", hashA)).toBe(false);
    expect(await verifyPassword("Tarneeb2026!", null)).toBe(false);
  });

  it("لا يضع Domain=.duckdns.org ويضبط SameSite=lax للكوكيز على tarneb.duckdns.org", () => {
    const req = {
      hostname: "tarneb.duckdns.org",
      secure: true,
      protocol: "https",
      headers: {},
    } as unknown as Request;
    const opts = getSessionCookieOptions(req);
    expect(opts.domain).toBeUndefined();
    expect(opts.sameSite).toBe("lax");
    expect(opts.secure).toBe(true);
    expect(opts.httpOnly).toBe(true);
  });

  it("يتحقق من مدخلات التسجيل ويرجع رسائل خطأ عربية واضحة", () => {
    expect(validateRegistrationInput({ username: "ab", email: "a@b.com", phone: "599123456", phoneDialCode: "+970", password: "secret" }).ok).toBe(false);
    expect(validateRegistrationInput({ username: "waleed", email: "bad-email", phone: "599123456", phoneDialCode: "+970", password: "secret" }).ok).toBe(false);
    expect(validateRegistrationInput({ username: "waleed", email: "w@example.com", phone: "599123456", phoneDialCode: "+970", password: "123" }).ok).toBe(false);
    const valid = validateRegistrationInput({
      username: "Waleed_K",
      email: "Waleed@Example.com",
      phone: "0599123456",
      phoneCountryCode: "PS",
      phoneDialCode: "+970",
      password: "Password123",
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.username).toBe("waleed_k");
      expect(valid.data.email).toBe("waleed@example.com");
      expect(valid.data.phone).toBe("+970599123456");
      expect(valid.data.phoneCountryCode).toBe("PS");
    }
  });
});

describe("مسارات العضويات HTTP (/api/auth/register, /login, /change-password, /geo)", () => {
  const closers: Array<() => Promise<void>> = [];

  afterEach(async () => {
    for (const close of closers.splice(0)) await close();
  });

  async function startTestApp() {
    const users: User[] = [];
    let nextId = 1;
    const deps: LocalAuthDeps = {
      getUserByUsername: async (u) => users.find((x) => x.username === u),
      getUserByEmail: async (e) => users.find((x) => x.email === e),
      getUserByPhone: async (p) => users.find((x) => x.phone === p),
      createLocalUser: async (input) => {
        const now = new Date();
        const created: User = {
          id: nextId++,
          openId: input.openId,
          username: input.username,
          name: input.name,
          email: input.email,
          phone: input.phone,
          phoneCountryCode: input.phoneCountryCode,
          passwordHash: input.passwordHash,
          loginMethod: "local",
          role: "user",
          status: "active",
          leaderboardHidden: 0,
          suspendedAt: null,
          tokenVersion: 1,
          suspendedUntil: null,
          suspensionReason: null,
          chatMutedUntil: null,
          chatMuteReason: null,
          adminNotes: null,
          createdAt: now,
          updatedAt: now,
          lastSignedIn: now,
        };
        users.push(created);
        return created;
      },
      upsertUser: async () => undefined,
      upsertPlayerProfile: async () => undefined,
      updateUserPasswordHash: async (userId, passwordHash) => {
        const target = users.find((x) => x.id === userId);
        if (target) target.passwordHash = passwordHash;
      },
      createSessionToken: async (openId) => `token:${openId}`,
      authenticateRequest: async (req) => {
        const auth = req.headers.authorization ?? "";
        const openId = auth.replace(/^Bearer token:/, "");
        const found = users.find((x) => x.openId === openId);
        if (!found) throw new Error("unauthorized");
        return found;
      },
    };

    const app = express();
    app.use(express.json());
    registerLocalAuthRoutes(app, deps);
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    closers.push(
      () =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    );
    const { port } = server.address() as AddressInfo;
    return { baseUrl: `http://127.0.0.1:${port}`, users };
  }

  it("ينشئ حسابًا جديدًا ويمنع التكرار ويسجّل الدخول بالاسم أو البريد أو الهاتف ويغيّر كلمة المرور", async () => {
    const { baseUrl } = await startTestApp();

    // 1. Geo endpoint reads proxy country header
    const geoRes = await fetch(`${baseUrl}/api/auth/geo`, { headers: { "cf-ipcountry": "PS" } });
    expect(await geoRes.json()).toEqual({ countryIso: "PS" });

    // 2. Register
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "abu_ahmed",
        name: "أبو أحمد",
        email: "abu@tarneeb.ps",
        phone: "0599112233",
        phoneCountryCode: "PS",
        phoneDialCode: "+970",
        password: "strongPassword1",
      }),
    });
    expect(regRes.status).toBe(201);
    const regBody = (await regRes.json()) as { app_session_id: string; user: Record<string, unknown> };
    expect(regBody.app_session_id).toMatch(/^token:local:/);
    expect(regBody.user.username).toBe("abu_ahmed");
    expect(regBody.user.phone).toBe("+970599112233");
    expect(regBody.user.phoneCountryCode).toBe("PS");
    expect(regBody.user.passwordHash).toBeUndefined();
    expect(regRes.headers.get("set-cookie")).toContain("app_session_id=");

    // 3. Duplicate username / email / phone rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "abu_ahmed",
        email: "other@tarneeb.ps",
        phone: "0599445566",
        phoneCountryCode: "PS",
        phoneDialCode: "+970",
        password: "strongPassword1",
      }),
    });
    expect(dupRes.status).toBe(409);

    // 4. Login by username, email, and phone
    for (const payload of [
      { identifier: "abu_ahmed", password: "strongPassword1" },
      { identifier: "ABU@TARNEEB.PS", password: "strongPassword1" },
      { identifier: "0599112233", phoneDialCode: "+970", password: "strongPassword1" },
      { identifier: "+970599112233", password: "strongPassword1" },
    ]) {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      expect(loginRes.status, JSON.stringify(payload)).toBe(200);
    }

    // 5. Wrong password rejected with 401
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "abu_ahmed", password: "wrongPassword" }),
    });
    expect(badLogin.status).toBe(401);

    // 6. Change password & login with new password
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${regBody.app_session_id}`,
      },
      body: JSON.stringify({
        currentPassword: "strongPassword1",
        newPassword: "newStrongPassword2",
      }),
    });
    expect(changeRes.status).toBe(200);

    const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: "abu_ahmed", password: "newStrongPassword2" }),
    });
    expect(newLogin.status).toBe(200);
  });
});
