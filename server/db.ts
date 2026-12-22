import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { customPartners, InsertCustomPartner, InsertPlayerProfile, InsertPlayerProgress, InsertUser, playerProfiles, playerProgress, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = "admin";
      updateSet.role = "admin";
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// TODO: add feature queries here as your schema grows.

export async function getPlayerProfile(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get player profile: database not available");
    return undefined;
  }
  const result = await db.select().from(playerProfiles).where(eq(playerProfiles.userId, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertPlayerProfile(profile: InsertPlayerProfile): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert player profile: database not available");
    return;
  }
  try {
    await db
      .insert(playerProfiles)
      .values(profile)
      .onDuplicateKeyUpdate({
        set: { name: profile.name, avatarKey: profile.avatarKey },
      });
  } catch (error) {
    console.error("[Database] Failed to upsert player profile:", error);
    throw error;
  }
}

export async function getPlayerProgress(userId: number, dbOverride?: DbClient) {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot get player progress: database not available");
    return undefined;
  }
  const result = await db.select().from(playerProgress).where(eq(playerProgress.userId, userId)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

export async function upsertPlayerProgress(progress: InsertPlayerProgress, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert player progress: database not available");
    return;
  }
  try {
    await db
      .insert(playerProgress)
      .values(progress)
      .onDuplicateKeyUpdate({
        set: { data: progress.data, totalXp: progress.totalXp },
      });
  } catch (error) {
    console.error("[Database] Failed to upsert player progress:", error);
    throw error;
  }
}

export async function getCustomPartners(userId: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot list custom partners: database not available");
    return [];
  }
  return db.select().from(customPartners).where(eq(customPartners.userId, userId));
}

export async function deleteCustomPartner(userId: number, partnerId: string): Promise<void> {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot delete custom partner: database not available");
    return;
  }
  try {
    await db.delete(customPartners).where(and(eq(customPartners.userId, userId), eq(customPartners.id, partnerId)));
  } catch (error) {
    console.error("[Database] Failed to delete custom partner:", error);
    throw error;
  }
}

export type DbClient = ReturnType<typeof drizzle>;

export class CustomPartnerOwnershipError extends Error {
  constructor(message = "Custom partner belongs to another user") {
    super(message);
    this.name = "CustomPartnerOwnershipError";
  }
}

function isDuplicateKeyError(error: unknown): boolean {
  const candidates = [
    error,
    error && typeof error === "object" ? (error as { cause?: unknown }).cause : undefined,
  ];
  return candidates.some((candidate) => {
    if (!candidate || typeof candidate !== "object") return false;
    const record = candidate as { code?: unknown; errno?: unknown };
    return record.code === "ER_DUP_ENTRY" || record.errno === 1062;
  });
}

export async function upsertCustomPartner(partner: InsertCustomPartner, dbOverride?: DbClient): Promise<void> {
  const db = dbOverride ?? (await getDb());
  if (!db) {
    console.warn("[Database] Cannot upsert custom partner: database not available");
    return;
  }

  const updateOwnedPartner = () =>
    db
      .update(customPartners)
      .set({
        name: partner.name,
        avatarKey: partner.avatarKey,
        genome: partner.genome,
        generation: partner.generation,
        stagnantGenerations: partner.stagnantGenerations,
      })
      .where(and(eq(customPartners.id, partner.id), eq(customPartners.userId, partner.userId)));

  try {
    const existing = await db
      .select({ userId: customPartners.userId })
      .from(customPartners)
      .where(eq(customPartners.id, partner.id))
      .limit(1);

    if (existing.length > 0) {
      if (existing[0].userId !== partner.userId) {
        throw new CustomPartnerOwnershipError();
      }
      await updateOwnedPartner();
      return;
    }

    await db.insert(customPartners).values(partner);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const raced = await db
        .select({ userId: customPartners.userId })
        .from(customPartners)
        .where(eq(customPartners.id, partner.id))
        .limit(1);
      if (raced.length > 0 && raced[0].userId === partner.userId) {
        await updateOwnedPartner();
        return;
      }
      throw new CustomPartnerOwnershipError();
    }
    if (error instanceof CustomPartnerOwnershipError) {
      throw error;
    }
    console.error("[Database] Failed to upsert custom partner:", error);
    throw error;
  }
}
