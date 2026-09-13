import { describe, expect, it } from "vitest";
import {
  cleanTextForSpeech,
  findBestVoiceForGender,
  PERSONA_VOICE_CONFIGS,
} from "../lib/tarneeb/voice-helpers";
import { readFileSync } from "fs";
import { join } from "path";

const root = process.cwd();
const source = (filePath: string) => readFileSync(join(root, filePath), "utf8");

describe("ميزة أصوات الحوارات واستعراض اللطوش (Trick History & Voice Lines)", () => {
  it("يقوم بتنظيف النصوص العربية قبل نطقها بإزالة الرموز التعبيرية وعلامات الترقيم", () => {
    expect(cleanTextForSpeech("كفو والله! 👏")).toBe("كفو والله");
    expect(cleanTextForSpeech("معك وسندك يا شريك! 💪")).toBe("معك وسندك يا شريك");
    expect(cleanTextForSpeech("ملعوبة بذكاء! 🎯")).toBe("ملعوبة بذكاء");
    expect(cleanTextForSpeech("🔥🔥🔥")).toBe("");
    expect(cleanTextForSpeech("")).toBe("");
  });

  it("يميز بين أصوات الشخصيات المؤنثة والمذكرة بنبرات صوت وخصائص مميزة", () => {
    // المؤنث: ليان، رانية، سمر
    const femalePersonas = ["layaan", "rania", "samar"] as const;
    for (const id of femalePersonas) {
      const config = PERSONA_VOICE_CONFIGS[id];
      expect(config.gender).toBe("female");
      // نبرة الصوت المؤنثة أعلى بشكل ملحوظ
      expect(config.pitch).toBeGreaterThanOrEqual(1.3);
    }

    // المذكر: وليد، حسن، جهاد، عبد السلام، همام، إلخ
    const malePersonas = ["walid", "hassan", "jihad", "abdulsalam", "humam"] as const;
    for (const id of malePersonas) {
      const config = PERSONA_VOICE_CONFIGS[id];
      expect(config.gender).toBe("male");
      // نبرة الصوت المذكرة أعمق وأفخم
      expect(config.pitch).toBeLessThanOrEqual(0.9);
    }
  });

  it("يختار الصوت المناسب للجنس من بين أصوات النظام المتوفرة", () => {
    const mockVoices = [
      { identifier: "ar-male-1", name: "Tarik Arabic (Male)", language: "ar-SA" },
      { identifier: "ar-female-1", name: "Laila Arabic (Female)", language: "ar-EG" },
      { identifier: "en-us-1", name: "Samantha", language: "en-US" },
    ];

    const femaleVoice = findBestVoiceForGender(mockVoices, "female", ["laila", "salma"]);
    expect(femaleVoice).toBe("ar-female-1");

    const maleVoice = findBestVoiceForGender(mockVoices, "male", ["tarik"]);
    expect(maleVoice).toBe("ar-male-1");
  });

  it("يتحقق من وجود مكون استعراض اللطوش وتكامله مع طاولة اللعب والإعدادات", () => {
    const modalContent = source("components/tarneeb/trick-history-modal.tsx");
    expect(modalContent).toContain("export function TrickHistoryModal");
    expect(modalContent).toContain("سجل لطوش الجولة");
    expect(modalContent).toContain("MiniCard");

    const voiceHookContent = source("lib/tarneeb/use-voice-lines.ts");
    expect(voiceHookContent).toContain('import * as Speech from "expo-speech"');
    expect(voiceHookContent).toContain("Speech.speak");
    expect(voiceHookContent).toContain("getAvailableVoicesAsync");

    const tableContent = source("components/tarneeb/table.tsx");
    expect(tableContent).toContain("TrickHistoryModal");
    expect(tableContent).toContain("useVoiceLines");
    expect(tableContent).toContain("trickHistoryBtn");
    expect(tableContent).toContain("سجل لطوش الجولة");

    const settingsContent = source("app/(tabs)/settings.tsx");
    expect(settingsContent).toContain("voiceLinesEnabled");
    expect(settingsContent).toContain("أصوات الحوارات التعبيرية");
  });
});
