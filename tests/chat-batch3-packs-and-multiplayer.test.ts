import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  EMOTE_PACKS,
  isEmotePackUnlocked,
  unlockedEmotePacks,
} from "../lib/tarneeb/chat";
import {
  FRIEND_CHAT_MAX_LENGTH,
  FriendChatRateLimiter,
  ROOM_CHAT_EMOJIS,
  RoomChatPayloadSchema,
  sanitizeFriendChatText,
} from "../lib/tarneeb/room-chat";
import { createRoomSession } from "../lib/tarneeb/network/room-session";
import { makeRoomEnvelope, type RoomEnvelope, type RoomMessage } from "../lib/tarneeb/network/protocol-v2";
import type { RoomTransport, RoomTransportHandlers } from "../lib/tarneeb/network/room-transport";
import type { Seat } from "../lib/tarneeb/types";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("الدفعة 3 — حزم الردود المفتوحة بالخبرة (XP) ودردشة الأصدقاء القصيرة", () => {
  it("تضم 4 حزم (24 ردًا فلسطينيًا) مقفلة بالمستويات 1/3/6/10 وكل إيموجياتها معتمدة في البروتوكول", () => {
    expect(EMOTE_PACKS.map((p) => [p.id, p.unlockLevel])).toEqual([
      ["council", 1],
      ["cafe", 3],
      ["challenge", 6],
      ["royal", 10],
    ]);

    const totalChips = EMOTE_PACKS.reduce((sum, p) => sum + p.chips.length, 0);
    expect(totalChips).toBe(24);

    const egyptian = new Set(["إنتو", "انتو", "عايز", "ليه", "دلوقتي", "كده", "ايه", "معلش", "باشا", "جامد", "بتاع", "فاكر", "كذا", "خلاص"]);
    for (const pack of EMOTE_PACKS) {
      expect(pack.chips.length).toBe(6);
      for (const chip of pack.chips) {
        expect((ROOM_CHAT_EMOJIS as readonly string[]).includes(chip.emoji)).toBe(true);
        expect(RoomChatPayloadSchema.safeParse({ type: "chat", text: chip.text, emoji: chip.emoji }).success).toBe(true);
        for (const token of chip.text.match(/[\u0600-\u06FF]+/g) ?? []) {
          expect(egyptian.has(token), `${pack.id}: ${chip.text}`).toBe(false);
        }
      }
    }

    expect(unlockedEmotePacks(1).map((p) => p.id)).toEqual(["council"]);
    expect(unlockedEmotePacks(3).map((p) => p.id)).toEqual(["council", "cafe"]);
    expect(unlockedEmotePacks(6).map((p) => p.id)).toEqual(["council", "cafe", "challenge"]);
    expect(unlockedEmotePacks(10).map((p) => p.id)).toEqual(["council", "cafe", "challenge", "royal"]);
    expect(isEmotePackUnlocked("royal", 9)).toBe(false);
    expect(isEmotePackUnlocked("royal", 10)).toBe(true);
  });

  it("يعقّم sanitizeFriendChatText النصوص ويحذف محارف التحكم ويقيد الطول بـ 60 حرفًا", () => {
    expect(sanitizeFriendChatText("   ")).toBeNull();
    expect(sanitizeFriendChatText("\u0000\u202E\n\t")).toBeNull();
    expect(sanitizeFriendChatText("  أهلاً   يا\nشريك\u202E!  ")).toBe("أهلاً يا شريك !");
    const longText = "ش".repeat(85);
    const clamped = sanitizeFriendChatText(longText);
    expect(clamped).not.toBeNull();
    expect([...clamped!].length).toBe(FRIEND_CHAT_MAX_LENGTH);

    // يقبل إيموجي الرسالة الحرة 💬 ويرفض الإيموجي الممنوع 💣
    expect(RoomChatPayloadSchema.safeParse({ type: "chat", text: "يلا نلعب!", emoji: "💬" }).success).toBe(true);
    expect(RoomChatPayloadSchema.safeParse({ type: "chat", text: "يلا", emoji: "💣" }).success).toBe(false);
  });

  it("يفرض FriendChatRateLimiter الفاصل الزمني (1.5ث) وسقف النافذة (5 رسائل / 10ث) لكل مرسل", () => {
    const limiter = new FriendChatRateLimiter({ minIntervalMs: 1500, maxPerWindow: 5, windowMs: 10_000 });
    expect(limiter.allow("p1", 1000).ok).toBe(true);
    // أقل من 1500ms يُرفض
    expect(limiter.allow("p1", 1800).ok).toBe(false);
    // مرسل آخر لا يتأثر
    expect(limiter.allow("p2", 1800).ok).toBe(true);

    // 4 رسائل أخرى متباعدة بـ 1600ms تمر حتى بلوغ السقف 5
    expect(limiter.allow("p1", 2600).ok).toBe(true);
    expect(limiter.allow("p1", 4200).ok).toBe(true);
    expect(limiter.allow("p1", 5800).ok).toBe(true);
    expect(limiter.allow("p1", 7400).ok).toBe(true);
    // السادسة خلال 10 ثوانٍ تُرفض رغم مرور 1600ms
    expect(limiter.allow("p1", 9000).ok).toBe(false);
    // بعد خروج الأولى من النافذة (1000 + 10000 = 11000) تمر
    expect(limiter.allow("p1", 11_100).ok).toBe(true);
  });

  it("يعقّم RoomSession رسائل الضيوف ويمنع إغراق الدردشة على المضيف", async () => {
    let handlers: RoomTransportHandlers | null = null;
    const sentTo: Array<{ peerId: string; message: RoomMessage }> = [];
    const transport: RoomTransport = {
      roomId: "room-b3",
      peerId: "host-peer",
      role: "host",
      status: "ready",
      setHandlers(next) {
        handlers = next;
      },
      async connect() {},
      send: () => true,
      sendTo: (peerId, env: RoomEnvelope) => {
        sentTo.push({ peerId, message: env.message });
        return true;
      },
      getPeers: () => [],
      close: () => undefined,
    };

    const hostReceived: Array<{ speakerSeat: Seat; text: string; emoji: string }> = [];
    const session = createRoomSession({
      roomId: "room-b3",
      peerId: "host-peer",
      role: "host",
      playerName: "المضيف",
      transport,
      onChatMessage: (m) => hostReceived.push(m),
    });
    await session.connect();

    let seq = 0;
    const deliver = (senderId: string, message: RoomMessage) => {
      handlers?.onMessage?.(makeRoomEnvelope("room-b3", senderId, seq++, message));
    };

    deliver("guest-1", { type: "hello", role: "guest", name: "ضيف 1", peerId: "guest-1" });
    deliver("guest-2", { type: "hello", role: "guest", name: "ضيف 2", peerId: "guest-2" });

    // رسالة نصية قصيرة معقّمة من الضيف الأول تمر وتُبث مع تدوير المقعد
    sentTo.length = 0;
    deliver("guest-1", { type: "chat", text: "  يلا   شباب!\n", emoji: "💬" });
    expect(hostReceived).toEqual([{ speakerSeat: 1, text: "يلا شباب!", emoji: "💬" }]);
    expect(sentTo.some((x) => x.peerId === "guest-2" && x.message.type === "chat" && x.message.text === "يلا شباب!")).toBe(true);

    // رسالة ثانية فورية من نفس الضيف (spam) تُرفض بصمت على المضيف
    sentTo.length = 0;
    deliver("guest-1", { type: "chat", text: "سبام سريع", emoji: "💬" });
    expect(hostReceived.length).toBe(1);
    expect(sentTo.some((x) => x.message.type === "chat")).toBe(false);

    // رسالة فارغة من المضيف تُرفض
    expect(session.sendChat("   ", "💬")).toBe(false);
  });

  it("يربط واجهة حزم الردود وإدخال الأصدقاء الجماعي داخل table.tsx و index.tsx", () => {
    const tableSource = read("components/tarneeb/table.tsx");
    expect(tableSource).toContain("EMOTE_PACKS.map");
    expect(tableSource).toContain("isEmotePackUnlocked");
    expect(tableSource).toContain("handleSendChatText");
    // حقل الرسالة الحرة لم يعد مشروطاً بالغرف الشبكية — التذييل دائم
    // (لعب فردي أيضاً)، والإرسال المحلي يمر عبر triggerHumanEmote.
    expect(tableSource).not.toContain("footer={isNetworkMatch ?");
    expect(tableSource).toContain("اكتب رسالة قصيرة…");
    expect(tableSource).toContain("اكتب رسالة قصيرة للأصدقاء…");
    expect(tableSource).toContain("maxLength={isOnlineRoom ? ONLINE_ROOM_CHAT_MAX_LENGTH : FRIEND_CHAT_MAX_LENGTH}");

    const indexSource = read("app/(tabs)/index.tsx");
    expect(indexSource).toContain("isNetworkMatch={isNetworkMatch}");
    expect(indexSource).toContain("progressionLevel={progressionLevelInfo.level}");

    // حافظة الردود السريعة تطفو فوق منطقة الأوراق ولا تدفع مروحة الورق للأسفل
    expect(tableSource).toMatch(/emotePickerWrap:\s*\{\s*position:\s*"absolute",\s*bottom:\s*"100%"/);

    // خادم الويب الثابت يقدّم ملفات .wav بنوع MIME صحيح
    const serveWebSource = read("scripts/serve-web.mjs");
    expect(serveWebSource).toContain('".wav": "audio/wav"');
  });
});
