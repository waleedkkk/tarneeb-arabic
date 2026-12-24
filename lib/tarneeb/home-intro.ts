import type { AnimationSpeed } from "./types";

/**
 * تنسيق الحركة الافتتاحية للشاشة الرئيسية («فرش الطاولة»):
 * - يعمل مرة واحدة فقط لكل جلسة تشغيل لتبقى العودة من المباريات فورية وهادئة.
 * - خالص تمامًا بلا React Native ليبقى قابلًا للاختبار المباشر في Vitest.
 */

let homeIntroPlayed = false;

export function hasPlayedHomeIntro(): boolean {
  return homeIntroPlayed;
}

export function markHomeIntroPlayed(): void {
  homeIntroPlayed = true;
}

export function resetHomeIntroForTest(): void {
  homeIntroPlayed = false;
}

export interface HomeIntroTimings {
  shouldAnimate: boolean;
  allowAmbientMotion: boolean;
  scale: number;
  backdropDurationMs: number;
  haloDelayMs: number;
  haloDurationMs: number;
  logoDelayMs: number;
  copyDelayMs: number;
  progressionDelayMs: number;
  puzzleDelayMs: number;
  ctaDelayMs: number;
  secondaryDelayMs: number;
  footnoteDelayMs: number;
  staggerDurationMs: number;
  haloRotationMs: number;
  ctaSheenIntervalMs: number;
}

export function homeMotionScale(animationSpeed: AnimationSpeed): number {
  return animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;
}

export function getHomeIntroTimings(options: {
  playIntro: boolean;
  reduceMotion: boolean;
  animationSpeed: AnimationSpeed;
}): HomeIntroTimings {
  const scale = homeMotionScale(options.animationSpeed);
  const allowAmbientMotion = !options.reduceMotion;
  if (!options.playIntro || options.reduceMotion) {
    return {
      shouldAnimate: false,
      allowAmbientMotion,
      scale,
      backdropDurationMs: 0,
      haloDelayMs: 0,
      haloDurationMs: 0,
      logoDelayMs: 0,
      copyDelayMs: 0,
      progressionDelayMs: 0,
      puzzleDelayMs: 0,
      ctaDelayMs: 0,
      secondaryDelayMs: 0,
      footnoteDelayMs: 0,
      staggerDurationMs: 0,
      haloRotationMs: Math.round(36000 * scale),
      ctaSheenIntervalMs: Math.round(4600 * scale),
    };
  }
  return {
    shouldAnimate: true,
    allowAmbientMotion,
    scale,
    backdropDurationMs: Math.round(320 * scale),
    haloDelayMs: Math.round(40 * scale),
    haloDurationMs: Math.round(420 * scale),
    logoDelayMs: Math.round(110 * scale),
    copyDelayMs: Math.round(240 * scale),
    progressionDelayMs: Math.round(350 * scale),
    puzzleDelayMs: Math.round(440 * scale),
    ctaDelayMs: Math.round(540 * scale),
    secondaryDelayMs: Math.round(640 * scale),
    footnoteDelayMs: Math.round(740 * scale),
    staggerDurationMs: Math.round(380 * scale),
    haloRotationMs: Math.round(36000 * scale),
    ctaSheenIntervalMs: Math.round(4600 * scale),
  };
}

export interface HomeAmbientMote {
  id: string;
  leftPct: number;
  topPct: number;
  size: number;
  driftY: number;
  durationMs: number;
  delayMs: number;
  peakOpacity: number;
}

/** ست ذرات ضوء ذهبية حتمية تطفو بهدوء في الثلث العلوي من مجلس طرنيب. */
export const HOME_AMBIENT_MOTES: readonly HomeAmbientMote[] = [
  { id: "mote-1", leftPct: 18, topPct: 11, size: 3.5, driftY: -14, durationMs: 4200, delayMs: 0, peakOpacity: 0.72 },
  { id: "mote-2", leftPct: 33, topPct: 18, size: 2.5, driftY: -10, durationMs: 5100, delayMs: 650, peakOpacity: 0.56 },
  { id: "mote-3", leftPct: 52, topPct: 8, size: 4, driftY: -16, durationMs: 4700, delayMs: 1200, peakOpacity: 0.68 },
  { id: "mote-4", leftPct: 68, topPct: 15, size: 3, driftY: -12, durationMs: 5400, delayMs: 400, peakOpacity: 0.62 },
  { id: "mote-5", leftPct: 82, topPct: 23, size: 2.5, driftY: -11, durationMs: 4900, delayMs: 950, peakOpacity: 0.52 },
  { id: "mote-6", leftPct: 25, topPct: 29, size: 3, driftY: -13, durationMs: 5800, delayMs: 1500, peakOpacity: 0.48 },
] as const;
