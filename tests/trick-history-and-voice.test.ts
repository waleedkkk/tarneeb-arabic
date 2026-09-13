import { describe, expect, it } from "vitest";
import { cleanTextForSpeech, PERSONA_VOICE_CONFIGS } from "../lib/tarneeb/voice-helpers";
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

  it("يحتوي على إعدادات نبرة وسرعة صوت مخصصة لكل شخصية ذكاء اصطناعي واللاعب البشري", () => {
    const requiredPersonas = [
      "walid",
      "layaan",
      "hassan",
      "jihad",
      "rania",
      "abdulsalam",
      "humam",
      "faris",
      "samar",
      "nader",
      "human",
    ];

    for (const personaId of requiredPersonas) {
      const config = PERSONA_VOICE_CONFIGS[personaId];
      expect(config).toBeDefined();
      expect(config.pitch).toBeGreaterThan(0.5);
      expect(config.pitch).toBeLessThan(1.5);
      expect(config.rate).toBeGreaterThan(0.5);
      expect(config.rate).toBeLessThan(1.5);
    }
  });

  it("يتحقق من وجود مكون استعراض اللطوش وتكامله مع طاولة اللعب والإعدادات", () => {
    const modalContent = source("components/tarneeb/trick-history-modal.tsx");
    expect(modalContent).toContain("export function TrickHistoryModal");
    expect(modalContent).toContain("سجل لطوش الجولة");
    expect(modalContent).toContain("MiniCard");

    const voiceHookContent = source("lib/tarneeb/use-voice-lines.ts");
    expect(voiceHookContent).toContain('import * as Speech from "expo-speech"');
    expect(voiceHookContent).toContain("Speech.speak");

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
