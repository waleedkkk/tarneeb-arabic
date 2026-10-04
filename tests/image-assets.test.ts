import { execFileSync } from "child_process";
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
      const file = join(dir, name);
      const [width, height] = execFileSync(
        "ffprobe",
        ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", file],
        { encoding: "utf8" },
      )
        .trim()
        .split(",")
        .map(Number);
      expect(Math.max(width, height), name).toBeLessThanOrEqual(160);
      total += statSync(file).size;
    }
    expect(total).toBeLessThanOrEqual(200 * 1024);
  });
});
