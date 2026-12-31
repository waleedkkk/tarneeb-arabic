import {
  DEFAULT_GAME_ADMIN_CONFIG,
  type LobbySimulationConfig,
} from "../../shared/game-admin-config";
import type { Seat } from "../../lib/tarneeb/types";
import type { ActiveRoomSummary } from "./active-rooms";
import type { GameRoom, RoomManager } from "./room-manager";
import { generateShortCode } from "./short-code";
import type { SimulatedIdentity, SimulatedPlayerPool } from "./simulated-player-pool";

const SEATS: readonly Seat[] = [0, 1, 2, 3];
const TARGET_SCORES: readonly (31 | 41 | 61)[] = [31, 41, 61];
const AUTO_START_DELAY_MS = 3_000;
const SIM_PROGRESS_MIN_MS = 25_000;
const SIM_PROGRESS_MAX_MS = 45_000;
const SIM_OPEN_FILL_MIN_MS = 30_000;
const SIM_OPEN_FILL_MAX_MS = 90_000;
const DEFAULT_TICK_INTERVAL_MS = 5_000;

const BUILTIN_MAJLIS_NAMES: readonly string[] = [
  "مجلس الديوانية",
  "سهرة طرنيب",
  "ديوان أهل الشام",
  "مقهى البلد",
  "قعدة النشامى",
  "طاولة المحترفين",
  "ليالي القهوة",
  "مجلس أبو راشد",
  "جلسة الأصحاب",
  "ركن الطرنيب",
  "ديوان الخليج",
  "قهوة فيروز",
  "طاولة التحدي",
  "مجلس الفرسان",
  "سهرة العائلة",
  "نادي الورق",
  "ديوان النخبة",
  "قعدة المسا",
  "طاولة الهدوء",
  "مجلس السمر",
  "شاي ونعناع",
  "ديوان المودة",
  "طاولة السريع",
  "مجلس الكرام",
  "قعدة الأبطال",
  "ليالي عمّان",
  "ديوان الياسمين",
  "سهرة الخميس",
];

export interface PublicLobbySeat {
  seat: Seat;
  seatState: "occupied" | "open" | "reserved";
  connected: boolean;
  name?: string;
  avatarKey?: string;
  gender?: "male" | "female";
  level?: number;
  title?: string;
}

export interface PublicLobbyRoomSummary {
  roomId: string;
  title: string;
  targetScore: 31 | 41 | 61;
  status: "open" | "in_game";
  occupiedCount: number;
  round: number;
  scores: [number, number];
  seats: PublicLobbySeat[];
  createdAt: number;
  joinable: boolean;
}

export interface LobbySimulatorOptions {
  roomManager: RoomManager;
  playerPool: SimulatedPlayerPool;
  config?: LobbySimulationConfig;
  rng?: () => number;
  tickIntervalMs?: number;
  onAutoStart?: (room: GameRoom) => void;
  /** Called whenever a real lobby room's seats or autoStartAt timer change so /ws pushes online_room_state. */
  onRoomStateChanged?: (roomId: string) => void;
  /** Returns true while the room has pending player invites so auto-fill does not steal invited seats. */
  hasPendingInvites?: (roomId: string) => boolean;
  /** Returns live round and scores for an active real lobby room so snapshots never stay stuck at 1 / [0, 0]. */
  getLiveMatchProgress?: (roomId: string) => { round: number; scores: [number, number] } | null;
}

interface SimulatedRoomState {
  roomId: string;
  title: string;
  targetScore: 31 | 41 | 61;
  status: "open" | "in_game";
  round: number;
  scores: [number, number];
  seats: Record<Seat, SimulatedIdentity | null>;
  createdAt: number;
  lastActivityAt: number;
  nextProgressAt: number;
  nextFillAt: number | null;
}

function cloneConfig(config: LobbySimulationConfig): LobbySimulationConfig {
  return {
    ...config,
    customRoomNames: [...config.customRoomNames],
    customBotNames: [...config.customBotNames],
  };
}

function countOccupiedSeats(seats: Record<Seat, SimulatedIdentity | null>): number {
  let count = 0;
  for (const seat of SEATS) {
    if (seats[seat] !== null) count += 1;
  }
  return count;
}

function normalizeCustomRoomNames(names: readonly string[]): string[] {
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const raw of names) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, 30);
    if (trimmed.length === 0 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    cleaned.push(trimmed);
  }
  return cleaned;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(0.9999999999, Math.max(0, value));
}

export class LobbySimulator {
  private readonly roomManager: RoomManager;
  private readonly playerPool: SimulatedPlayerPool;
  private readonly rng: () => number;
  private readonly tickIntervalMs: number;
  private readonly onAutoStart?: (room: GameRoom) => void;
  private readonly onRoomStateChanged?: (roomId: string) => void;
  private readonly hasPendingInvites?: (roomId: string) => boolean;
  private readonly getLiveMatchProgress?: (roomId: string) => { round: number; scores: [number, number] } | null;

  private config: LobbySimulationConfig;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly simulatedRooms = new Map<string, SimulatedRoomState>();
  private availablePlayers: SimulatedIdentity[] = [];
  private readonly listeners = new Set<() => void>();

  private targetInGameCount: number | null = null;
  private targetOpenCount: number | null = null;
  private targetAvailableCount: number | null = null;

  constructor(options: LobbySimulatorOptions) {
    this.roomManager = options.roomManager;
    this.playerPool = options.playerPool;
    this.rng = options.rng ?? Math.random;
    this.tickIntervalMs = options.tickIntervalMs ?? DEFAULT_TICK_INTERVAL_MS;
    this.onAutoStart = options.onAutoStart;
    this.onRoomStateChanged = options.onRoomStateChanged;
    this.hasPendingInvites = options.hasPendingInvites;
    this.getLiveMatchProgress = options.getLiveMatchProgress;
    this.config = cloneConfig(options.config ?? DEFAULT_GAME_ADMIN_CONFIG.lobbySimulation);

    if (this.config.customBotNames.length > 0) {
      this.playerPool.setCustomNames(this.config.customBotNames);
    }
  }

  private randInt(min: number, max: number): number {
    if (max <= min) return min;
    return min + Math.floor(clampUnit(this.rng()) * (max - min + 1));
  }

  private nextProgressDelay(): number {
    return this.randInt(SIM_PROGRESS_MIN_MS, SIM_PROGRESS_MAX_MS);
  }

  private nextOpenFillDelay(): number {
    return this.randInt(SIM_OPEN_FILL_MIN_MS, SIM_OPEN_FILL_MAX_MS);
  }

  private generateRoomId(now: number): string {
    let candidate = `room-${now}-${generateShortCode(4)}`;
    while (this.simulatedRooms.has(candidate) || this.roomManager.getRoom(candidate)) {
      candidate = `room-${now}-${generateShortCode(4)}`;
    }
    return candidate;
  }

  private pickRoomTitle(): string {
    const usedTitles = new Set<string>();
    for (const sim of this.simulatedRooms.values()) {
      usedTitles.add(sim.title);
    }
    for (const room of this.roomManager.getLobbyRooms()) {
      if (room.title) usedTitles.add(room.title);
    }

    const customNames = normalizeCustomRoomNames(this.config.customRoomNames);
    const unusedCustom = customNames.filter((name) => !usedTitles.has(name));
    if (unusedCustom.length > 0) {
      return unusedCustom[this.randInt(0, unusedCustom.length - 1)];
    }

    const unusedBuiltin = BUILTIN_MAJLIS_NAMES.filter((name) => !usedTitles.has(name));
    if (unusedBuiltin.length > 0) {
      return unusedBuiltin[this.randInt(0, unusedBuiltin.length - 1)];
    }

    const all = [...customNames, ...BUILTIN_MAJLIS_NAMES];
    return all[this.randInt(0, all.length - 1)];
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private releaseRoomPlayers(room: SimulatedRoomState): void {
    for (const seat of SEATS) {
      const member = room.seats[seat];
      if (member) {
        this.playerPool.release(member.publicId);
        room.seats[seat] = null;
      }
    }
  }

  private clearAllSimulated(): boolean {
    const hadAny = this.simulatedRooms.size > 0 || this.availablePlayers.length > 0;
    for (const room of this.simulatedRooms.values()) {
      this.releaseRoomPlayers(room);
    }
    this.simulatedRooms.clear();

    for (const player of this.availablePlayers) {
      this.playerPool.release(player.publicId);
    }
    this.availablePlayers = [];

    this.targetInGameCount = null;
    this.targetOpenCount = null;
    this.targetAvailableCount = null;
    return hadAny;
  }

  private simulateInitialInGameProgress(targetScore: 31 | 41 | 61): {
    round: number;
    scores: [number, number];
  } {
    const maxCompleted = targetScore === 31 ? 3 : targetScore === 41 ? 4 : 6;
    const minCompleted = targetScore === 61 ? 1 : 0;
    const targetCompleted = this.randInt(minCompleted, maxCompleted);
    const scores: [number, number] = [0, 0];
    let completed = 0;

    for (let i = 0; i < targetCompleted; i += 1) {
      const bidderTeam: 0 | 1 = this.rng() < 0.5 ? 0 : 1;
      const defenderTeam: 0 | 1 = bidderTeam === 0 ? 1 : 0;
      const bid = this.rng() < 0.14 ? 11 : this.randInt(7, 10);
      const contractSucceeded = this.rng() >= 0.24;
      const next: [number, number] = [scores[0], scores[1]];

      if (contractSucceeded) {
        next[bidderTeam] += bid;
      } else {
        const penalty = Math.min(bid, 11);
        const bidderTricks = Math.max(2, penalty - this.randInt(1, 3));
        next[bidderTeam] -= penalty;
        next[defenderTeam] += 13 - bidderTricks;
      }

      if (Math.max(next[0], next[1]) >= targetScore) {
        break;
      }
      scores[0] = next[0];
      scores[1] = next[1];
      completed += 1;
    }

    return {
      round: completed + 1,
      scores,
    };
  }

  private spawnSimulatedInGameRoom(now: number): boolean {
    const acquired: SimulatedIdentity[] = [];
    const usedAvatars = new Set<string>();
    for (let i = 0; i < 4; i += 1) {
      const identity = this.playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
      if (!identity) {
        for (const item of acquired) {
          this.playerPool.release(item.publicId);
        }
        return false;
      }
      usedAvatars.add(identity.avatarKey);
      acquired.push(identity);
    }

    const targetScore = TARGET_SCORES[this.randInt(0, TARGET_SCORES.length - 1)];
    const { round, scores } = this.simulateInitialInGameProgress(targetScore);

    const roomId = this.generateRoomId(now);
    const room: SimulatedRoomState = {
      roomId,
      title: this.pickRoomTitle(),
      targetScore,
      status: "in_game",
      round,
      scores,
      seats: {
        0: acquired[0],
        1: acquired[1],
        2: acquired[2],
        3: acquired[3],
      },
      createdAt: now - this.randInt(20_000, 180_000),
      lastActivityAt: now,
      nextProgressAt: now + this.nextProgressDelay(),
      nextFillAt: null,
    };

    this.simulatedRooms.set(roomId, room);
    return true;
  }

  private spawnSimulatedOpenRoom(now: number): boolean {
    const desiredCount = this.randInt(1, 3);
    const acquired: SimulatedIdentity[] = [];
    const usedAvatars = new Set<string>();
    for (let i = 0; i < desiredCount; i += 1) {
      const identity = this.playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
      if (!identity) break;
      usedAvatars.add(identity.avatarKey);
      acquired.push(identity);
    }
    if (acquired.length === 0) {
      return false;
    }

    const targetScore = TARGET_SCORES[this.randInt(0, TARGET_SCORES.length - 1)];
    const roomId = this.generateRoomId(now);
    const room: SimulatedRoomState = {
      roomId,
      title: this.pickRoomTitle(),
      targetScore,
      status: "open",
      round: 0,
      scores: [0, 0],
      seats: {
        0: acquired[0] ?? null,
        1: acquired[1] ?? null,
        2: acquired[2] ?? null,
        3: null,
      },
      createdAt: now - this.randInt(5_000, 60_000),
      lastActivityAt: now,
      nextProgressAt: now,
      nextFillAt: now + this.nextOpenFillDelay(),
    };

    this.simulatedRooms.set(roomId, room);
    return true;
  }

  private advanceInGameScore(room: SimulatedRoomState): void {
    room.round += 1;
    const bidderTeam: 0 | 1 = this.rng() < 0.5 ? 0 : 1;
    const defenderTeam: 0 | 1 = bidderTeam === 0 ? 1 : 0;
    const bid = this.randInt(7, 13);
    const contractSucceeded = this.rng() >= 0.22;

    if (contractSucceeded) {
      room.scores[bidderTeam] += bid;
    } else {
      const penalty = Math.min(bid, 11);
      const bidderTricks = Math.max(2, penalty - this.randInt(1, 3));
      room.scores[bidderTeam] -= penalty;
      room.scores[defenderTeam] += 13 - bidderTricks;
    }
  }

  private processRealPublicRooms(now: number): boolean {
    let changed = false;
    const notifiedRoomIds = new Set<string>();
    const lobbyRooms = this.roomManager.getLobbyRooms();

    for (const room of lobbyRooms) {
      if (room.visibility !== "public" || room.status !== "waiting") continue;

      const openSeats = SEATS.filter((s) => room.seats[s] === null);
      const hasReserved = SEATS.some((s) => room.seats[s]?.presence === "reserved");
      const occupiedCount = SEATS.filter(
        (s) => room.seats[s] !== null && room.seats[s]?.presence !== "reserved",
      ).length;

      // Case A: Full 4/4 (no open or reserved seats) -> 3s auto-start countdown
      if (openSeats.length === 0 && !hasReserved && occupiedCount === 4) {
        if (room.autoFillNextAt !== null) {
          room.autoFillNextAt = null;
          changed = true;
        }
        if (room.autoStartAt == null) {
          room.autoStartAt = now + AUTO_START_DELAY_MS;
          room.updatedAt = now;
          changed = true;
          notifiedRoomIds.add(room.roomId);
        } else if (now >= room.autoStartAt) {
          room.autoStartAt = null;
          room.status = "in_game";
          room.updatedAt = now;
          changed = true;
          notifiedRoomIds.add(room.roomId);
          this.onAutoStart?.(room);
        }
        continue;
      }

      // Case B: No open seats, waiting on reserved friend seat(s)
      if (openSeats.length === 0) {
        if (room.autoStartAt !== null) {
          room.autoStartAt = null;
          changed = true;
          notifiedRoomIds.add(room.roomId);
        }
        if (room.autoFillNextAt !== null) {
          room.autoFillNextAt = null;
          changed = true;
        }
        continue;
      }

      // Case C: At least one open (null) seat
      if (room.autoStartAt !== null) {
        room.autoStartAt = null;
        changed = true;
        notifiedRoomIds.add(room.roomId);
      }

      if (!this.config.simulationEnabled) {
        if (room.autoFillNextAt !== null) {
          room.autoFillNextAt = null;
          changed = true;
        }
        continue;
      }

      // While invitations for this room are still pending, defer random auto-fill so invited players can claim seats.
      if (this.hasPendingInvites?.(room.roomId)) {
        room.autoFillNextAt = now + this.config.autoFillStaggerSeconds * 1000;
        continue;
      }

      if (room.autoFillNextAt == null) {
        room.autoFillNextAt = now + this.config.autoFillGraceSeconds * 1000;
        room.updatedAt = now;
        changed = true;
      } else if (now >= room.autoFillNextAt) {
        const usedAvatars = new Set<string>();
        for (const s of SEATS) {
          const av = room.seats[s]?.avatarKey;
          if (av) usedAvatars.add(av);
        }
        const bot = this.playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
        if (!bot) {
          room.autoFillNextAt = now + this.config.autoFillStaggerSeconds * 1000;
          continue;
        }

        const claimed = this.roomManager.addBotToSeat(room.roomId, bot, { invited: false });
        if (claimed === null) {
          this.playerPool.release(bot.publicId);
          room.autoFillNextAt = null;
          continue;
        }

        changed = true;
        room.updatedAt = now;
        notifiedRoomIds.add(room.roomId);

        const remainingOpen = SEATS.filter((s) => room.seats[s] === null).length;
        if (remainingOpen > 0) {
          room.autoFillNextAt = now + this.config.autoFillStaggerSeconds * 1000;
        } else {
          room.autoFillNextAt = null;
          if (!hasReserved) {
            room.autoStartAt = now + AUTO_START_DELAY_MS;
          }
        }
      }
    }

    for (const roomId of notifiedRoomIds) {
      this.onRoomStateChanged?.(roomId);
    }

    return changed;
  }

  private reconcileAvailablePlayers(explicitTarget?: number): boolean {
    if (!this.config.simulationEnabled) {
      if (this.availablePlayers.length === 0) return false;
      for (const player of this.availablePlayers) {
        this.playerPool.release(player.publicId);
      }
      this.availablePlayers = [];
      return true;
    }

    const min = this.config.simulatedAvailablePlayersMin;
    const max = this.config.simulatedAvailablePlayersMax;
    if (
      this.targetAvailableCount === null ||
      this.targetAvailableCount < min ||
      this.targetAvailableCount > max
    ) {
      this.targetAvailableCount = this.randInt(min, max);
    }

    const desired =
      explicitTarget !== undefined
        ? Math.max(0, Math.floor(explicitTarget))
        : this.targetAvailableCount;

    let changed = false;
    while (this.availablePlayers.length > desired) {
      const removed = this.availablePlayers.pop()!;
      this.playerPool.release(removed.publicId);
      changed = true;
    }

    const usedAvatars = new Set<string>(this.availablePlayers.map((player) => player.avatarKey));
    while (this.availablePlayers.length < desired) {
      const acquired = this.playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
      if (!acquired) break;
      usedAvatars.add(acquired.avatarKey);
      this.availablePlayers.push(acquired);
      changed = true;
    }

    return changed;
  }

  private reconcileSimulatedRooms(now: number): boolean {
    let changed = false;

    const inGameMin = this.config.simulatedInGameRoomsMin;
    const inGameMax = this.config.simulatedInGameRoomsMax;
    if (
      this.targetInGameCount === null ||
      this.targetInGameCount < inGameMin ||
      this.targetInGameCount > inGameMax
    ) {
      this.targetInGameCount = this.randInt(inGameMin, inGameMax);
    }

    const openMin = this.config.simulatedOpenRoomsMin;
    const openMax = this.config.simulatedOpenRoomsMax;
    if (
      this.targetOpenCount === null ||
      this.targetOpenCount < openMin ||
      this.targetOpenCount > openMax
    ) {
      this.targetOpenCount = this.randInt(openMin, openMax);
    }

    const simInGame = Array.from(this.simulatedRooms.values()).filter((r) => r.status === "in_game");
    const simOpen = Array.from(this.simulatedRooms.values()).filter((r) => r.status === "open");
    const realOpenCount = this.roomManager
      .getLobbyRooms()
      .filter((r) => r.visibility === "public" && r.status === "waiting").length;

    // Trim excess simulated in_game rooms above max
    while (simInGame.length > inGameMax) {
      const victim = simInGame.pop()!;
      this.releaseRoomPlayers(victim);
      this.simulatedRooms.delete(victim.roomId);
      changed = true;
    }

    // Spawn missing simulated in_game rooms up to target
    let simInGameCount = simInGame.length;
    while (simInGameCount < this.targetInGameCount) {
      if (!this.spawnSimulatedInGameRoom(now)) break;
      simInGameCount += 1;
      changed = true;
    }

    // Trim excess simulated open rooms when (real + simulated) exceeds max
    while (simOpen.length > 0 && realOpenCount + simOpen.length > openMax) {
      const victim = simOpen.pop()!;
      this.releaseRoomPlayers(victim);
      this.simulatedRooms.delete(victim.roomId);
      changed = true;
    }

    // Spawn missing simulated open rooms up to target (including real public rooms)
    let simOpenCount = simOpen.length;
    while (realOpenCount + simOpenCount < this.targetOpenCount) {
      if (!this.spawnSimulatedOpenRoom(now)) break;
      simOpenCount += 1;
      changed = true;
    }

    if (this.reconcileAvailablePlayers()) {
      changed = true;
    }

    return changed;
  }

  start(): void {
    if (this.timer !== null) return;
    this.tick(Date.now());
    this.timer = setInterval(() => {
      this.tick(Date.now());
    }, this.tickIntervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  applyConfig(config: LobbySimulationConfig): void {
    this.config = cloneConfig(config);
    this.playerPool.setCustomNames(this.config.customBotNames);

    if (!this.config.simulationEnabled) {
      const cleared = this.clearAllSimulated();
      if (cleared) {
        this.notifyListeners();
      }
      return;
    }

    if (this.reconcileSimulatedRooms(Date.now())) {
      this.notifyListeners();
    }
  }

  tick(now: number = Date.now()): void {
    let changed = this.processRealPublicRooms(now);

    if (this.config.simulationEnabled) {
      const roomsSnapshot = Array.from(this.simulatedRooms.values());
      for (const room of roomsSnapshot) {
        if (!this.simulatedRooms.has(room.roomId)) continue;

        if (room.status === "in_game") {
          if (now >= room.nextProgressAt) {
            this.advanceInGameScore(room);
            room.lastActivityAt = now;
            room.nextProgressAt = now + this.nextProgressDelay();
            changed = true;

            if (Math.max(room.scores[0], room.scores[1]) >= room.targetScore) {
              this.releaseRoomPlayers(room);
              this.simulatedRooms.delete(room.roomId);
            }
          }
        } else if (room.status === "open") {
          if (room.nextFillAt !== null && now >= room.nextFillAt) {
            const openSeat = SEATS.find((s) => room.seats[s] === null);
            if (openSeat !== undefined) {
              const usedAvatars = new Set<string>();
              for (const s of SEATS) {
                const av = room.seats[s]?.avatarKey;
                if (av) usedAvatars.add(av);
              }
              const newcomer = this.playerPool.acquire({ excludeAvatarKeys: usedAvatars, avoidActiveAvatars: true });
              if (newcomer) {
                room.seats[openSeat] = newcomer;
                room.lastActivityAt = now;
                changed = true;

                if (countOccupiedSeats(room.seats) >= 4) {
                  room.status = "in_game";
                  room.round = 1;
                  room.scores = [0, 0];
                  room.nextFillAt = null;
                  room.nextProgressAt = now + this.nextProgressDelay();
                } else {
                  room.nextFillAt = now + this.nextOpenFillDelay();
                }
              } else {
                room.nextFillAt = now + this.nextOpenFillDelay();
              }
            }
          }
        }
      }

      if (this.reconcileSimulatedRooms(now)) {
        changed = true;
      }
    } else if (this.clearAllSimulated()) {
      changed = true;
    }

    if (changed) {
      this.notifyListeners();
    }
  }

  getAvailableSimulatedPlayers(targetCount?: number): SimulatedIdentity[] {
    if (!this.config.simulationEnabled) return [];
    this.reconcileAvailablePlayers(targetCount);
    return this.availablePlayers.map((player) => ({ ...player }));
  }

  /**
   * ينقل لاعبًا محاكى من قائمة المتاحين إلى غرفة حقيقية دون تحريره من المسبح،
   * ما يمنع دعوته إلى غرفتين متزامنتين.
   */
  consumeAvailableSimulatedPlayer(publicId: string): SimulatedIdentity | null {
    const idx = this.availablePlayers.findIndex((player) => player.publicId === publicId);
    if (idx === -1) return null;
    const [identity] = this.availablePlayers.splice(idx, 1);
    return { ...identity };
  }

  upgradeSimulatedRoomForHuman(
    roomId: string,
    human: {
      playerId: string;
      name: string;
      avatarKey?: string;
      gender?: "male" | "female";
      level?: number;
      title?: string;
    },
  ): { room: GameRoom; seat: Seat } | null {
    const sim = this.simulatedRooms.get(roomId);
    if (!sim || sim.status !== "open") {
      return null;
    }

    const prefillBots: SimulatedIdentity[] = [];
    for (const seat of SEATS) {
      const member = sim.seats[seat];
      if (member) prefillBots.push(member);
    }

    // Transfer ownership of prefillBots directly to the real GameRoom without releasing them
    this.simulatedRooms.delete(roomId);

    const room = this.roomManager.createLobbyRoom({
      roomId: sim.roomId,
      title: sim.title,
      visibility: "public",
      targetScore: sim.targetScore,
      hostPlayerId: human.playerId,
      hostName: human.name,
      hostProfile: {
        avatarKey: human.avatarKey,
        gender: human.gender,
        level: human.level,
        title: human.title,
      },
      prefillBots,
    });

    this.notifyListeners();
    return { room, seat: 0 };
  }

  getPublicRooms(): PublicLobbyRoomSummary[] {
    const summaries: PublicLobbyRoomSummary[] = [];

    // 1. Real public lobby rooms (zero bot-leak: strip isVirtual, personaId, presence, playerId)
    for (const room of this.roomManager.getLobbyRooms()) {
      if (room.visibility !== "public" || room.status === "finished") continue;

      let occupiedCount = 0;
      let hasOpenSeat = false;
      let hasDisplaceableBot = false;

      const seats: PublicLobbySeat[] = SEATS.map((seat) => {
        const member = room.seats[seat];
        if (!member) {
          hasOpenSeat = true;
          return { seat, seatState: "open", connected: false };
        }
        if (member.presence === "reserved") {
          return { seat, seatState: "reserved", connected: false };
        }
        occupiedCount += 1;
        if (member.presence === "bot" && !member.invitedBot) {
          hasDisplaceableBot = true;
        }
        return {
          seat,
          seatState: "occupied",
          connected: member.isConnected,
          name: member.name,
          ...(member.avatarKey ? { avatarKey: member.avatarKey } : {}),
          ...(member.gender ? { gender: member.gender } : {}),
          ...(typeof member.level === "number" ? { level: member.level } : {}),
          ...(member.title ? { title: member.title } : {}),
        };
      });

      const isWaiting = room.status === "waiting";
      const liveProgress = !isWaiting ? this.getLiveMatchProgress?.(room.roomId) ?? null : null;
      summaries.push({
        roomId: room.roomId,
        title: room.title ?? "مجلس طرنيب",
        targetScore: room.settings.targetScore,
        status: isWaiting ? "open" : "in_game",
        occupiedCount,
        round: isWaiting ? 0 : liveProgress?.round ?? 1,
        scores: isWaiting ? [0, 0] : liveProgress?.scores ?? [0, 0],
        seats,
        createdAt: room.createdAt,
        joinable: isWaiting && (hasOpenSeat || hasDisplaceableBot),
      });
    }

    // 2. Display-only simulated rooms (zero bot-leak)
    for (const sim of this.simulatedRooms.values()) {
      let occupiedCount = 0;
      const seats: PublicLobbySeat[] = SEATS.map((seat) => {
        const member = sim.seats[seat];
        if (!member) {
          return { seat, seatState: "open", connected: false };
        }
        occupiedCount += 1;
        return {
          seat,
          seatState: "occupied",
          connected: true,
          name: member.name,
          avatarKey: member.avatarKey,
          gender: member.gender,
          level: member.level,
          title: member.title,
        };
      });

      summaries.push({
        roomId: sim.roomId,
        title: sim.title,
        targetScore: sim.targetScore,
        status: sim.status,
        occupiedCount,
        round: sim.round,
        scores: [sim.scores[0], sim.scores[1]],
        seats,
        createdAt: sim.createdAt,
        joinable: sim.status === "open" && occupiedCount < 4,
      });
    }

    // Open rooms first, then newest first
    summaries.sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === "open" ? -1 : 1;
      }
      return b.createdAt - a.createdAt;
    });

    return summaries;
  }

  listAdminSimulatedRooms(): ActiveRoomSummary[] {
    return Array.from(this.simulatedRooms.values()).map((sim) => {
      const botCount = countOccupiedSeats(sim.seats);
      return {
        id: sim.roomId,
        kind: "ws" as const,
        playerCount: botCount,
        phase: sim.status === "in_game" ? "in_game" : "waiting",
        createdAt: sim.createdAt,
        lastActivityAt: sim.lastActivityAt,
        isSimulated: true,
        humanCount: 0,
        botCount,
        visibility: "public" as const,
        title: sim.title,
      };
    });
  }

  onUpdate(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
