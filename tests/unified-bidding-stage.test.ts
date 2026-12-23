import { describe, expect, it } from "vitest";
import {
  getCompactSuitDockMetrics,
  getSeatBidBadge,
  type SeatBidBadge,
  type SeatBidBadgeKind,
} from "../lib/tarneeb/bidding-stage";
import type { BiddingState } from "../lib/tarneeb/types";

describe("Wave 2: حالات مقاعد المزايدة ومقاسات حوض الطرنيب الموحّد", () => {
  it("يميز أعلى مزايد والممرّر واللاعب النشط والمنتظر بدقة", () => {
    const bidding = {
      bids: [
        { playerId: 1 as const, bid: 8 },
        { playerId: 2 as const, bid: null },
      ],
      highestBid: 8,
      highestBidder: 1 as const,
      currentPlayer: 3 as const,
      activeSeats: [true, true, false, true] as [boolean, boolean, boolean, boolean],
      trumpSuit: null,
    };
    expect(getSeatBidBadge(bidding, 1)).toEqual({ seat: 1, kind: "highest", text: "طلب 8 ★", isActive: false });
    expect(getSeatBidBadge(bidding, 2)).toEqual({ seat: 2, kind: "passed", text: "مرّر", isActive: false });
    expect(getSeatBidBadge(bidding, 3)).toEqual({ seat: 3, kind: "thinking", text: "يفكّر…", isActive: true });
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "waiting", text: "انتظار", isActive: false });
  });

  it("يعرض «دورك!» للمقعد البشري عند دوره في المزايدة", () => {
    const bidding = {
      bids: [],
      highestBid: null,
      highestBidder: null,
      currentPlayer: 0 as const,
      activeSeats: [true, true, true, true] as [boolean, boolean, boolean, boolean],
      trumpSuit: null,
    };
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "thinking", text: "دورك!", isActive: true });
  });

  it("يعرض أحدث مزايدة رقمية غير عليا لمقعد ما زال نشطًا بعد تفوّق غيره", () => {
    const bidding: BiddingState = {
      bids: [
        { playerId: 1, bid: 7 },
        { playerId: 2, bid: 8 },
        { playerId: 3, bid: null },
        { playerId: 0, bid: 9 },
        { playerId: 1, bid: 10 },
        { playerId: 2, bid: 11 },
      ],
      highestBid: 11,
      highestBidder: 2,
      currentPlayer: 0,
      activeSeats: { 0: true, 1: true, 2: true, 3: false },
      trumpSuit: null,
    };

    const seat1Badge: SeatBidBadge = getSeatBidBadge(bidding, 1);
    const expectedKind: SeatBidBadgeKind = "bid";
    expect(seat1Badge).toEqual({ seat: 1, kind: expectedKind, text: "طلب 10", isActive: false });
    expect(getSeatBidBadge(bidding, 2)).toEqual({ seat: 2, kind: "highest", text: "طلب 11 ★", isActive: false });
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "thinking", text: "دورك!", isActive: true });
    expect(getSeatBidBadge(bidding, 3)).toEqual({ seat: 3, kind: "passed", text: "مرّر", isActive: false });
  });

  it("يعطي التمرير أولوية على المزايدة السابقة وعلى currentPlayer عند إغلاق المزايدة", () => {
    const bidding: BiddingState = {
      bids: [
        { playerId: 0, bid: 8 },
        { playerId: 1, bid: 9 },
        { playerId: 2, bid: null },
        { playerId: 3, bid: null },
        { playerId: 0, bid: 10 },
        { playerId: 1, bid: null },
      ],
      highestBid: 10,
      highestBidder: 0,
      currentPlayer: 1,
      activeSeats: { 0: true, 1: false, 2: false, 3: false },
      trumpSuit: null,
    };

    expect(getSeatBidBadge(bidding, 1)).toEqual({ seat: 1, kind: "passed", text: "مرّر", isActive: false });
    expect(getSeatBidBadge(bidding, 0)).toEqual({ seat: 0, kind: "highest", text: "طلب 10 ★", isActive: false });
  });

  it("يحسب أزرار الأنواع الأربعة بحيث تلائم 360px بصف واحد وبهدف لمس ≥ 48px", () => {
    const m360 = getCompactSuitDockMetrics(360);
    expect(m360.buttonHeight).toBeGreaterThanOrEqual(52);
    expect(m360.buttonWidth * 4 + m360.gap * 3).toBeLessThanOrEqual(360 - 24);
  });

  it("يحسب مقاسات حوض الأنواع بدقة على الشاشات الصغيرة والقياسية والواسعة", () => {
    const m320 = getCompactSuitDockMetrics(320);
    expect(m320).toEqual({ buttonWidth: 68, buttonHeight: 58, gap: 8 });
    expect(m320.buttonWidth * 4 + m320.gap * 3).toBeLessThanOrEqual(320 - 24);

    const m360 = getCompactSuitDockMetrics(360);
    expect(m360).toEqual({ buttonWidth: 78, buttonHeight: 58, gap: 8 });

    const m375 = getCompactSuitDockMetrics(375);
    expect(m375.buttonWidth * 4 + m375.gap * 3).toBeLessThanOrEqual(375 - 24);
    expect(m375.buttonWidth).toBe(81);

    const m412 = getCompactSuitDockMetrics(412);
    expect(m412).toEqual({ buttonWidth: 91, buttonHeight: 58, gap: 8 });
    expect(m412.buttonWidth * 4 + m412.gap * 3).toBeLessThanOrEqual(412 - 24);

    const m460 = getCompactSuitDockMetrics(460);
    expect(m460).toEqual({ buttonWidth: 103, buttonHeight: 58, gap: 8 });
    expect(m460.buttonWidth * 4 + m460.gap * 3).toBeLessThanOrEqual(460 - 24);

    // على الشاشات العريضة جدًا يُحد عرض الزر بدل التمدد المفرط مع الحفاظ على الملاءمة
    const m768 = getCompactSuitDockMetrics(768);
    const m1024 = getCompactSuitDockMetrics(1024);
    expect(m768.buttonWidth).toBe(104);
    expect(m1024.buttonWidth).toBe(104);
    expect(m768.buttonWidth * 4 + m768.gap * 3).toBeLessThanOrEqual(768 - 24);
    expect(m1024.buttonWidth * 4 + m1024.gap * 3).toBeLessThanOrEqual(1024 - 24);

    // قيم حدّية آمنة دون أعداد سالبة أو NaN
    expect(getCompactSuitDockMetrics(0)).toEqual({ buttonWidth: 0, buttonHeight: 58, gap: 8 });
    expect(getCompactSuitDockMetrics(-100)).toEqual({ buttonWidth: 0, buttonHeight: 58, gap: 8 });
    expect(getCompactSuitDockMetrics(Number.NaN)).toEqual({ buttonWidth: 0, buttonHeight: 58, gap: 8 });
  });
});
