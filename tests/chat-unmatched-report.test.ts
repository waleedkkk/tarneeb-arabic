import { describe, expect, it, vi } from "vitest";

import { analyzeFreeTextMessage } from "../lib/tarneeb/chat/free-text";
import {
  UNMATCHED_TEXT_MAX,
  buildUnmatchedChatItem,
  createUnmatchedChatReporter,
  maskSensitiveChatText,
  sanitizeUnmatchedChatText,
} from "../lib/tarneeb/chat/unmatched-report";
import { UnmatchedChatReportSchema } from "../shared/chat-insights";
import { createHomeState } from "../lib/tarneeb/engine";

const state = createHomeState();

describe("maskSensitiveChatText", () => {
  it("masks urls, emails, handles and long numbers before anything leaves the device", () => {
    const masked = maskSensitiveChatText(
      "زورو https://evil.example/x و www.site.com راسلني ali@mail.com او @ali_99 رقمي 0791234567 و ٠٧٩ ١٢٣ ٤٥٦٧",
    );
    expect(masked).not.toMatch(/evil|site\.com|ali@|@ali|0791234567|٠٧٩/);
    expect(masked).toContain("رابط");
    expect(masked).toContain("بريد");
    expect(masked).toContain("حساب");
    expect(masked).toContain("رقم");
  });

  it("keeps short game numbers like scores and bids", () => {
    expect(maskSensitiveChatText("طلبنا 13 والنتيجة 41")).toBe("طلبنا 13 والنتيجة 41");
  });
});

describe("sanitizeUnmatchedChatText", () => {
  it("normalizes and caps the text length", () => {
    const long = "كلام ".repeat(60);
    const out = sanitizeUnmatchedChatText(long);
    expect(out).not.toBeNull();
    expect(out!.length).toBeLessThanOrEqual(UNMATCHED_TEXT_MAX);
  });

  it("rejects texts that carry no letters (only digits, emoji or masks)", () => {
    expect(sanitizeUnmatchedChatText("😂😂")).toBeNull();
    expect(sanitizeUnmatchedChatText("12")).toBeNull();
    expect(sanitizeUnmatchedChatText("0791234567")).toBeNull();
    expect(sanitizeUnmatchedChatText("ا")).toBeNull();
  });
});

describe("buildUnmatchedChatItem", () => {
  it("returns an item only for fallback analyses", () => {
    const raw = "الطقس اليوم حلو كثير بالقدس";
    const analysis = analyzeFreeTextMessage(raw, state, 0);
    expect(analysis.intent).toBe("fallback");
    const item = buildUnmatchedChatItem(raw, analysis);
    expect(item).not.toBeNull();
    expect(item!.addressee).toBe("table");
    expect(item!.text.length).toBeGreaterThan(1);

    const praise = "عاش يا شريك";
    expect(buildUnmatchedChatItem(praise, analyzeFreeTextMessage(praise, state, 0))).toBeNull();
  });

  it("never sends the raw unmasked phone number even for fallback text", () => {
    const raw = "كلمني على 0791234567 بعد اللعبة";
    const item = buildUnmatchedChatItem(raw, analyzeFreeTextMessage(raw, state, 0));
    expect(item).not.toBeNull();
    expect(item!.text).not.toMatch(/\d{4,}/);
  });

  it("produces payloads accepted by the shared server schema", () => {
    const raw = "الطقس اليوم حلو كثير بالقدس";
    const item = buildUnmatchedChatItem(raw, analyzeFreeTextMessage(raw, state, 0))!;
    expect(UnmatchedChatReportSchema.safeParse({ items: [item] }).success).toBe(true);
    expect(UnmatchedChatReportSchema.safeParse({ items: [] }).success).toBe(false);
    expect(
      UnmatchedChatReportSchema.safeParse({ items: [{ text: "x".repeat(UNMATCHED_TEXT_MAX + 1), addressee: "table" }] }).success,
    ).toBe(false);
  });
});

describe("createUnmatchedChatReporter", () => {
  const makeTimers = () => {
    let pending: (() => void) | null = null;
    return {
      setTimer: (fn: () => void) => {
        pending = fn;
        return 1 as unknown as ReturnType<typeof setTimeout>;
      },
      clearTimer: () => {
        pending = null;
      },
      fire: () => {
        const fn = pending;
        pending = null;
        fn?.();
      },
      hasPending: () => pending !== null,
    };
  };

  it("batches, deduplicates within a session and flushes after the delay", async () => {
    const send = vi.fn().mockResolvedValue({ accepted: 2 });
    const timers = makeTimers();
    const reporter = createUnmatchedChatReporter({ send, setTimer: timers.setTimer, clearTimer: timers.clearTimer });
    expect(reporter.report({ text: "جملة اولى", addressee: "table" })).toBe(true);
    expect(reporter.report({ text: "جملة اولى", addressee: "table" })).toBe(false);
    expect(reporter.report({ text: "جملة ثانية", addressee: "partner" })).toBe(true);
    expect(send).not.toHaveBeenCalled();
    expect(timers.hasPending()).toBe(true);
    timers.fire();
    await reporter.idle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toHaveLength(2);
  });

  it("flushes immediately when the batch is full and respects the session cap", async () => {
    const send = vi.fn().mockResolvedValue({ accepted: 1 });
    const timers = makeTimers();
    const reporter = createUnmatchedChatReporter({
      send,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
      maxBatch: 2,
      maxPerSession: 3,
    });
    reporter.report({ text: "واحد واحد", addressee: "table" });
    reporter.report({ text: "اثنين اثنين", addressee: "table" });
    await reporter.idle();
    expect(send).toHaveBeenCalledTimes(1);
    expect(reporter.report({ text: "ثلاثة ثلاثة", addressee: "table" })).toBe(true);
    expect(reporter.report({ text: "اربعة اربعة", addressee: "table" })).toBe(false);
  });

  it("does nothing when disabled and swallows network failures", async () => {
    const send = vi.fn().mockRejectedValue(new Error("offline"));
    const timers = makeTimers();
    let enabled = false;
    const reporter = createUnmatchedChatReporter({
      send,
      isEnabled: () => enabled,
      setTimer: timers.setTimer,
      clearTimer: timers.clearTimer,
    });
    expect(reporter.report({ text: "رسالة رسالة", addressee: "table" })).toBe(false);
    enabled = true;
    expect(reporter.report({ text: "رسالة رسالة", addressee: "table" })).toBe(true);
    timers.fire();
    await expect(reporter.idle()).resolves.toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("server re-sanitization", () => {
  it("re-masks, dedupes and drops junk regardless of what the client sent", async () => {
    const { prepareUnmatchedChatItems, hashUnmatchedChatText } = await import("../server/chat-insights-db");
    const prepared = prepareUnmatchedChatItems([
      { text: "رقمي 0791234567 كلمني", addressee: "table" },
      { text: "رقمي 0791234567 كلمني", addressee: "table" },
      { text: "😂😂", addressee: "partner" },
    ]);
    expect(prepared).toHaveLength(1);
    expect(prepared[0].text).not.toMatch(/\d{4,}/);
    expect(prepared[0].textHash).toBe(hashUnmatchedChatText(prepared[0].text));
    expect(prepared[0].textHash).toMatch(/^[0-9a-f]{64}$/);
  });
});
