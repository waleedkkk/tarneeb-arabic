/**
 * إشعار تقدّم اللطش: كان يُرسم كطبقة مربوطة بأسفل الشاشة فظهر مقصوصًا تحت
 * أوراق اللاعب. صار يُرسم داخل الطاولة (منطقة اللعب السفلية) مع مفتاح إعدادات
 * لإخفائه.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (relative: string) => readFileSync(join(process.cwd(), relative), "utf8");

const screen = read("app/(tabs)/index.tsx");
const table = read("components/tarneeb/table.tsx");
const settingsScreen = read("app/(tabs)/settings.tsx");
const types = read("lib/tarneeb/types.ts");
const engine = read("lib/tarneeb/engine.ts");

describe("إشعار تقدّم اللطش داخل الطاولة", () => {
  it("لا يُرسم كطبقة مربوطة بأسفل الشاشة (أسفل الأوراق)", () => {
    expect(screen).not.toContain("resultOverlay");
    expect(screen).not.toContain("bottom: 2, alignItems: \"center\"");
  });

  it("يُمرَّر إلى GameTable ليُعرض داخل منطقة اللعب", () => {
    expect(screen).toContain("bottomNoticeText={trickNoticeText}");
    expect(table).toContain("bottomNoticeText");
    expect(table).toContain("trickAdvanceNotice");
    // داخل حاوية منطقة اللعب، لا داخل منطقة اليد
    const trickAreaIndex = table.indexOf("styles.trickArea}");
    const noticeIndex = table.indexOf("styles.trickAdvanceNotice");
    const handAreaIndex = table.indexOf("styles.handArea");
    expect(trickAreaIndex).toBeGreaterThan(-1);
    expect(noticeIndex).toBeGreaterThan(trickAreaIndex);
    expect(noticeIndex).toBeLessThan(handAreaIndex);
  });

  it("مفتاح الإعداد يعرض أو يخفي الإشعار (الافتراضي معطّل)", () => {
    expect(types).toContain("showTrickAdvanceNotice: boolean;");
    expect(engine).toContain("showTrickAdvanceNotice: false,");
    expect(screen).toContain("game.settings.showTrickAdvanceNotice");
    expect(settingsScreen).toContain("showTrickAdvanceNotice");
    expect(settingsScreen).toContain("إشعار تقدّم اللطش");
  });

  it("انتظار المضيف يبقى ظاهرًا دائمًا (حالة شبكة لا تُخفى)", () => {
    expect(screen).toContain("بانتظار المضيف لبدء اللطش التالية…");
  });

  it("الإعدادات المحفوظة القديمة تُطبَّع إلى false (الإشعار معطّل افتراضيًا)", () => {
    const storage = read("lib/tarneeb/storage.ts");
    expect(storage).toContain('parsed.showTrickAdvanceNotice === "boolean" ? parsed.showTrickAdvanceNotice : false');
    expect(storage).toContain("showTrickAdvanceNotice,");
  });
});