import { useEffect, useRef } from "react";
import { useGame } from "@/lib/tarneeb/game-context";
import { useLocalRoom } from "@/lib/tarneeb/local-room-context";
import { useOnlineLobby } from "@/lib/tarneeb/online-lobby-context";
import { useRemoteGameConfig } from "@/lib/tarneeb/remote-config";
import {
  buildOnlineRoomAudioSnapshot,
  resolveLocalRoomSoundCues,
  resolveOnlineRoomSoundCues,
  shouldPlayRoomInviteSound,
  type LocalRoomAudioSnapshot,
  type OnlineRoomAudioSnapshot,
  type RoomSoundCue,
} from "@/lib/tarneeb/room-sound-events";
import { useRtcRoom } from "@/lib/tarneeb/rtc-room-context";
import { useRoomSounds } from "@/lib/tarneeb/use-room-sounds";

/**
 * جسر صوتي خفيف بلا واجهة يربط:
 * 1) حالة مباراة الغرفة المباشرة (onlineRoom) بنظام المؤثرات والموسيقى داخل GameProvider.
 * 2) مؤثرات التفاعل في الغرف (دخول غرفة، انضمام/مغادرة لاعب، وصول دعوة، بدء المباراة)
 *    لكل من الغرف المباشرة وغرف الشبكة المحلية وWebRTC، مع بقائها حية أثناء إغلاق نافذة الغرفة.
 */
export function OnlineRoomAudioBridge() {
  const { settings, state: gameState, setExternalAudioState } = useGame();
  const remoteConfig = useRemoteGameConfig();
  const onlineLobby = useOnlineLobby();
  const localRoom = useLocalRoom();
  const rtcRoom = useRtcRoom();

  const roomSounds = useRoomSounds(
    settings.soundEnabled,
    settings.soundProfile,
    remoteConfig.config.audio,
  );
  const roomSoundsRef = useRef(roomSounds);
  roomSoundsRef.current = roomSounds;

  const onlineMatchState =
    onlineLobby.matchState !== null && onlineLobby.matchState.matchMode === "onlineRoom"
      ? onlineLobby.matchState
      : null;

  // 1) مزامنة حالة المباراة المباشرة مع GameProvider لتفعيل مؤثرات اللعب والموسيقى بالكامل.
  useEffect(() => {
    setExternalAudioState(onlineMatchState);
  }, [onlineMatchState, setExternalAudioState]);

  useEffect(() => {
    return () => {
      setExternalAudioState(null);
    };
  }, [setExternalAudioState]);

  const dispatchCue = (cue: RoomSoundCue) => {
    const api = roomSoundsRef.current;
    switch (cue) {
      case "roomEnter":
        api.playRoomEnter();
        break;
      case "roomPlayerJoin":
        api.playRoomPlayerJoin();
        break;
      case "roomPlayerLeave":
        api.playRoomPlayerLeave();
        break;
      case "roomInvite":
        api.playRoomInvite();
        break;
      case "roomMatchStart":
        api.playRoomMatchStart();
        break;
    }
  };

  // 2) مؤثرات تفاعل الغرف المباشرة (دخول/إنشاء، انضمام لاعب، مغادرة لاعب، بدء المباراة).
  const prevOnlineRoomRef = useRef<OnlineRoomAudioSnapshot | null>(null);
  useEffect(() => {
    const nextSnapshot = buildOnlineRoomAudioSnapshot({
      roomId: onlineLobby.activeRoom?.roomId ?? null,
      status: onlineLobby.activeRoom?.status ?? null,
      mySeat: onlineLobby.mySeat,
      members: onlineLobby.activeRoom?.members,
    });
    const cues = resolveOnlineRoomSoundCues(prevOnlineRoomRef.current, nextSnapshot);
    prevOnlineRoomRef.current = nextSnapshot;
    for (const cue of cues) {
      dispatchCue(cue);
    }
  }, [
    onlineLobby.activeRoom?.members,
    onlineLobby.activeRoom?.roomId,
    onlineLobby.activeRoom?.status,
    onlineLobby.mySeat,
  ]);

  // 3) مؤثر وصول دعوة غرفة مباشرة (خارج أطوار اللعب النشط).
  const prevInviteIdRef = useRef<string | null>(null);
  const currentPhase = onlineMatchState?.phase ?? gameState.phase;
  const incomingInviteId = onlineLobby.incomingInvite?.inviteId ?? null;
  useEffect(() => {
    if (shouldPlayRoomInviteSound(prevInviteIdRef.current, incomingInviteId, currentPhase)) {
      dispatchCue("roomInvite");
    }
    prevInviteIdRef.current = incomingInviteId;
  }, [currentPhase, incomingInviteId]);

  // 4) مؤثرات تفاعل غرف الشبكة المحلية (LAN / WSS).
  const prevLocalRoomRef = useRef<LocalRoomAudioSnapshot | null>(null);
  useEffect(() => {
    const active = localRoom.role !== null && localRoom.status !== "idle" && localRoom.status !== "error";
    const peerCount = localRoom.members.filter((m) => m.connected && !m.isVirtual).length;
    const nextSnapshot: LocalRoomAudioSnapshot = {
      active,
      status: localRoom.status,
      peerCount,
    };
    const cues = resolveLocalRoomSoundCues(prevLocalRoomRef.current, nextSnapshot);
    prevLocalRoomRef.current = nextSnapshot;
    for (const cue of cues) {
      dispatchCue(cue);
    }
  }, [localRoom.members, localRoom.role, localRoom.status]);

  // 5) مؤثرات تفاعل غرف WebRTC.
  const prevRtcRoomRef = useRef<LocalRoomAudioSnapshot | null>(null);
  useEffect(() => {
    const active = rtcRoom.role !== null && rtcRoom.status !== "idle" && rtcRoom.status !== "error";
    const peerCount = rtcRoom.members.filter((m) => m.connected && !m.isVirtual).length;
    const nextSnapshot: LocalRoomAudioSnapshot = {
      active,
      status: rtcRoom.status,
      peerCount,
    };
    const cues = resolveLocalRoomSoundCues(prevRtcRoomRef.current, nextSnapshot);
    prevRtcRoomRef.current = nextSnapshot;
    for (const cue of cues) {
      dispatchCue(cue);
    }
  }, [rtcRoom.members, rtcRoom.role, rtcRoom.status]);

  return null;
}
