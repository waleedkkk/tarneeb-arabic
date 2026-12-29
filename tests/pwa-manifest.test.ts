import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const manifestPath = join(ROOT, "public", "manifest.webmanifest");

function pngSize(path: string): { width: number; height: number } {
  const bytes = readFileSync(path);
  // PNG signature + IHDR chunk: width/height at bytes 16/20 (big-endian).
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

describe("PWA manifest", () => {
  it("JSON صالح بالحقول المطلوبة", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    expect(manifest.id).toBe("/");
    expect(manifest.name).toBe("طرنيب");
    expect(manifest.short_name).toBe("طرنيب");
    expect(typeof manifest.description).toBe("string");
    expect(Array.isArray(manifest.categories)).toBe(true);
    expect(manifest.categories).toContain("games");
    expect(manifest.start_url).toBe("/");
    expect(manifest.scope).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBeTruthy();
    expect(manifest.background_color).toBeTruthy();
    expect(Array.isArray(manifest.icons)).toBe(true);
  });

  it("أيقونات 192 و512 وmaskable موجودة بأبعاد صحيحة", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      icons: { src: string; sizes: string; purpose?: string }[];
    };
    const bySize: Record<string, (typeof manifest.icons)[number][]> = {};
    for (const icon of manifest.icons) {
      const full = join(ROOT, "public", icon.src);
      expect(existsSync(full), `missing ${icon.src}`).toBe(true);
      const { width, height } = pngSize(full);
      expect(`${width}x${height}`).toBe(icon.sizes);
      (bySize[icon.sizes] ??= []).push(icon);
    }
    expect(bySize["192x192"]?.length).toBeGreaterThanOrEqual(1);
    expect(bySize["512x512"]?.length).toBeGreaterThanOrEqual(1);
    expect(manifest.icons.some((icon) => icon.purpose === "maskable")).toBe(true);
  });

  it("اتجاه الشاشة مناسب للعبة طولية", () => {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { orientation: string };
    expect(manifest.orientation).toBe("portrait");
  });
});
