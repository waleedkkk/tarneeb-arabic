import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** يقرأ أبعاد PNG من ترويسة IHDR دون مكتبات خارجية. */
function pngDimensions(relative: string): { width: number; height: number } {
  const buffer = readFileSync(join(process.cwd(), relative));
  expect(buffer.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

/** يقرأ أبعاد JPEG من علامة SOF دون مكتبات خارجية (يعمل في CI بلا ffprobe). */
function jpegDimensions(relative: string): { width: number; height: number } {
  const buffer = readFileSync(join(process.cwd(), relative));
  expect(buffer[0]).toBe(0xff);
  expect(buffer[1]).toBe(0xd8); // SOI
  let offset = 2;
  for (;;) {
    while (offset < buffer.length && buffer[offset] !== 0xff) offset += 1;
    let mark = offset + 1;
    while (mark < buffer.length && buffer[mark] === 0xff) mark += 1; // بايتات الحشو
    if (mark + 7 >= buffer.length) throw new Error(`SOF not found in ${relative}`);
    const marker = buffer[mark];
    if (marker === 0x00) {
      offset = mark + 1;
      continue; // محشو (لا يحدث قبل SOS لكنه آمن)
    }
    // SOF0..SOF15 باستثناء DHT (C4) وDAC (C8) وJPG (CC) — تسبق SOS دائمًا فلا بيانات إنتروبية هنا
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: buffer.readUInt16BE(mark + 4), width: buffer.readUInt16BE(mark + 6) };
    }
    if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      offset = mark + 1; // مقاطع بلا طول
    } else {
      offset = mark + 1 + buffer.readUInt16BE(mark + 1);
    }
  }
}

describe("أصول الصور مضغوطة بأبعاد مقصودة", () => {
  it("شعارات الرئيسية ≤440px (ضعف العرض المعروض 220) وكل منها ≤120KB", () => {
    for (const file of [
      "assets/images/tarneeb-home-logo.png",
      "assets/images/tarneeb-home-logo-ishraqa.png",
    ]) {
      const { width, height } = pngDimensions(file);
      expect(width, file).toBeLessThanOrEqual(440);
      expect(height, file).toBeLessThanOrEqual(440);
      expect(statSync(join(process.cwd(), file)).size, file).toBeLessThanOrEqual(120 * 1024);
    }
  });

  it("خلفية إشراقة الرئيسية ≤720×1280px وحجمها ≤120KB", () => {
    const file = "assets/images/home-majlis-bg-ishraqa.jpg";
    const { width, height } = jpegDimensions(file);
    expect(width).toBeLessThanOrEqual(720);
    expect(height).toBeLessThanOrEqual(1280);
    expect(statSync(join(process.cwd(), file)).size).toBeLessThanOrEqual(120 * 1024);
  });

  it("الأيقونة تبقى 1024 (شرط المتاجر) وحجمها ≤1.10MB", () => {
    const file = "assets/images/icon.png";
    const { width, height } = pngDimensions(file);
    expect(width).toBe(1024);
    expect(height).toBe(1024);
    expect(statSync(join(process.cwd(), file)).size).toBeLessThanOrEqual(1.1 * 1024 * 1024);
  });

  it("الأفاتار ≤160px (ضعف أكبر عرض 76) وكل ملف ≤12KB والمجموع ≤360KB (49 صورة)", () => {
    const dir = join(process.cwd(), "assets/images/avatars");
    const files = readdirSync(dir).filter((name) => name.endsWith(".jpg"));
    expect(files.length).toBeGreaterThan(0);
    let total = 0;
    for (const name of files) {
      const file = join("assets/images/avatars", name);
      const { width, height } = jpegDimensions(file);
      expect(Math.max(width, height), name).toBeLessThanOrEqual(160);
      const size = statSync(join(process.cwd(), file)).size;
      expect(size, name).toBeLessThanOrEqual(12 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(360 * 1024);
  });

  it("شعارات أوراق الصورة (A/K/Q/J) ≤128×128px وكل منها ≤12KB والمجموع ≤50KB", () => {
    const names = ["court-ace.png", "court-king.png", "court-queen.png", "court-jack.png"];
    let total = 0;
    for (const name of names) {
      const file = join("assets/images/cards", name);
      const { width, height } = pngDimensions(file);
      expect(width, name).toBeLessThanOrEqual(128);
      expect(height, name).toBeLessThanOrEqual(128);
      const size = statSync(join(process.cwd(), file)).size;
      expect(size, name).toBeLessThanOrEqual(12 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(50 * 1024);
  });

  it("صور أوراق الشخصيات الكلاسيكية لإشراقة (K/Q/J) ≤140×204px وكل منها ≤16KB والمجموع ≤45KB", () => {
    const names = ["court-ishraqa-king.jpg", "court-ishraqa-queen.jpg", "court-ishraqa-jack.jpg"];
    let total = 0;
    for (const name of names) {
      const file = join("assets/images/cards", name);
      const { width, height } = jpegDimensions(file);
      expect(width, name).toBeLessThanOrEqual(140);
      expect(height, name).toBeLessThanOrEqual(204);
      const size = statSync(join(process.cwd(), file)).size;
      expect(size, name).toBeLessThanOrEqual(16 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(45 * 1024);
  });

  it("ظهور البطاقات الفنية التسعة ≤140×204px وكل منها ≤22KB والمجموع ≤160KB", () => {
    const names = [
      "back-emerald.jpg",
      "back-arabesque.jpg",
      "back-sadu.jpg",
      "back-palace.jpg",
      "back-walnut.jpg",
      "back-navy.jpg",
      "back-majesty.jpg",
      "back-royal.jpg",
      "back-ishraqa.jpg",
    ];
    let total = 0;
    for (const name of names) {
      const file = join("assets/images/cards", name);
      const { width, height } = jpegDimensions(file);
      expect(width, name).toBeLessThanOrEqual(140);
      expect(height, name).toBeLessThanOrEqual(204);
      const size = statSync(join(process.cwd(), file)).size;
      expect(size, name).toBeLessThanOrEqual(22 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(160 * 1024);
  });

  it("إطارات الصورة الرمزية الأربعة ≤160×160px وكل منها ≤18KB والمجموع ≤72KB", () => {
    const names = ["frame-bronze.png", "frame-silver.png", "frame-gold.png", "frame-diamond.png"];
    let total = 0;
    for (const name of names) {
      const file = join("assets/images/frames", name);
      const { width, height } = pngDimensions(file);
      expect(width, name).toBeLessThanOrEqual(160);
      expect(height, name).toBeLessThanOrEqual(160);
      const size = statSync(join(process.cwd(), file)).size;
      expect(size, name).toBeLessThanOrEqual(18 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(72 * 1024);
  });

  it("نسيج الطاولة ≤256×256px وحجمه ≤45KB والعلامة المائية ≤256×256px وحجمها ≤35KB", () => {
    const feltFile = "assets/images/table/felt-grain.png";
    const felt = pngDimensions(feltFile);
    expect(felt.width).toBeLessThanOrEqual(256);
    expect(felt.height).toBeLessThanOrEqual(256);
    expect(statSync(join(process.cwd(), feltFile)).size).toBeLessThanOrEqual(45 * 1024);

    const watermarkFile = "assets/images/table/table-watermark.png";
    const watermark = pngDimensions(watermarkFile);
    expect(watermark.width).toBeLessThanOrEqual(256);
    expect(watermark.height).toBeLessThanOrEqual(256);
    expect(statSync(join(process.cwd(), watermarkFile)).size).toBeLessThanOrEqual(35 * 1024);
  });

  it("شارة النصر ≤160×160px وحجمها ≤30KB", () => {
    const file = "assets/images/badges/victory-crest.png";
    const { width, height } = pngDimensions(file);
    expect(width).toBeLessThanOrEqual(160);
    expect(height).toBeLessThanOrEqual(160);
    expect(statSync(join(process.cwd(), file)).size).toBeLessThanOrEqual(30 * 1024);
  });

  it("شارات الإنجازات والميداليات وأيقونات المجلس والحزم (21 PNG) ≤96×96px وكل منها ≤12KB", () => {
    const names = [
      "achievement-first-round.png",
      "achievement-bid-king.png",
      "achievement-contract-breaker.png",
      "achievement-kabwa.png",
      "achievement-iron-defense.png",
      "achievement-persistent.png",
      "achievement-streak.png",
      "achievement-partner-maker.png",
      "badge-locked.png",
      "rank-1.png",
      "rank-2.png",
      "rank-3.png",
      "icon-campaign.png",
      "icon-puzzle.png",
      "icon-leaderboard.png",
      "icon-streak-flame.png",
      "icon-royal-crown.png",
      "pack-council.png",
      "pack-cafe.png",
      "pack-challenge.png",
      "pack-royal.png",
    ];
    for (const name of names) {
      const file = join("assets/images/badges", name);
      const { width, height } = pngDimensions(file);
      expect(width, name).toBeLessThanOrEqual(96);
      expect(height, name).toBeLessThanOrEqual(96);
      expect(statSync(join(process.cwd(), file)).size, name).toBeLessThanOrEqual(12 * 1024);
    }
  });

  it("شارات نتائج الجولات (5 PNG) ≤128×128px وكل منها ≤16KB ومجموع المرحلة ب ≤280KB", () => {
    const outcomeNames = [
      "outcome-contract-made.png",
      "outcome-opponent-broken.png",
      "outcome-contract-broken.png",
      "outcome-opponent-made.png",
      "outcome-match-defeat.png",
    ];
    for (const name of outcomeNames) {
      const file = join("assets/images/badges", name);
      const { width, height } = pngDimensions(file);
      expect(width, name).toBeLessThanOrEqual(128);
      expect(height, name).toBeLessThanOrEqual(128);
      expect(statSync(join(process.cwd(), file)).size, name).toBeLessThanOrEqual(16 * 1024);
    }

    const dir = join(process.cwd(), "assets/images/badges");
    const stageBFiles = readdirSync(dir).filter(
      (name) => name.endsWith(".png") && name !== "victory-crest.png",
    );
    expect(stageBFiles.length).toBe(26);
    let total = 0;
    for (const name of stageBFiles) {
      total += statSync(join(dir, name)).size;
    }
    expect(total).toBeLessThanOrEqual(280 * 1024);
  });
});

