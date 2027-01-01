import type { CardBackKey, CardFaceStyle, CardSymbolSize, ThemePackId } from "./themes";
import type { AvatarFrameId } from "./progression/cosmetics";
import type { MusicPlacement, MusicTrackId } from "./music";
import type { MajlisRulesConfig, RulesetPresetId } from "./rulesets";

export type { CardFaceStyle, CardSymbolSize, MajlisRulesConfig, MusicPlacement, MusicTrackId, RulesetPresetId };

export const SUITS = ["clubs", "diamonds", "hearts", "spades"] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export type Seat = 0 | 1 | 2 | 3;
export type Team = 0 | 1;
export type GamePhase = "home" | "bidding" | "trump" | "playing" | "trickResult" | "roundResult";
export type MatchMode = "solo" | "localRoom" | "onlineRoom";
export type CardFanCurve = "gentle" | "balanced" | "deep";
export type CardBackPattern = CardBackKey;
export type TableTextSize = "normal" | "large";
export type OpponentCardDensity = "compact" | "balanced" | "spacious";
/** الصفر يعني إخفاء مؤقّت الدور بالكامل. */
export type TurnTimerSeconds = 0 | 30 | 45 | 60;
/** مستوى تقدير الخصم لقوة اليد وقراءته للأوراق الظاهرة. */
export type AiLevel = "مبتدئ" | "متوازن" | "خبير";
/** نزعة مستقلة تغيّر المخاطرة بعد اختيار مستوى المهارة. */
export type AiStyle = "حذر" | "متوازن" | "مبادر";
/** ميول شخصية تغيّر القرار فوق مستوى المهارة ونمط اللعب العام. */
export type AiPersonaId = "layaan" | "hassan" | "jihad" | "rania" | "abdulsalam" | "walid" | "humam" | "faris" | "samar" | "nader";
export type AiPersonaTendency = "تحفّظ" | "دعم" | "ضغط" | "استدراج" | "تحكّم" | "توازن" | "مباغتة" | "مغامرة";

/** معرف شخصية: أحد العشرة الثابتة أو معرف شريك مخصص (uuid نصي). */
export type PersonaRef = AiPersonaId | string;
export type OpponentSelectionMode = "random" | "custom";
export type OpponentPersonaAssignments = Record<1 | 2 | 3, PersonaRef>;
export type AppThemeId = "emerald" | "sapphire" | "ishraqa";
export type FontTheme = "plex-cairo" | "plex" | "noto";
/** لون وجه الورق: عاجي (افتراضي الحزم) أو أبيض ناصع — يستبدل الخلفية فقط. */
export type CardFaceColor = "ivory" | "white";
export type SoundProfile = "هادئة" | "متوازنة" | "بارزة";
export type ContractHapticsStrength = "هادئة" | "متوازنة" | "بارزة";
export type AnimationSpeed = "هادئة" | "متوازنة" | "سريعة";
/** كثافة حوار الشخصيات داخل الطاولة. */
export type ChatDensity = "هادئ" | "متوازن" | "حيوي";

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export interface Player {
  id: Seat;
  name: string;
  seat: Seat;
  team: Team;
  hand: Card[];
  /** عدد الأوراق الفعلي؛ يبقى ظاهرًا للخصوم حتى عندما لا تُرسل أوراقهم الخاصة عبر الشبكة. */
  handCount: number;
  isHuman: boolean;
  /** ملف سلوكي محفوظ للخصم الآلي؛ لا يُستخدم في الغرفة المحلية. */
  personaId?: PersonaRef;
  /** حقول ملف عام محايدة تُستخدم في الغرف الشبكية الحية دون أي إشارة لهوية البوت. */
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

/** توصيف المقعد الذي يبنيه مضيف الغرفة قبل بدء مباراة شبكة مختلطة. */
export interface NetworkPlayerConfig {
  name: string;
  isHuman: boolean;
  /** أحد الثابتة أو معرف شريك مخصص — يُحلّ على جهاز المضيف عبر السجل. */
  personaId?: PersonaRef;
}

/** عضو بهو الغرفة: بشري متصل أو مقعد افتراضي يملؤه الذكاء الاصطناعي عند البدء. */
export interface LocalRoomMember {
  seat: Seat;
  name: string;
  connected: boolean;
  isVirtual: boolean;
  /** أحد الثابتة أو معرف شريك مخصص مثبّت لحظة البدء. */
  personaId?: PersonaRef;
}

export interface Play {
  playerId: Seat;
  card: Card;
}

export interface Trick {
  leaderId: Seat;
  leadSuit: Suit | null;
  plays: Play[];
}

export interface ResolvedTrick extends Trick {
  winnerId: Seat;
}

export interface BiddingState {
  currentPlayer: Seat;
  highestBid: number | null;
  highestBidder: Seat | null;
  activeSeats: Record<Seat, boolean>;
  bids: Array<{ playerId: Seat; bid: number | null }>;
  trumpSuit: Suit | null;
  isSun?: boolean;
  misdealCount?: number;
}

/** سجل مزايدة يظل متاحًا حتى بعد انتهاء مرحلة المزايدة. */
export interface BidLogEntry {
  playerId: Seat;
  playerName: string;
  bid: number | null;
}

/** سجل اللمّة المحسومة مع الأوراق وأسماء أصحابها لعرضها أثناء المباراة. */
export interface TrickLogEntry {
  trickNumber: number;
  winnerId: Seat;
  winnerName: string;
  plays: Array<Play & { playerName: string }>;
}

export interface MatchLog {
  bids: BidLogEntry[];
  tricks: TrickLogEntry[];
}

export interface RoundSummary {
  bid: number;
  bidderTeam: Team;
  madeContract: boolean;
  roundTricks: Record<Team, number>;
  scoreChange: Record<Team, number>;
  kaboot?: boolean;
  kabootBonus?: number;
  isSun?: boolean;
}

/** لقطة خفيفة قابلة للحفظ لنتيجة جولة مكتملة على هذا الجهاز. */
export interface RoundRecord {
  roundNumber: number;
  bid: number;
  bidderName: string;
  bidderTeam: Team;
  trump: Suit;
  madeContract: boolean;
  tricksTeam0: number;
  tricksTeam1: number;
  scoreChange0: number;
  scoreChange1: number;
  timestamp: number;
  isSun?: boolean;
  kaboot?: boolean;
}

export interface GameSettings {
  targetScore: 31 | 41 | 61;
  majlisRules: MajlisRulesConfig;
  aiLevel: AiLevel;
  aiStyle: AiStyle;
  opponentSelectionMode: OpponentSelectionMode;
  opponentPersonas: OpponentPersonaAssignments;
  /** معرف الشريك المخصص النشط للمقعد 2 (solo فقط) — null يعني شخصية الإعدادات. */
  activePartnerId: string | null;
  /** هوية التطبيق الشاملة (الألوان والخلفية والشعار والشريط السفلي). */
  appTheme: AppThemeId;
  /** هل اختار اللاعب هوية التطبيق يدويًا من الإعدادات؛ عند false يتبع الافتراضي الإداري حيًا. */
  appThemeCustomized?: boolean;
  /** حزمة الثيم الموحّدة — طاولة الطاولة ووجه البطاقة وظهرها تُشتق منها. */
  themePack: ThemePackId;
  /** هل اختار اللاعب طاولة اللعب يدويًا؛ عند false تتبع الطاولة المقترحة للهوية الفعّالة. */
  themePackCustomized?: boolean;
  /** لون وجه الورق فوق الحزمة: عاجي أو أبيض. */
  cardFaceColor: CardFaceColor;
  /** نمط رسم وجه الورق: تلقائي حسب الهوية، مجلس (رمز كبير)، أو كلاسيكي مرسوم (نقاط ورسوم إشراقة). */
  cardFaceStyle: CardFaceStyle;
  /** أوراق بأربعة ألوان (سباتي أخضر، ديناري أزرق) لتمييز مريح لضعاف تمييز الألوان. */
  fourColorDeck: boolean;
  /** ظهر ورق يختاره اللاعب فوق الحزمة؛ null = حسب الثيم. */
  cardBackOverride: CardBackKey | null;
  /** إطار صورة اللاعب من مكافآت التقدّم؛ null = بلا إطار. */
  avatarFrame: AvatarFrameId | null;
  /** حجم الرمز الصغير (رمز الفهرس في زاوية البطاقة). */
  cardPipSize: CardSymbolSize;
  /** حجم الرمز الكبير (الشعار الأوسط للبطاقة). */
  cardEmblemSize: CardSymbolSize;
	  soundProfile: SoundProfile;
	  animationSpeed: AnimationSpeed;
  /** تقليل المؤثرات الحركية داخل اللعبة (مستقل عن إعدادات تسريع النظام في أندرويد). */
  reduceMotion: boolean;
  hapticsEnabled: boolean;
  /** اهتزاز مستقل عند حسم عقد الجولة، بالإضافة إلى الاهتزازات العامة. */
  contractHapticsEnabled: boolean;
  contractHapticsStrength: ContractHapticsStrength;
	  soundEnabled: boolean;
  /** نغم عود هادئ اختياري في الخلفية؛ متوقف افتراضيًا. */
  ambientAudioEnabled: boolean;
  /** موسيقى المقاهي العربية والتخت الشرقي في الخلفية؛ مفعّلة افتراضيًا ومستقلة عن المؤثرات. */
  musicEnabled: boolean;
  /** مستوى صوت موسيقى الخلفية (0 إلى 100). */
  musicVolume: number;
  /** المقطوعة المختارة لموسيقى الخلفية. */
  musicTrack: MusicTrackId;
  /** موضع تشغيل موسيقى الخلفية: دائمًا / البداية فقط / أثناء اللعب فقط. */
  musicPlacement: MusicPlacement;
  /** خفض ذكي تلقائي للموسيقى أثناء اللعب والمؤثرات الكبرى. */
  musicAutoDuck: boolean;
  /** كتم فقاعات الدردشة والحوارات عبر الجولات والمباريات. */
  chatMuted: boolean;
  /** كثافة حوار الشخصيات داخل الطاولة: هادئ / متوازن / حيوي. */
  chatDensity: ChatDensity;
  /** تغيير مكان ظهور فقاعات الدردشة ديناميكيًا وعشوائيًا حول كل لاعب بدل الموضع الثابت. */
  dynamicBubblePlacement: boolean;
  /** مشاركة الرسائل الحرة غير المفهومة بشكل مجهول لتحسين فهم الدردشة (الافتراضي مفعّل). */
  chatInsightsEnabled?: boolean;
  showStrengthIndicator: boolean;
  showOpponentProfileCards: boolean;
  showTranscriptButton: boolean;
  /** إشعار «تبدأ اللطش التالية تلقائيًا» داخل الطاولة بعد حسم اللمّة. */
  showTrickAdvanceNotice: boolean;
  /** رمي الورقة الإجبارية الوحيدة بلمسة واحدة عند تفعيله. */
  quickForcedPlay: boolean;
  cardFanCurve: CardFanCurve;
  fontTheme: FontTheme;
  tableTextSize: TableTextSize;
  opponentCardDensity: OpponentCardDensity;
  turnTimerSeconds: TurnTimerSeconds;
}

export type TarneebRuleset = "tarneeb31" | "tarneeb41" | "tarneeb61";
export type MatchStatus = "waiting" | "active" | "roundResult" | "completed";

export interface MatchState {
  matchId: string;
  roomId?: string;
  matchMode: MatchMode;
  phase: GamePhase;
  status: MatchStatus;
  round: number;
  players: Player[];
  bidding: BiddingState;
  trick: Trick;
  lastTrick: ResolvedTrick | null;
  tricksWon: Record<Team, number>;
  scores: Record<Team, number>;
  targetScore: 31 | 41 | 61;
  ruleset: TarneebRuleset;
  majlisRules?: MajlisRulesConfig;
  turnStartedAt: number | null;
  turnDeadline: number | null;
  /**
   * تسلسل الحالة الموثوقة: يزيد فقط عندما تتغير حالة المباراة نفسها
   * (يُدار بواسطة المحرك). لا يُستخدم لترتيب الأحداث — انظر MatchEvent.sequence.
   */
  sequence: number;
  roundSummary: RoundSummary | null;
  matchLog: MatchLog;
}

/** جلسة اللاعب المتصلة بمقعد محدد مع رمز إعادة الاتصال. */
export interface PlayerSession {
  playerId: string;
  reconnectToken: string;
  seat: Seat;
  name: string;
  connected: boolean;
  lastSeen: number;
  reconnectDeadline: number | null;
}

export type MatchEventType =
  | "match_created"
  | "player_joined"
  | "player_reconnected"
  | "player_disconnected"
  | "match_started"
  | "round_started"
  | "bid_submitted"
  | "trump_selected"
  | "card_played"
  | "trick_completed"
  | "round_completed"
  | "match_completed"
  | "turn_timeout";

export interface MatchEvent {
  /**
   * تسلسل الأحداث: عدّاد رتيب مستقل يزيد مع كل حدث مُسجَّل في الجلسة.
   * مستقل تمامًا عن MatchState.sequence (تسلسل الحالة) — لا يجوز الخلط
   * بينهما: الأول لترتيب/إعادة تشغيل الأحداث، والثاني للمزامنة.
   */
  sequence: number;
  timestamp: number;
  matchId: string;
  playerId?: string | Seat;
  eventType: MatchEventType;
  payload: Record<string, unknown>;
}
