/**
 * فقاعة نهاية الجولة/المباراة لشاشة النتيجة (RoundResult):
 * مسار الإصدار الوحيد لحوار `round`/`match` — يعيش هنا لا في GameTable،
 * لأن GameTable يُفكّ من الشجرة عند الانتقال إلى طور `roundResult`
 * فلا يعمل تأثيره أبداً (انظر التشخيص في تقرير الحوارات).
 *
 * يقيّم ويوثّق (تبريد + سجل نصوص + خيط) في استدعاء واحد، ويعيد
 * الفقاعة جاهزة للعرض أو null عند الصمت/الكتم — بلا React، لسهولة
 * اختباره في Vitest.
 */
import type { CampaignStageId } from "../campaign/stages";
import type { DialogueCategory, DialogueIntent } from "../chat-types";
import type { MatchState } from "../types";
import { registerSpokenTurn } from "./lines";
import { commitSpokenLine, evaluateRoundMoment } from "./moments";
import type { DirectorRng } from "./state";

export interface RoundBubble {
  speaker: number;
  category: DialogueCategory;
  text: string;
  emoji?: string;
  target: number | null;
  intent: DialogueIntent | null;
  importance: number;
}

export interface RoundBubbleInput {
  state: MatchState;
  /** الكتم يمنع الإصدار والعرض معاً — لا فقاعة ولا توثيق. */
  chatMuted: boolean;
  /** مرحلة «رحلة المجلس» النشطة إن وُجدت (لتعزيز حضور الزعيم). */
  campaignStageId?: CampaignStageId | null;
  rng?: DirectorRng;
}

/**
 * يصدر فقاعة نهاية الجولة/المباراة مرة واحدة: يقيّم `evaluateRoundMoment`
 * مع تجاوز تبريد الفقاعات العام — فقاعة اللمّة 13 تسبق ختام الجولة بحدث
 * واحد، وتبريد داخل اللعب لا يصلح لإسكات ختام يعيش على شاشة أخرى
 * (تبريدا المتكلم والفئة يبقيان ساريين داخل التقييم نفسه).
 */
export function emitRoundMomentBubble(input: RoundBubbleInput): RoundBubble | null {
  if (input.chatMuted) return null;
  const decision = evaluateRoundMoment(
    { state: input.state, campaignStageId: input.campaignStageId ?? null },
    input.rng,
    { ignoreGlobalCooldown: true },
  );
  if (!decision.shouldSpeak || decision.speaker === null || decision.category === null || !decision.text) {
    return null;
  }
  commitSpokenLine(decision.speaker, decision.category, decision.text, input.state.round, {
    importance: decision.importance,
  });
  registerSpokenTurn(
    decision.speaker,
    decision.category,
    decision.target,
    decision.intent,
    decision.importance,
    input.state,
  );
  return {
    speaker: decision.speaker,
    category: decision.category,
    text: decision.text,
    emoji: decision.emoji,
    target: decision.target,
    intent: decision.intent,
    importance: decision.importance,
  };
}
