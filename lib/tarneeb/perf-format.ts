/**
 * تنسيق قياسات نهاية الجولة (أرقام وأسماء مهام فقط — آمن للخصوصية).
 * وحدة نقية بلا اعتماديات أصلية لتعمل في الاختبارات والويب والهاتف.
 */
export function formatRoundTimings(round: number, timings: { name: string; ms: number }[]): string {
  const parts = timings.map((t) => `${t.name} ${Math.max(0, Math.round(t.ms))}ms`);
  return `أداء نهاية الجولة ${round}: ${parts.join(" · ")}`;
}
