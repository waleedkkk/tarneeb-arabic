import { describe, expect, it, vi } from "vitest";

import { replayPlayerSound } from "../lib/tarneeb/sound-playback";

interface FakePlayer {
  volume: number;
  seekCalls: number[];
  playCalls: number;
  seekThrows: boolean;
  playRejection: Error | null;
  seekTo(seconds: number): void;
  play(): unknown;
}

function fakePlayer(): FakePlayer {
  return {
    volume: 1,
    seekCalls: [],
    playCalls: 0,
    seekThrows: false,
    playRejection: null,
    seekTo(seconds: number): void {
      if (this.seekThrows) throw new Error("not loaded yet");
      this.seekCalls.push(seconds);
    },
    play(): unknown {
      this.playCalls += 1;
      return this.playRejection ? Promise.reject(this.playRejection) : undefined;
    },
  };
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
});
