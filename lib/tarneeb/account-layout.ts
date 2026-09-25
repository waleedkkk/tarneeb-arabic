export const ACCOUNT_VIEWPORTS = {
  compact: { width: 360, height: 800 },
  standard: { width: 412, height: 915 },
} as const;

export function accountContentWidth(screenWidth: number, horizontalPadding = 44, cardPadding = 32): number {
  return Math.max(0, screenWidth - horizontalPadding - cardPadding);
}

export function accountGridColumns(screenWidth: number, minimumCardWidth: number): number {
  const available = accountContentWidth(screenWidth);
  if (minimumCardWidth <= 0) return 1;
  return Math.max(1, Math.min(4, Math.floor((available + 8) / (minimumCardWidth + 8))));
}

export function accountTendencyColumns(screenWidth: number): number {
  return accountGridColumns(screenWidth, 96);
}
