import type { AiLevel, AnimationSpeed } from "./types";

/**
 * مهلة دور البوت قبل تنفيذ قراره المحسوب — إيقاع مقصود ليرى اللاعب
 * اللعب، لا زمن تفكير. الخبير يتأنى أكثر والمبتدئ أسرع، والرمي أسرع
 * من المزايدة/الطرنيب. السرعة «سريعة» تنصّف المهلة.
 */
export function aiTurnDelayMs(
  kind: "play" | "bid",
  level: AiLevel,
  speed: AnimationSpeed,
): number {
  const base = kind === "play"
    ? level === "خبير" ? 450 : level === "مبتدئ" ? 350 : 400
    : level === "خبير" ? 600 : level === "مبتدئ" ? 400 : 550;
  const factor = speed === "هادئة" ? 1.24 : speed === "سريعة" ? 0.5 : 1;
  return Math.round(base * factor);
}
