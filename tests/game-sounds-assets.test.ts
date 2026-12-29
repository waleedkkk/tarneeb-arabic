import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const soundHook = readFileSync(join(root, "lib/tarneeb/use-game-sounds.ts"), "utf8");
const trickSound = join(root, "assets/sounds/trick-win.mp3");
const cardSound = join(root, "assets/sounds/card-place.mp3");
const contractSuccessSound = join(root, "assets/sounds/contract-success-glass.mp3");
const contractFailureSound = join(root, "assets/sounds/contract-failure-glass.mp3");

describe("مؤثرات صوت اللعبة", () => {
  it("يربط حسم اللمّة بملف مستقل وقابل للتشغيل عن صوت رمي البطاقة", () => {
    expect(soundHook).toContain('const trickSource = require("../../assets/sounds/trick-win.mp3")');
    expect(soundHook).toContain('const cardSource = require("../../assets/sounds/card-place.mp3")');
    expect(soundHook).toContain("const playTrick = useCallback(() => replay(trickPlayer, enabled, profile)");
    expect(existsSync(trickSound)).toBe(true);
    expect(statSync(trickSound).size).toBeGreaterThan(1024);
    expect(trickSound).not.toBe(cardSound);
  });

  it("يربط نجاح وكسر العقد بصوتي العقد المستقلين والمهيّأين للمجلس", () => {
    expect(soundHook).toContain('const contractSuccessSource = require("../../assets/sounds/contract-success-glass.mp3")');
    expect(soundHook).toContain('const contractFailureSource = require("../../assets/sounds/contract-failure-glass.mp3")');
    expect(soundHook).toContain("playContractSuccess");
    expect(soundHook).toContain("playContractFailure");
    expect(existsSync(contractSuccessSound)).toBe(true);
    expect(existsSync(contractFailureSound)).toBe(true);
    expect(statSync(contractSuccessSound).size).toBeGreaterThan(1024);
    expect(statSync(contractSuccessSound).size).toBeLessThanOrEqual(24 * 1024);
    expect(statSync(contractFailureSound).size).toBeGreaterThan(1024);
    expect(statSync(contractFailureSound).size).toBeLessThanOrEqual(22 * 1024);
    expect(hasValidMp3OrId3Header(contractSuccessSound)).toBe(true);
    expect(hasValidMp3OrId3Header(contractFailureSound)).toBe(true);
  });
});

const NEW_MAJLIS_SOUNDS = [
  { file: "card-slam.mp3", maxBytes: 20 * 1024 },
  { file: "trump-cut.mp3", maxBytes: 25 * 1024 },
  { file: "bid-raise.mp3", maxBytes: 15 * 1024 },
  { file: "bid-pass.mp3", maxBytes: 12 * 1024 },
  { file: "trump-reveal.mp3", maxBytes: 28 * 1024 },
  { file: "trick-loss.mp3", maxBytes: 18 * 1024 },
  { file: "match-victory.mp3", maxBytes: 45 * 1024 },
  { file: "match-defeat.mp3", maxBytes: 32 * 1024 },
  { file: "level-up.mp3", maxBytes: 25 * 1024 },
  { file: "majlis-ambience.mp3", maxBytes: 180 * 1024 },
] as const;

const MAX_TOTAL_NEW_BYTES = 380 * 1024;

function hasValidMp3OrId3Header(filePath: string): boolean {
  const bytes = readFileSync(filePath);
  if (bytes.length < 3) return false;
  const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegFrame = bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
  return isId3 || isMpegFrame;
}

describe("مكتبة أصوات المجلس التفاعلية", () => {
  it.each(NEW_MAJLIS_SOUNDS)(
    "يوفر $file صالحًا وبحجم مضغوط ضمن الميزانية ($maxBytes بايت)",
    ({ file, maxBytes }) => {
      const filePath = join(root, "assets/sounds", file);
      expect(existsSync(filePath)).toBe(true);
      const size = statSync(filePath).size;
      expect(size).toBeGreaterThan(1024);
      expect(size).toBeLessThanOrEqual(maxBytes);
      expect(hasValidMp3OrId3Header(filePath)).toBe(true);
    },
  );

  it("يبقي إجمالي الأصوات الجديدة ضمن 380 كيلوبايت", () => {
    const totalBytes = NEW_MAJLIS_SOUNDS.reduce((sum, { file }) => {
      const filePath = join(root, "assets/sounds", file);
      expect(existsSync(filePath)).toBe(true);
      return sum + statSync(filePath).size;
    }, 0);
    expect(totalBytes).toBeLessThanOrEqual(MAX_TOTAL_NEW_BYTES);
  });

  it("يربط use-game-sounds بجميع الملفات العشرة الجديدة وواجهات التشغيل", () => {
    for (const { file } of NEW_MAJLIS_SOUNDS) {
      expect(soundHook).toContain(`require("../../assets/sounds/${file}")`);
    }
    const returnMemoMatch = soundHook.match(/return useMemo\(\s*\(\) => \(\{([\s\S]*?)\}\),\s*\[([\s\S]*?)\],?\s*\);/);
    expect(returnMemoMatch).not.toBeNull();
    const returnedObjectBlock = returnMemoMatch![1];
    const returnedDepsBlock = returnMemoMatch![2];
    for (const callbackName of [
      "playShuffle",
      "playCard",
      "playCardSlam",
      "playTrumpCut",
      "playBidRaise",
      "playBidPass",
      "playTrumpReveal",
      "playTrick",
      "playTrickLoss",
      "playTimerAlert",
      "playContractSuccess",
      "playContractFailure",
      "playBubblePop",
      "playMatchVictory",
      "playMatchDefeat",
      "playLevelUp",
    ]) {
      expect(returnedObjectBlock).toMatch(new RegExp(`\\b${callbackName}\\b`));
      expect(returnedDepsBlock).toMatch(new RegExp(`\\b${callbackName}\\b`));
    }
    expect(soundHook).toContain("ambientEnabled = false");
  });

  it("يشمل جميع المشغلات التفاعلية في useWebAudioUnlock دون فهارس مصفوفة ثابتة", () => {
    const unlockCallMatch = soundHook.match(/\n\s*useWebAudioUnlock\(\s*\[([\s\S]*?)\],\s*enabled\b/);
    expect(unlockCallMatch).not.toBeNull();
    const unlockArrayBlock = unlockCallMatch![1];
    const interactivePlayers = [
      "shufflePlayer",
      "cardPlayer",
      "cardSlamPlayer",
      "trumpCutPlayer",
      "bidRaisePlayer",
      "bidPassPlayer",
      "trumpRevealPlayer",
      "trickPlayer",
      "trickLossPlayer",
      "timerAlertPlayer",
      "contractSuccessPlayer",
      "contractFailurePlayer",
      "bubblePopPlayer",
      "matchVictoryPlayer",
      "matchDefeatPlayer",
      "levelUpPlayer",
    ];
    for (const playerName of interactivePlayers) {
      expect(unlockArrayBlock).toMatch(new RegExp(`\\b${playerName}\\b`));
    }
    expect(unlockArrayBlock).toContain("...(ambientEnabled ? [ambientPlayer] : [])");
    expect(soundHook).not.toContain("players[0]");
    expect(soundHook).toContain("playersRef");
  });

  it("يحسب طبقة تصاعدية بين 0.94 و1.24 في playBidRaise(bid)", () => {
    expect(soundHook).toContain("const playBidRaise = useCallback(");
    expect(soundHook).toContain("Math.min(1.24, Math.max(0.94, 0.94 + (bid - 7) * 0.05))");
  });

  it("يوقف صوت المجلس عند الخلفية أو إخفاء التبويب أو التفكيك", () => {
    expect(soundHook).toContain("AppState");
    expect(soundHook).toContain("visibilitychange");
    expect(soundHook).toContain("document.hidden");
    expect(soundHook).toContain("SOUND_VOLUME[profile] * 0.28");
    expect(soundHook).toContain(
      "syncLoopingPlayer(ambientPlayer, enabled && ambientEnabled && isForeground, ambientVolume, ambientPlaybackRate)",
    );
    expect(soundHook).toContain("syncLoopingPlayer(ambientPlayer, false, 0, ambientPlaybackRate)");
  });
});

