import * as Clipboard from "expo-clipboard";
import { Platform, Share } from "react-native";
import { suitSymbol } from "./engine";
import type { Suit } from "./types";

export const TARNEEB_PUBLIC_URL = "https://tarneb.duckdns.org";

export interface RoundShareInput {
  isMatchVictory: boolean;
  isKabwaWin: boolean;
  scores: readonly [number, number];
  bidderName: string;
  bid: number;
  trumpSuit: Suit | null;
  roundTricks: readonly [number, number];
  madeContract: boolean;
  bidderTeam: number;
}

export function formatRoundShareText(input: RoundShareInput): string {
  const trump = input.trumpSuit ? ` ${suitSymbol(input.trumpSuit)}` : "";
  const contractLead = input.bidderName === "أنت" ? "طلبت" : `طلب ${input.bidderName}`;
  const header = input.isMatchVictory
    ? `🏆 فزت بمباراة طرنيب (${input.scores[0]}–${input.scores[1]})!`
    : input.isKabwaWin
      ? `👑 كبوة 13/13 في طرنيب!`
      : input.bidderTeam === 0 && input.madeContract
        ? `🃏 حقّقنا طلب ${input.bid}${trump} في طرنيب!`
        : `🃏 جولة طرنيب: ${contractLead} ${input.bid}${trump} — النتيجة ${input.scores[0]} مقابل ${input.scores[1]}`;

  const detail = `اللطوش: فريقك ${input.roundTricks[0]} مقابل ${input.roundTricks[1]} · النتيجة: ${input.scores[0]}–${input.scores[1]}`;
  return `${header}\n${detail}\nالعب طرنيب الآن: ${TARNEEB_PUBLIC_URL}`;
}

export async function shareRoundResultText(
  text: string,
): Promise<"shared" | "copied" | "failed"> {
  if (Platform.OS !== "web") {
    try {
      await Share.share({ title: "نتيجة طرنيب", message: text });
      return "shared";
    } catch {
      try {
        await Clipboard.setStringAsync(text);
        return "copied";
      } catch {
        return "failed";
      }
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "نتيجة طرنيب", text });
      return "shared";
    } catch {
      // قد يُلغي المستخدم نافذة المشاركة أو لا يدعمها المتصفح، فنسقط إلى النسخ الآمن.
    }
  }

  try {
    await Clipboard.setStringAsync(text);
    return "copied";
  } catch {
    return "failed";
  }
}

export { formatTurningPointShareText, type TurningPointShareInput } from "./tactical-coach";

