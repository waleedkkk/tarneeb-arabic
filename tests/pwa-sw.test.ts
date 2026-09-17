import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

/** يحمي سلامة الشبكة/اللعب من Service Worker: محافظ فقط، بلا كاش للعبة. */
const swPath = join(process.cwd(), "public", "sw.js");
const src = readFileSync(swPath, "utf8");

describe("PWA service worker safety", () => {
  it("نسخة كاش واضحة مع تنظيف القديم", () => {
    expect(src).toMatch(/tarneeb-cache-v\d+/);
    expect(src).toMatch(/caches\.delete/);
  });

  it("لا يخزن حالة الشبكة/اللعب أبدًا", () => {
    for (const blocked of ["api/", "trpc", "socket", "websocket"]) {
      expect(src.toLowerCase()).toContain(blocked);
    }
    // GET فقط — لا POST/PUT/DELETE في الكاش.
    expect(src).toMatch(/request\.method !== "GET"/);
  });

  it("الشبكة أولًا (لا حالة مباراة قديمة)", () => {
    expect(src).toMatch(/fetch\(request\)/);
    // الكاش احتياطي عند انقطاع الشبكة فقط.
    expect(src).toMatch(/\.catch\(\(\) => caches\.match/);
  });

  it("لا يمس طلبات التنقل HTML بالكاش", () => {
    expect(src).toMatch(/request\.mode === "navigate"/);
  });
});
