import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { customPartners, InsertPlayerProfile, InsertUser, playerProfiles, users } from "../drizzle/schema";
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
    throw new Error("Database unavailable while deleting custom partner");
  }
  try {
    await db.delete(customPartners).where(and(eq(customPartners.userId, userId), eq(customPartners.id, partnerId)));
  } catch (error) {
    console.error("[Database] Failed to delete custom partner:", error);
    throw error;
  }
}

export interface VersionedCustomPartnerInput {
  id: string;
  name: string;
  avatarKey: string;
  genome: string;
  generation: number;
  stagnantGenerations: number;
  baseVersion?: number;
}

export async function saveCustomPartnerVersioned(
  userId: number,
  partner: VersionedCustomPartnerInput,
): Promise<
  | { kind: "saved"; partner: typeof customPartners.$inferSelect }
  | { kind: "conflict"; partner: typeof customPartners.$inferSelect | null }
> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable while saving custom partner");

  try {
    return await db.transaction(async (tx) => {
      const wherePartner = and(eq(customPartners.id, partner.id), eq(customPartners.userId, userId));
      const [current] = await tx.select().from(customPartners).where(wherePartner).limit(1).for("update");

      if (!current) {
        if (partner.baseVersion !== undefined && partner.baseVersion !== 0) return { kind: "conflict", partner: null } as const;
        try {
          await tx.insert(customPartners).values({
            id: partner.id,
            userId,
            name: partner.name,
            avatarKey: partner.avatarKey,
            genome: partner.genome,
            generation: partner.generation,
            stagnantGenerations: partner.stagnantGenerations,
            version: 1,
          });
        } catch (error) {
          // A concurrent request may have created this id after the initial read.
          const [concurrent] = await tx.select().from(customPartners).where(wherePartner).limit(1).for("update");
          if (concurrent) return { kind: "conflict", partner: concurrent } as const;
          throw error;
        }
        const [created] = await tx.select().from(customPartners).where(wherePartner).limit(1);
        if (!created) throw new Error("Inserted custom partner could not be read back");
        return { kind: "saved", partner: created } as const;
      }

      if (partner.baseVersion === undefined || current.version !== partner.baseVersion) {
        return { kind: "conflict", partner: current } as const;
      }

      await tx
        .update(customPartners)
        .set({
          name: partner.name,
          avatarKey: partner.avatarKey,
          genome: partner.genome,
          generation: partner.generation,
          stagnantGenerations: partner.stagnantGenerations,
          version: current.version + 1,
          updatedAt: sql`CURRENT_TIMESTAMP(3)`,
        })
        .where(and(wherePartner, eq(customPartners.version, partner.baseVersion)));

      const [saved] = await tx.select().from(customPartners).where(wherePartner).limit(1);
      if (!saved) throw new Error("Updated custom partner could not be read back");
      if (saved.version !== partner.baseVersion + 1) return { kind: "conflict", partner: saved } as const;
      return { kind: "saved", partner: saved } as const;
    });
  } catch (error) {
    console.error("[Database] Failed to save custom partner with version:", error);
    throw error;
  }
}
