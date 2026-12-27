import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

import {
  GUEST_DEFAULT_AVATAR_KEY,
  avatarUriForKey,
  isDefaultAvatarKey,
  isValidAvatarKey,
  isValidCustomAvatarUri,
  resolveAvatarSource,
} from "../lib/tarneeb/personas";
import { pushPartnerToCloud } from "../lib/tarneeb/account-sync";
import type { CustomPartnerData } from "../lib/tarneeb/storage";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

const genome = {
  bidBias: 0,
  trumpLengthBias: 0.5,
  trumpHonorBias: 0.4,
  leadRankBias: 0,
  preserveTrump: true,
  preferWinningPressure: false,
};

describe("صور البروفايل والشريك: افتراضية ومخصصة", () => {
  it("مفاتيح الصور الافتراضية الجديدة والمفاتيح القديمة للتوافق", () => {
    expect(GUEST_DEFAULT_AVATAR_KEY).toBe("guest");
    expect(avatarUriForKey("guest")).toBe("default-guest.jpg");
    expect(existsSync(join(root, "assets", "images", "avatars", "default-guest.jpg"))).toBe(true);
    expect(avatarUriForKey("male")).toBe("default-man.jpg");
    expect(avatarUriForKey("female")).toBe("default-woman.jpg");
    expect(avatarUriForKey("walid")).toBe("walid.jpg");
    expect(avatarUriForKey("unknown")).toBe("default-man.jpg");
    expect(isDefaultAvatarKey("guest")).toBe(true);
    expect(isDefaultAvatarKey("male")).toBe(true);
    expect(isDefaultAvatarKey("walid")).toBe(false);
    expect(isValidAvatarKey("guest")).toBe(true);
    expect(isValidAvatarKey("walid")).toBe(true);
    expect(source("components/tarneeb/table.tsx")).toContain("GUEST_DEFAULT_AVATAR_KEY");
    expect(source("app/(tabs)/account.tsx")).toContain("GUEST_DEFAULT_AVATAR_KEY");
    expect(source("components/account/profile-editor-sheet.tsx")).toContain("GUEST_DEFAULT_AVATAR_KEY");
  });

  it("روابط الصور المخصصة تُقبل بشروط وتُرفض العشوائية", () => {
    expect(isValidCustomAvatarUri("file:///doc/avatar-1.jpg")).toBe(true);
    expect(isValidCustomAvatarUri("content://media/1")).toBe(true);
    expect(isValidCustomAvatarUri("https://x.test/a.jpg")).toBe(true);
    expect(isValidCustomAvatarUri("blob:https://x/1")).toBe(true);
    expect(isValidCustomAvatarUri("data:image/jpeg;base64,/9j/")).toBe(true);
    expect(isValidCustomAvatarUri("")).toBe(false);
    expect(isValidCustomAvatarUri("ftp://x/a.jpg")).toBe(false);
    expect(isValidCustomAvatarUri("not-a-uri")).toBe(false);
    expect(isValidCustomAvatarUri(undefined)).toBe(false);
  });

  it("العرض الموحد يفضل المخصصة ثم الجاهزة", () => {
    expect(resolveAvatarSource({ avatarKey: "male", avatarUri: "file:///doc/a.jpg" })).toEqual({
      uri: "file:///doc/a.jpg",
    });
    const fallback = resolveAvatarSource({ avatarKey: "female" });
    expect(fallback).toBeDefined();
  });

  it("المزامنة السحابية لا ترفع الصورة المخصصة (محلية فقط)", async () => {
    let sent: Record<string, unknown> | null = null;
    const transport = {
      logout: async () => undefined,
      getProfile: async () => null,
      listPartners: async () => [],
      saveProfile: async () => undefined,
      savePartner: async (input: Record<string, unknown>) => {
        sent = input;
      },
      deletePartner: async () => undefined,
    };
    const partner: CustomPartnerData = {
      id: "p1",
      name: "شريكي",
      avatarKey: "male",
      avatarUri: "file:///doc/a.jpg",
      genome: { ...genome },
      generation: 2,
      stagnantGenerations: 0,
      createdAt: 1,
      updatedAt: 2,
    };
    await pushPartnerToCloud({ sessionToken: "tok", transport }, partner);
    expect(sent).not.toBeNull();
    expect(sent).not.toHaveProperty("avatarUri");
    expect(sent).toMatchObject({ id: "p1", name: "شريكي", avatarKey: "male" });
  });

  it("الواجهة: منتقي أفتار متنوع مع زر رفع بدل وجوه الخصوم", () => {
    const profile = source("components/account/profile-editor-sheet.tsx");
    const picker = source("components/account/avatar-picker-grid.tsx");
    const management = source("components/account/account-management-section.tsx");
    expect(profile).toContain("<AvatarPickerGrid");
    expect(profile).toContain('audience="member"');
    expect(profile).toContain("اختيار صورة مخصصة");
    expect(profile).toContain("pickCustomAvatar");
    expect(picker).toContain("BUILTIN_SELECTABLE_AVATARS");
    expect(picker).toContain("getRemoteCustomAvatars");
    expect(management).toContain("resolveAvatarSource(partner)");
    const upload = source("lib/tarneeb/avatar-upload.ts");
    expect(upload).toContain("requestMediaLibraryPermissionsAsync");
    expect(upload).toContain("launchImageLibraryAsync");
    expect(upload).not.toContain("expo-file-system");
    // روابط الويب المؤقتة تُحوَّل لثابتة حتى لا تختفي الصورة بعد التحديث
    expect(upload).toContain("readAsDataURL");
  });
});
