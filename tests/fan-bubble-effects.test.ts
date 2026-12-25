import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("إصلاحات المروحة والفقاعة ومؤثر ما بعد الرمي", () => {
  it("صندوق الفقاعة بعرض محدد يسمح بالتفاف طبيعي متعدد الكلمات", () => {
    const content = source("components/tarneeb/speech-bubble.tsx");
    // عرض محدد بدل الانكماش لعرض أطول كلمة (سبب سطر لكل كلمة)
    expect(content).toContain("{ width: bubbleWidth }");
    // النص العربي RTL باتجاه ومحاذاة صحيحة في نص واحد متصل
    expect(content).toContain('writingDirection: "rtl"');
    expect(content).not.toContain(".split(");
  });

  it("تأثير ظهور الورقة يعمل عند التركيب فقط ولا يعيد التشغيل بعد الرمي", () => {
    const content = source("components/tarneeb/card.tsx");
    // مصفوفة الاعتماد القديمة كانت تعيد تشغيل الظهور عند تغير entranceDelay
    expect(content).not.toContain("entranceDelay, flip, motion, reveal])");
  });

  it("لا يوجد تسلسل مغادرة بعد لعب الورقة: اللعب فوري", () => {
    const content = source("components/tarneeb/card-fan.tsx");
    expect(content).not.toContain("departure");
    expect(content).not.toContain("departing");
    expect(content).not.toContain("withSequence");
    expect(content).toContain("onPlayRef.current?.(cardIdRef.current);");
  });
});
