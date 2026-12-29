import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useMemo } from "react";
import type { GameAdminConfig, SfxCueId } from "@/shared/game-admin-config";
import {
  SOUND_VOLUME,
  isCueEnabled,
  resolveCuePlaybackRate,
  resolveCueSource,
  resolveCueVolumeScale,
  useWebAudioUnlock,
} from "./sfx-utils";
import { deferWebAudioPreload, replayPlayerSound } from "./sound-playback";
import type { SoundProfile } from "./types";

const roomEnterSource = require("../../assets/sounds/room-enter.mp3");
const roomPlayerJoinSource = require("../../assets/sounds/room-player-join.mp3");
const roomPlayerLeaveSource = require("../../assets/sounds/room-player-leave.mp3");
const roomInviteSource = require("../../assets/sounds/room-invite.mp3");
const roomMatchStartSource = require("../../assets/sounds/room-match-start.mp3");

const ROOM_LEAVE_VOLUME_SCALE = 0.85;

export function useRoomSounds(
  enabled: boolean,
  profile: SoundProfile,
  audioConfig?: GameAdminConfig["audio"],
) {
  const roomEnterPlayer = useAudioPlayer(resolveCueSource("roomEnter", roomEnterSource, audioConfig));
  const roomPlayerJoinPlayer = useAudioPlayer(resolveCueSource("roomPlayerJoin", roomPlayerJoinSource, audioConfig));
  const roomPlayerLeavePlayer = useAudioPlayer(resolveCueSource("roomPlayerLeave", roomPlayerLeaveSource, audioConfig));
  const roomInvitePlayer = useAudioPlayer(resolveCueSource("roomInvite", roomInviteSource, audioConfig));
  const roomMatchStartPlayer = useAudioPlayer(resolveCueSource("roomMatchStart", roomMatchStartSource, audioConfig));

  const playerCueMap = useMemo(
    () =>
      new Map<unknown, SfxCueId>([
        [roomEnterPlayer, "roomEnter"],
        [roomPlayerJoinPlayer, "roomPlayerJoin"],
        [roomPlayerLeavePlayer, "roomPlayerLeave"],
        [roomInvitePlayer, "roomInvite"],
        [roomMatchStartPlayer, "roomMatchStart"],
      ]),
    [
      roomEnterPlayer,
      roomInvitePlayer,
      roomMatchStartPlayer,
      roomPlayerJoinPlayer,
      roomPlayerLeavePlayer,
    ],
  );

  if (typeof window !== "undefined") {
    deferWebAudioPreload([
      roomEnterPlayer,
      roomPlayerJoinPlayer,
      roomPlayerLeavePlayer,
      roomInvitePlayer,
      roomMatchStartPlayer,
    ]);
  }

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);

  useWebAudioUnlock(
    [
      roomEnterPlayer,
      roomPlayerJoinPlayer,
      roomPlayerLeavePlayer,
      roomInvitePlayer,
      roomMatchStartPlayer,
    ],
    enabled && (audioConfig?.sfxGlobalEnabled ?? true),
  );

  const replay = useCallback(
    (
      player: ReturnType<typeof useAudioPlayer>,
      scale = 1,
    ) => {
      const cueId = playerCueMap.get(player);
      if (cueId) {
        if (!isCueEnabled(cueId, enabled, audioConfig)) return;
        const effectiveScale = resolveCueVolumeScale(cueId, scale, audioConfig);
        const effectiveRate = resolveCuePlaybackRate(cueId, undefined, audioConfig);
        replayPlayerSound(player, Math.min(1, SOUND_VOLUME[profile] * effectiveScale), effectiveRate);
        return;
      }
      if (!enabled) return;
      replayPlayerSound(player, Math.min(1, SOUND_VOLUME[profile] * scale));
    },
    [audioConfig, enabled, playerCueMap, profile],
  );

  const playRoomEnter = useCallback(() => replay(roomEnterPlayer), [replay, roomEnterPlayer]);
  const playRoomPlayerJoin = useCallback(() => replay(roomPlayerJoinPlayer), [replay, roomPlayerJoinPlayer]);
  const playRoomPlayerLeave = useCallback(
    () => replay(roomPlayerLeavePlayer, ROOM_LEAVE_VOLUME_SCALE),
    [replay, roomPlayerLeavePlayer],
  );
  const playRoomInvite = useCallback(() => replay(roomInvitePlayer), [replay, roomInvitePlayer]);
  const playRoomMatchStart = useCallback(() => replay(roomMatchStartPlayer), [replay, roomMatchStartPlayer]);

  return useMemo(
    () => ({
      playRoomEnter,
      playRoomPlayerJoin,
      playRoomPlayerLeave,
      playRoomInvite,
      playRoomMatchStart,
    }),
    [
      playRoomEnter,
      playRoomInvite,
      playRoomMatchStart,
      playRoomPlayerJoin,
      playRoomPlayerLeave,
    ],
  );
}
