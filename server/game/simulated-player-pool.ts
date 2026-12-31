import { createHash } from "node:crypto";
import { GUEST_DEFAULT_AVATAR_KEY } from "../../lib/tarneeb/personas-catalog";
import { PLAYER_TITLE_DEFS } from "../../lib/tarneeb/player-titles";
import type { AiPersonaId } from "../../lib/tarneeb/types";

export interface SimulatedIdentity {
  publicId: string;
  name: string;
  avatarKey: string;
  gender: "male" | "female";
  level: number;
  title: string;
  personaId: AiPersonaId;
}

const BASE_MALE_PERSONA_IDS: readonly AiPersonaId[] = [
  "hassan",
  "jihad",
  "abdulsalam",
  "walid",
  "humam",
];

const BASE_FEMALE_PERSONA_IDS: readonly AiPersonaId[] = [
  "layaan",
  "rania",
];

/**
 * Pure string keys copied from `BUILTIN_SELECTABLE_AVATARS` (58 total) so server
 * modules never import React Native image assets via `require()`.
 */
const MALE_AVATAR_KEYS: readonly string[] = [
  "male",
  "avatar-male-classic",
  "avatar-male-modern",
  "avatar-male-royal",
  "avatar-male-art",
  "avatar-vivid-male-cafe",
  "avatar-vivid-male-sapphire",
  "avatar-vivid-male-burgundy",
  "avatar-vivid-male-elder",
  "avatar-majlis-male-courtyard",
  "avatar-majlis-male-ghutra",
  "avatar-majlis-male-glasses",
  "avatar-majlis-male-bisht",
  "avatar-majlis-male-emerald-cafe",
  "avatar-majlis-male-scarf",
  "avatar-majlis-male-strategist",
  "avatar-majlis-male-keffiyeh",
  "avatar-funny-uncle-shock",
];

const FEMALE_AVATAR_KEYS: readonly string[] = [
  "female",
  "avatar-female-classic",
  "avatar-female-modern",
  "avatar-female-royal",
  "avatar-female-art",
  "avatar-vivid-female-ruby",
  "avatar-vivid-female-teal",
  "avatar-vivid-female-amethyst",
  "avatar-vivid-female-rose",
  "avatar-majlis-female-emerald-silk",
  "avatar-majlis-female-coral",
  "avatar-majlis-female-navy-gold",
  "avatar-majlis-female-pearl",
  "avatar-majlis-female-mustard-cafe",
  "avatar-majlis-female-plum-lantern",
  "avatar-majlis-female-sage",
  "avatar-majlis-female-indigo-shawl",
  "avatar-funny-grandma-boss",
];

export const NEUTRAL_AVATAR_KEYS: readonly string[] = [
  "avatar-sym-falcon",
  "avatar-sym-lion",
  "avatar-sym-dallah",
  "avatar-sym-crown-spade",
  "avatar-sym-wolf",
  "avatar-sym-owl",
  "avatar-sym-knight",
  "avatar-sym-lantern",
  "avatar-vivid-sym-falcon",
  "avatar-vivid-sym-lion",
  "avatar-vivid-sym-dallah",
  "avatar-vivid-sym-spade",
  "avatar-vivid-sym-wolf",
  "avatar-vivid-sym-owl",
  "avatar-vivid-sym-knight",
  "avatar-vivid-sym-lantern",
  "avatar-funny-cat-cards",
  "avatar-funny-camel-cool",
  "avatar-funny-panda-bluff",
  "avatar-funny-rooster-king",
  "avatar-funny-monkey-joker",
  "avatar-funny-penguin-tea",
];

export const SIMULATED_AVATAR_KEYS: readonly string[] = [
  ...MALE_AVATAR_KEYS,
  ...FEMALE_AVATAR_KEYS,
  ...NEUTRAL_AVATAR_KEYS,
];

const TITLE_LABEL_BY_KEY = new Map(PLAYER_TITLE_DEFS.map((def) => [def.key, def.label]));

function titleLabel(key: string): string {
  return TITLE_LABEL_BY_KEY.get(key) ?? PLAYER_TITLE_DEFS[0].label;
}

function selectTitleForLevel(level: number, seed: number): string {
  if (level >= 30) {
    const options = ["sheikh", "legend", "council-champion", "master"];
    return titleLabel(options[seed % options.length]);
  }
  if (level >= 15) {
    const options = ["master", "sniper", "accountant", "risk-taker"];
    return titleLabel(options[seed % options.length]);
  }
  if (level >= 7) {
    const options = ["table-owner", "accountant", "risk-taker", "sniper"];
    return titleLabel(options[seed % options.length]);
  }
  const options = ["rising", "rookie", "risk-taker"];
  return titleLabel(options[seed % options.length]);
}

function deterministicPublicId(namespace: string): string {
  const digest = createHash("sha256").update(namespace).digest("hex");
  return `p_${digest.slice(0, 8)}`;
}

function deterministicUint(seed: string): number {
  const digest = createHash("sha256").update(seed).digest();
  return digest.readUInt32BE(0);
}

const KNOWN_FEMALE_FIRST_NAMES = new Set([
  "نور",
  "سارة",
  "ساره",
  "لينا",
  "دانا",
  "ريم",
  "مريم",
  "منى",
  "هبة",
  "هبه",
  "ياسمين",
  "تالا",
  "لين",
  "جنى",
  "رنا",
  "هند",
  "أمل",
  "امل",
  "عائشة",
  "فاطمة",
  "زينب",
  "ليلى",
  "سلمى",
  "مايا",
  "حلا",
  "جود",
  "آية",
  "اية",
  "رهف",
  "شام",
  "وعد",
  "ديما",
  "لانا",
  "يارا",
  "غزل",
  "رغد",
  "ضحى",
  "هدى",
  "ندى",
  "نهى",
  "مي",
  "رؤى",
  "إيمان",
  "ايمان",
  "أروى",
  "اروى",
  "تسنيم",
  "سندس",
  "مها",
  "عبير",
  "نوال",
  "سمر",
  "لمى",
  "ملاك",
  "بيسان",
  "شهد",
  "فرح",
  "ميس",
  "ربى",
  "سجى",
  "شذى",
  "أميرة",
  "اميرة",
  "رانيا",
  "ليان",
]);

const KNOWN_MALE_TA_MARBUTA_NAMES = new Set([
  "حمزة",
  "حمزه",
  "أسامة",
  "اسامة",
  "قتيبة",
  "معاوية",
  "عكرمة",
  "طلحة",
  "عبادة",
  "عروة",
  "حذيفة",
]);

function inferGenderFromArabicName(name: string): "male" | "female" {
  const normalized = name.trim().replace(/\s+/g, " ");
  if (normalized.startsWith("أم ") || normalized.startsWith("ام ")) {
    return "female";
  }
  if (
    normalized.startsWith("أبو ") ||
    normalized.startsWith("ابو ") ||
    normalized.startsWith("عبد ")
  ) {
    return "male";
  }
  const firstToken = normalized.split(" ")[0] ?? "";
  if (KNOWN_MALE_TA_MARBUTA_NAMES.has(firstToken)) {
    return "male";
  }
  if (KNOWN_FEMALE_FIRST_NAMES.has(firstToken)) {
    return "female";
  }
  if (firstToken.endsWith("ة") && firstToken.length >= 3) {
    return "female";
  }
  return "male";
}

interface RawSeedEntry {
  name: string;
  gender: "male" | "female";
  level: number;
}

const BUILTIN_SEEDS: readonly RawSeedEntry[] = [
  // Male identities (36)
  { name: "أبو طارق", gender: "male", level: 34 },
  { name: "يزن الحمصي", gender: "male", level: 18 },
  { name: "كريم الشامي", gender: "male", level: 22 },
  { name: "أمير الشام", gender: "male", level: 31 },
  { name: "رامي الدمشقي", gender: "male", level: 14 },
  { name: "عمر القاضي", gender: "male", level: 27 },
  { name: "طارق العلي", gender: "male", level: 9 },
  { name: "خالد الحربي", gender: "male", level: 36 },
  { name: "بلال نصر", gender: "male", level: 6 },
  { name: "سامر خوري", gender: "male", level: 19 },
  { name: "فادي حداد", gender: "male", level: 11 },
  { name: "نواف العتيبي", gender: "male", level: 25 },
  { name: "مهند السعيد", gender: "male", level: 16 },
  { name: "زيد المقدسي", gender: "male", level: 29 },
  { name: "حسن المصري", gender: "male", level: 12 },
  { name: "عادل بركات", gender: "male", level: 33 },
  { name: "مازن الطويل", gender: "male", level: 8 },
  { name: "أنس الجابر", gender: "male", level: 21 },
  { name: "هيثم درويش", gender: "male", level: 15 },
  { name: "وسيم صابر", gender: "male", level: 4 },
  { name: "ليث العزام", gender: "male", level: 24 },
  { name: "مروان الزعبي", gender: "male", level: 17 },
  { name: "غيث الراشد", gender: "male", level: 7 },
  { name: "باسل منصور", gender: "male", level: 28 },
  { name: "أبو راشد", gender: "male", level: 38 },
  { name: "أبو كريم", gender: "male", level: 30 },
  { name: "أبو سامي", gender: "male", level: 26 },
  { name: "أبو عمر", gender: "male", level: 35 },
  { name: "قصي الحلبي", gender: "male", level: 10 },
  { name: "سيف الدوسري", gender: "male", level: 20 },
  { name: "رائد النجار", gender: "male", level: 5 },
  { name: "ناصر الشهري", gender: "male", level: 23 },
  { name: "توفيق سلام", gender: "male", level: 32 },
  { name: "عماد الخطيب", gender: "male", level: 13 },
  { name: "عدي العبدالله", gender: "male", level: 3 },
  { name: "زياد الصالح", gender: "male", level: 37 },
  // Female identities (20)
  { name: "سارة", gender: "female", level: 19 },
  { name: "دانا", gender: "female", level: 14 },
  { name: "نور الهدى", gender: "female", level: 28 },
  { name: "ريم الشام", gender: "female", level: 11 },
  { name: "لينا خليل", gender: "female", level: 23 },
  { name: "مريم العلي", gender: "female", level: 32 },
  { name: "هبة النجار", gender: "female", level: 9 },
  { name: "ياسمين فؤاد", gender: "female", level: 26 },
  { name: "تالا منصور", gender: "female", level: 6 },
  { name: "جنى الحربي", gender: "female", level: 17 },
  { name: "رنا سالم", gender: "female", level: 21 },
  { name: "ليلى دمشق", gender: "female", level: 30 },
  { name: "سلمى القاضي", gender: "female", level: 13 },
  { name: "مايا حداد", gender: "female", level: 8 },
  { name: "حلا بركات", gender: "female", level: 24 },
  { name: "رهف الزعبي", gender: "female", level: 5 },
  { name: "وعد نصر", gender: "female", level: 16 },
  { name: "ديما خوري", gender: "female", level: 29 },
  { name: "فرح الدوسري", gender: "female", level: 4 },
  { name: "شهد السعيد", gender: "female", level: 35 },
];

function buildIdentity(
  namespace: string,
  name: string,
  gender: "male" | "female",
  level: number,
  index: number,
): SimulatedIdentity {
  const clampedLevel = Math.min(38, Math.max(3, Math.round(level)));
  const avatarPool = gender === "female" ? FEMALE_AVATAR_KEYS : MALE_AVATAR_KEYS;
  const personaPool = gender === "female" ? BASE_FEMALE_PERSONA_IDS : BASE_MALE_PERSONA_IDS;
  const hashNum = deterministicUint(namespace);
  return {
    publicId: deterministicPublicId(namespace),
    name,
    avatarKey: avatarPool[(index + hashNum) % avatarPool.length],
    gender,
    level: clampedLevel,
    title: selectTitleForLevel(clampedLevel, index + hashNum),
    personaId: personaPool[(index + hashNum) % personaPool.length],
  };
}

const BUILTIN_IDENTITIES: readonly SimulatedIdentity[] = BUILTIN_SEEDS.map((seed, index) =>
  buildIdentity(`builtin:${index}:${seed.name}`, seed.name, seed.gender, seed.level, index),
);

function normalizeCustomNames(names: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of names) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, 24);
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

export class SimulatedPlayerPool {
  private readonly rng: () => number;
  private readonly builtInIdentities: readonly SimulatedIdentity[];
  private readonly allById = new Map<string, SimulatedIdentity>();
  private readonly activeById = new Map<string, SimulatedIdentity>();
  private customIdentities: SimulatedIdentity[] = [];
  private customNamesSet = new Set<string>();

  constructor(options?: { customNames?: string[]; rng?: () => number }) {
    this.rng = options?.rng ?? Math.random;
    this.builtInIdentities = BUILTIN_IDENTITIES;
    for (const identity of this.builtInIdentities) {
      this.allById.set(identity.publicId, identity);
    }
    if (options?.customNames) {
      this.setCustomNames(options.customNames);
    }
  }

  setCustomNames(names: string[]): void {
    const cleaned = normalizeCustomNames(names);
    const nextCustom: SimulatedIdentity[] = [];
    const nextNamesSet = new Set<string>();
    const usedIds = new Set<string>(this.builtInIdentities.map((item) => item.publicId));
    const activeByName = new Map<string, SimulatedIdentity>();

    for (const existing of this.activeById.values()) {
      usedIds.add(existing.publicId);
      activeByName.set(existing.name, existing);
    }

    for (let i = 0; i < cleaned.length; i += 1) {
      const name = cleaned[i];
      const existingActive = activeByName.get(name);
      if (existingActive) {
        usedIds.add(existingActive.publicId);
        nextCustom.push(existingActive);
        nextNamesSet.add(name);
        continue;
      }

      const gender = inferGenderFromArabicName(name);
      const hashNum = deterministicUint(`custom-level:${name}`);
      const level = 3 + (hashNum % 36);
      let salt = 0;
      let identity = buildIdentity(`custom:${name}:${salt}`, name, gender, level, i);
      while (usedIds.has(identity.publicId)) {
        salt += 1;
        identity = buildIdentity(`custom:${name}:${salt}`, name, gender, level, i);
      }
      usedIds.add(identity.publicId);
      nextCustom.push(identity);
      nextNamesSet.add(name);
    }

    this.customIdentities = nextCustom;
    this.customNamesSet = nextNamesSet;

    this.allById.clear();
    for (const identity of this.builtInIdentities) {
      this.allById.set(identity.publicId, identity);
    }
    for (const identity of this.activeById.values()) {
      this.allById.set(identity.publicId, identity);
    }
    for (const identity of nextCustom) {
      this.allById.set(identity.publicId, identity);
    }
  }

  acquire(opts?: {
    excludeIds?: Iterable<string>;
    excludeAvatarKeys?: Iterable<string>;
    preferredGender?: "male" | "female";
    avoidActiveAvatars?: boolean;
  }): SimulatedIdentity | null {
    const excluded = opts?.excludeIds ? new Set(opts.excludeIds) : null;
    const blockedAvatars = new Set<string>();
    if (opts?.excludeAvatarKeys) {
      for (const key of opts.excludeAvatarKeys) {
        if (key && key !== GUEST_DEFAULT_AVATAR_KEY) blockedAvatars.add(key);
      }
    }
    if (opts?.avoidActiveAvatars) {
      for (const active of this.activeById.values()) {
        if (active.avatarKey && active.avatarKey !== GUEST_DEFAULT_AVATAR_KEY) {
          blockedAvatars.add(active.avatarKey);
        }
      }
    }
    const activeNames = new Set<string>();
    for (const active of this.activeById.values()) {
      activeNames.add(active.name);
    }
    const isAvailable = (item: SimulatedIdentity): boolean => {
      if (this.activeById.has(item.publicId)) return false;
      if (activeNames.has(item.name)) return false;
      if (excluded?.has(item.publicId)) return false;
      return true;
    };

    const availableCustom = this.customIdentities.filter(isAvailable);
    const availableBuiltIn = this.builtInIdentities.filter(
      (item) => isAvailable(item) && !this.customNamesSet.has(item.name),
    );

    const nextUnitRng = (): number => {
      const raw = this.rng();
      return Number.isFinite(raw) ? Math.min(0.9999999999, Math.max(0, raw)) : 0;
    };

    const resolveAvatarKey = (item: SimulatedIdentity): string => {
      if (blockedAvatars.size === 0 || !blockedAvatars.has(item.avatarKey)) {
        return item.avatarKey;
      }
      const genderPool = item.gender === "female" ? FEMALE_AVATAR_KEYS : MALE_AVATAR_KEYS;
      const unusedGender = genderPool.filter((key) => !blockedAvatars.has(key));
      if (unusedGender.length > 0) {
        return unusedGender[Math.floor(nextUnitRng() * unusedGender.length)];
      }
      const unusedNeutral = NEUTRAL_AVATAR_KEYS.filter((key) => !blockedAvatars.has(key));
      if (unusedNeutral.length > 0) {
        return unusedNeutral[Math.floor(nextUnitRng() * unusedNeutral.length)];
      }
      // استنفاد جميع الصور المناسبة في النظام ← العودة لصورة الشعار الافتراضية
      return GUEST_DEFAULT_AVATAR_KEY;
    };

    const preferDistinctAvatar = (list: SimulatedIdentity[]): SimulatedIdentity[] => {
      if (blockedAvatars.size === 0 || list.length === 0) return list;
      const distinctOwn = list.filter((item) => !blockedAvatars.has(item.avatarKey));
      if (distinctOwn.length > 0) return distinctOwn;
      const hasUnusedGenderPool = (gender: "male" | "female") =>
        (gender === "female" ? FEMALE_AVATAR_KEYS : MALE_AVATAR_KEYS).some((key) => !blockedAvatars.has(key));
      const withFreeGenderPool = list.filter((item) => hasUnusedGenderPool(item.gender));
      return withFreeGenderPool.length > 0 ? withFreeGenderPool : list;
    };

    const pickFrom = (list: SimulatedIdentity[]): SimulatedIdentity | null => {
      if (list.length === 0) return null;
      const chosen = list[Math.floor(nextUnitRng() * list.length)];
      const activeCopy: SimulatedIdentity = {
        ...chosen,
        avatarKey: resolveAvatarKey(chosen),
      };
      this.activeById.set(activeCopy.publicId, activeCopy);
      return { ...activeCopy };
    };

    const preferred = opts?.preferredGender;
    if (preferred) {
      const customGender = availableCustom.filter((item) => item.gender === preferred);
      const fromCustomGender = pickFrom(preferDistinctAvatar(customGender));
      if (fromCustomGender) return fromCustomGender;

      const builtInGender = availableBuiltIn.filter((item) => item.gender === preferred);
      const fromBuiltInGender = pickFrom(preferDistinctAvatar(builtInGender));
      if (fromBuiltInGender) return fromBuiltInGender;
    }

    if (blockedAvatars.size > 0) {
      const pickedDistinct =
        pickFrom(preferDistinctAvatar(availableCustom)) ??
        pickFrom(preferDistinctAvatar(availableBuiltIn));
      if (pickedDistinct) return pickedDistinct;
    }

    return pickFrom(availableCustom) ?? pickFrom(availableBuiltIn);
  }

  release(publicId: string): void {
    this.activeById.delete(publicId);
  }

  get(publicId: string): SimulatedIdentity | undefined {
    const active = this.activeById.get(publicId);
    if (active) return { ...active };
    const stored = this.allById.get(publicId);
    return stored ? { ...stored } : undefined;
  }

  get activeCount(): number {
    return this.activeById.size;
  }
}
