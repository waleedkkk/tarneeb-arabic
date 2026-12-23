/**
 * حوارات خاصة بمراحل وزعماء «رحلة المجلس» (Campaign Mode).
 * لهجة فلسطينية أصيلة، بلا أسماء ثابتة، وبلا إيموجي للهادئ/الجاد.
 */
import { getCampaignStage, type CampaignStageId } from "../campaign/stages";
import type { MatchState, Seat } from "../types";

export interface CampaignStageLine {
  text: string;
  emoji?: string;
}

export interface CampaignStageDialogue {
  /** جملة افتتاحية للخصم البارز في بداية الجولة الأولى من المرحلة. */
  intro: CampaignStageLine;
  /** جملة عند احتدام ضغط العقد في مراحل الزعماء. */
  pressure: CampaignStageLine;
  /** جملة عند كسر عقد الخصم أو حسم منعطف كبير في المرحلة. */
  broken: CampaignStageLine;
}

export const CAMPAIGN_STAGE_DIALOGUE: Record<CampaignStageId, CampaignStageDialogue> = {
  "stage-1": {
    intro: { text: "أهلًا بالمجلس، خلّينا نشوف لعبك بهدوء." },
    pressure: { text: "كل ورقة هسا إلها وزن." },
    broken: { text: "فرصة وتعلّمنا منها." },
  },
  "stage-2": {
    intro: { text: "اليوم إحنا ضدك، جهّز حالك منيح 😄", emoji: "😄" },
    pressure: { text: "الشغل الجماعي ببيّن هون 👏", emoji: "👏" },
    broken: { text: "حاولنا، بس الجاي أقوى." },
  },
  "stage-3": {
    intro: { text: "دير بالك عالآصات، الفخ جاهز." },
    pressure: { text: "هسا ببيّن مين صبره أطول." },
    broken: { text: "أخدت اللي بدّي إياه 😏", emoji: "😏" },
  },
  "stage-4": {
    intro: { text: "رح نقلب الطاولة لون ورا لون 😏", emoji: "😏" },
    pressure: { text: "ما بتلحّق تغيّر الخطة 😂", emoji: "😂" },
    broken: { text: "المناورة جابت نتيجتها 😏", emoji: "😏" },
  },
  "stage-5": {
    intro: { text: "جاهز للضغط؟ اليوم ما في راحة! 💪", emoji: "💪" },
    pressure: { text: "اللي بيخاف بالمزايدة بيخسر!" },
    broken: { text: "هيك الهجوم ولا بلاش! 🔥", emoji: "🔥" },
  },
  "stage-6": {
    intro: { text: "كل ورقة بتنزل محسوبة عندي." },
    pressure: { text: "الأوراق اللي ضلّت معروفة." },
    broken: { text: "الحسبة ما بتغلط." },
  },
  "stage-7": {
    intro: { text: "اليوم اللعب عالحامي، شدّ حيلك! 🔥", emoji: "🔥" },
    pressure: { text: "ما بنوقف لآخر لطشة! 🔥", emoji: "🔥" },
    broken: { text: "يا ويل اللي بيوقف بطريقنا! 💪", emoji: "💪" },
  },
  "stage-8": {
    intro: { text: "وصلت لثنائي التحكّم، الغلطة هون بتكلّف." },
    pressure: { text: "الهدوء بحسم الطاولة." },
    broken: { text: "انضباطنا فرض كلمته." },
  },
  "stage-9": {
    intro: { text: "ثنائي الجرأة قدامك، ورّجينا همّتك! 🔥", emoji: "🔥" },
    pressure: { text: "الضغط زاد، مين قدّها هسا؟!" },
    broken: { text: "ما حدا بيسلم من هجومنا! 🔥", emoji: "🔥" },
  },
  "stage-10": {
    intro: { text: "قمة المجلس قدّامك، أثبت إنك تستاهل اللقب." },
    pressure: { text: "هاي لحظة البطل الحقيقي." },
    broken: { text: "عرش المجلس مش بالساهل." },
  },
};

export interface CampaignOpeningReaction {
  speaker: Seat;
  text: string;
  emoji?: string;
}

/**
 * اختيار مقعد الزعيم/الخصم البارز لإلقاء جملة افتتاح المرحلة في الجولة الأولى.
 * يُختار من مقاعد الخصوم (1 أو 3) فقط — لا يتكلم البشري أو الشريك كخصم.
 */
export function getCampaignOpeningReaction(
  stageId: CampaignStageId,
  state: MatchState,
): CampaignOpeningReaction | null {
  if (state.round !== 1) return null;
  const stage = getCampaignStage(stageId);
  const dialogue = CAMPAIGN_STAGE_DIALOGUE[stage.id];
  if (!dialogue) return null;

  const opponentSeats: Seat[] = [1, 3];
  const featuredSeat = opponentSeats.find(
    (seat) => !state.players[seat]?.isHuman && state.players[seat]?.personaId === stage.featuredPersonaId,
  );
  const speaker = featuredSeat ?? opponentSeats.find((seat) => !state.players[seat]?.isHuman);
  if (speaker === undefined) return null;

  return {
    speaker,
    text: dialogue.intro.text,
    emoji: dialogue.intro.emoji,
  };
}

/**
 * مكافأة حضور بسيطة لشخصية الزعيم البارزة في مراحل الزعماء (8–10)
 * حتى يشعر اللاعب بوزن الطاولة من دون كسر التبريد أو الصمت.
 */
export function campaignBossSpeakerBonus(
  stageId: CampaignStageId | null | undefined,
  speakerPersonaId: string,
): number {
  if (!stageId) return 0;
  const stage = getCampaignStage(stageId);
  if (!stage.boss) return 0;
  return speakerPersonaId === stage.featuredPersonaId ? 1.5 : 0;
}
