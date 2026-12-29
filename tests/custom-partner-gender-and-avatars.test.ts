import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { mergePartners, pushPartnerToCloud } from "../lib/tarneeb/account-sync";
import { getPersonaLibrary, resolveDialogueVoiceKey } from "../lib/tarneeb/persona-dialogue";
import {
  BUILTIN_SELECTABLE_AVATARS,
  avatarUriForKey,
  clearCustomPersonas,
  getRemoteCustomAvatars,
  inferGenderFromAvatarKey,
  isValidAvatarKey,
  registerCustomPersona,
  resolveAvatarSource,
  resolveCustomPartnerGender,
  setRemoteCustomAvatars,
  type PersonaGenome,
} from "../lib/tarneeb/personas";
import {
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
} from "../shared/game-admin-config";
import type { CustomPartnerData } from "../lib/tarneeb/storage";

const MALE_VOICES = new Set(["walid", "hassan", "jihad", "humam", "abdulsalam"]);
const FEMALE_VOICES = new Set(["layaan", "rania"]);

const GENOME_SWEEP: PersonaGenome[] = [
  { bidBias: -0.45, trumpLengthBias: 0.1, trumpHonorBias: 0.85, leadRankBias: -0.12, preserveTrump: true, preferWinningPressure: false },
  { bidBias: 0.2, trumpLengthBias: 0.25, trumpHonorBias: 0.65, leadRankBias: -0.05, preserveTrump: true, preferWinningPressure: false },
  { bidBias: 0.35, trumpLengthBias: 0.5, trumpHonorBias: 0.4, leadRankBias: 0, preserveTrump: true, preferWinningPressure: false },
  { bidBias: 0.6, trumpLengthBias: 0.8, trumpHonorBias: 0.25, leadRankBias: 0.18, preserveTrump: false, preferWinningPressure: true },
  { bidBias: 0.75, trumpLengthBias: 0.9, trumpHonorBias: 0.3, leadRankBias: 0.22, preserveTrump: false, preferWinningPressure: true },
  { bidBias: 0.05, trumpLengthBias: 0.35, trumpHonorBias: 0.7, leadRankBias: 0.06, preserveTrump: true, preferWinningPressure: false },
];

function makePartner(overrides: Partial<CustomPartnerData>): CustomPartnerData {
  return {
    id: overrides.id ?? "cp-test-1",
    name: overrides.name ?? "أبو أحمد",
    avatarKey: overrides.avatarKey ?? "male",
    gender: overrides.gender,
    genome: overrides.genome ?? GENOME_SWEEP[1],
    generation: 2,
    stagnantGenerations: 0,
    createdAt: 1000,
    updatedAt: 2000,
  };
}

afterEach(() => {
  clearCustomPersonas();
  setRemoteCustomAvatars([]);
});

describe("Custom partner gender and strict dialogue voice lock", () => {
  it("never assigns female voices (rania/layaan) to a male custom partner across all genomes", () => {
    for (let i = 0; i < GENOME_SWEEP.length; i += 1) {
      const partner = makePartner({
        id: `cp-male-${i}`,
        avatarKey: "avatar-sym-falcon",
        gender: "male",
        genome: GENOME_SWEEP[i],
      });
      registerCustomPersona(partner);
      const voice = resolveDialogueVoiceKey(partner.id);
      expect(MALE_VOICES.has(voice), `genome ${i} got ${voice}`).toBe(true);
      expect(FEMALE_VOICES.has(voice)).toBe(false);

      const lines = getPersonaLibrary(partner.id);
      expect(lines.some((line) => line.text.includes("واثقة") || line.text.includes("فاهمة"))).toBe(false);
    }
  });

  it("never assigns male voices to a female custom partner across all genomes", () => {
    for (let i = 0; i < GENOME_SWEEP.length; i += 1) {
      const partner = makePartner({
        id: `cp-female-${i}`,
        avatarKey: "avatar-vivid-female-ruby",
        gender: "female",
        genome: GENOME_SWEEP[i],
      });
      registerCustomPersona(partner);
      const voice = resolveDialogueVoiceKey(partner.id);
      expect(FEMALE_VOICES.has(voice), `genome ${i} got ${voice}`).toBe(true);
      expect(MALE_VOICES.has(voice)).toBe(false);
    }
  });

  it("infers gender accurately from built-in and remote avatars and honors explicit gender override", () => {
    expect(inferGenderFromAvatarKey("avatar-vivid-male-sapphire")).toBe("male");
    expect(inferGenderFromAvatarKey("avatar-vivid-female-amethyst")).toBe("female");
    expect(inferGenderFromAvatarKey("avatar-funny-uncle-shock")).toBe("male");
    expect(inferGenderFromAvatarKey("avatar-funny-grandma-boss")).toBe("female");
    expect(inferGenderFromAvatarKey("avatar-funny-cat-cards")).toBeNull();
    expect(inferGenderFromAvatarKey("avatar-sym-lion")).toBeNull();

    expect(resolveCustomPartnerGender({ avatarKey: "avatar-vivid-female-rose" })).toBe("female");
    expect(resolveCustomPartnerGender({ avatarKey: "avatar-vivid-female-rose", gender: "male" })).toBe("male");
    expect(resolveCustomPartnerGender({ avatarKey: "avatar-sym-dallah", gender: "female" })).toBe("female");
    expect(resolveCustomPartnerGender({ avatarKey: "avatar-sym-dallah" })).toBe("male");
  });

  it("round-trips custom partner gender through account-sync genome serialization", async () => {
    let savedGenome = "";
    const partner = makePartner({ id: "cp-sync", avatarKey: "avatar-funny-panda-bluff", gender: "female" });
    await pushPartnerToCloud(
      {
        sessionToken: "tok",
        transport: {
          getProfile: async () => null,
          listPartners: async () => [],
          saveProfile: async () => undefined,
          savePartner: async (input) => {
            savedGenome = input.genome;
          },
          deletePartner: async () => undefined,
          getProgress: async () => null,
          saveProgress: async () => undefined,
          getEvolvedPersonas: async () => null,
          saveEvolvedPersonas: async () => undefined,
          getCampaign: async () => null,
          saveCampaign: async () => undefined,
          getPuzzles: async () => null,
          savePuzzles: async () => undefined,
          logout: async () => undefined,
        },
      },
      partner,
    );
    expect(JSON.parse(savedGenome).gender).toBe("female");

    const merged = mergePartners([], [
      {
        id: "cp-sync",
        name: partner.name,
        avatarKey: partner.avatarKey,
        genome: savedGenome,
        generation: 2,
        stagnantGenerations: 0,
        createdAt: 1000,
        updatedAt: 3000,
      },
    ]);
    expect(merged.partners[0].gender).toBe("female");
    expect("gender" in merged.partners[0].genome).toBe(false);
  });
});

describe("58 diverse built-in avatars and admin customAvatars registry", () => {
  it("bundles all 58 selectable avatars on disk across male, female, symbolic, and funny categories", () => {
    expect(BUILTIN_SELECTABLE_AVATARS).toHaveLength(58);
    const categories = new Map<string, number>();
    for (const avatar of BUILTIN_SELECTABLE_AVATARS) {
      categories.set(avatar.category, (categories.get(avatar.category) ?? 0) + 1);
      expect(isValidAvatarKey(avatar.key), avatar.key).toBe(true);
      expect(avatarUriForKey(avatar.key), avatar.key).toBe(avatar.filename);
      expect(
        existsSync(join(process.cwd(), "assets", "images", "avatars", avatar.filename)),
        avatar.filename,
      ).toBe(true);
    }
    expect(categories.get("male")).toBe(17);
    expect(categories.get("female")).toBe(17);
    expect(categories.get("symbolic")).toBe(16);
    expect(categories.get("funny")).toBe(8);
  });

  it("validates, normalizes, and resolves admin-uploaded custom avatars", () => {
    const cfg = structuredClone(DEFAULT_GAME_ADMIN_CONFIG);
    cfg.content.customAvatars = [
      {
        id: "adm-av-goldenfalcon1",
        label: "صقر ذهبي",
        imageUrl: "/api/media/av-1",
        category: "symbolic",
        audience: "both",
        enabled: true,
      },
      {
        id: "adm-av-ladycard2",
        label: "سيدة الورق",
        imageUrl: "https://example.com/lady.png",
        category: "female",
        audience: "partner",
        enabled: true,
      },
    ];
    expect(gameAdminConfigSchema.safeParse(cfg).success).toBe(true);

    const normalized = normalizeGameAdminConfig({
      ...cfg,
      content: {
        ...cfg.content,
        customAvatars: [...cfg.content.customAvatars, { id: "bad", imageUrl: "javascript:alert(1)" }],
      },
    });
    expect(normalized.content.customAvatars).toHaveLength(2);

    setRemoteCustomAvatars(
      normalized.content.customAvatars.map((entry) => ({
        id: entry.id,
        label: entry.label,
        imageUri: entry.imageUrl.startsWith("/api/media/")
          ? `https://tarneb.duckdns.org${entry.imageUrl}`
          : entry.imageUrl,
        category: entry.category,
        audience: entry.audience,
        enabled: entry.enabled,
      })),
    );
    expect(isValidAvatarKey("adm-av-goldenfalcon1")).toBe(true);
    expect(getRemoteCustomAvatars("member")).toHaveLength(1);
    expect(getRemoteCustomAvatars("partner")).toHaveLength(2);
    expect(resolveAvatarSource({ avatarKey: "adm-av-ladycard2" })).toEqual({
      uri: "https://example.com/lady.png",
    });
    expect(resolveCustomPartnerGender({ avatarKey: "adm-av-ladycard2" })).toBe("female");
  });
});
