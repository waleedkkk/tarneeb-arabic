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
  it("شعار الرئيسية ≤440px (ضعف العرض المعروض 220) وحجمه ≤230KB", () => {
    const file = "assets/images/tarneeb-home-logo.png";
    const { width, height } = pngDimensions(file);
    expect(width).toBeLessThanOrEqual(440);
    expect(height).toBeLessThanOrEqual(440);
    expect(statSync(join(process.cwd(), file)).size).toBeLessThanOrEqual(230 * 1024);
  });

  it("الأيقونة تبقى 1024 (شرط المتاجر) وحجمها ≤1.10MB", () => {
    const file = "assets/images/icon.png";
    const { width, height } = pngDimensions(file);
    expect(width).toBe(1024);
    expect(height).toBe(1024);
    expect(statSync(join(process.cwd(), file)).size).toBeLessThanOrEqual(1.1 * 1024 * 1024);
  });

  it("الأفاتار ≤160px (ضعف أكبر عرض 76) ومجموعها ≤200KB", () => {
    const dir = join(process.cwd(), "assets/images/avatars");
    const files = readdirSync(dir).filter((name) => name.endsWith(".jpg"));
    expect(files.length).toBeGreaterThan(0);
    let total = 0;
    for (const name of files) {
      const file = join("assets/images/avatars", name);
      const { width, height } = jpegDimensions(file);
      expect(Math.max(width, height), name).toBeLessThanOrEqual(160);
      total += statSync(join(process.cwd(), file)).size;
    }
    expect(total).toBeLessThanOrEqual(200 * 1024);
  });
});
