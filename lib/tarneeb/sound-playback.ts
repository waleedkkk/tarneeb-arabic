/**
 * إعادة تشغيل صوت لا تصمت أبدًا بصمت مريب:
 * - فشل seekTo (صوت لم يُحمَّل بعد) لا يمنع play — يبدأ التحميل ويعزف متى جهز.
 * - رفض play (مقاطعة AbortError عند تتابع الضربات) ممسوك صراحةً — فالضربة
 *   الأحدث هي الفائزة وهذا صحيح، دون unhandled rejection.
 * كل مرحلة في try مستقل حتى لا تُسقط واحدةٌ البقية.
 */
export interface ReplayablePlayer {
  set volume(value: number);
  playbackRate?: number;
  setPlaybackRate?(rate: number): void;
  seekTo(seconds: number): void;
  play(): unknown;
}

export interface LoopingPlayer {
  loop: boolean;
  volume: number;
  playbackRate?: number;
  setPlaybackRate?(rate: number): void;
  play(): unknown;
  pause(): void;
}

export function replayPlayerSound(player: ReplayablePlayer, volume: number, playbackRate?: number): void {
  if (playbackRate !== undefined) {
    try {
      if (typeof player.setPlaybackRate === "function") {
        player.setPlaybackRate(playbackRate);
      } else {
        player.playbackRate = playbackRate;
      }
    } catch {
      // يظل التشغيل ممكنًا بالسرعة الافتراضية لو رفض الجهاز تغيير الطبقة.
    }
  }
  try {
    player.volume = volume;
  } catch {
    // يظل التشغيل ممكنًا لو رفض الجهاز ضبط المستوى.
  }
  try {
    player.seekTo(0);
  } catch {
    // غير محمل بعد — نعزف من الموضع الحالي بدل تخطي الضربة كلها.
  }
  try {
    const result = player.play();
    if (result instanceof Promise) result.catch(() => undefined);
  } catch {
    // يظل اللعب متاحًا إذا رفض الجهاز التشغيل أو قاطعه.
  }
}

let webAudioUnlocked = false;
const webAudioUnlockListeners = new Set<() => void>();

export function isWebAudioUnlocked(): boolean {
  return webAudioUnlocked;
}

export function markWebAudioUnlocked(): void {
  if (webAudioUnlocked) return;
  webAudioUnlocked = true;
  for (const listener of Array.from(webAudioUnlockListeners)) {
    try {
      listener();
    } catch {
      // لا نُفشل التشغيل بسبب مستمع واجهة.
    }
  }
}

export function subscribeWebAudioUnlock(listener: () => void): () => void {
  webAudioUnlockListeners.add(listener);
  return () => {
    webAudioUnlockListeners.delete(listener);
  };
}

export function syncLoopingPlayer(
  player: LoopingPlayer,
  shouldPlay: boolean,
  volume: number,
  playbackRate?: number,
): void {
  try {
    player.loop = true;
  } catch {
    // يظل التحكم بالحالة ممكنًا إن رفض المشغل ضبط التكرار مؤقتًا.
  }
  if (playbackRate !== undefined && Number.isFinite(playbackRate)) {
    const safeRate = Math.min(2, Math.max(0.5, playbackRate));
    try {
      if (typeof player.setPlaybackRate === "function") {
        player.setPlaybackRate(safeRate);
      } else {
        player.playbackRate = safeRate;
      }
    } catch {
      // يظل التشغيل ممكنًا بالسرعة الافتراضية لو رفض الجهاز تغيير السرعة.
    }
  }
  try {
    player.volume = volume;
  } catch {
    // يظل التشغيل أو الإيقاف ممكنًا لو رفض الجهاز ضبط المستوى.
  }
  if (shouldPlay) {
    try {
      const result = player.play();
      if (result instanceof Promise) {
        result.then(() => markWebAudioUnlocked()).catch(() => undefined);
      } else if (typeof window !== "undefined") {
        const paused =
          player && typeof player === "object" && "media" in player
            ? Boolean(((player as { media?: { paused?: unknown } }).media)?.paused)
            : false;
        if (!paused) markWebAudioUnlocked();
      }
    } catch {
      // يظل اللعب متاحًا إذا رفض الجهاز التشغيل أو قاطعه.
    }
    return;
  }
  try {
    player.pause();
  } catch {
    // لا نُفشل دورة حياة التطبيق إن فشل إيقاف مشغل غير محمل بعد.
  }
}

export function deferWebAudioPreload(players: readonly unknown[]): void {
  for (const player of players) {
    if (!player || typeof player !== "object" || !("media" in player)) continue;
    try {
      const media = (player as { media?: unknown }).media;
      if (!media || typeof media !== "object") continue;
      const isHtmlMedia = typeof HTMLMediaElement !== "undefined" && media instanceof HTMLMediaElement;
      if (isHtmlMedia || "preload" in media) {
        (media as { preload: string }).preload = "none";
      }
    } catch {
      // يظل المشغل صالحًا للعمل حتى إن منع المتصفح تعديل preload.
    }
  }
}
