import { existsSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAT_DENSITY_PRESETS,
  CHAT_TUNING,
  commitSpokenLine,
  effectiveChatTuning,
  evaluateTrickMoment,
  getChatDensity,
  resetChatDirector,
  setChatDensity,
} from "../lib/tarneeb/chat";
import { DEFAULT_SETTINGS, createHomeState, createRound } from "../lib/tarneeb/engine";
import { loadStoredSettings } from "../lib/tarneeb/storage";
import type { MatchState, ResolvedTrick } from "../lib/tarneeb/types";

const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
  },
}));

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

function makeMidRoundState(matchId = "density-match"): MatchState {
  const base = createRound(createHomeState({ matchId }), true, {
    1: "humam",
    2: "walid",
    3: "layaan",
  });
  return {
    ...base,
    phase: "trickResult",
    bidding: {
      ...base.bidding,
      highestBid: 8,
      highestBidder: 0,
      trumpSuit: "spades",
    },
    tricksWon: { 0: 3, 1: 3 },
  };
}

function makeTrumpCutTrick(): ResolvedTrick {
  return {
    leaderId: 1,
    leadSuit: "hearts",
    winnerId: 2,
    plays: [
      { playerId: 1, card: { id: "hearts-14", suit: "hearts", rank: 14 } },
      { playerId: 2, card: { id: "spades-9", suit: "spades", rank: 9 } },
      { playerId: 3, card: { id: "hearts-7", suit: "hearts", rank: 7 } },
      { playerId: 0, card: { id: "hearts-5", suit: "hearts", rank: 5 } },
    ],
  };
}

describe("الدفعة 1 — كثافة الحوار وصوت الفقاعة ودرج حوار المجلس", () => {
  beforeEach(() => {
    resetChatDirector();
    store.clear();
  });

  it("تحافظ كثافة «متوازن» الافتراضية على ثوابت CHAT_TUNING حرفيًا، مع تفاوت واضح بين «هادئ» و«حيوي»", () => {
    expect(DEFAULT_SETTINGS.chatDensity).toBe("متوازن");
    expect(getChatDensity()).toBe("متوازن");
    expect(effectiveChatTuning()).toEqual(CHAT_DENSITY_PRESETS["متوازن"]);
    expect(CHAT_DENSITY_PRESETS["متوازن"]).toEqual({
      globalCooldownEvents: CHAT_TUNING.globalCooldownEvents,
      speakerCooldownEvents: CHAT_TUNING.speakerCooldownEvents,
      categoryCooldownEvents: CHAT_TUNING.categoryCooldownEvents,
      thresholdDelta: 0,
      banterChanceScale: 1,
    });

    expect(CHAT_DENSITY_PRESETS["هادئ"].globalCooldownEvents).toBeGreaterThan(
      CHAT_DENSITY_PRESETS["متوازن"].globalCooldownEvents,
    );
    expect(CHAT_DENSITY_PRESETS["حيوي"].globalCooldownEvents).toBeLessThan(
      CHAT_DENSITY_PRESETS["متوازن"].globalCooldownEvents,
    );
    expect(CHAT_DENSITY_PRESETS["هادئ"].thresholdDelta).toBeGreaterThan(0);
    expect(CHAT_DENSITY_PRESETS["حيوي"].thresholdDelta).toBeLessThan(0);
    expect(CHAT_DENSITY_PRESETS["هادئ"].banterChanceScale).toBeLessThan(1);
    expect(CHAT_DENSITY_PRESETS["حيوي"].banterChanceScale).toBeGreaterThan(1);
  });

  it("كثافة «حيوي» تسمح بفقاعات أسرع من «هادئ» بعد تبريد قصير", () => {
    const state = makeMidRoundState("density-live-test");
    const trick = makeTrumpCutTrick();

    // في «هادئ» بعد فقاعة حديثة (تبريد عالمي = 4 أحداث): الحدث التالي يُكتم
    setChatDensity("هادئ");
    const firstQuiet = evaluateTrickMoment({ state, lastTrick: trick }, () => 0.1);
    expect(firstQuiet.shouldSpeak).toBe(true);
    commitSpokenLine(firstQuiet.speaker!, firstQuiet.category!, firstQuiet.text!, state.round);
    const secondQuiet = evaluateTrickMoment({ state, lastTrick: trick }, () => 0.1);
    expect(secondQuiet.shouldSpeak).toBe(false);

    // في «حيوي» (تبريد عالمي = 1 حدث): الحدث التالي يمكن أن ينطق من متحدث آخر
    resetChatDirector();
    setChatDensity("حيوي");
    const firstLively = evaluateTrickMoment({ state, lastTrick: trick }, () => 0.1);
    expect(firstLively.shouldSpeak).toBe(true);
    commitSpokenLine(firstLively.speaker!, firstLively.category!, firstLively.text!, state.round);
    const secondLively = evaluateTrickMoment({ state, lastTrick: trick }, () => 0.1);
    expect(secondLively.shouldSpeak).toBe(true);
    expect(secondLively.speaker).not.toBe(firstLively.speaker);

    // resetChatDirector يعيد الكثافة إلى «متوازن»
    resetChatDirector();
    expect(getChatDensity()).toBe("متوازن");
  });

  it("تحفظ loadStoredSettings وتُصحح chatDensity عند القيم الصالحة وغير الصالحة", async () => {
    store.set("tarneeb.settings.v1", JSON.stringify({ chatDensity: "حيوي", chatMuted: true }));
    const loadedLively = await loadStoredSettings();
    expect(loadedLively?.chatDensity).toBe("حيوي");
    expect(loadedLively?.chatMuted).toBe(true);

    store.set("tarneeb.settings.v1", JSON.stringify({ chatDensity: "هادئ" }));
    const loadedQuiet = await loadStoredSettings();
    expect(loadedQuiet?.chatDensity).toBe("هادئ");

    store.set("tarneeb.settings.v1", JSON.stringify({ chatDensity: "غير-معروف", dynamicBubblePlacement: "yes" }));
    const loadedFallback = await loadStoredSettings();
    expect(loadedFallback?.chatDensity).toBe("متوازن");
    expect(loadedFallback?.dynamicBubblePlacement).toBe(false);

    store.set("tarneeb.settings.v1", JSON.stringify({ dynamicBubblePlacement: true }));
    const loadedDynamic = await loadStoredSettings();
    expect(loadedDynamic?.dynamicBubblePlacement).toBe(true);
  });

  it("يربط صوت الفقاعة الخفيف بملف bubble-pop.wav ويعطّله عند كتم المحادثات", () => {
    const popFile = join(root, "assets/sounds/bubble-pop.wav");
    expect(existsSync(popFile)).toBe(true);
    expect(statSync(popFile).size).toBeGreaterThan(1024);

    const soundsSource = read("lib/tarneeb/use-game-sounds.ts");
    expect(soundsSource).toContain('require("../../assets/sounds/bubble-pop.wav")');
    expect(soundsSource).toContain("BUBBLE_POP_VOLUME_SCALE");
    expect(soundsSource).toContain("playBubblePop");
    const unlockCallMatch = soundsSource.match(/\n\s*useWebAudioUnlock\(\s*\[([\s\S]*?)\],\s*enabled\b/);
    expect(unlockCallMatch).not.toBeNull();
    expect(unlockCallMatch![1]).toMatch(/\bbubblePopPlayer\b/);

    const tableSource = read("components/tarneeb/table.tsx");
    expect(tableSource).toContain("if (!isChatMutedRef.current)");
    expect(tableSource).toContain("onBubblePopRef.current?.()");
  });

  it("يحترم درج حوار المجلس عقد RTL ويربطه بالطاولة وبإعدادات الصوت والحركة", () => {
    const drawerSource = read("components/tarneeb/chat-drawer.tsx");
    expect(drawerSource).toContain('direction: "ltr"');
    expect(drawerSource).toContain("arabicRow()");
    expect(drawerSource).toContain("rtlTextAlign()");
    expect(drawerSource).toContain("حوار المجلس");

    const tableSource = read("components/tarneeb/table.tsx");
    expect(tableSource).toContain("<ChatDrawer");
    expect(tableSource).toContain("unreadChatCount");
    expect(tableSource).toContain('accessibilityRole="button"');

    const settingsSource = read("app/(tabs)/settings.tsx");
    expect(settingsSource).toContain("الدردشة والحوار");
    expect(settingsSource).toContain("كثافة حوار الشخصيات");
    expect(settingsSource).toContain("settings.chatDensity");
    expect(settingsSource).toContain("settings.chatMuted");
    expect(settingsSource).toContain("تموضع عشوائي لفقاعات الدردشة");
    expect(settingsSource).toContain("settings.dynamicBubblePlacement");
    expect(DEFAULT_SETTINGS.dynamicBubblePlacement).toBe(false);
  });
});
