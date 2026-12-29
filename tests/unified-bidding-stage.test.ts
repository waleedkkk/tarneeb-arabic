import { existsSync, readFileSync } from "fs";
import { join } from "path";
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

describe("Wave 2 (Task 5): عقد مسرح الطاولة الموحّد BiddingTableStage وربط index.tsx", () => {
  const stagePath = join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx");
  const indexPath = join(process.cwd(), "app/(tabs)/index.tsx");

  it("ينشئ BiddingTableStage ببساط الطاولة البيضاوي والمقاعد الثلاثة وشاراتها الحية وحالة الإجبار على 7", () => {
    expect(existsSync(stagePath)).toBe(true);
    const src = readFileSync(stagePath, "utf8");

    expect(src).toContain("export function BiddingTableStage");
    // بساط الطاولة البيضاوي المتصل بطاولة اللعب
    expect(src).toContain("tableWoodFrame");
    expect(src).toContain("tableGoldTrim");
    expect(src).toContain("tableFelt");
    expect(src).toContain("minHeight: 250");
    // الجذر الآمن وعقد الاتجاه بلا ScrollView
    expect(src).toContain("edges={TAB_SCREEN_SAFE_EDGES}");
    expect(src).toContain("getTabScreenBottomPadding(insets.bottom, 10)");
    expect(src).toContain('direction: "ltr"');
    expect(src).not.toContain("<ScrollView");
    // المقاعد الثلاثة (2 علوي، 3 يسار، 1 يمين) مع الصور الرمزية وهالة الدور دون elevation
    expect(src).toContain("getAiPersona");
    expect(src).toContain("getSeatBidBadge");
    expect(src).toContain("getThemePack");
    expect(src).toContain("effectiveCardBack");
    expect(src).toContain("turnAuraRing");
    expect(src).toContain('position="top"');
    expect(src).toContain('position="left"');
    expect(src).toContain('position="right"');
    const haloStyle = src.match(/haloRing:\s*\{[^}]+\}/)?.[0] ?? "";
    const auraStyle = src.match(/turnAuraRing:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(haloStyle).not.toContain("elevation:");
    expect(auraStyle).not.toContain("elevation:");
    // حالة الإجبار على 7 في طور اختيار الطرنيب: شارة المتعهد تظهر «طلب X ★» صراحةً لا «دورك!» أو «يفكّر…»
    expect(src).toMatch(/phase === "trump"[\s\S]*?bidding\.highestBidder === seat[\s\S]*?kind:\s*"highest"[\s\S]*?isActive:\s*true/);
  });

  it("يرسم الحوض السفلي الموحّد وبوب-أوفر قوة الأنواع الطافي وبطاقة كشف الطرنيب المتحرّكة", () => {
    expect(existsSync(stagePath)).toBe(true);
    const src = readFileSync(stagePath, "utf8");

    // بوب-أوفر قوة الأنواع الطافي مع إعادة إغلاق تلقائية عند تغيّر الطور أو الجولة
    expect(src).toContain("قوة الأنواع");
    expect(src).toMatch(/strengthPopover:\s*\{[^}]*position:\s*"absolute"[^}]*bottom:\s*"100%"/);
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setStrengthOpen\(false\);\s*\}, \[phase, state\.round\]\)/);
    // ترتيب Android: controlDock أعلى elevation من tableWoodFrame ومع collapsable={false} كي لا يُدفن البوب-أوفر خلف الطاولة
    expect(src).toContain("<View style={styles.controlDock} collapsable={false}>");
    const woodFrameBlock = src.match(/tableWoodFrame:\s*\{(?:[^{}]|\{[^}]*\})*\}/)?.[0] ?? "";
    const controlDockBlock = src.match(/controlDock:\s*\{(?:[^{}]|\{[^}]*\})*\}/)?.[0] ?? "";
    const woodFrameElevation = Number(woodFrameBlock.match(/elevation:\s*(\d+)/)?.[1]);
    const controlDockElevation = Number(controlDockBlock.match(/elevation:\s*(\d+)/)?.[1]);
    expect(Number.isFinite(woodFrameElevation)).toBe(true);
    expect(Number.isFinite(controlDockElevation)).toBe(true);
    expect(controlDockElevation).toBeGreaterThan(woodFrameElevation);
    expect(src).toMatch(/hitSlop=\{TOUCH_SLOP\}[\s\S]*?styles\.strengthChipBtnCompact/);

    // حوض المزايدة (minBid..13 + تمرير) وحوض اختيار الطرنيب (4 أنواع بصف واحد)
    expect(src).toContain("getBidGridLayout(width)");
    expect(src).toContain("getCompactSuitDockMetrics(width)");
    expect(src).toContain("مرّر (تمرير الدور)");
    expect(src).toContain("suitButtonSelected");
    expect(src).toContain("revealedSuit !== suit && styles.buttonDisabled");
    expect(src).toContain("revealedSuit === suit && styles.suitButtonSelected");
    expect(src).toContain('["spades", "hearts", "clubs", "diamonds"]');

    // بطاقة كشف الطرنيب المتحرّكة (0.72 -> 1.06 -> 1) مقيّدة بـ animationSpeed
    expect(src).toContain("function TrumpRevealCard");
    expect(src).toContain("<TrumpRevealCard");
    expect(src).toContain("0.72");
    expect(src).toContain("1.06");
    expect(src).toContain("animationSpeed");
    expect(src).toContain("trumpBidKicker");
    expect(src).toContain("fontSize: 22");
    expect(src).toContain("trumpRevealText");

    // مروحة الأوراق غير التفاعلية والنصوص النظيفة
    expect(src).toContain("<CurvedCardHand");
    expect(src).toContain("interactive={false}");
    expect(src).not.toContain("اسحب لمراجعة أوراقك");
    expect(src).not.toContain("اللمّة");
    expect(src).not.toContain("لممه");
  });

  it("يربط index.tsx كلًا من Bidding وTrumpSelection بـ BiddingTableStage مع حفظ كل العقود", () => {
    const src = readFileSync(indexPath, "utf8");
    const biddingSection = src.slice(src.indexOf("function Bidding()"), src.indexOf("function TrumpSelection()"));
    const trumpSection = src.slice(src.indexOf("function TrumpSelection()"), src.indexOf("function RoundResult("));

    expect(src).toContain('"@/components/tarneeb/match-stage-bundle"');
    const bundleSrc = readFileSync(join(process.cwd(), "components/tarneeb/match-stage-bundle.ts"), "utf8");
    expect(bundleSrc).toContain('export { BiddingTableStage } from "./bidding-table-stage"');

    // Bidding
    expect(biddingSection).toContain("<BiddingTableStage");
    expect(biddingSection).toContain('phase="bidding"');
    expect(biddingSection).toContain("MatchLogButton compact");
    expect(biddingSection).toContain("MatchActions");
    expect(biddingSection).toContain("getHandStrengths(biddingHand)");
    expect(biddingSection).toContain("rtc.requestBid");
    expect(biddingSection).toContain("room.requestBid");
    expect(biddingSection).toContain("game.submitHumanBid");
    expect(biddingSection).toContain("أوراقك لهذه الجولة");

    // TrumpSelection
    expect(trumpSection).toContain("<BiddingTableStage");
    expect(trumpSection).toContain('phase="trump"');
    expect(trumpSection).toContain("MatchLogButton compact");
    expect(trumpSection).toContain("MatchActions");
    expect(trumpSection).toContain("rtc.requestTrump");
    expect(trumpSection).toContain("room.requestTrump");
    expect(trumpSection).toContain("game.selectHumanTrump");
    expect(trumpSection).toContain("يختار شريكك الطرنيب");
    expect(trumpSection).toContain("يختار الخصم الطرنيب");
    expect(trumpSection).toContain("humanIsBidder");
    expect(trumpSection).toContain("game.pendingTrump");
    expect(trumpSection).toContain("trumpBidKicker");

    // النمط والنص القديم المُزال
    expect(src).toContain("trumpBidKicker");
    expect(src).toContain("fontSize: 22");
    expect(src).not.toContain("اسحب لمراجعة أوراقك");
  });
});

