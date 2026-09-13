import * as Speech from "expo-speech";
import { useCallback, useEffect, useRef } from "react";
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
  const voicesRef = useRef<Speech.Voice[]>([]);
  const lastSpokenRef = useRef<{ text: string; time: number }>({
    text: "",
    time: 0,
  });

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
          voicesRef.current = voices;
        }
      })
      .catch(() => undefined);
  }, []);

  const speak = useCallback((text: string, personaId?: AiPersonaId | "human") => {
    if (!isEnabledRef.current) return;
    const clean = cleanTextForSpeech(text);
    if (!clean) return;

    // منع تكرار نطق نفس الجملة إذا طُلبت مجدداً خلال ثانيتين ونصف
    const now = Date.now();
    if (
      lastSpokenRef.current.text === clean &&
      now - lastSpokenRef.current.time < 2500
    ) {
      return;
    }
    lastSpokenRef.current = { text: clean, time: now };

    const config =
      (personaId && PERSONA_VOICE_CONFIGS[personaId]) ||
      PERSONA_VOICE_CONFIGS.human;

    const matchedVoice = findBestVoiceForGender(
      voicesRef.current,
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
  }, []);

  const stop = useCallback(() => {
    Speech.stop().catch(() => undefined);
  }, []);

  return { speak, stop };
}
