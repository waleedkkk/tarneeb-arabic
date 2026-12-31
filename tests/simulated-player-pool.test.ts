import { describe, expect, it } from "vitest";
import { PLAYER_TITLE_DEFS } from "../lib/tarneeb/player-titles";
import { SELECTABLE_AVATAR_KEYS, inferGenderFromAvatarKey } from "../lib/tarneeb/personas-catalog";
import { SIMULATED_AVATAR_KEYS, SimulatedPlayerPool } from "../server/game/simulated-player-pool";
import { mintGuestToken, verifyGuestToken } from "../server/game/guest-token";

const BASE_PERSONA_IDS = new Set([
  "layaan",
  "hassan",
  "jihad",
  "rania",
  "abdulsalam",
  "walid",
  "humam",
]);

const VALID_TITLE_LABELS = new Set(PLAYER_TITLE_DEFS.map((t) => t.label));

const PUBLIC_ID_RE = /^p_[0-9a-f]{8}$/;
const GUEST_ID_RE = /^g_[0-9a-f]{12}$/;

describe("SimulatedPlayerPool", () => {
  it("matches the 58 builtin selectable avatar keys without importing RN assets", () => {
    expect(SIMULATED_AVATAR_KEYS).toHaveLength(58);
    expect(new Set(SIMULATED_AVATAR_KEYS)).toEqual(new Set(SELECTABLE_AVATAR_KEYS));
  });

  it("provides at least 48 distinct valid identities with no bot- prefix", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0 });
    const acquired = [];
    while (true) {
      const id = pool.acquire();
      if (!id) break;
      acquired.push(id);
    }

    expect(acquired.length).toBeGreaterThanOrEqual(48);
    expect(pool.activeCount).toBe(acquired.length);

    const seenIds = new Set<string>();
    const seenNames = new Set<string>();

    for (const identity of acquired) {
      expect(identity.publicId).toMatch(PUBLIC_ID_RE);
      expect(identity.publicId.startsWith("bot-")).toBe(false);
      expect(seenIds.has(identity.publicId)).toBe(false);
      seenIds.add(identity.publicId);

      expect(identity.name.trim().length).toBeGreaterThan(0);
      expect(seenNames.has(identity.name)).toBe(false);
      seenNames.add(identity.name);

      expect(identity.gender === "male" || identity.gender === "female").toBe(true);
      expect(identity.level).toBeGreaterThanOrEqual(3);
      expect(identity.level).toBeLessThanOrEqual(38);
      expect(Number.isInteger(identity.level)).toBe(true);
      expect(VALID_TITLE_LABELS.has(identity.title)).toBe(true);
      expect(BASE_PERSONA_IDS.has(identity.personaId)).toBe(true);
      expect(identity.avatarKey.trim().length).toBeGreaterThan(0);
      expect(inferGenderFromAvatarKey(identity.avatarKey)).toBe(identity.gender);
      expect(pool.get(identity.publicId)).toEqual(identity);
    }
  });

  it("acquires 40 unique identities and returns them to the pool on release", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0.37 });
    const firstBatch = [];
    for (let i = 0; i < 40; i += 1) {
      const id = pool.acquire();
      expect(id).not.toBeNull();
      firstBatch.push(id!);
    }

    const uniqueIds = new Set(firstBatch.map((item) => item.publicId));
    expect(uniqueIds.size).toBe(40);
    expect(pool.activeCount).toBe(40);

    // Release one identity and ensure excluding all remaining active identities
    // allows re-acquiring the released one.
    const released = firstBatch[0];
    pool.release(released.publicId);
    expect(pool.activeCount).toBe(39);

    // Release everything and acquire 40 again, ensuring released IDs are reusable.
    for (const item of firstBatch.slice(1)) {
      pool.release(item.publicId);
    }
    expect(pool.activeCount).toBe(0);

    const excluded = new Set(
      Array.from({ length: 100 }, () => pool.acquire()?.publicId).filter(
        (id): id is string => typeof id === "string" && id !== released.publicId,
      ),
    );
    for (const id of excluded) {
      pool.release(id);
    }
    pool.release(released.publicId);

    const reacquired = pool.acquire({ excludeIds: excluded });
    expect(reacquired).not.toBeNull();
    expect(reacquired!.publicId).toBe(released.publicId);
    expect(pool.activeCount).toBe(1);
  });

  it("respects excludeIds and preferredGender when acquiring", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0 });
    const female = pool.acquire({ preferredGender: "female" });
    expect(female).not.toBeNull();
    expect(female!.gender).toBe("female");
    expect(inferGenderFromAvatarKey(female!.avatarKey)).toBe("female");

    const next = pool.acquire({
      preferredGender: "female",
      excludeIds: [female!.publicId],
    });
    expect(next).not.toBeNull();
    expect(next!.publicId).not.toBe(female!.publicId);
    expect(next!.gender).toBe("female");
  });

  it("avoids excluded avatarKeys when available and falls back to GUEST_DEFAULT_AVATAR_KEY when system avatars are exhausted", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0 });
    const used = new Set<string>();
    const acquired = [];
    for (let i = 0; i < 8; i += 1) {
      const member = pool.acquire({ excludeAvatarKeys: used });
      expect(member).not.toBeNull();
      expect(used.has(member!.avatarKey)).toBe(false);
      used.add(member!.avatarKey);
      acquired.push(member!);
    }
    expect(used.size).toBe(8);

    // Excluding every system avatar key must fall back cleanly to the logo-inspired guest default avatar
    const fallback = pool.acquire({ excludeAvatarKeys: SIMULATED_AVATAR_KEYS });
    expect(fallback).not.toBeNull();
    expect(fallback!.avatarKey).toBe("guest");
    expect(pool.get(fallback!.publicId)?.avatarKey).toBe("guest");

    // Draining a fresh lobby pool with avoidActiveAvatars across >58 identities must never duplicate
    // non-guest avatars and must assign "guest" once all eligible system avatars are exhausted.
    const busyPool = new SimulatedPlayerPool({
      rng: () => 0,
      customNames: Array.from({ length: 12 }, (_, idx) => `سالم المضاف ${idx + 1}`),
    });
    const seenNonGuest = new Set<string>();
    let guestFallbackCount = 0;
    while (true) {
      const next = busyPool.acquire({ avoidActiveAvatars: true });
      if (!next) break;
      if (next.avatarKey === "guest") {
        guestFallbackCount += 1;
      } else {
        expect(seenNonGuest.has(next.avatarKey)).toBe(false);
        seenNonGuest.add(next.avatarKey);
      }
    }
    expect(seenNonGuest.size).toBeGreaterThanOrEqual(50);
    expect(guestFallbackCount).toBeGreaterThan(0);
  });

  it("injects custom names via setCustomNames with uniqueness and gender-matched avatars", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0 });
    pool.setCustomNames(["أبو فهد", "نور القمر"]);

    const first = pool.acquire();
    const second = pool.acquire();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();

    const pair = [first!, second!];
    const names = new Set(pair.map((p) => p.name));
    expect(names).toEqual(new Set(["أبو فهد", "نور القمر"]));

    const abuFahd = pair.find((p) => p.name === "أبو فهد")!;
    const nour = pair.find((p) => p.name === "نور القمر")!;

    expect(abuFahd.publicId).toMatch(PUBLIC_ID_RE);
    expect(abuFahd.gender).toBe("male");
    expect(inferGenderFromAvatarKey(abuFahd.avatarKey)).toBe("male");
    expect(VALID_TITLE_LABELS.has(abuFahd.title)).toBe(true);
    expect(BASE_PERSONA_IDS.has(abuFahd.personaId)).toBe(true);

    expect(nour.publicId).toMatch(PUBLIC_ID_RE);
    expect(nour.gender).toBe("female");
    expect(inferGenderFromAvatarKey(nour.avatarKey)).toBe("female");
    expect(VALID_TITLE_LABELS.has(nour.title)).toBe(true);
    expect(BASE_PERSONA_IDS.has(nour.personaId)).toBe(true);

    expect(abuFahd.publicId).not.toBe(nour.publicId);

    // Ensure no duplicate publicId or name across the rest of the pool.
    const seenIds = new Set([abuFahd.publicId, nour.publicId]);
    const seenNames = new Set([abuFahd.name, nour.name]);
    while (true) {
      const next = pool.acquire();
      if (!next) break;
      expect(seenIds.has(next.publicId)).toBe(false);
      expect(seenNames.has(next.name)).toBe(false);
      seenIds.add(next.publicId);
      seenNames.add(next.name);
    }
  });

  it("prevents duplicate active names and publicId churn when setCustomNames hot-reloads active custom and built-in identities", () => {
    const pool = new SimulatedPlayerPool({ rng: () => 0 });

    // Acquire a built-in female identity ("سارة") first so it is active.
    const activeBuiltIn = pool.acquire({ preferredGender: "female" });
    expect(activeBuiltIn).not.toBeNull();
    expect(activeBuiltIn!.name).toBe("سارة");

    // Inject custom "أبو فهد" and acquire it so both a built-in and custom identity are active.
    pool.setCustomNames(["أبو فهد"]);
    const activeCustom = pool.acquire();
    expect(activeCustom).not.toBeNull();
    expect(activeCustom!.name).toBe("أبو فهد");

    // Hot-reload custom names including both active names plus a new one.
    pool.setCustomNames(["أبو فهد", "سارة", "نور القمر"]);

    // Drain all remaining available identities and verify zero duplicate names or publicIds.
    const seenIds = new Set([activeBuiltIn!.publicId, activeCustom!.publicId]);
    const seenNames = new Set([activeBuiltIn!.name, activeCustom!.name]);
    const drained = [];
    while (true) {
      const next = pool.acquire();
      if (!next) break;
      expect(seenIds.has(next.publicId)).toBe(false);
      expect(seenNames.has(next.name)).toBe(false);
      seenIds.add(next.publicId);
      seenNames.add(next.name);
      drained.push(next);
    }

    // Releasing the active custom & built-in identities and re-acquiring must preserve their publicIds.
    for (const item of drained) {
      pool.release(item.publicId);
    }
    pool.release(activeCustom!.publicId);
    pool.release(activeBuiltIn!.publicId);

    const reacquiredFirst = pool.acquire();
    const reacquiredSecond = pool.acquire();
    expect(reacquiredFirst).not.toBeNull();
    expect(reacquiredSecond).not.toBeNull();

    const byName = new Map([
      [reacquiredFirst!.name, reacquiredFirst!],
      [reacquiredSecond!.name, reacquiredSecond!],
    ]);
    expect(byName.get("أبو فهد")?.publicId).toBe(activeCustom!.publicId);
    expect(byName.get("سارة")?.publicId).toBe(activeBuiltIn!.publicId);
  });
});

describe("guest-token", () => {
  const testSecret = "test-guest-token-secret-32-bytes-minimum";

  it("mints g_<12hex> playerId and round-trips cleanly via verifyGuestToken", () => {
    const minted = mintGuestToken(
      { name: "أحمد", avatarKey: "avatar-male-classic" },
      testSecret,
    );

    expect(minted.identity.playerId).toMatch(GUEST_ID_RE);
    expect(minted.identity.name).toBe("أحمد");
    expect(minted.identity.avatarKey).toBe("avatar-male-classic");
    expect(typeof minted.identity.issuedAt).toBe("number");
    expect(minted.identity.issuedAt).toBeGreaterThan(0);

    const verified = verifyGuestToken(minted.token, testSecret);
    expect(verified).toEqual(minted.identity);
  });

  it("preserves a valid existing playerId when renewing and rejects tampered tokens", () => {
    const first = mintGuestToken({ name: "سارة" }, testSecret);
    const renewed = mintGuestToken(
      { playerId: first.identity.playerId, name: "سارة الحلبية", avatarKey: "female" },
      testSecret,
    );

    expect(renewed.identity.playerId).toBe(first.identity.playerId);
    expect(verifyGuestToken(renewed.token, testSecret)).toEqual(renewed.identity);

    // Invalid existing playerId gets replaced with a freshly generated g_<12hex>.
    const replaced = mintGuestToken({ playerId: "bot-fake1234", name: "زائر" }, testSecret);
    expect(replaced.identity.playerId).toMatch(GUEST_ID_RE);
    expect(replaced.identity.playerId).not.toBe("bot-fake1234");

    // Tampered signature must fail.
    const [payloadB64, sigB64] = mintedParts(first.token);
    const flippedChar = sigB64[0] === "a" ? "b" : "a";
    const tamperedSig = `${payloadB64}.${flippedChar}${sigB64.slice(1)}`;
    expect(verifyGuestToken(tamperedSig, testSecret)).toBeNull();

    // Tampered payload must fail.
    const forgedPayload = Buffer.from(
      JSON.stringify({ v: 1, playerId: first.identity.playerId, name: "مشرف", issuedAt: Date.now() }),
      "utf8",
    ).toString("base64url");
    expect(verifyGuestToken(`${forgedPayload}.${sigB64}`, testSecret)).toBeNull();

    // Wrong secret must fail.
    expect(verifyGuestToken(first.token, "different-secret-value-for-testing")).toBeNull();

    // Malformed tokens must fail.
    expect(verifyGuestToken("", testSecret)).toBeNull();
    expect(verifyGuestToken("not-a-token", testSecret)).toBeNull();
    expect(verifyGuestToken("a.b.c", testSecret)).toBeNull();
  });

  it("supports ephemeral fallback in non-production and fails closed when secret is empty in production", () => {
    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = "test";
      const devMinted = mintGuestToken({ name: "ضيف محلي" });
      expect(devMinted.identity.playerId).toMatch(GUEST_ID_RE);
      expect(verifyGuestToken(devMinted.token)).toEqual(devMinted.identity);

      // Explicit empty secret always fails closed.
      expect(() => mintGuestToken({ name: "ضيف" }, "")).toThrow();
      expect(verifyGuestToken(devMinted.token, "")).toBeNull();

      process.env.NODE_ENV = "production";
      expect(() => mintGuestToken({ name: "ضيف إنتاج" })).toThrow();
      expect(verifyGuestToken(devMinted.token)).toBeNull();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });
});

function mintedParts(token: string): [string, string] {
  const parts = token.split(".");
  expect(parts).toHaveLength(2);
  return [parts[0], parts[1]];
}
