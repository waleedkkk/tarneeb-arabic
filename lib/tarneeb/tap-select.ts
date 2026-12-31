/** نتيجة الضغطة على ورقة في يد اللعب: إبراز أولًا، ورمي عند التكرار. */
export type TapSelectAction = "play" | "select";

/**
 * الضغطة الأولى على ورقة (أو على ورقة مختلفة عن المبرزة) تُبرزها فقط،
 * والضغطة الثانية على نفس الورقة المبرزة ترميها — حتى لا تُرمى ورقة
 * بلمسة خاطئة. السحب-إفلات يبقى رميًا مباشرًا (نية صريحة) خارج هذه الدالة.
 */
export interface ResolveTapOptions {
  /** عند وجود ورقة قانونية وحيدة فقط وتفعيل الإعداد، تُرمى بلمسة واحدة مباشرة. */
  singleLegalPlay?: boolean;
}

export function resolveTapAction(
  selectedCardId: string | null,
  tappedCardId: string,
  options?: ResolveTapOptions,
): TapSelectAction {
  if (options?.singleLegalPlay) return "play";
  return selectedCardId === tappedCardId ? "play" : "select";
}
