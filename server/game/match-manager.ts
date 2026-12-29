import { GameSession } from "../../lib/tarneeb/game-session";
import type { GameSessionOptions, IntentAuthority } from "../../lib/tarneeb/game-session";
import type { IntentPayload } from "../../lib/tarneeb/network-protocol";
import type { MatchState, NetworkPlayerConfig, Seat, TarneebRuleset } from "../../lib/tarneeb/types";
import type { GameRoom } from "./room-manager";

export class MatchManager {
  /** Keyed by roomId (not matchId) for easy ws-transport lookup */
  private readonly sessions = new Map<string, GameSession>();

  // ────────────────────────────────────────────────────────────────────────
  // Session lifecycle
  // ────────────────────────────────────────────────────────────────────────

  /**
   * Returns an existing session for the room, or creates one if none exists.
   * Called by WsTransport on "hello" to ensure a session is always ready.
   */
  getOrCreateSession(roomId: string, opts: Partial<GameSessionOptions> = {}): GameSession {
    const existing = this.sessions.get(roomId);
    if (existing) return existing;

    const session = new GameSession({
      matchId: `match-${roomId}-${Date.now()}`,
      roomId,
      ...opts,
    });
    this.sessions.set(roomId, session);
    return session;
  }

  /** Look up an existing session by roomId (returns undefined if not found). */
  getSession(roomId: string): GameSession | undefined {
    return this.sessions.get(roomId);
  }

  /** Replace the active session for a room (e.g. on rematch), leaving the previous session untouched. */
  replaceSession(roomId: string, session: GameSession): void {
    this.sessions.set(roomId, session);
  }

  /**
   * Starts a match from a fully-configured GameRoom (host pressed "Start").
   * Registers all seats and kicks off the first round.
   */
  startMatchFromRoom(room: GameRoom): GameSession {
    // Reuse any pre-existing session (e.g. players already joined via hello)
    const session = this.getOrCreateSession(room.roomId, {
      targetScore: room.settings.targetScore,
      ruleset: room.settings.ruleset,
      turnTimerSeconds: room.settings.turnTimerSeconds,
    });

    const playerConfigs: Record<Seat, NetworkPlayerConfig> = {
      0: { name: "اللاعب 1", isHuman: false },
      1: { name: "اللاعب 2", isHuman: false },
      2: { name: "اللاعب 3", isHuman: false },
      3: { name: "اللاعب 4", isHuman: false },
    };

    for (let s = 0; s < 4; s++) {
      const seat = s as Seat;
      const member = room.seats[seat];
      if (member) {
        // Only join if not already in the session
        if (!session.getSession(seat)) {
          session.joinSeat(seat, member.name, member.playerId);
        }
        playerConfigs[seat] = {
          name: member.name,
          isHuman: !member.isVirtual,
          personaId: member.personaId,
        };
      }
    }

    session.startMatch(playerConfigs);
    room.status = "in_game";
    return session;
  }

  // ────────────────────────────────────────────────────────────────────────
  // Delegating methods (for callers that don't hold the session directly)
  // ────────────────────────────────────────────────────────────────────────

  handlePlayerIntent(
    roomId: string,
    seat: Seat,
    intent: IntentPayload,
    requestId?: string,
    authority?: IntentAuthority,
  ): { success: boolean; error?: string; state?: MatchState } {
    const session = this.sessions.get(roomId);
    if (!session) {
      return { success: false, error: "المباراة غير موجودة أو انتهت." };
    }
    return session.handleIntent(seat, intent, requestId, authority);
  }

  reconnectPlayer(
    roomId: string,
    seat: Seat,
    reconnectToken: string,
  ): { success: boolean; viewerState?: MatchState; error?: string } {
    const session = this.sessions.get(roomId);
    if (!session) {
      return { success: false, error: "المباراة غير موجودة أو انتهت." };
    }
    return session.reconnectPlayer(seat, reconnectToken);
  }

  disconnectPlayer(roomId: string, seat: Seat): boolean {
    const session = this.sessions.get(roomId);
    if (!session) return false;
    return session.disconnectPlayer(seat);
  }

  getViewerState(roomId: string, seat: Seat): MatchState | null {
    const session = this.sessions.get(roomId);
    if (!session) return null;
    return session.getViewerState(seat);
  }

  endMatch(roomId: string): void {
    const session = this.sessions.get(roomId);
    if (session) {
      session.destroy();
      this.sessions.delete(roomId);
    }
  }
}
