import { describe, expect, it } from "vitest";
import { appRouter } from "../server/routers";
import { assertCanChangeAdminRole, assertCanChangeAdminSuspension } from "../server/admin-db";
import type { TrpcContext } from "../server/_core/context";

function context(role: "user" | "admin" | null): TrpcContext {
  return {
    user: role ? {
      id: 10,
      openId: "test-user",
      name: "Test",
      email: "test@example.com",
      loginMethod: "test",
      role,
      status: "active",
      suspendedAt: null,
      suspensionReason: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    } : null,
    req: { protocol: "https", secure: true, headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

describe("admin dashboard authorization", () => {
  it("rejects regular and anonymous callers before querying admin data", async () => {
    await expect(appRouter.createCaller(context("user")).admin.listUsers({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(appRouter.createCaller(context(null)).admin.getGameConfig()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("does not allow an administrator to demote their own account", () => {
    expect(() => assertCanChangeAdminRole({
      actorUserId: 10,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      nextRole: "user",
      activeAdminCount: 2,
    })).toThrow("SELF_CHANGE");
  });

  it("keeps at least one active administrator when changing roles or suspending users", () => {
    expect(() => assertCanChangeAdminRole({
      actorUserId: 20,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      nextRole: "user",
      activeAdminCount: 1,
    })).toThrow("LAST_ADMIN");
    expect(() => assertCanChangeAdminSuspension({
      actorUserId: 20,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      suspend: true,
      activeAdminCount: 1,
    })).toThrow("LAST_ADMIN");
  });

  it("allows demotion when another active administrator remains", () => {
    expect(() => assertCanChangeAdminRole({
      actorUserId: 20,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      nextRole: "user",
      activeAdminCount: 2,
    })).not.toThrow();
  });

  it("protects the configured owner from demotion and suspension", () => {
    expect(() => assertCanChangeAdminRole({
      actorUserId: 20,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      nextRole: "user",
      activeAdminCount: 3,
      isOwner: true,
    })).toThrow("PROTECTED_OWNER");
    expect(() => assertCanChangeAdminSuspension({
      actorUserId: 20,
      targetUserId: 10,
      currentRole: "admin",
      currentStatus: "active",
      suspend: true,
      activeAdminCount: 3,
      isOwner: true,
    })).toThrow("PROTECTED_OWNER");
  });
});
