import { z } from "zod";
import type { AiPersonaId, MatchState, Player, Seat, Suit } from "./types";

export const PROTOCOL_VERSION = 1;

export const SeatSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

export const SuitSchema = z.enum(["spades", "hearts", "diamonds", "clubs"]);

export const AiPersonaIdSchema = z.enum([
  "layaan",
  "hassan",
  "jihad",
  "rania",
  "abdulsalam",
  "walid",
  "humam",
  "faris",
  "samar",
  "nader",
]);

/**
 * معرف الشخصية على السلك: أحد العشرة الثابتة أو معرف شريك مخصص (uuid).
 * موسّع عمدًا لقبول أي سلسلة غير فارغة حتى تعبر الشركاء المخصصون للضيوف
 * عبر room_state دون كسر makeRoomEnvelope — العملاء القدامى يتجاهلون
 * المعرفات غير المعروفة ويعرضون الاسم فقط.
 */
export const RoomMemberSchema = z.object({
  seat: SeatSchema,
  name: z.string().min(1).max(30),
  connected: z.boolean(),
  isVirtual: z.boolean(),
  personaId: z.string().min(1).max(64).optional(),
});
export type ProtocolRoomMember = z.infer<typeof RoomMemberSchema>;

/**
 * عضو غرفة الردهة الحية على السلك — خالٍ تمامًا من أي إشارة لبوت
 * (لا isVirtual ولا personaId ولا معرّفات داخلية).
 */
export const OnlineRoomMemberSchema = z.object({
  seat: SeatSchema,
  name: z.string().max(30),
  seatState: z.enum(["occupied", "open", "reserved"]),
  connected: z.boolean(),
  avatarKey: z.string().min(1).max(64).optional(),
  gender: z.enum(["male", "female"]).optional(),
  level: z.number().int().nonnegative().optional(),
  title: z.string().min(1).max(64).optional(),
});
export type OnlineRoomMember = z.infer<typeof OnlineRoomMemberSchema>;

/** الجينوم القابل للتطور: أوزان سلوكية فقط — الحقول الجديدة اختيارية للتوافق الرجعي. */
export const PersonaGenomeSchema = z.object({
  bidBias: z.number().finite(),
  trumpLengthBias: z.number().finite(),
  trumpHonorBias: z.number().finite(),
  leadRankBias: z.number().finite(),
  preserveTrump: z.boolean(),
  preferWinningPressure: z.boolean(),
  trumpControlBias: z.number().finite().optional(),
  partnerSupportBias: z.number().finite().optional(),
  cutRiskBias: z.number().finite().optional(),
  contractSuccessBias: z.number().finite().optional(),
  trickDiffBias: z.number().finite().optional(),
  trumpWasteBias: z.number().finite().optional(),
  gender: z.enum(["male", "female"]).optional(),
});
export type ProtocolPersonaGenome = z.infer<typeof PersonaGenomeSchema>;

// Intents that clients can send
export const BidIntentSchema = z.object({
  type: z.literal("bid"),
  bid: z.number().int().min(7).max(13).nullable(),
});

export const TrumpIntentSchema = z.object({
  type: z.literal("trump"),
  suit: SuitSchema.nullable(),
});

export const PlayCardIntentSchema = z.object({
  type: z.literal("playCard"),
  cardId: z.string().min(1),
});

export const VirtualPersonaIntentSchema = z.object({
  type: z.literal("virtualPersona"),
  personaId: AiPersonaIdSchema,
});

/**
 * اختيار الشريك: يرسله اللاعب (مضيفًا كان أو ضيفًا) ليحدد هل يلعب زميله
 * الافتراضي بشريكه المخصص (useCustom مع الجينوم والاسم) أم ببوت عشوائي.
 * يُحسم التوزيع النهائي لحظة بدء المباراة على المضيف فقط.
 */
export const PartnerChoiceIntentSchema = z.object({
  type: z.literal("partnerChoice"),
  useCustom: z.boolean(),
  partnerId: z.string().min(1).max(36).optional(),
  name: z.string().min(1).max(30).optional(),
  genome: PersonaGenomeSchema.optional(),
});

export const ReadyIntentSchema = z.object({
  type: z.literal("ready"),
});

export const NextTrickIntentSchema = z.object({
  type: z.literal("nextTrick"),
});

export const NextRoundIntentSchema = z.object({
  type: z.literal("nextRound"),
});

export const ReadyNextRoundIntentSchema = z.object({
  type: z.literal("readyNextRound"),
});

export const ReserveSeatIntentSchema = z.object({
  type: z.literal("reserveSeat"),
  seat: SeatSchema,
  reserved: z.boolean(),
});

export const RematchIntentSchema = z.object({
  type: z.literal("rematch"),
});

export const SwapSeatIntentSchema = z.object({
  type: z.literal("swapSeat"),
  fromSeat: SeatSchema,
  toSeat: SeatSchema,
});

export const KickSeatIntentSchema = z.object({
  type: z.literal("kickSeat"),
  seat: SeatSchema,
});

export const RematchVoteIntentSchema = z.object({
  type: z.literal("rematchVote"),
  vote: z.boolean().default(true),
});

export const ClaimRemainingIntentSchema = z.object({
  type: z.literal("claimRemaining"),
});

export const IntentPayloadSchema = z.discriminatedUnion("type", [
  BidIntentSchema,
  TrumpIntentSchema,
  PlayCardIntentSchema,
  VirtualPersonaIntentSchema,
  PartnerChoiceIntentSchema,
  ReadyIntentSchema,
  NextTrickIntentSchema,
  NextRoundIntentSchema,
  ReadyNextRoundIntentSchema,
  ReserveSeatIntentSchema,
  RematchIntentSchema,
  SwapSeatIntentSchema,
  KickSeatIntentSchema,
  RematchVoteIntentSchema,
  ClaimRemainingIntentSchema,
]);
export type IntentPayload = z.infer<typeof IntentPayloadSchema>;

// Client Messages
export const HelloMessageSchema = z.object({
  type: z.literal("hello"),
  version: z.number().int().default(PROTOCOL_VERSION),
  roomId: z.string().min(1),
  key: z.string().min(1),
  name: z.string().min(1).max(30),
  reconnectToken: z.string().optional(),
  guestToken: z.string().min(1).optional(),
});

export const IntentMessageSchema = z.object({
  type: z.literal("intent"),
  requestId: z.string().min(1),
  intent: IntentPayloadSchema,
});

export const PingMessageSchema = z.object({
  type: z.literal("ping"),
  timestamp: z.number(),
});

export const ReconnectMessageSchema = z.object({
  type: z.literal("reconnect"),
  roomId: z.string().min(1),
  playerId: z.string().min(1),
  reconnectToken: z.string().min(1),
});

export const ChatSendMessageSchema = z.object({
  type: z.literal("chat_send"),
  requestId: z.string().min(1),
  text: z.string().max(160).optional(),
  emoteId: z.string().min(1).max(32).optional(),
});

export const ClientMessageSchema = z.discriminatedUnion("type", [
  HelloMessageSchema,
  IntentMessageSchema,
  PingMessageSchema,
  ReconnectMessageSchema,
  ChatSendMessageSchema,
]);
export type ClientMessage = z.infer<typeof ClientMessageSchema>;

// Server Messages
export const WelcomeMessageSchema = z.object({
  type: z.literal("welcome"),
  sequence: z.number().int().nonnegative().default(0),
  seat: SeatSchema,
  playerId: z.string().min(1),
  reconnectToken: z.string().min(1),
  roomId: z.string().min(1),
});

export const RoomStateMessageSchema = z.object({
  type: z.literal("room_state"),
  sequence: z.number().int().nonnegative(),
  roomId: z.string().min(1),
  members: z.array(RoomMemberSchema),
  canStart: z.boolean(),
});

export const OnlineRoomStateMessageSchema = z.object({
  type: z.literal("online_room_state"),
  sequence: z.number().int().nonnegative(),
  roomId: z.string().min(1),
  title: z.string().optional(),
  visibility: z.enum(["public", "private"]).optional(),
  targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]).optional(),
  status: z.enum(["waiting", "in_game", "finished"]).optional(),
  hostSeat: SeatSchema.nullable().optional(),
  autoStartAt: z.number().nullable().optional(),
  members: z.array(OnlineRoomMemberSchema),
  canStart: z.boolean(),
  rematchVotes: z.array(SeatSchema).optional(),
});

// ── MatchState structural validation (transport boundary) ──────────────
// سكيمة بنيوية حقيقية لحالة المباراة المنقولة: ترفض أي كائن مشوه بدل قبول
// أي object. مقصودة لتكون رخيصة (لا تكرار، لا تحقق عميق مكلف).

const RankSchema = z.union([
  z.literal(2), z.literal(3), z.literal(4), z.literal(5), z.literal(6),
  z.literal(7), z.literal(8), z.literal(9), z.literal(10), z.literal(11),
  z.literal(12), z.literal(13), z.literal(14),
]);

const TeamSchema = z.union([z.literal(0), z.literal(1)]);

const CardSchema = z.object({
  id: z.string().min(1),
  suit: SuitSchema,
  rank: RankSchema,
});

const PlayerSchema = z.object({
  id: SeatSchema,
  name: z.string(),
  seat: SeatSchema,
  team: TeamSchema,
  hand: z.array(CardSchema),
  handCount: z.number().int().nonnegative(),
  isHuman: z.boolean(),
  personaId: z.string().optional(),
  avatarKey: z.string().optional(),
  gender: z.enum(["male", "female"]).optional(),
  level: z.number().int().nonnegative().optional(),
  title: z.string().optional(),
});

const PlaySchema = z.object({
  playerId: SeatSchema,
  card: CardSchema,
});

const TrickSchema = z.object({
  leaderId: SeatSchema,
  leadSuit: SuitSchema.nullable(),
  plays: z.array(PlaySchema).max(4),
});

const ResolvedTrickSchema = TrickSchema.extend({
  winnerId: SeatSchema,
});

const BiddingSchema = z.object({
  currentPlayer: SeatSchema,
  highestBid: z.number().int().min(7).max(13).nullable(),
  highestBidder: SeatSchema.nullable(),
  activeSeats: z.object({
    0: z.boolean(),
    1: z.boolean(),
    2: z.boolean(),
    3: z.boolean(),
  }),
  bids: z.array(z.object({ playerId: SeatSchema, bid: z.number().int().nullable() })),
  trumpSuit: SuitSchema.nullable(),
  isSun: z.boolean().optional(),
  misdealCount: z.number().int().nonnegative().optional(),
});

const TrickLogEntrySchema = z.object({
  trickNumber: z.number().int().min(1).max(13),
  winnerId: SeatSchema,
  winnerName: z.string(),
  plays: z.array(PlaySchema.extend({ playerName: z.string() })).max(4),
});

const MatchLogSchema = z.object({
  bids: z.array(z.object({ playerId: SeatSchema, playerName: z.string(), bid: z.number().int().nullable() })),
  tricks: z.array(TrickLogEntrySchema),
});

const RoundSummarySchema = z.object({
  bid: z.number().int(),
  bidderTeam: TeamSchema,
  madeContract: z.boolean(),
  roundTricks: z.object({ 0: z.number().int().nonnegative(), 1: z.number().int().nonnegative() }),
  scoreChange: z.object({ 0: z.number().int(), 1: z.number().int() }),
  kaboot: z.boolean().optional(),
  kabootBonus: z.number().int().nonnegative().optional(),
  isSun: z.boolean().optional(),
});

export const MatchStateSchema = z.object({
  matchId: z.string().min(1),
  roomId: z.string().optional(),
  matchMode: z.enum(["solo", "localRoom", "onlineRoom"]),
  phase: z.enum(["home", "bidding", "trump", "playing", "trickResult", "roundResult"]),
  status: z.enum(["waiting", "active", "roundResult", "completed"]),
  round: z.number().int().nonnegative(),
  players: z.array(PlayerSchema).length(4),
  bidding: BiddingSchema,
  trick: TrickSchema,
  lastTrick: ResolvedTrickSchema.nullable(),
  tricksWon: z.object({ 0: z.number().int().nonnegative(), 1: z.number().int().nonnegative() }),
  scores: z.object({ 0: z.number().int(), 1: z.number().int() }),
  targetScore: z.union([z.literal(31), z.literal(41), z.literal(61)]),
  ruleset: z.enum(["tarneeb31", "tarneeb41", "tarneeb61"]),
  majlisRules: z
    .object({
      kabootBonus: z.boolean(),
      misdealOnAllPass: z.boolean(),
      allowSun: z.boolean(),
    })
    .optional(),
  turnStartedAt: z.number().nullable(),
  turnDeadline: z.number().nullable(),
  sequence: z.number().int().nonnegative(),
  roundSummary: RoundSummarySchema.nullable(),
  matchLog: MatchLogSchema,
});
export type ValidatedMatchState = z.infer<typeof MatchStateSchema>;

export const GameStateMessageSchema = z.object({
  type: z.literal("game_state"),
  sequence: z.number().int().nonnegative(),
  state: MatchStateSchema,
});

export const ChatMessageSchema = z.object({
  type: z.literal("chat_message"),
  id: z.string().min(1),
  seat: SeatSchema,
  senderName: z.string().min(1).max(30),
  text: z.string().max(160).optional(),
  emoteId: z.string().min(1).max(32).optional(),
  timestamp: z.number(),
});

export const PongMessageSchema = z.object({
  type: z.literal("pong"),
  timestamp: z.number(),
});

export const ErrorMessageSchema = z.object({
  type: z.literal("error"),
  requestId: z.string().optional(),
  code: z.string().default("ERROR"),
  message: z.string(),
});


export const ServerMessageSchema = z.discriminatedUnion("type", [
  WelcomeMessageSchema,
  RoomStateMessageSchema,
  OnlineRoomStateMessageSchema,
  GameStateMessageSchema,
  ChatMessageSchema,
  PongMessageSchema,
  ErrorMessageSchema,
]);
export type ServerMessage = z.infer<typeof ServerMessageSchema>;

/**
 * Normalizes legacy client messages into the typed ClientMessage schema.
 */
export function normalizeClientMessage(raw: unknown): ClientMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Check if standard ClientMessage matches
  const direct = ClientMessageSchema.safeParse(raw);
  if (direct.success) return direct.data;

  // Legacy translation: "hello" with "protocol" field
  if (obj.type === "hello") {
    const version = typeof obj.version === "number" ? obj.version : typeof obj.protocol === "number" ? obj.protocol : PROTOCOL_VERSION;
    const candidate = {
      type: "hello" as const,
      version,
      roomId: String(obj.roomId ?? ""),
      key: String(obj.key ?? ""),
      name: String(obj.name ?? "").trim(),
      reconnectToken: typeof obj.reconnectToken === "string" ? obj.reconnectToken : undefined,
    };
    const parsed = HelloMessageSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  }

  // Legacy translation: { type: "intent", intent: "bid", bid: 7 }
  if (obj.type === "intent") {
    const requestId = typeof obj.requestId === "string" ? obj.requestId : `req-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    let innerIntent: IntentPayload | null = null;

    if (typeof obj.intent === "string") {
      const kind = obj.intent;
      if (kind === "bid") {
        innerIntent = { type: "bid", bid: (obj.bid as number | null) ?? null };
      } else if (kind === "trump" && typeof obj.suit === "string") {
        innerIntent = { type: "trump", suit: obj.suit as Suit };
      } else if ((kind === "card" || kind === "playCard") && typeof obj.cardId === "string") {
        innerIntent = { type: "playCard", cardId: obj.cardId };
      } else if (kind === "virtualPersona" && typeof obj.personaId === "string") {
        innerIntent = { type: "virtualPersona", personaId: obj.personaId as AiPersonaId };
      } else if (kind === "partnerChoice" && typeof obj.useCustom === "boolean") {
        const candidate = {
          type: "partnerChoice" as const,
          useCustom: obj.useCustom,
          partnerId: typeof obj.partnerId === "string" ? obj.partnerId : undefined,
          name: typeof obj.name === "string" ? obj.name : undefined,
          genome: typeof obj.genome === "object" && obj.genome !== null ? obj.genome : undefined,
        };
        const parsedChoice = PartnerChoiceIntentSchema.safeParse(candidate);
        if (parsedChoice.success) innerIntent = parsedChoice.data;
      } else if (kind === "ready") {
        innerIntent = { type: "ready" };
      } else if (kind === "nextTrick") {
        innerIntent = { type: "nextTrick" };
      } else if (kind === "nextRound") {
        innerIntent = { type: "nextRound" };
      } else if (kind === "readyNextRound") {
        innerIntent = { type: "readyNextRound" };
      } else if (kind === "reserveSeat" && typeof obj.reserved === "boolean") {
        const parsedReserve = ReserveSeatIntentSchema.safeParse({
          type: "reserveSeat",
          seat: obj.seat,
          reserved: obj.reserved,
        });
        if (parsedReserve.success) innerIntent = parsedReserve.data;
      } else if (kind === "rematch") {
        innerIntent = { type: "rematch" };
      } else if (kind === "swapSeat") {
        const parsedSwap = SwapSeatIntentSchema.safeParse({
          type: "swapSeat",
          fromSeat: obj.fromSeat,
          toSeat: obj.toSeat,
        });
        if (parsedSwap.success) innerIntent = parsedSwap.data;
      } else if (kind === "kickSeat") {
        const parsedKick = KickSeatIntentSchema.safeParse({
          type: "kickSeat",
          seat: obj.seat,
        });
        if (parsedKick.success) innerIntent = parsedKick.data;
      } else if (kind === "rematchVote") {
        const parsedVote = RematchVoteIntentSchema.safeParse({
          type: "rematchVote",
          vote: typeof obj.vote === "boolean" ? obj.vote : true,
        });
        if (parsedVote.success) innerIntent = parsedVote.data;
      } else if (kind === "claimRemaining") {
        innerIntent = { type: "claimRemaining" };
      }
    } else if (obj.intent && typeof obj.intent === "object") {
      const parsedIntent = IntentPayloadSchema.safeParse(obj.intent);
      if (parsedIntent.success) innerIntent = parsedIntent.data;
    }

    if (innerIntent) {
      return {
        type: "intent",
        requestId,
        intent: innerIntent,
      };
    }
  }

  return null;
}

/**
 * Normalizes legacy server messages into the typed ServerMessage schema.
 */
export function normalizeServerMessage(raw: unknown): ServerMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  // Check if standard ServerMessage matches
  const direct = ServerMessageSchema.safeParse(raw);
  if (direct.success) return direct.data;

  // Legacy translation: "welcome" without playerId or reconnectToken
  if (obj.type === "welcome") {
    return {
      type: "welcome",
      sequence: typeof obj.sequence === "number" ? obj.sequence : 0,
      seat: Number(obj.seat) as Seat,
      playerId: typeof obj.playerId === "string" ? obj.playerId : `player-${obj.seat}`,
      reconnectToken: typeof obj.reconnectToken === "string" ? obj.reconnectToken : `token-${obj.seat}`,
      roomId: String(obj.roomId ?? ""),
    };
  }

  // Legacy translation: "lobby" -> "room_state"
  if (obj.type === "lobby" && Array.isArray(obj.members)) {
    return {
      type: "room_state",
      sequence: typeof obj.sequence === "number" ? obj.sequence : 0,
      roomId: String(obj.roomId ?? ""),
      members: obj.members as ProtocolRoomMember[],
      canStart: typeof obj.canStart === "boolean" ? obj.canStart : obj.members.length === 4,
    };
  }

  // Legacy translation: "state" -> "game_state" (strictly validated: malformed
  // state is rejected and never reaches the client state handler).
  if (obj.type === "state" && obj.state) {
    const candidate = {
      type: "game_state" as const,
      sequence: typeof obj.sequence === "number" ? obj.sequence : (obj.state as { sequence?: unknown })?.sequence ?? 0,
      state: obj.state,
    };
    const parsed = GameStateMessageSchema.safeParse(candidate);
    return parsed.success ? parsed.data : null;
  }

  // Legacy translation: "error"
  if (obj.type === "error") {
    return {
      type: "error",
      requestId: typeof obj.requestId === "string" ? obj.requestId : undefined,
      code: typeof obj.code === "string" ? obj.code : "ERROR",
      message: String(obj.message ?? "Unknown error"),
    };
  }

  return null;
}

export interface OnlineSeatSource {
  playerId?: string;
  name: string;
  isConnected: boolean;
  isVirtual?: boolean;
  personaId?: string;
  presence?: "bot" | "human" | "reconnectable" | "reserved";
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

export interface OnlineRoomSource {
  seats: Record<Seat, OnlineSeatSource | null>;
}

function sanitizeDisplayName(name: string, fallback: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed.startsWith("bot-")) {
    return fallback;
  }
  return trimmed.slice(0, 30);
}

/**
 * يعقّم حالة المباراة لغرف الردهة الحية: يفرض matchMode="onlineRoom"،
 * يوحّد isHuman=true، يزيل personaId وأي أثر لهوية البوت، ويرفق حقول
 * الملف العام المحايدة.
 * عند تمرير viewerSeat يتم ربط كل لاعب محلي بمقعده الأصلي في الغرفة.
 */
export function sanitizeOnlineMatchState(
  state: MatchState,
  members: Record<Seat, OnlineSeatSource | null>,
  viewerSeat: Seat = 0,
): MatchState {
  const seatFallbackNames: readonly string[] = ["لاعب 1", "لاعب 2", "لاعب 3", "لاعب 4"];
  const sanitizedPlayers: Player[] = state.players.map((player) => {
    const sourceSeat = ((viewerSeat + player.seat) % 4) as Seat;
    const member = members[sourceSeat];
    const cleanName =
      member && member.presence !== "reserved" && member.name
        ? sanitizeDisplayName(member.name, seatFallbackNames[sourceSeat])
        : sanitizeDisplayName(player.name, seatFallbackNames[sourceSeat]);

    const cleanPlayer: Player = {
      id: player.id,
      name: cleanName,
      seat: player.seat,
      team: player.team,
      hand: player.hand,
      handCount: player.handCount,
      isHuman: true,
    };

    const avatarKey = member?.avatarKey ?? player.avatarKey;
    const gender = member?.gender ?? player.gender;
    const level = typeof member?.level === "number" ? member.level : player.level;
    const title = member?.title ?? player.title;

    if (avatarKey) cleanPlayer.avatarKey = avatarKey;
    if (gender) cleanPlayer.gender = gender;
    if (typeof level === "number") cleanPlayer.level = level;
    if (title) cleanPlayer.title = title;

    return cleanPlayer;
  });

  const remapLogName = (playerId: Seat, existingName: string): string => {
    const match = sanitizedPlayers.find((p) => p.seat === playerId);
    return match ? match.name : sanitizeDisplayName(existingName, seatFallbackNames[playerId]);
  };

  return {
    ...state,
    matchMode: "onlineRoom",
    players: sanitizedPlayers,
    matchLog: {
      bids: state.matchLog.bids.map((b) => ({
        ...b,
        playerName: remapLogName(b.playerId, b.playerName),
      })),
      tricks: state.matchLog.tricks.map((t) => ({
        ...t,
        winnerName: remapLogName(t.winnerId, t.winnerName),
        plays: t.plays.map((p) => ({
          ...p,
          playerName: remapLogName(p.playerId, p.playerName),
        })),
      })),
    },
  };
}

/**
 * يحوّل مقاعد غرفة الردهة إلى مصفوفة OnlineRoomMember نظيفة تمامًا
 * بدون isVirtual أو personaId أو presence أو bot-*.
 */
export function sanitizeOnlineRoomMembers(room: OnlineRoomSource): OnlineRoomMember[] {
  const seats: readonly Seat[] = [0, 1, 2, 3];
  return seats.map((seat) => {
    const member = room.seats[seat];
    if (!member) {
      return { seat, name: "", seatState: "open", connected: false };
    }
    if (member.presence === "reserved") {
      return { seat, name: "", seatState: "reserved", connected: false };
    }
    const clean: OnlineRoomMember = {
      seat,
      name: sanitizeDisplayName(member.name, `لاعب ${seat + 1}`),
      seatState: "occupied",
      connected: member.isConnected,
    };
    if (member.avatarKey) clean.avatarKey = member.avatarKey;
    if (member.gender) clean.gender = member.gender;
    if (typeof member.level === "number") clean.level = member.level;
    if (member.title) clean.title = member.title;
    return clean;
  });
}

