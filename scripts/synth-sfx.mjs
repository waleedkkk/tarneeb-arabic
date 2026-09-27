#!/usr/bin/env node
/**
 * توليد مؤثرات صوتية قصيرة تركيبيًا عبر ffmpeg — بديل محلي دقيق عند غياب توليد AI.
 * يكرس أصواتًا نظيفة قصيرة (نقرات/نغمات/ستينغرات) بدلالات حياته FEEDBACK_EVENTS.
 * الاستخدام: node scripts/synth-sfx.mjs [outDir]
 */
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const OUT = process.argv[2] ?? "assets/sounds";
mkdirSync(OUT, { recursive: true });

/**
 * بناء مرشح: سلسلة نغمات [freq, startMs, durMs, vol] + ضجيج click اختياري،
 * مع decay وloudnorm خفيفة، بخرج MP3 128k أحادي.
 */
function render(id, tones, { duration, noise = null }) {
  const parts = [];
  const mix = [];
  tones.forEach(([freq, start, dur, vol], i) => {
    parts.push(`sine=frequency=${freq}:duration=${(dur / 1000).toFixed(3)}[t${i}]`);
    parts.push(`[t${i}]adelay=${start}|${start},volume='${vol}*exp(-6*(t))':eval=frame[s${i}]`);
    mix.push(`[s${i}]`);
  });
  if (noise) {
    const n = tones.length;
    parts.push(`anoisesrc=color=brown:duration=${(duration / 1000).toFixed(3)}:seed=7[n${n}]`);
    parts.push(`[n${n}]lowpass=f=${noise.freq},volume='${noise.vol}*exp(-18*(t))':eval=frame[b${n}]`);
    mix.push(`[b${n}]`);
  }
  parts.push(`${mix.join("")}amix=inputs=${mix.length}:normalize=0,alimiter=limit=0.95[mix]`);
  parts.push("[mix]loudnorm=I=-17:TP=-2:LRA=11[out]");

  const out = join(OUT, `${id}.mp3`);
  const cmd = spawnSync("ffmpeg", [
    "-y", "-v", "error",
    "-filter_complex", parts.join(";"),
    "-map", "[out]",
    "-t", (duration / 1000).toFixed(3),
    "-ac", "1", "-ar", "44100", "-b:a", "128k", out,
  ]);
  if (cmd.status !== 0) {
    console.error(`FAIL ${id}:`, cmd.stderr?.toString().slice(0, 400));
    process.exit(1);
  }
  console.log("ok", out);
}

// --- المؤثرات الحرجة (≤40KB) ---
render("cardPlayed", [[190, 0, 90, 0.9], [380, 0, 60, 0.35]], { duration: 250, noise: { freq: 6500, vol: 0.8 } });
render("opponentPlayed", [[150, 0, 90, 0.55]], { duration: 250, noise: { freq: 4500, vol: 0.45 } });
render("buttonPress", [[1400, 0, 45, 0.5], [950, 45, 55, 0.6]], { duration: 150 });
render("illegalMove", [[200, 0, 110, 0.55], [155, 0, 140, 0.45]], { duration: 280 });
render("bidPlaced", [[3300, 0, 70, 0.5], [4700, 12, 60, 0.35]], { duration: 250 });
render("trumpSelected", [[880, 0, 130, 0.5], [1318, 120, 180, 0.45]], { duration: 450 });

// --- مؤثرات وسطية (≤60KB) ---
render("trickWon", [[440, 0, 130, 0.4], [660, 110, 150, 0.4], [880, 250, 240, 0.42]], { duration: 650, noise: { freq: 8000, vol: 0.12 } });
render("trickLost", [[330, 0, 170, 0.4], [220, 160, 240, 0.36]], { duration: 600 });
render("roundWon", [[523, 0, 150, 0.4], [659, 140, 150, 0.4], [784, 280, 300, 0.45], [1046, 420, 360, 0.4]], { duration: 1000 });
render("roundLost", [[392, 0, 200, 0.38], [294, 200, 380, 0.34]], { duration: 900 });

// --- الستينغرات (≤200KB) ---
render("matchWon", [[523, 0, 160, 0.38], [659, 150, 160, 0.4], [784, 300, 180, 0.42], [1046, 460, 420, 0.45], [1318, 740, 900, 0.4]], { duration: 2600, noise: { freq: 9000, vol: 0.06 } });
render("matchLost", [[440, 0, 300, 0.34], [349, 300, 320, 0.3], [220, 620, 700, 0.26]], { duration: 2100 });
