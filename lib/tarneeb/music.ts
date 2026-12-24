import type { GamePhase, MatchState } from "./types";

/**
 * منطق موسيقى الخلفية العربية (نقي وقابل للاختبار — بلا React).
 *
 * يفصل الموسيقى تمامًا عن المؤثرات الصوتية ويوفر:
 * - ثلاث مقطوعات تخت شرقي أصلية مدمجة محليًا.
 * - تحكمًا دقيقًا بمستوى الصوت وموضع التشغيل.
 * - خفضًا ذكيًا تلقائيًا أثناء المزايدة واللعب والمؤثرات الكبرى.
 */

export type MusicTrackId = "cafe-nights" | "tarab-evening" | "oud-taqasim";
export type MusicPlacement = "always" | "homeOnly" | "matchOnly";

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

const TRACK_IDS = new Set<string>(MUSIC_TRACKS.map((track) => track.id));
const PLACEMENT_IDS = new Set<string>(MUSIC_PLACEMENTS.map((entry) => entry.value));

export function getMusicTrackMeta(id: MusicTrackId): MusicTrackMeta {
  return MUSIC_TRACKS.find((track) => track.id === id) ?? MUSIC_TRACKS[0];
}

export function normalizeMusicVolume(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_MUSIC_VOLUME;
  }
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function normalizeMusicTrack(value: unknown): MusicTrackId {
  return typeof value === "string" && TRACK_IDS.has(value)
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
}

export function computeEffectiveMusicVolume(
  input: EffectiveMusicVolumeInput,
): { shouldPlay: boolean; volume: number } {
  const clampedPercent = normalizeMusicVolume(input.volumePercent);
  if (
    !input.enabled ||
    !input.isForeground ||
    clampedPercent <= 0 ||
    !shouldPlayMusicForPhase(input.phase, input.placement)
  ) {
    return { shouldPlay: false, volume: 0 };
  }

  const baseGain = Math.pow(clampedPercent / 100, 1.35) * 0.52;

  let phaseMultiplier = 1.0;
  if (input.autoDuck) {
    if (input.phase === "home") {
      phaseMultiplier = 1.0;
    } else if (input.phase === "roundResult") {
      phaseMultiplier = 0.68;
    } else if (
      (input.phase === "playing" || input.phase === "trickResult") &&
      input.isHighTension
    ) {
      phaseMultiplier = 0.72;
    } else {
      phaseMultiplier = 0.58;
    }
  }

  const sfxDuckMultiplier = input.autoDuck && input.isDuckingForSfx ? 0.28 : 1.0;
  const finalVolume = Math.max(0, Math.min(0.65, baseGain * phaseMultiplier * sfxDuckMultiplier));

  return {
    shouldPlay: true,
    volume: Math.round(finalVolume * 10000) / 10000,
  };
}
