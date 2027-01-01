/**
 * حزمة الذكاء الاصطناعي والتطور الكسولة الموحّدة: تجمع `ai.ts` و`persona-evolution.ts`
 * في chunk واحد عند بدء المباراة أو التطور، حتى لا يرفع Metro محرك `ai.ts` المشترك
 * بينهما إلى الحزمة الأولية `__common`.
 */
export { chooseAiBid, chooseAiCard, chooseAiTrump, chooseAiTrumpOrSun } from "./ai";
export {
  createCustomPartnerTrainingProgress,
  evolveOnePersona,
  runCustomPartnerTrainingBatch,
} from "./persona-evolution";
