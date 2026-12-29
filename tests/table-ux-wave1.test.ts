import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  computeInnerFeltSideClearance,
  getContractMeterState,
  TABLE_SIDE_SEAT_MAX_INTRUSION,
  TRICK_AREA_WIDTH,
  TRICK_SIDE_OFFSET,
} from "../lib/tarneeb/table-ux";

const cardSource = () => readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
const cardFanSource = () => readFileSync(join(process.cwd(), "components/tarneeb/card-fan.tsx"), "utf8");
const tableSource = () => readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");

describe("Wave 1: مؤشر تقدّم الطلب وهندسة البساط", () => {
  it("يعيد null عند غياب المتعهد أو الطلب", () => {
    expect(getContractMeterState({ bidderTeam: null, bid: 8, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
    expect(getContractMeterState({ bidderTeam: 0, bid: null, tricksWon: { 0: 2, 1: 1 } })).toBeNull();
  });

  it("يحسب الحالات الأربع (active / one-away / secured / broken) ويثبت الحد الأعلى عند 100%", () => {
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 3, 1: 2 } })).toMatchObject({
      label: "طلبكم",
      current: 3,
      target: 8,
      progressPct: 38,
      status: "active",
      badge: null,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 7, 1: 2 } })).toMatchObject({
      status: "one-away",
      progressPct: 88,
    });
    expect(getContractMeterState({ bidderTeam: 0, bid: 8, tricksWon: { 0: 10, 1: 1 } })).toMatchObject({
      status: "secured",
      progressPct: 100,
      badge: "✓",
    });
    // طلب 13 ينكسر بمجرد لطشة واحدة للخصم
    expect(getContractMeterState({ bidderTeam: 1, bid: 13, tricksWon: { 0: 1, 1: 4 } })).toMatchObject({
      label: "طلب الخصم",
      status: "broken",
      badge: "✕",
    });
  });

  it("يضمن خلوصًا آمنًا لأوراق الجانبين على عرض 360px بلا تصادم مع مقاعد الخصوم", () => {
    const metrics = computeInnerFeltSideClearance(360, 12);
    expect(metrics.innerFeltWidth).toBe(303);
    expect(metrics.leftCardEdge).toBeGreaterThanOrEqual(77);
    expect(metrics.clearancePx).toBeGreaterThanOrEqual(15);
    expect(metrics.leftCardEdge - TABLE_SIDE_SEAT_MAX_INTRUSION).toBeGreaterThanOrEqual(15);
  });
});

describe("Wave 1: شارة الطرنيب على الشريط الأيسر للبطاقة ومزامنة التحديد في المروحة", () => {
  it("PlayingCard يقبل isTrump ويعرض trumpBadge (★) فقط في أسفل اليسار قبل disabledOverlay دون خط جانبي أو مساس بـ cornerIndex", () => {
    const src = cardSource();
    expect(src).toMatch(/isTrump\?:\s*boolean/);
    expect(src).toContain("isTrump = false");

    // يعرض شارة النجمة فقط عند isTrump قبل disabledOverlay كي تخفت عند التعطيل، وبلا خط أصفر جانبي
    expect(src).not.toContain("trumpEdgeBar");
    const badgeRenderIdx = src.indexOf("style={styles.trumpBadge}");
    const disabledOverlayRenderIdx = src.search(/style=\{\[?styles\.disabledOverlay\b/);
    expect(badgeRenderIdx).toBeGreaterThan(-1);
    expect(disabledOverlayRenderIdx).toBeGreaterThan(-1);
    expect(badgeRenderIdx).toBeLessThan(disabledOverlayRenderIdx);
    expect(src).toMatch(/<Text style=\{styles\.trumpBadgeText\}>★<\/Text>/);

    // موضع الشارة أسفل اليسار (left: 4, bottom: 5) دون لمس الزاوية العلوية أو اليمنى
    const trumpBadgeStyle = src.match(/trumpBadge:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(trumpBadgeStyle).toContain('position: "absolute"');
    expect(trumpBadgeStyle).toContain("left: 4");
    expect(trumpBadgeStyle).toContain("bottom: 5");
    expect(trumpBadgeStyle).toContain("width: 13");
    expect(trumpBadgeStyle).toContain("height: 13");
    expect(trumpBadgeStyle).toContain("borderRadius: 6.5");
    expect(trumpBadgeStyle).toContain("backgroundColor: APP_COLORS.gold");
    expect(trumpBadgeStyle).not.toContain("top:");
    expect(trumpBadgeStyle).not.toContain("right:");

    // الحفاظ على عقد cornerIndex دون تعديل
    expect(src).toContain(
      'cornerIndex: { position: "absolute", top: 1, left: 3, alignItems: "flex-start", minWidth: 14 }',
    );
  });

  it("CurvedCardHand يقبل trumpSuit وonSelectedCardChange ويمرر isTrump لكلا المسارين ويصفّر التحديد عند الإعادة والرمي", () => {
    const src = cardFanSource();
    expect(src).toMatch(/trumpSuit\?:\s*Suit\s*\|\s*null/);
    expect(src).toMatch(/onSelectedCardChange\?:\s*\(card:\s*Card\s*\|\s*null\)\s*=>\s*void/);
    expect(src).toContain("trumpSuit = null");

    // تمرير isTrump لكلا مساري العرض (غير التفاعلي + التفاعلي عبر FanCardSlot)
    expect(src).toContain("isTrump={Boolean(trumpSuit && card.suit === trumpSuit)}");
    const matches = [...src.matchAll(/isTrump=\{Boolean\(trumpSuit && card\.suit === trumpSuit\)\}/g)];
    expect(matches).toHaveLength(2);
    const playingCardCalls = [...src.matchAll(/<PlayingCard[^]*?\/>/g)].map((m) => m[0]);
    expect(playingCardCalls).toHaveLength(2);
    for (const call of playingCardCalls) {
      expect(call).toMatch(/isTrump=/);
    }

    // مزامنة التحديد وإرسال null عند تغير الطول أو انتهاء الدور أو تأكيد الرمي
    expect(src).toMatch(/useEffect\(\(\) => \{\s*setSelectedCardId\(null\);\s*\}, \[cards\.length, dragEnabled\]\);/);
    expect(src).toMatch(
      /useEffect\(\(\) => \{\s*onSelectedCardChange\?\.\(cards\.find\(\(c\) => c\.id === selectedCardId\) \?\? null\);\s*\}, \[cards, onSelectedCardChange, selectedCardId\]\);/,
    );
    expect(src).toMatch(/handleConfirmedPlay[\s\S]*?setSelectedCardId\(null\);[\s\S]*?onSelectedCardChange\?\.\(null\);/);
  });
});

describe("Wave 1: ترقيات طاولة اللعب الحية (GameTable)", () => {
  it("يرسم ContractProgressMeter المدعوم بـ getContractMeterState أسفل الشريط العلوي وبألوان دلالية ونبضة Reanimated", () => {
    const src = tableSource();
    expect(src).toContain("getContractMeterState");
    expect(src).toContain("ContractProgressMeter");
    expect(src).toMatch(/const ContractProgressMeter = memo\(function ContractProgressMeter/);

    const hudIdx = src.indexOf("style={styles.topHudContainer}");
    const meterIdx = src.indexOf("<ContractProgressMeter");
    const woodIdx = src.indexOf("style={[styles.tableWoodFrame, isLightTableScreen && styles.tableWoodFrameLight]}");
    expect(hudIdx).toBeGreaterThan(-1);
    expect(meterIdx).toBeGreaterThan(hudIdx);
    expect(woodIdx).toBeGreaterThan(meterIdx);

    expect(src).toMatch(/contractMeterPill:\s*\{[^}]*height:\s*22/);
    expect(src).toContain("APP_COLORS.gold");
    expect(src).toContain("APP_COLORS.goldBright");
    expect(src).toContain("#4ADE80");
    expect(src).toContain("#FCA5A5");
    expect(src).toContain("meter.current");
    expect(src).toMatch(/currentTricks\s*>\s*prevCurrent\.current/);
  });

  it("ينقل شارة لطوش المقاعد الجانبية إلى زاوية الصورة الرمزية ويحكم خلوص أوراق الوسط", () => {
    const src = tableSource();
    expect(TRICK_AREA_WIDTH).toBe(204);
    expect(TRICK_SIDE_OFFSET).toBe(28);

    // نقل شارة لطوش الجانبين لزاوية الصورة الرمزية وتقييد عرض الاسم بـ 66px
    expect(src).toContain("sideAvatarBadge");
    expect(src).toContain("sideAvatarBadgeLeft");
    expect(src).toContain("sideAvatarBadgeRight");
    expect(src).toContain("nameRowSide");
    expect(src).toMatch(/nameRowSide:\s*\{[^}]*maxWidth:\s*66/);

    // إحداثيات منطقة اللمّة الدقيقة المتوافقة مع TRICK_AREA_WIDTH (204) وTRICK_SIDE_OFFSET (28)
    expect(src).toContain("TRICK_AREA_WIDTH");
    expect(src).toContain("TRICK_SIDE_OFFSET");
    expect(src).toMatch(/trickArea:\s*\{[^}]*width:\s*TRICK_AREA_WIDTH/);
    expect(src).toMatch(/trickArea:\s*\{[^}]*translateX:\s*-TRICK_AREA_WIDTH\s*\/\s*2/);
    expect(src).toContain("playLeft: { left: 28, top: 76 }");
    expect(src).toContain("playRight: { right: 28, top: 76 }");
    expect(src).toContain("playTop: { top: 34, left: 75 }");
    expect(src).toContain("playBottom: { bottom: 18, left: 75 }");
  });

  it("يعرض مقعد اللاعب البشري السفلي ويزيل شارة لطوشك المكررة ويوسّط دورك في اللعب ويمرر trumpSuit وonSelectedCardChange لمروحة الأوراق", () => {
    const src = tableSource();
    expect(src).not.toContain("لطوشك {tricksBySeat[0]}");
    expect(src).toContain('position="bottom"');
    expect(src).toContain("avatarSource={humanAvatarSource}");
    expect(src).toContain("humanTricksPillWin");
    expect(src).toContain("cardCountText: { color: APP_COLORS.moss, fontSize: 12,");
    expect(src).toMatch(/turnHintFar:\s*\{[^}]*zIndex:\s*40/);
    expect(src).not.toMatch(/turnHintFar:\s*\{[^}]*bottom:\s*8/);
    expect(src).toMatch(/turnHintFarPill:\s*\{[^}]*zIndex:\s*40/);
    expect(src).not.toMatch(/turnHintFarPill:\s*\{[^}]*bottom:\s*8/);

    expect(src).toContain("selectedHandCard");
    expect(src).toContain("setSelectedHandCard");
    expect(src).toContain("اضغط مجددًا لرمي ${cardLabel(selectedHandCard)}");
    expect(src).toMatch(/playHintPill:\s*\{[^}]*position:\s*"absolute"[^}]*bottom:\s*"100%"[^}]*marginBottom:\s*4/);

    expect(src).toContain("trumpSuit={trump}");
    expect(src).toContain("onSelectedCardChange={setSelectedHandCard}");
  });

  it("يُبرز ضربة القطع بشارة قطع! وحلقة متوسعة، وينبض هالة الفائز، ويحرّك بانر حسم العقد بلا إيموجي كأس", () => {
    const src = tableSource();
    expect(src).not.toContain("🏆");

    // ضربة القطع في TrickCard
    expect(src).toContain("isTrumpCut");
    expect(src).toContain("قطع!");
    expect(src).toContain("cutTag");
    expect(src).toContain("cutRing");
    expect(src).toMatch(/opacity:\s*cutTag\.value/);

    // نبض هالة المقعد الفائز عند trickResult
    expect(src).toContain("trickWinnerPulse");
    expect(src).toContain("isTrickWinner={state.phase === \"trickResult\" && state.lastTrick?.winnerId === 2}");
    expect(src).toContain("isTrickWinner={state.phase === \"trickResult\" && state.lastTrick?.winnerId === 3}");
    expect(src).toContain("isTrickWinner={state.phase === \"trickResult\" && state.lastTrick?.winnerId === 1}");
    expect(src).toContain("isTrickWinner={isHumanTrickWinner}");

    // بانر حسم العقد بنبضة تكبير 0.78 -> 1.04 -> 1 عبر withSequence وموسَّط فوق الطاولة
    expect(src).toContain("milestoneBanner");
    expect(src).toContain("0.78");
    expect(src).toContain("1.04");
    expect(src).toMatch(/milestoneScale\.value\s*=\s*withSequence\(/);
    const milestoneHostStyle = src.match(/milestoneBannerHost:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(milestoneHostStyle).toContain("top: 0");
    expect(milestoneHostStyle).toContain("bottom: 0");
    expect(milestoneHostStyle).toContain('alignItems: "center"');
    expect(milestoneHostStyle).toContain('justifyContent: "center"');
    expect(milestoneHostStyle).not.toContain("bottom: 18");
  });

  it("يحكم سرعة نبضة الفائز واستقرار تأثير بانر العقد وترتيب elevation على Android", () => {
    const src = tableSource();

    // 1. تمرير animationSpeed إلى PlayerSeat وضرب مدد trickWinnerPulse في motion
    const seatCalls = [...src.matchAll(/<PlayerSeat\b(?:(?!\/>)[\s\S])*\/>/g)].map((m) => m[0]);
    expect(seatCalls).toHaveLength(4);
    for (const call of seatCalls) {
      expect(call).toContain("animationSpeed={animationSpeed}");
    }
    const playerSeatSrc = src.slice(src.indexOf("const PlayerSeat = memo("), src.indexOf("function PersonaInfoCard("));
    expect(playerSeatSrc).toMatch(/animationSpeed\?:\s*AnimationSpeed/);
    expect(playerSeatSrc).toContain('const motion = animationSpeed === "هادئة" ? 1.25 : animationSpeed === "سريعة" ? 0.72 : 1;');
    expect(playerSeatSrc).toContain("duration: 200 * motion");
    expect(playerSeatSrc).toContain("duration: 240 * motion");
    expect(playerSeatSrc).toContain("duration: 220 * motion");
    expect(playerSeatSrc).toContain("duration: 320 * motion");
    expect(playerSeatSrc).toContain("duration: 140 * motion");
    expect(playerSeatSrc).toContain("}, [isTrickWinner, motion, trickWinnerPulse]);");

    // 2. استقرار تبعيات تأثير milestoneScale باستخدام isMilestoneVisible بدل كائن visibleMilestone
    expect(src).toContain("const isMilestoneVisible = Boolean(visibleMilestone);");
    expect(src).toContain("if (!isMilestoneVisible) return;");
    expect(src).toContain("}, [isMilestoneVisible, milestoneKey, milestoneMotion, milestoneScale]);");

    // 3. ترتيب elevation على Android: الحلقات بلا elevation خلف الصورة والشارة، مع pointerEvents="none" على الشارة
    const haloRingStyle = src.match(/haloRing:\s*\{[^}]+\}/)?.[0] ?? "";
    const turnAuraRingStyle = src.match(/turnAuraRing:\s*\{[^}]+\}/)?.[0] ?? "";
    const trickWinnerRingStyle = src.match(/trickWinnerRing:\s*\{[^}]+\}/)?.[0] ?? "";
    const avatarStyle = src.match(/avatar:\s*\{[^}]+\}/)?.[0] ?? "";
    const sideAvatarBadgeStyle = src.match(/sideAvatarBadge:\s*\{[^}]+\}/)?.[0] ?? "";

    expect(haloRingStyle).not.toContain("elevation:");
    expect(turnAuraRingStyle).not.toContain("elevation:");
    expect(trickWinnerRingStyle).not.toContain("elevation:");
    expect(avatarStyle).not.toContain("elevation:");

    const avatarZIndex = Number(avatarStyle.match(/zIndex:\s*(\d+)/)?.[1]);
    const badgeZIndex = Number(sideAvatarBadgeStyle.match(/zIndex:\s*(\d+)/)?.[1]);
    const badgeElevation = Number(sideAvatarBadgeStyle.match(/elevation:\s*(\d+)/)?.[1]);
    expect(avatarZIndex).toBeGreaterThan(0);
    expect(badgeZIndex).toBeGreaterThan(avatarZIndex);
    expect(badgeElevation).toBeGreaterThan(0);
    expect(playerSeatSrc).toMatch(/pointerEvents="none"[\s\S]*?styles\.sideAvatarBadge/);
  });
});
