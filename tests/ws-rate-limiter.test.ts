/**
 * اختبارات Rate Limiter
 * تغطي: السماح بالرسائل ضمن الحد، الرفض عند تجاوزه، إعادة الضبط بعد النافذة، cleanup
 */

import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { WsRateLimiter } from "../server/game/ws-rate-limiter";

describe("WsRateLimiter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("يسمح بالرسائل ضمن الحد", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 5 });
    const socketId = "socket-1";

    for (let i = 0; i < 5; i++) {
      expect(limiter.check(socketId)).toBe(true);
    }

    limiter.destroy();
  });

  it("يرفض الرسالة عند تجاوز الحد", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 3 });
    const socketId = "socket-2";

    limiter.check(socketId); // 1
    limiter.check(socketId); // 2
    limiter.check(socketId); // 3
    expect(limiter.check(socketId)).toBe(false); // 4 - مرفوضة

    limiter.destroy();
  });

  it("يتتبع عدد الانتهاكات بشكل صحيح", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 2 });
    const socketId = "socket-3";

    limiter.check(socketId); // ok
    limiter.check(socketId); // ok
    limiter.check(socketId); // violation 1
    limiter.check(socketId); // violation 2

    expect(limiter.violations(socketId)).toBe(2);
    limiter.destroy();
  });

  it("يعيد الضبط تلقائياً بعد انتهاء النافذة الزمنية", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 2 });
    const socketId = "socket-4";

    limiter.check(socketId);
    limiter.check(socketId);
    expect(limiter.check(socketId)).toBe(false); // تجاوز

    // تقدم الوقت أكثر من النافذة
    vi.advanceTimersByTime(1100);

    // الآن يجب أن تُقبل الرسائل من جديد
    expect(limiter.check(socketId)).toBe(true);
    limiter.destroy();
  });

  it("يتعامل مع socketsIds متعددة باستقلالية", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 2 });
    const sockA = "socket-a";
    const sockB = "socket-b";

    limiter.check(sockA);
    limiter.check(sockA);
    limiter.check(sockA); // sockA تجاوز

    // sockB لا تزال ضمن الحد
    expect(limiter.check(sockB)).toBe(true);
    expect(limiter.check(sockB)).toBe(true);
    expect(limiter.check(sockB)).toBe(false); // sockB تجاوزت الآن

    limiter.destroy();
  });

  it("يحذف الـ bucket بعد remove()", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000, maxMessages: 2 });
    const socketId = "socket-5";

    limiter.check(socketId);
    limiter.check(socketId);
    limiter.check(socketId); // violation

    limiter.remove(socketId);

    // بعد الحذف، يُعامَل كاتصال جديد
    expect(limiter.check(socketId)).toBe(true);
    expect(limiter.violations(socketId)).toBe(0);

    limiter.destroy();
  });
});

describe("WsRateLimiter — checkScoped (حدود متعددة كما في الإنتاج)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("يفرض حدًا مختلفًا لكل مفتاح ويسجل المخالفة على المتجاوز فقط", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000 });
    const entries = [
      { key: "socket:a", maxMessages: 2 },
      { key: "ip:1.2.3.4", maxMessages: 100 },
    ];

    expect(limiter.checkScoped(entries)).toBe(true);
    expect(limiter.checkScoped(entries)).toBe(true);
    expect(limiter.checkScoped(entries)).toBe(false); // socket:a تجاوز 2

    expect(limiter.violations("socket:a")).toBe(1);
    expect(limiter.violations("ip:1.2.3.4")).toBe(0);

    limiter.destroy();
  });

  it("ينجح فقط إذا نجحت كل المفاتيح معًا", () => {
    const limiter = new WsRateLimiter({ windowMs: 1000 });
    const tight = [
      { key: "socket:a", maxMessages: 1 },
      { key: "ip:1.2.3.4", maxMessages: 100 },
    ];

    expect(limiter.checkScoped(tight)).toBe(true);
    // الثانية: socket:a تجاوز فالمجموعة تُرفض رغم أن IP بعيد عن حده
    expect(limiter.checkScoped(tight)).toBe(false);
    expect(limiter.violations("socket:a")).toBe(1);
    expect(limiter.violations("ip:1.2.3.4")).toBe(0);

    limiter.destroy();
  });
});
