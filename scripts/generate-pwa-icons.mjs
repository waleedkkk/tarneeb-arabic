import Jimp from "jimp-compact";
import { mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "assets", "images", "icon.png");
const OUT = join(ROOT, "public", "icons");
// أخضر طرنيب الداكن من theme-tokens (APP_COLORS.ink).
const INK = 0x0e3b2eff;

async function main() {
  mkdirSync(OUT, { recursive: true });
  const src = await Jimp.read(SRC);

  // أيقونات عادية بأحجام PWA المطلوبة.
  for (const size of [192, 512]) {
    await src.clone().resize(size, size).writeAsync(join(OUT, `icon-${size}.png`));
  }
  // Maskable: الأيقونة بحجم 80% متمركزة على خلفية كاملة (منطقة الأمان).
  const maskable = await new Jimp(512, 512, INK);
  maskable.composite(src.clone().resize(410, 410), 51, 51);
  await maskable.writeAsync(join(OUT, "maskable-512.png"));
  // Apple touch icon بدون شفافية (iOS يضيف زواياه بنفسه).
  const apple = await new Jimp(180, 180, INK);
  apple.composite(src.clone().resize(180, 180), 0, 0);
  await apple.writeAsync(join(OUT, "apple-touch-icon.png"));
  console.log("PWA icons written to public/icons/");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
