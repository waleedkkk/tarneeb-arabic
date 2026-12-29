import type { FontDisplay, FontResource, FontSource } from "expo-font";

/**
 * مهلة انتظار تحميل الخطوط على الويب قبل فتح شاشة البداية بخط النظام.
 * القيمة 0 تفتح الشاشة فورًا دون حجز المستخدم مع `font-display: swap` وتحميل
 * مسبق للخطوط المضغوطة (WOFF2) بالتوازي مع الجافاسكربت.
 */
export const WEB_FONT_WAIT_BUDGET_MS = 0;

export function withSwapFontDisplay(
  fontMap: Record<string, FontSource>,
  isWeb: boolean,
): Record<string, FontSource> {
  if (!isWeb) return fontMap;
  const swapDisplay = "swap" as FontDisplay;
  const result: Record<string, FontSource> = {};
  for (const [family, source] of Object.entries(fontMap)) {
    if (typeof source === "string" || typeof source === "number") {
      result[family] = { uri: source, display: swapDisplay };
    } else if (source && typeof source === "object") {
      result[family] = { ...(source as FontResource), display: swapDisplay };
    } else {
      result[family] = source;
    }
  }
  return result;
}

export async function waitForThemeFontsWithBudget(
  loadPromise: Promise<unknown>,
  isWeb: boolean,
  budgetMs = WEB_FONT_WAIT_BUDGET_MS,
): Promise<void> {
  const safeLoad = Promise.resolve(loadPromise).catch(() => undefined);
  if (!isWeb) {
    await safeLoad;
    return;
  }
  if (budgetMs <= 0) {
    void safeLoad;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, budgetMs);
  });
  try {
    await Promise.race([safeLoad, timeoutPromise]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
