import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildOnlineRoomAudioSnapshot,
  resolveLocalRoomSoundCues,
  resolveOnlineRoomSoundCues,
  shouldPlayRoomInviteSound,
} from "../lib/tarneeb/room-sound-events";
import type { OnlineRoomMember } from "../lib/tarneeb/network-protocol";
import { SFX_CUE_IDS, SFX_CUE_LABELS } from "../shared/game-admin-config";

const root = process.cwd();

const ROOM_SOUND_FILES = [
  { cue: "roomEnter", file: "room-enter.mp3", maxBytes: 16 * 1024 },
  { cue: "roomPlayerJoin", file: "room-player-join.mp3", maxBytes: 12 * 1024 },
  { cue: "roomPlayerLeave", file: "room-player-leave.mp3", maxBytes: 12 * 1024 },
  { cue: "roomInvite", file: "room-invite.mp3", maxBytes: 18 * 1024 },
  { cue: "roomMatchStart", file: "room-match-start.mp3", maxBytes: 22 * 1024 },
] as const;

function hasValidMp3OrId3Header(filePath: string): boolean {
  const bytes = readFileSync(filePath);
  if (bytes.length < 3) return false;
  const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  return isId3 || isMpegFrame;
}

function makeMembers(entries: Partial<Record<0 | 1 | 2 | 3, { name: string; avatarKey?: string; seatState?: "occupied" | "open" | "reserved" }>>): OnlineRoomMember[] {
  return ([0, 1, 2, 3] as const).map((seat) => {
    const item = entries[seat];
    if (!item) {
      return { seat, seatState: "open", name: "", connected: false };
    }
    return {
      seat,
      seatState: item.seatState ?? "occupied",
      name: item.name,
      connected: true,
      ...(item.avatarKey ? { avatarKey: item.avatarKey } : {}),
    };
  });
}

describe("Room interaction SFX assets and wiring", () => {
  it.each(ROOM_SOUND_FILES)(
    "bundles $file as a valid compact MP3 under $maxBytes bytes and registers $cue",
    ({ cue, file, maxBytes }) => {
      expect(SFX_CUE_IDS).toContain(cue);
      expect(SFX_CUE_LABELS[cue].trim().length).toBeGreaterThan(0);

      const fullPath = join(root, "assets/sounds", file);
      expect(existsSync(fullPath)).toBe(true);
      const size = statSync(fullPath).size;
      expect(size).toBeGreaterThan(1024);
      expect(size).toBeLessThanOrEqual(maxBytes);
      expect(hasValidMp3OrId3Header(fullPath)).toBe(true);
    },
  );

  it("keeps combined room interaction SFX assets lightweight (< 40 KB)", () => {
    const total = ROOM_SOUND_FILES.reduce((sum, { file }) => sum + statSync(join(root, "assets/sounds", file)).size, 0);
    expect(total).toBeLessThan(40 * 1024);
  });

  it("binds all 5 cues in use-room-sounds.ts with deferred web preload and web audio unlock", () => {
    const hookSrc = readFileSync(join(root, "lib/tarneeb/use-room-sounds.ts"), "utf8");
    for (const { file } of ROOM_SOUND_FILES) {
      expect(hookSrc).toContain(`require("../../assets/sounds/${file}")`);
    }
    expect(hookSrc).toContain("deferWebAudioPreload");
    expect(hookSrc).toContain("useWebAudioUnlock");
    expect(hookSrc).toContain("resolveCueSource");
    expect(hookSrc).toContain("resolveCueVolumeScale");
    expect(hookSrc).toContain("resolveCuePlaybackRate");
    expect(hookSrc).toContain("isCueEnabled");
  });

  it("mounts OnlineRoomAudioBridge persistently in app/_layout.tsx and routes onlineRoom state into GameProvider", () => {
    const layoutSrc = readFileSync(join(root, "app/_layout.tsx"), "utf8");
    const bridgeSrc = readFileSync(join(root, "components/tarneeb/online-room-audio-bridge.tsx"), "utf8");
    const gameCtxSrc = readFileSync(join(root, "lib/tarneeb/game-context.tsx"), "utf8");

    expect(layoutSrc).toContain("<OnlineRoomAudioBridge />");
    expect(bridgeSrc).toContain("setExternalAudioState(onlineMatchState)");
    expect(gameCtxSrc).toContain("effectiveAudioState");
    expect(gameCtxSrc).toContain("sounds.playShuffle()");
  });
});

describe("resolveOnlineRoomSoundCues", () => {
  it("plays roomEnter on room entry and stays silent during initial member hydration", () => {
    const empty = buildOnlineRoomAudioSnapshot({ roomId: null, mySeat: null });
    const entered = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: null,
      members: [],
    });
    expect(resolveOnlineRoomSoundCues(empty, entered)).toEqual(["roomEnter"]);

    // First populated online_room_state arrives with 3 existing members -> hydration only, no join burst
    const hydrated = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
        1: { name: "كريم", avatarKey: "avatar-majlis-male-courtyard" },
        2: { name: "سارة", avatarKey: "avatar-majlis-female-coral" },
      }),
    });
    expect(resolveOnlineRoomSoundCues(entered, hydrated)).toEqual([]);
  });

  it("plays roomPlayerJoin when another player takes a seat or replaces an auto-fill bot", () => {
    const prev = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
        1: { name: "كريم", avatarKey: "avatar-majlis-male-courtyard" },
      }),
    });

    const joined = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
        1: { name: "كريم", avatarKey: "avatar-majlis-male-courtyard" },
        2: { name: "سارة", avatarKey: "avatar-majlis-female-coral" },
      }),
    });
    expect(resolveOnlineRoomSoundCues(prev, joined)).toEqual(["roomPlayerJoin"]);

    const displaced = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
        1: { name: "كريم", avatarKey: "avatar-majlis-male-courtyard" },
        2: { name: "أحمد", avatarKey: "avatar-majlis-male-ghutra" },
      }),
    });
    expect(resolveOnlineRoomSoundCues(joined, displaced)).toEqual(["roomPlayerJoin"]);
  });

  it("plays roomPlayerLeave when another seated player vacates a seat, and stays silent when leaving self", () => {
    const full = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
        1: { name: "كريم", avatarKey: "avatar-majlis-male-courtyard" },
      }),
    });

    const afterOtherLeft = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت", avatarKey: "male" },
      }),
    });
    expect(resolveOnlineRoomSoundCues(full, afterOtherLeft)).toEqual(["roomPlayerLeave"]);

    const afterSelfLeft = buildOnlineRoomAudioSnapshot({ roomId: null, mySeat: null });
    expect(resolveOnlineRoomSoundCues(afterOtherLeft, afterSelfLeft)).toEqual([]);
  });

  it("plays roomMatchStart when room transitions from waiting to in_game", () => {
    const waiting = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "waiting",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت" },
        1: { name: "كريم" },
        2: { name: "سارة" },
        3: { name: "رامي" },
      }),
    });
    const started = buildOnlineRoomAudioSnapshot({
      roomId: "room-1",
      status: "in_game",
      mySeat: 0,
      members: makeMembers({
        0: { name: "أنت" },
        1: { name: "كريم" },
        2: { name: "سارة" },
        3: { name: "رامي" },
      }),
    });
    expect(resolveOnlineRoomSoundCues(waiting, started)).toEqual(["roomMatchStart"]);
  });
});

describe("resolveLocalRoomSoundCues and shouldPlayRoomInviteSound", () => {
  it("resolves enter, join, leave, and match-start transitions for LAN/RTC rooms", () => {
    const idle = { active: false, status: "idle", peerCount: 0 };
    const hosting = { active: true, status: "hosting", peerCount: 1 };
    const joined = { active: true, status: "hosting", peerCount: 2 };
    const left = { active: true, status: "hosting", peerCount: 1 };
    const playing = { active: true, status: "playing", peerCount: 1 };

    expect(resolveLocalRoomSoundCues(idle, hosting)).toEqual(["roomEnter"]);
    expect(resolveLocalRoomSoundCues(hosting, joined)).toEqual(["roomPlayerJoin"]);
    expect(resolveLocalRoomSoundCues(joined, left)).toEqual(["roomPlayerLeave"]);
    expect(resolveLocalRoomSoundCues(left, playing)).toEqual(["roomMatchStart"]);
    expect(resolveLocalRoomSoundCues(playing, idle)).toEqual([]);
  });

  it("plays roomInvite only for brand-new invite IDs outside active match phases", () => {
    expect(shouldPlayRoomInviteSound(null, "inv_1", "home")).toBe(true);
    expect(shouldPlayRoomInviteSound("inv_1", "inv_1", "home")).toBe(false);
    expect(shouldPlayRoomInviteSound("inv_1", "inv_2", "playing")).toBe(false);
    expect(shouldPlayRoomInviteSound("inv_1", "inv_2", "bidding")).toBe(false);
    expect(shouldPlayRoomInviteSound("inv_1", null, "home")).toBe(false);
  });
});
