import type { OnlineRoomMember } from "./network-protocol";
import type { GamePhase, Seat } from "./types";

export type RoomSoundCue =
  | "roomEnter"
  | "roomPlayerJoin"
  | "roomPlayerLeave"
  | "roomInvite"
  | "roomMatchStart";

export interface OnlineRoomAudioSnapshot {
  roomId: string | null;
  status: "waiting" | "in_game" | "finished" | null;
  mySeat: Seat | null;
  /** True once at least one populated member snapshot arrived for this roomId. */
  membersHydrated: boolean;
  /** Map of occupied seat index -> stable occupant signature (name + avatarKey). */
  occupiedBySeat: Partial<Record<Seat, string>>;
}

export interface LocalRoomAudioSnapshot {
  active: boolean;
  status: string;
  peerCount: number;
}

const SEATS: readonly Seat[] = [0, 1, 2, 3];

export function buildOnlineRoomAudioSnapshot(input: {
  roomId: string | null;
  status?: "waiting" | "in_game" | "finished" | null;
  mySeat: Seat | null;
  members?: readonly OnlineRoomMember[];
}): OnlineRoomAudioSnapshot {
  if (!input.roomId) {
    return {
      roomId: null,
      status: null,
      mySeat: null,
      membersHydrated: false,
      occupiedBySeat: {},
    };
  }

  const occupiedBySeat: Partial<Record<Seat, string>> = {};
  const members = input.members ?? [];
  for (const member of members) {
    if (member.seatState === "occupied" && member.name.trim().length > 0) {
      occupiedBySeat[member.seat] = `${member.name.trim()}|${member.avatarKey ?? ""}`;
    }
  }

  return {
    roomId: input.roomId,
    status: input.status ?? "waiting",
    mySeat: input.mySeat,
    membersHydrated: members.length > 0,
    occupiedBySeat,
  };
}

/**
 * Pure transition detector for online room interaction SFX.
 * - Entering or switching into a room plays `roomEnter` (never spurious join chimes for existing seats).
 * - Initial `online_room_state` hydration (`!prev.membersHydrated -> next.membersHydrated`) stays quiet.
 * - While waiting in the same room, another seat joining/leaving emits `roomPlayerJoin` / `roomPlayerLeave`.
 * - Room status transitioning to `"in_game"` emits `roomMatchStart`.
 */
export function resolveOnlineRoomSoundCues(
  prev: OnlineRoomAudioSnapshot | null,
  next: OnlineRoomAudioSnapshot,
): RoomSoundCue[] {
  if (!next.roomId) {
    return [];
  }

  if (!prev || prev.roomId !== next.roomId) {
    return next.status === "in_game" ? ["roomMatchStart"] : ["roomEnter"];
  }

  if (prev.status !== "in_game" && next.status === "in_game") {
    return ["roomMatchStart"];
  }

  if (next.status !== "waiting") {
    return [];
  }

  // First populated member list right after enterRoomSession(members: []) is hydration, not live joins.
  if (!prev.membersHydrated) {
    return [];
  }

  const cues: RoomSoundCue[] = [];
  let hasJoin = false;
  let hasLeave = false;

  for (const seat of SEATS) {
    if (next.mySeat !== null && seat === next.mySeat) continue;
    const prevSig = prev.occupiedBySeat[seat];
    const nextSig = next.occupiedBySeat[seat];
    if (!prevSig && nextSig) {
      hasJoin = true;
    } else if (prevSig && !nextSig) {
      hasLeave = true;
    } else if (prevSig && nextSig && prevSig !== nextSig) {
      // E.g. a real player displaced an auto-filled bot in a full waiting room.
      hasJoin = true;
    }
  }

  if (hasJoin) cues.push("roomPlayerJoin");
  if (hasLeave) cues.push("roomPlayerLeave");
  return cues;
}

/**
 * Pure transition detector for LAN / WebRTC local room interaction SFX.
 */
export function resolveLocalRoomSoundCues(
  prev: LocalRoomAudioSnapshot | null,
  next: LocalRoomAudioSnapshot,
): RoomSoundCue[] {
  if (!next.active) {
    return [];
  }

  if (!prev || !prev.active) {
    return next.status === "playing" ? ["roomMatchStart"] : ["roomEnter"];
  }

  if (prev.status !== "playing" && next.status === "playing") {
    return ["roomMatchStart"];
  }

  if (next.status === "playing") {
    return [];
  }

  if (next.peerCount > prev.peerCount) {
    return ["roomPlayerJoin"];
  }

  if (next.peerCount < prev.peerCount) {
    return ["roomPlayerLeave"];
  }

  return [];
}

export function isMatchPhaseActiveForInviteSound(phase: GamePhase): boolean {
  return (
    phase === "bidding"
    || phase === "trump"
    || phase === "playing"
    || phase === "trickResult"
    || phase === "roundResult"
  );
}

export function shouldPlayRoomInviteSound(
  prevInviteId: string | null,
  nextInviteId: string | null,
  currentPhase: GamePhase,
): boolean {
  if (!nextInviteId || nextInviteId === prevInviteId) return false;
  return !isMatchPhaseActiveForInviteSound(currentPhase);
}
