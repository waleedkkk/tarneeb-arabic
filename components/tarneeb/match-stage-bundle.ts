/**
 * حزمة المباراة الكسولة الموحّدة: تجمع مكونات اللعب (الطاولة، المزايدة،
 * مؤثرات النتيجة، وحوارات البوتات ~250KB) في chunk واحد فقط حتى لا يرفع
 * Metro وحدات الدردشة أو المروحة المشتركة إلى الحزمة الأولية __common.
 */
export { GameTable } from "./table";
export { BiddingTableStage } from "./bidding-table-stage";
export { ResultAtmosphere } from "./result-atmosphere";
export { CelebrationParticles } from "./celebration-particles";
export { emitRoundMomentBubble } from "@/lib/tarneeb/chat";
