import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AiPersonaId } from "./types";
import {
  cleanTextForSpeech,
  findBestVoiceForGender,
  PERSONA_VOICE_CONFIGS,
  type PersonaGender,
  type PersonaVoiceConfig,
} from "./voice-helpers";

export {
  cleanTextForSpeech,
  findBestVoiceForGender,
  PERSONA_VOICE_CONFIGS,
  type PersonaGender,
  type PersonaVoiceConfig,
};

export function useVoiceLines(enabled: boolean) {
  const isEnabledRef = useRef(enabled);
  const [availableVoices, setAvailableVoices] = useState<Speech.Voice[]>([]);

  useEffect(() => {
    isEnabledRef.current = enabled;
    if (!enabled) {
      Speech.stop().catch(() => undefined);
    }
  }, [enabled]);

  useEffect(() => {
    Speech.getAvailableVoicesAsync()
      .then((voices) => {
        if (Array.isArray(voices) && voices.length > 0) {
          setAvailableVoices(voices);
        }
      })
      .catch(() => undefined);
  }, []);

  const speak = useCallback(
    (text: string, personaId?: AiPersonaId | "human") => {
      if (!isEnabledRef.current) return;
      const clean = cleanTextForSpeech(text);
      if (!clean) return;

      const config =
        (personaId && PERSONA_VOICE_CONFIGS[personaId]) ||
        PERSONA_VOICE_CONFIGS.human;

      const matchedVoice = findBestVoiceForGender(
        availableVoices,
        config.gender,
        config.preferredKeywords
      );

      try {
        Speech.stop().catch(() => undefined);
        Speech.speak(clean, {
          language: "ar",
          pitch: config.pitch,
          rate: config.rate,
          ...(matchedVoice ? { voice: matchedVoice } : {}),
        });
      } catch {
        // فشل تشغيل الصوت لا يعطل مسار اللعبة
      }
    },
    [availableVoices],
  );

  const stop = useCallback(() => {
    Speech.stop().catch(() => undefined);
  }, []);

  return { speak, stop };
}
