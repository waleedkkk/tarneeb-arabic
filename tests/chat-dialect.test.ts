import { describe, expect, it } from "vitest";

import { getPersonaLibrary } from "../lib/tarneeb/persona-dialogue";

const PERSONAS = ["walid", "jihad", "layaan", "hassan", "rania", "abdulsalam", "humam"];

/** كلمات مصرية صريحة (كمقاطع مستقلة — لا substring مثل توليد/وليد). */
const EGYPTIAN_TOKENS = new Set([
  "إنتو", "انتو", "عايز", "عايزة", "عاوز", "عاوزة", "ليه", "دلوقتي",
  "كده", "إيه", "ايه", "معلش", "يامعلم", "ياباشا", "باشا", "جامد",
  "بتاع", "بتاعت", "بتوع", "فاكر", "فاكرة", "كذا", "خلاص", "أهو", "مشاهدة",
]);

function arabicTokens(text: string): string[] {
  return text.match(/[\u0600-\u06FF]+/g) ?? [];
}

function allTexts(): { persona: string; text: string }[] {
  return PERSONAS.flatMap((persona) =>
    getPersonaLibrary(persona).map((line) => ({ persona, text: line.text })),
  );
}

describe("الفلسطينية أولًا: لا مصرية صريحة", () => {
  it("لا مقطع مصري مستقل في أي سطر", () => {
    const offenders: string[] = [];
    for (const { persona, text } of allTexts()) {
      for (const token of arabicTokens(text)) {
        if (EGYPTIAN_TOKENS.has(token)) offenders.push(`${persona}: ${text}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("صيغ الجمع المصرية مستبدلة (-كو بدل -كم)", () => {
    // استثناءات: مصطلح الحكم ( trump ) و"كم" الاستفهامية — ليست جمعًا مصريًا.
    const gameTerms = new Set(["كم", "حكم", "الحكم", "بتحكم", "يحكم", "تحكم", "نحكم", "بحكم"]);
    for (const { persona, text } of allTexts()) {
      for (const token of arabicTokens(text)) {
        if ((token.endsWith("يكم") || token.endsWith("كم")) && !gameTerms.has(token)) {
          throw new Error(`${persona}: ${text} (token: ${token})`);
        }
      }
    }
  });
});

describe("إصلاحات موثقة: المصري والمترجم أصبح فلسطينيًا", () => {
  it("نماذج التغطية الجديدة موجودة بصيغتها الفلسطينية", () => {
    const all = allTexts().map((e) => e.text);
    for (const fixed of [
      "حلوة هاللطشة 👏",
      "الكبة إلنا!",
      "طلب مدروس.",
      "انقصّت 😏",
      "واثقة فيك.",
      "الحسبة بتسمح.",
      "هيك بنلعب! 🔥",
      "طار طلبهم!",
      "كسرناه غصب! 💪",
      "خلصت الحكاية.",
    ]) {
      expect(all).toContain(fixed);
    }
  });

  it("الصيغ المرفوضة غائبة تمامًا", () => {
    const all = allTexts().map((e) => e.text);
    for (const removed of [
      "راحت عليكم.",
      "التحكم الكامل بمسار اللعب.",
      "كما كان متوقعاً.",
      "ما توقعتها تضيع كذا! معوضة.",
      "رايحين للكبوت إن شاء الله!",
      "حركة معلّم يا شريك!",
      "ضاع الطلب من بين إيديكم!",
      "هجوم كاسح!",
      "للرمق الأخير",
      "ماء الوجه",
      "فات الفوت!",
    ]) {
      expect(all).not.toContain(removed);
    }
  });
});

describe("انضباط الشخصيات بعد التعريب", () => {
  it("الهادئ والجاد بلا إيموجي (ليان/عبد السلام بأمزجة calm/serious)", () => {
    for (const persona of ["layaan", "abdulsalam"]) {
      for (const line of getPersonaLibrary(persona)) {
        if (line.mood === "calm" || line.mood === "serious") {
          expect(line.emoji ?? null).toBeNull();
        }
      }
    }
  });

  it("لا تكرار حرفي بين الشخصيات (كل صوت مستقل)", () => {
    const seen = new Map<string, string>();
    for (const { persona, text } of allTexts()) {
      const owner = seen.get(text);
      expect(owner ?? persona).toBe(persona);
      seen.set(text, persona);
    }
  });

  it("الشخصيات مميزة المفردات: الحماسي يهتف والهادئ مقتضب", () => {
    const humamExclaim = getPersonaLibrary("humam").filter((l) => l.text.includes("!")).length;
    const layaanExclaim = getPersonaLibrary("layaan").filter((l) => l.text.includes("!")).length;
    expect(humamExclaim).toBeGreaterThanOrEqual(10);
    expect(layaanExclaim).toBeLessThanOrEqual(2);
    expect(humamExclaim).toBeGreaterThan(layaanExclaim * 5);
  });
});

describe("طول الفقاعات", () => {
  it("الأغلبية قصيرة ولا سطر يتجاوز 50 حرفًا", () => {
    const texts = allTexts().map((e) => e.text);
    expect(Math.max(...texts.map((t) => t.length))).toBeLessThanOrEqual(50);
    const short = texts.filter((t) => t.length <= 30).length;
    expect(short / texts.length).toBeGreaterThan(0.6);
  });
});

describe("حجم المكتبة بعد التعريب والتوسعة", () => {
  it("429 سطرًا سياقيًا: 280 سابقة + 149 جديدة (21 لكل شخصية + سطرا عقد لجهاد: 5 فشل + 5 نجاح + 5 مفاجأة + 3 جولة + 3 مباراة)", () => {
    const total = PERSONAS.reduce((sum, p) => sum + getPersonaLibrary(p).length, 0);
    expect(total).toBe(429);
  });
});
