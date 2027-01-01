import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(join(ROOT, rel), "utf8");

describe("Task 7: ربط الردهة الحية، رابط الانضمام المباشر، وتسليم طاولة الأونلاين", () => {
  it("app/(tabs)/index.tsx يحمّل OnlineLobbySheet كسولًا ويفعّل رابط /?join= ويبقي احتياطي LocalRoomSheet", () => {
    const home = read("app/(tabs)/index.tsx");

    // Lazy import only (never static import into __common)
    expect(home).toMatch(/const\s+OnlineLobbySheet\s*=\s*lazy\(/);
    expect(home).toContain('@/components/tarneeb/online-lobby-sheet');
    expect(home).not.toMatch(/import\s+\{[^}]*OnlineLobbySheet[^}]*\}\s+from/);
    expect(home).toMatch(/const\s+LocalRoomSheet\s*=\s*lazy\(/);

    // Feature flag toggle & LocalRoomSheet fallback
    expect(home).toContain("features.livingLobbyEnabled !== false");
    expect(home).toContain("مجالس طرنيب");
    expect(home).toContain("<OnlineLobbySheet");
    expect(home).toContain("<LocalRoomSheet");
    expect(home).toContain("onOpenLocalRoom");

    // Web /?join=CODE (&k=KEY) deep link parser + query cleanup
    expect(home).toContain("parseJoinDeepLinkFromSearch");
    expect(home).toContain("initialJoinCode");
    expect(home).toContain("initialJoinKey");
    expect(home).toContain("window.history.replaceState");
  });

  it("app/(tabs)/index.tsx يمرّر onlineLobby.matchState للطاولة والمزايدة ونتيجة الجولة ويكتم فقاعات البوتات المحلية", () => {
    const home = read("app/(tabs)/index.tsx");

    expect(home).toContain("useOnlineRoom(");
    expect(home).not.toContain("useOnlineLobby(");
    expect(home).toContain('matchMode === "onlineRoom"');
    expect(home).toContain("onlineLobby.playCard");
    expect(home).toContain("onlineLobby.sendBid");
    expect(home).toContain("onlineLobby.chooseTrump");
    expect(home).toContain("onlineLobby.sendChat");
    expect(home).toContain("onlineLobby.readyNextRound");
    expect(home).toContain("onlineLobby.rematch");
    expect(home).toContain("onlineLobby.leaveRoom");

    // RoundResult suppresses client-side bot bubble emission for onlineRoom
    const roundBubbleIdx = home.indexOf("const lastRoundBubbleKey = useRef");
    expect(roundBubbleIdx).toBeGreaterThan(-1);
    const roundBubbleSlice = home.slice(roundBubbleIdx, roundBubbleIdx + 350);
    expect(roundBubbleSlice).toMatch(/state\.matchMode === "onlineRoom"[\s\S]*return;/);

    // RoundResult gates Restart/Rematch to the online host seat only
    const roundResultStart = home.indexOf("function RoundResult(");
    expect(roundResultStart).toBeGreaterThan(-1);
    const roundResultHead = home.slice(roundResultStart, roundResultStart + 2400);
    expect(roundResultHead).toContain("onlineLobby.mySeat !== null");
    expect(roundResultHead).toContain("onlineLobby.activeRoom?.hostSeat === onlineLobby.mySeat");
    expect(roundResultHead).toMatch(/const canRestart = isOnlineMatch\s*\?\s*isOnlineHost/);

    // Transition from guest to signed-in clears guest session
    expect(home).toContain("clearGuestSession()");
  });

  it("online-lobby-context.tsx و online-lobby-sheet.tsx و app/_layout.tsx يضبطون حالة المصادقة isAuthenticated", () => {
    const ctx = read("lib/tarneeb/online-lobby-context.tsx");
    expect(ctx).toMatch(/isAuthenticated:\s*boolean;/);
    expect(ctx).toContain("clearGuestSession");

    const sheet = read("components/tarneeb/online-lobby-sheet.tsx");
    expect(sheet).toContain("!lobby.isAuthenticated && !lobby.guestToken");

    const layout = read("app/_layout.tsx");
    expect(layout).toContain("OnlineLobbyProvider");
    expect(layout).toContain("isAuthenticated=");
  });

  it("components/tarneeb/table.tsx يكتم جميع محفزات دردشة البوت المحلية ويعرض OnlinePlayerInfoCard في onlineRoom", () => {
    const table = read("components/tarneeb/table.tsx");

    // Zero bot-leak flag
    expect(table).toContain('state.matchMode === "onlineRoom"');

    // Every client-side bot chat trigger is gated off in onlineRoom
    const emitIdx = table.indexOf("const emitBotBubble = useCallback(");
    expect(emitIdx).toBeGreaterThan(-1);
    expect(table.slice(emitIdx, emitIdx + 500)).toContain('current.matchMode === "onlineRoom"');

    const trickIdx = table.indexOf("evaluateTrickMoment(");
    expect(trickIdx).toBeGreaterThan(-1);
    expect(table.slice(Math.max(0, trickIdx - 420), trickIdx)).toMatch(/isOnlineRoom|onlineRoom/);

    const bidIdx = table.indexOf("evaluateBidMoment(");
    expect(bidIdx).toBeGreaterThan(-1);
    expect(table.slice(Math.max(0, bidIdx - 560), bidIdx)).toMatch(/isOnlineRoom|onlineRoom/);

    const emojiIdx = table.indexOf("scheduleEmojiReaction(");
    expect(emojiIdx).toBeGreaterThan(-1);
    expect(table.slice(Math.max(0, emojiIdx - 650), emojiIdx)).toMatch(/isOnlineRoom|onlineRoom/);

    // Uniform online player card replaces PersonaInfoCard
    expect(table).toContain("function OnlinePlayerInfoCard(");
    expect(table).toMatch(/isOnlineRoom\s*\?[\s\S]*?<OnlinePlayerInfoCard/);
    expect(table).toContain("OnlinePlayerInfoCard");

    // OnlinePlayerInfoCard must not expose AI tendency / evolution / training copy
    const cardIdx = table.indexOf("function OnlinePlayerInfoCard(");
    const cardEndIdx = table.indexOf("\nfunction ", cardIdx + 10);
    const cardBody = table.slice(cardIdx, cardEndIdx > cardIdx ? cardEndIdx : cardIdx + 4000);
    expect(cardBody).not.toContain("tendency");
    expect(cardBody).not.toContain("التطور الذاتي");
    expect(cardBody).not.toContain("تدريب");
    expect(cardBody).not.toMatch(/===?\s*["'](?:emerald|sapphire|ishraqa)["']/);
    expect(cardBody).toContain("useAppTheme(");
  });

  it("components/tarneeb/bidding-table-stage.tsx يستخلص الصورة الرمزية والجنس من avatarKey وgender عند غياب personaId", () => {
    const stage = read("components/tarneeb/bidding-table-stage.tsx");

    expect(stage).toContain("avatarKey");
    expect(stage).toContain("player.gender");
    expect(stage).toContain("resolveAvatarSource(");
    expect(stage).toContain("inferGenderFromAvatarKey(");
    expect(stage).toContain("avatarSource");
  });

  it("دالة parseJoinDeepLinkFromSearch تحلل معاملات ?join=CODE&k=KEY بأمان", async () => {
    const { vi } = await import("vitest");
    vi.doMock("react-native", () => ({ Platform: { OS: "web" } }));
    vi.doMock("expo-linking", () => ({ createURL: (path: string) => `tarneeb://${path}` }));
    vi.doMock("expo-secure-store", () => ({
      getItemAsync: vi.fn(async () => null),
      setItemAsync: vi.fn(async () => undefined),
      deleteItemAsync: vi.fn(async () => undefined),
    }));
    vi.doMock("../lib/_core/auth", () => ({ getSessionToken: vi.fn(async () => null) }));
    vi.doMock("@react-native-async-storage/async-storage", () => ({
      default: {
        getItem: vi.fn(async () => null),
        setItem: vi.fn(async () => undefined),
        removeItem: vi.fn(async () => undefined),
      },
    }));
    const mod = await import("../lib/tarneeb/online-lobby-context");
    expect(typeof mod.parseJoinDeepLinkFromSearch).toBe("function");
    expect(mod.parseJoinDeepLinkFromSearch("")).toBeNull();
    expect(mod.parseJoinDeepLinkFromSearch("?foo=bar")).toBeNull();
    expect(mod.parseJoinDeepLinkFromSearch("?join=   ")).toBeNull();
    expect(mod.parseJoinDeepLinkFromSearch("?join=ab12cd")).toEqual({
      code: "AB12CD",
      key: null,
    });
    expect(mod.parseJoinDeepLinkFromSearch("?join=xy99&k=secretKey123")).toEqual({
      code: "XY99",
      key: "secretKey123",
    });
  });

  it("دالة mapOnlineChatToRemoteReaction تمنع صدى الرسائل الذاتية وتدور المقاعد وتفصل التفاعلات الرمزية", async () => {
    const { vi } = await import("vitest");
    vi.doMock("react-native", () => ({ Platform: { OS: "web" } }));
    vi.doMock("expo-linking", () => ({ createURL: (path: string) => `tarneeb://${path}` }));
    vi.doMock("expo-secure-store", () => ({
      getItemAsync: vi.fn(async () => null),
      setItemAsync: vi.fn(async () => undefined),
      deleteItemAsync: vi.fn(async () => undefined),
    }));
    vi.doMock("../lib/_core/auth", () => ({ getSessionToken: vi.fn(async () => null) }));
    vi.doMock("@react-native-async-storage/async-storage", () => ({
      default: {
        getItem: vi.fn(async () => null),
        setItem: vi.fn(async () => undefined),
        removeItem: vi.fn(async () => undefined),
      },
    }));
    const { mapOnlineChatToRemoteReaction } = await import("../lib/tarneeb/online-lobby-context");

    const baseMsg = {
      id: "m1",
      seat: 2 as const,
      senderName: "سالم",
      text: "كفو!",
      emoteId: "🔥",
      timestamp: 1000,
    };

    // Null & empty guards
    expect(mapOnlineChatToRemoteReaction(null, 0)).toBeNull();
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, text: undefined, emoteId: undefined }, 0)).toBeNull();

    // Self-echo filtered for every seat
    for (const seat of [0, 1, 2, 3] as const) {
      expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat }, seat)).toBeNull();
    }

    // Seat rotation for mySeat = 0, 1, 2, 3
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat: 1 }, 0)?.speakerSeat).toBe(1);
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat: 3 }, 1)?.speakerSeat).toBe(2);
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat: 0 }, 2)?.speakerSeat).toBe(2);
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat: 2 }, 3)?.speakerSeat).toBe(3);
    expect(mapOnlineChatToRemoteReaction({ ...baseMsg, seat: 1 }, 2)?.speakerSeat).toBe(3);

    // Emote-only message must NOT duplicate emoteId into text
    expect(
      mapOnlineChatToRemoteReaction(
        { id: "e1", seat: 1, senderName: "ريم", emoteId: "👏", timestamp: 2000 },
        0,
      ),
    ).toEqual({
      id: "e1",
      speakerSeat: 1,
      text: "",
      emoji: "👏",
    });

    // Text-only falls back to default emoji 💬
    expect(
      mapOnlineChatToRemoteReaction(
        { id: "t1", seat: 3, senderName: "طارق", text: "هلا", timestamp: 3000 },
        1,
      ),
    ).toEqual({
      id: "t1",
      speakerSeat: 2,
      text: "هلا",
      emoji: "💬",
    });

    // Wiring checks in index.tsx and table.tsx
    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("mapOnlineChatToRemoteReaction(latest, onlineLobby.mySeat)");
    expect(home).toContain("onlineLobby.mySeat]");

    const table = read("components/tarneeb/table.tsx");
    expect(table).toContain("const hasText = remoteReaction.text.trim().length > 0;");
  });
});
