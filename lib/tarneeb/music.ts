import type { GamePhase, MatchState } from "./types";
import {
  DEFAULT_PUBLIC_MUSIC_CATALOG,
  isSafeHttpsUrl,
  isValidMusicTrackId,
  type BuiltinMusicTrackId,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "../../shared/game-admin-runtime";

/**
 * منطق موسيقى الخلفية العربية (نقي وقابل للاختبار — بلا React).
 *
 * يفصل الموسيقى تمامًا عن المؤثرات الصوتية ويوفر:
 * - ثلاث مقطوعات تخت شرقي أصلية مدمجة محليًا + دعم مقطوعات مضافة من لوحة الإدارة.
 * - تحكمًا دقيقًا بمستوى الصوت وموضع التشغيل وسقف الصوت والكتم العام.
 * - خفضًا ذكيًا تلقائيًا أثناء المزايدة واللعب والمؤثرات الكبرى وتوجيه المراحل.
 */

export type MusicTrackId = BuiltinMusicTrackId | `custom-${string}`;
export type MusicPlacement = "always" | "homeOnly" | "matchOnly";
export type MusicDuckIntensity = "soft" | "balanced" | "strong";

export interface MusicTrackMeta {
  id: MusicTrackId;
  title: string;
  maqam: string;
  subtitle: string;
}

export const DEFAULT_MUSIC_ENABLED = true;
export const DEFAULT_MUSIC_VOLUME = 45;
export const DEFAULT_MUSIC_TRACK: MusicTrackId = "cafe-nights";
export const DEFAULT_MUSIC_PLACEMENT: MusicPlacement = "always";
export const DEFAULT_MUSIC_AUTO_DUCK = true;

export const MUSIC_TRACKS: readonly MusicTrackMeta[] = [
  {
    id: "cafe-nights",
    title: "ليالي المقهى",
    maqam: "مقام البياتي · راست",
    subtitle: "تخت شرقي دافئ بروح المقاهي العربية",
  },
  {
    id: "tarab-evening",
    title: "سهرة طرب كلاسيكي",
    maqam: "مقام النهاوند",
    subtitle: "كمانجات وعود حالم مع رِقّ هادئ",
  },
  {
    id: "oud-taqasim",
    title: "تقاسيم عود وقانون",
    maqam: "مقام الحجاز",
    subtitle: "هادئة بلا إيقاع للتركيز والمزايدة",
  },
] as const;

export const MUSIC_PLACEMENTS: readonly { value: MusicPlacement; label: string }[] = [
  { value: "always", label: "في كل الشاشات" },
  { value: "homeOnly", label: "البداية فقط" },
  { value: "matchOnly", label: "أثناء اللعب فقط" },
] as const;

export const MUSIC_VOLUME_PRESETS: readonly { label: string; value: number }[] = [
  { label: "هامس", value: 20 },
  { label: "هادئ", value: 45 },
  { label: "متوازن", value: 70 },
  { label: "بارز", value: 100 },
] as const;

const PLACEMENT_IDS = new Set<string>(MUSIC_PLACEMENTS.map((entry) => entry.value));

export function getMusicTrackMeta(
  id: MusicTrackId,
  catalog?: readonly PublicMusicTrack[],
): MusicTrackMeta {
  const fromCatalog = catalog?.find((track) => track.id === id);
  if (fromCatalog) {
    return {
      id: normalizeMusicTrack(fromCatalog.id),
      title: fromCatalog.title,
      maqam: fromCatalog.maqam,
      subtitle: fromCatalog.subtitle,
    };
  }
  return MUSIC_TRACKS.find((track) => track.id === id) ?? MUSIC_TRACKS[0];
}

export function normalizeMusicVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_MUSIC_VOLUME;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeMusicTrack(value: unknown): MusicTrackId {
  return typeof value === "string" && isValidMusicTrackId(value)
    ? (value as MusicTrackId)
    : DEFAULT_MUSIC_TRACK;
}

export function normalizeMusicPlacement(value: unknown): MusicPlacement {
  return typeof value === "string" && PLACEMENT_IDS.has(value)
    ? (value as MusicPlacement)
    : DEFAULT_MUSIC_PLACEMENT;
}

export function shouldPlayMusicForPhase(phase: GamePhase, placement: MusicPlacement): boolean {
  if (placement === "always") return true;
  if (placement === "homeOnly") return phase === "home";
  return phase !== "home";
}

export function isHighTensionMatchState(
  state: Pick<MatchState, "phase" | "bidding" | "tricksWon">,
): boolean {
  if (state.phase !== "playing" && state.phase !== "trickResult") return false;
  const highBid = (state.bidding.highestBid ?? 0) >= 10;
  const finalThreeTricks = state.tricksWon[0] + state.tricksWon[1] >= 10;
  return highBid || finalThreeTricks;
}

export interface EffectiveMusicVolumeInput {
  enabled: boolean;
  volumePercent: number;
  phase: GamePhase;
  placement: MusicPlacement;
  autoDuck: boolean;
  isDuckingForSfx: boolean;
  isHighTension: boolean;
  isForeground: boolean;
  globalMute?: boolean;
  maxVolumeCap?: number;
  autoDuckIntensity?: MusicDuckIntensity;
}

const DUCK_PROFILES: Record<
  MusicDuckIntensity,
  { roundResult: number; highTension: number; other: number; sfxDuck: number }
> = {
  soft: { roundResult: 0.82, highTension: 0.84, other: 0.74, sfxDuck: 0.45 },
  balanced: { roundResult: 0.68, highTension: 0.72, other: 0.58, sfxDuck: 0.28 },
  strong: { roundResult: 0.52, highTension: 0.55, other: 0.42, sfxDuck: 0.16 },
};

export function computeEffectiveMusicVolume(
  input: EffectiveMusicVolumeInput,
): { shouldPlay: boolean; volume: number } {
  const maxCap = typeof input.maxVolumeCap === "number" && Number.isFinite(input.maxVolumeCap)
    ? Math.max(0, Math.min(100, Math.round(input.maxVolumeCap)))
    : 100;
  const clampedPercent = Math.min(maxCap, normalizeMusicVolume(input.volumePercent));
  if (
    input.globalMute ||
    !input.enabled ||
    !input.isForeground ||
    clampedPercent <= 0 ||
    !shouldPlayMusicForPhase(input.phase, input.placement)
  ) {
    return { shouldPlay: false, volume: 0 };
  }

  const baseGain = Math.pow(clampedPercent / 100, 1.35) * 0.52;
  const duckProfile = DUCK_PROFILES[input.autoDuckIntensity ?? "balanced"];

  let phaseMultiplier = 1.0;
  if (input.autoDuck) {
    if (input.phase === "home") {
      phaseMultiplier = 1.0;
    } else if (input.phase === "roundResult") {
      phaseMultiplier = duckProfile.roundResult;
    } else if (
      (input.phase === "playing" || input.phase === "trickResult") &&
      input.isHighTension
    ) {
      phaseMultiplier = duckProfile.highTension;
    } else {
      phaseMultiplier = duckProfile.other;
    }
  }

  const sfxDuckMultiplier = input.autoDuck && input.isDuckingForSfx ? duckProfile.sfxDuck : 1.0;
  const finalVolume = Math.max(0, Math.min(0.65, baseGain * phaseMultiplier * sfxDuckMultiplier));

  return {
    shouldPlay: true,
    volume: Math.round(finalVolume * 10000) / 10000,
  };
}

export interface ResolveEffectiveMusicTrackInput {
  selectedTrack: MusicTrackId;
  phase: GamePhase;
  isHighTension: boolean;
  catalog?: readonly PublicMusicTrack[];
  stageMusicRouting?: GameAdminConfig["audio"]["stageMusicRouting"];
  playerLevel?: number;
}

export function resolveEffectiveMusicTrack(
  input: ResolveEffectiveMusicTrackInput,
): MusicTrackId {
  const catalog = input.catalog && input.catalog.length > 0 ? input.catalog : DEFAULT_PUBLIC_MUSIC_CATALOG;
  const level = typeof input.playerLevel === "number" && Number.isFinite(input.playerLevel)
    ? input.playerLevel
    : Number.MAX_SAFE_INTEGER;

  const enabled = catalog.filter((t) => t.enabled);
  const unlocked = enabled.filter((t) => (t.unlockLevel ?? 1) <= level);
  const pool = unlocked.length > 0 ? unlocked : enabled;
  if (pool.length === 0) return DEFAULT_MUSIC_TRACK;

  const poolIds = new Set(pool.map((t) => t.id));
  const routing = input.stageMusicRouting;
  if (routing?.enabled) {
    if (input.phase === "home" && routing.homeTrackId && poolIds.has(routing.homeTrackId)) {
      return normalizeMusicTrack(routing.homeTrackId);
    }
    if (input.isHighTension && routing.tensionTrackId && poolIds.has(routing.tensionTrackId)) {
      return normalizeMusicTrack(routing.tensionTrackId);
    }
    if (input.phase !== "home" && routing.matchTrackId && poolIds.has(routing.matchTrackId)) {
      return normalizeMusicTrack(routing.matchTrackId);
    }
  }

  if (poolIds.has(input.selectedTrack)) {
    return input.selectedTrack;
  }

  const defaultEntry = pool.find((t) => t.isDefault);
  return normalizeMusicTrack((defaultEntry ?? pool[0]).id);
}

/** يحوّل مسار `/api/media/:id` إلى رابط قابل للتشغيل على الويب والأجهزة الأصلية. */
export function resolveMediaAssetUri(
  urlOrPath: string | null | undefined,
  apiBaseUrl: string,
): string | null {
  if (typeof urlOrPath !== "string") return null;
  const trimmed = urlOrPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/media/") && !trimmed.includes("..") && !trimmed.includes("\\") && !trimmed.includes("%")) {
    const cleanBase = apiBaseUrl.trim().replace(/\/$/, "");
    return cleanBase ? `${cleanBase}${trimmed}` : trimmed;
  }
  if (isSafeHttpsUrl(trimmed)) return trimmed;
  return null;
}
