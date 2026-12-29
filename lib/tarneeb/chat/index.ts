/**
 * المخرج المركزي للحوارات (Chat Director) — نقطة الدخول الموحدة.
 * القرار: حدث → سياق → أهمية → شخصية → هل يتكلم؟ → فئة → متكلم → سطر.
 * يعمل محليًا بالكامل (مكتبة + قواعد، بلا LLM)، وخفيف (حسابات O(1)).
 *
 * قواعد الصمت مقدسة: الأحداث العادية لا تنتج فقاعات. التبريد يُقاس
 * بعدد الأحداث (حتمي وقابل للاختبار)، لا بالزمن.
 */
export {
  CHAT_DENSITY_PRESETS,
  CHAT_TUNING,
  consumeCrossPraise,
  CROSS_PRAISE_MATCH_CAP,
  crossPraiseLeft,
  effectiveChatTuning,
  getChatDensity,
  levelForImportance,
  memory,
  playerPersonaOf,
  resetChatDirector,
  setChatDensity,
  syncLifecycle,
  type DirectorResult,
  type DirectorRng,
  type EffectiveChatTuning,
} from "./state";
export {
  buildTrickContext,
  calculateImportance,
  contractPressureBonus,
  contractStanceOf,
  linePassesStance,
  praiseReplyAllowed,
  trickKeyOf,
  type ContractStance,
} from "./context";
export {
  banterReasonScore,
  candidateSpeakers,
  eventBonusFor,
  pickMoodFor,
  primaryCategoryFor,
  recencyPenaltyFor,
  resolveTargetSeat,
  traitRelevanceFor,
  type SpeakerCandidate,
} from "./speakers";
export {
  deriveReplyIntent,
  deriveReplyIntents,
  eligibleSpeakerName,
  extractSpokenFirstName,
  linePassesRoundFacts,
  openerIntentFor,
  REPLY_CATEGORY_MAP,
  REPLYABLE_CATEGORIES,
  selectDialogueLine,
  stripTrailingEmoji,
  registerSpokenTurn,
  type LineSelection,
} from "./lines";
export {
  commitSpokenLine,
  evaluateBidMoment,
  evaluateRoundMoment,
  evaluateTrickMoment,
  isCallbackActive,
  isMajorBubble,
  type BidMomentInput,
  type CommitSpokenLineOptions,
  type RoundMomentInput,
  type TrickMomentInput,
} from "./moments";
export {
  emitRoundMomentBubble,
  type RoundBubble,
  type RoundBubbleInput,
} from "./round-bubble";
export {
  buildEmojiContext,
  calculateEmojiImportance,
  candidateSpeakersForEmoji,
  classifyEmoji,
  evaluateEmojiMoment,
  upgradeFallbackReplyWithSemanticIntent,
  type EmojiKind,
  type EmojiMomentInput,
} from "./social";
export {
  commitBanterReply,
  revalidateBanterTicket,
  revalidateEmojiTicket,
  scheduleBanterReply,
  scheduleEmojiReaction,
  type BanterTicket,
  type EmojiTicket,
} from "./tickets";
export {
  createFreshRelationship,
  isRivalryCallbackActive,
  recordTrickRelationship,
  relationshipImportanceBonus,
  type MatchRelationshipMemory,
} from "./relationship";
export {
  CAMPAIGN_STAGE_DIALOGUE,
  campaignBossSpeakerBonus,
  getCampaignOpeningReaction,
  type CampaignOpeningReaction,
  type CampaignStageDialogue,
  type CampaignStageLine,
} from "./campaign-lines";
export {
  EMOTE_PACKS,
  getEffectiveEmotePacks,
  getEmotePack,
  isEmotePackUnlocked,
  unlockedEmotePacks,
  type EmoteChipDef,
  type EmotePackDef,
  type EmotePackId,
} from "./emote-packs";
export {
  analyzeFreeTextMessage,
  extractEmbeddedEmoji,
  normalizeArabicChatInput,
  type FreeTextAddressee,
  type FreeTextAnalysis,
  type FreeTextIntent,
  type FreeTextQueryTopic,
} from "./free-text";
export {
  FREE_TEXT_REPLIES,
  selectFreeTextReply,
  type FreeTextAudience,
  type FreeTextQueryVariant,
  type FreeTextReplyLine,
  type FreeTextRoundFacts,
  type FreeTextScoreContext,
  type SelectFreeTextReplyInput,
} from "./free-text-replies";
