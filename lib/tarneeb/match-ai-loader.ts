type MatchAiBundle = typeof import("./match-ai-bundle");

let cachedBundle: MatchAiBundle | null = null;
let inflight: Promise<MatchAiBundle> | null = null;

/** يحمّل حزمة الذكاء والتطور عند الطلب ويخزّنها في الذاكرة لبقية الجلسة. */
export function loadMatchAiBundle(): Promise<MatchAiBundle> {
  if (cachedBundle) return Promise.resolve(cachedBundle);
  if (!inflight) {
    inflight = import("./match-ai-bundle").then((mod) => {
      cachedBundle = mod;
      return mod;
    }).catch((err) => {
      inflight = null;
      throw err;
    });
  }
  return inflight;
}

export function getLoadedMatchAiBundle(): MatchAiBundle | null {
  return cachedBundle;
}
