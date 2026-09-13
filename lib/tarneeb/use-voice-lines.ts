import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef } from "react";
import type { AiPersonaId } from "./types";
import {
  cleanTextForSpeech,
  PERSONA_VOICE_CONFIGS,
  type PersonaVoiceConfig,
} from "./voice-helpers";

export { cleanTextForSpeech, PERSONA_VOICE_CONFIGS, type PersonaVoiceConfig };

export function useVoiceLines(enabled: boolean) {
  const isEnabledRef = useRef(enabled);

  useEffect(() => {
    isEnabledRef.current = enabled;
    if (!enabled) {
      Speech.stop().catch(() => undefined);
    }
  }, [enabled]);

  const speak = useCallback(
    (text: string, personaId?: AiPersonaId | "human") => {
      if (!isEnabledRef.current) return;
      const clean = cleanTextForSpeech(text);
      if (!clean) return;

      const config =
        (personaId && PERSONA_VOICE_CONFIGS[personaId]) ||
        PERSONA_VOICE_CONFIGS.human;

      try {
        Speech.stop().catch(() => undefined);
        Speech.speak(clean, {
          language: "ar",
          pitch: config.pitch,
          rate: config.rate,
        });
      } catch {
        // فشل تشغيل الصوت لا يعطل مسار اللعبة
      }
    },
    [],
  );

  const stop = useCallback(() => {
    Speech.stop().catch(() => undefined);
  }, []);

  return { speak, stop };
}
