/**
 * إعادة تشغيل صوت لا تصمت أبدًا بصمت مريب:
 * - فشل seekTo (صوت لم يُحمَّل بعد) لا يمنع play — يبدأ التحميل ويعزف متى جهز.
 * - رفض play (مقاطعة AbortError عند تتابع الضربات) ممسوك صراحةً — فالضربة
 *   الأحدث هي الفائزة وهذا صحيح، دون unhandled rejection.
 * كل مرحلة في try مستقل حتى لا تُسقط واحدةٌ البقية.
 */
export interface ReplayablePlayer {
  set volume(value: number);
  seekTo(seconds: number): void;
  play(): unknown;
}

export function replayPlayerSound(player: ReplayablePlayer, volume: number): void {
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
