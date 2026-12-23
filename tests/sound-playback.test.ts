import { describe, expect, it, vi } from "vitest";

import { deferWebAudioPreload, replayPlayerSound, syncLoopingPlayer } from "../lib/tarneeb/sound-playback";

interface FakePlayer {
  volume: number;
  loop: boolean;
  playbackRate?: number;
  playbackRateCalls: number[];
  seekCalls: number[];
  playCalls: number;
  pauseCalls: number;
  seekThrows: boolean;
  pauseThrows: boolean;
  playbackRateThrows: boolean;
  playRejection: Error | null;
  setPlaybackRate?: (rate: number) => void;
  seekTo(seconds: number): void;
  play(): unknown;
  pause(): void;
}

function fakePlayer(options: { withSetPlaybackRate?: boolean } = {}): FakePlayer {
  const player: FakePlayer = {
    volume: 1,
    loop: false,
    playbackRate: undefined,
    playbackRateCalls: [],
    seekCalls: [],
    playCalls: 0,
    pauseCalls: 0,
    seekThrows: false,
    pauseThrows: false,
    playbackRateThrows: false,
    playRejection: null,
    seekTo(seconds: number): void {
      if (this.seekThrows) throw new Error("not loaded yet");
      this.seekCalls.push(seconds);
    },
    play(): unknown {
      this.playCalls += 1;
      return this.playRejection ? Promise.reject(this.playRejection) : undefined;
    },
    pause(): void {
      this.pauseCalls += 1;
      if (this.pauseThrows) throw new Error("pause failed");
    },
  };
  if (options.withSetPlaybackRate) {
    player.setPlaybackRate = (rate: number) => {
      if (player.playbackRateThrows) throw new Error("rate unsupported");
      player.playbackRateCalls.push(rate);
    };
  }
  return player;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("إعادة تشغيل الصوت لا تصمت أبدًا", () => {
  it("المسار الطبيعي: مستوى + رجوع للبداية + تشغيل", () => {
    const player = fakePlayer();
    replayPlayerSound(player, 0.7);
    expect(player.volume).toBe(0.7);
    expect(player.seekCalls).toEqual([0]);
    expect(player.playCalls).toBe(1);
  });

  it("فشل seekTo (غير محمل بعد) لا يمنع play", () => {
    const player = fakePlayer();
    player.seekThrows = true;
    replayPlayerSound(player, 0.7);
    expect(player.playCalls).toBe(1);
  });

  it("رفض play (مقاطعة بضربة أحدث) ممسوك لا unhandled", async () => {
    const player = fakePlayer();
    player.playRejection = new Error("interrupted");
    const onUnhandled = vi.fn();
    process.on("unhandledRejection", onUnhandled);
    try {
      replayPlayerSound(player, 0.7);
      await flush();
      await flush();
      expect(player.playCalls).toBe(1);
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });

  it("فشل ضبط المستوى لا يمنع التشغيل", () => {
    const player = fakePlayer();
    Object.defineProperty(player, "volume", { set: () => { throw new Error("locked"); } });
    replayPlayerSound(player, 0.7);
    expect(player.seekCalls).toEqual([0]);
    expect(player.playCalls).toBe(1);
  });

  it("يطبق playbackRate عبر setPlaybackRate عند تمريره وتوفّره", () => {
    const player = fakePlayer({ withSetPlaybackRate: true });
    replayPlayerSound(player, 0.7, 1.15);
    expect(player.playbackRateCalls).toEqual([1.15]);
    expect(player.volume).toBe(0.7);
    expect(player.seekCalls).toEqual([0]);
    expect(player.playCalls).toBe(1);
  });

  it("يكمل التشغيل دون رمي خطأ عندما يرمي setPlaybackRate أو يكون غير معرّف", () => {
    const throwingPlayer = fakePlayer({ withSetPlaybackRate: true });
    throwingPlayer.playbackRateThrows = true;
    expect(() => replayPlayerSound(throwingPlayer, 0.7, 1.15)).not.toThrow();
    expect(throwingPlayer.volume).toBe(0.7);
    expect(throwingPlayer.seekCalls).toEqual([0]);
    expect(throwingPlayer.playCalls).toBe(1);

    const noMethodPlayer = fakePlayer({ withSetPlaybackRate: false });
    expect(() => replayPlayerSound(noMethodPlayer, 0.7, 1.15)).not.toThrow();
    expect(noMethodPlayer.playbackRate).toBe(1.15);
    expect(noMethodPlayer.volume).toBe(0.7);
    expect(noMethodPlayer.seekCalls).toEqual([0]);
    expect(noMethodPlayer.playCalls).toBe(1);
  });
});

describe("مزامنة صوت الخلفية المتكرر", () => {
  it("يضبط loop والمستوى ويشغّل عند shouldPlay = true ثم يوقف عند false", () => {
    const player = fakePlayer();
    syncLoopingPlayer(player, true, 0.2);
    expect(player.loop).toBe(true);
    expect(player.volume).toBe(0.2);
    expect(player.playCalls).toBe(1);
    expect(player.pauseCalls).toBe(0);

    syncLoopingPlayer(player, false, 0.2);
    expect(player.pauseCalls).toBe(1);
    expect(player.playCalls).toBe(1);
  });

  it("يمسك أخطاء التشغيل والإيقاف والرفض غير المتزامن دون رمي أو unhandled", async () => {
    const player = fakePlayer();
    player.playRejection = new Error("autoplay blocked");
    player.pauseThrows = true;
    const onUnhandled = vi.fn();
    process.on("unhandledRejection", onUnhandled);
    try {
      expect(() => syncLoopingPlayer(player, true, 0.2)).not.toThrow();
      await flush();
      await flush();
      expect(() => syncLoopingPlayer(player, false, 0.2)).not.toThrow();
      expect(player.playCalls).toBe(1);
      expect(player.pauseCalls).toBe(1);
      expect(onUnhandled).not.toHaveBeenCalled();
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });
});

describe("تأجيل تحميل عناصر الصوت المسبق على الويب", () => {
  it("يضبط media.preload على none ويتجاهل المشغلات الأصلية أو الفارغة أو التي ترمي خطأ", () => {
    const webPlayer = { media: { preload: "auto" } };
    const throwingMedia = {};
    Object.defineProperty(throwingMedia, "preload", {
      get: () => "auto",
      set: () => {
        throw new Error("readonly");
      },
    });
    const nativePlayer = { play: () => undefined };
    expect(() =>
      deferWebAudioPreload([webPlayer, { media: throwingMedia }, nativePlayer, null, undefined]),
    ).not.toThrow();
    expect(webPlayer.media.preload).toBe("none");
  });
});
