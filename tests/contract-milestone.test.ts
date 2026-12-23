import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { getContractMilestone, isContractDecisiveTrick } from "../lib/tarneeb/contract-milestone";

describe("لحظة حسم العقد أثناء اللعب (getContractMilestone)", () => {
  it("طلبنا تحقق بجمع الطلب كاملًا → own-secured سار", () => {
    const m = getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 3 } });
    expect(m?.kind).toBe("own-secured");
    expect(m?.isGood).toBe(true);
  });

  it("كسرنا طلب الخصم (طلب 9، جمعنا 5) → opponent-broken سار", () => {
    const m = getContractMilestone({ bidderTeam: 1, bid: 9, tricksWon: { 0: 5, 1: 4 } });
    expect(m?.kind).toBe("opponent-broken");
    expect(m?.isGood).toBe(true);
  });

  it("طلبنا انكسر (طلب 8، الخصم جمع 6) → own-broken سيئ", () => {
    const m = getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 4, 1: 6 } });
    expect(m?.kind).toBe("own-broken");
    expect(m?.isGood).toBe(false);
  });

  it("الخصم ضمن طلبه (طلب 7، جمع 7) → opponent-secured سيئ", () => {
    const m = getContractMilestone({ bidderTeam: 1, bid: 7, tricksWon: { 0: 3, 1: 7 } });
    expect(m?.kind).toBe("opponent-secured");
    expect(m?.isGood).toBe(false);
  });

  it("لم يُحسم بعد → null", () => {
    expect(getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 5, 1: 4 } })).toBeNull();
    expect(getContractMilestone({ bidderTeam: 1, bid: 9, tricksWon: { 0: 3, 1: 3 } })).toBeNull();
  });

  it("الجولة مكتملة (13 لمّة) → null لأن شاشة النتيجة تغطيها", () => {
    expect(getContractMilestone({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 5 } })).toBeNull();
  });

  it("بلا طلب بعد → null", () => {
    expect(getContractMilestone({ bidderTeam: null, bid: null, tricksWon: { 0: 0, 1: 0 } })).toBeNull();
  });

  it("يحدد اللمّة التي حققت الطلب لأول مرة", () => {
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 8, 1: 3 }, trick: { leaderId: 0, leadSuit: "spades", plays: [], winnerId: 2 } })).toBe(true);
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 9, 1: 3 }, trick: { leaderId: 0, leadSuit: "spades", plays: [], winnerId: 2 } })).toBe(false);
  });

  it("يحدد اللمّة التي كسرت الطلب لأول مرة", () => {
    expect(isContractDecisiveTrick({ bidderTeam: 0, bid: 8, tricksWon: { 0: 4, 1: 6 }, trick: { leaderId: 1, leadSuit: "hearts", plays: [], winnerId: 1 } })).toBe(true);
  });

  it("مؤثر كسر العقد في TrickCard معزول عن دخول الورقة حتى لا يعيد رمي الورقة الفائزة ولا يكرر قطع!", () => {
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    const trickStart = tableSrc.indexOf("const TrickCard = memo(");
    const trickEnd = tableSrc.indexOf("const TRICK_TRAVEL =");
    const trickSrc = tableSrc.slice(trickStart, trickEnd);

    // تأثير دخول الورقة (progress.value = 0) لا يعتمد على contractDecisive
    expect(trickSrc).toContain("}, [card.id, cutRing, cutTag, impact, isTrumpCut, motion, progress]);");
    // تأثير حسم/كسر العقد في useEffect مستقل ويبدأ فور الإبراز (60ms) قبل سحب الورقة
    expect(trickSrc).toContain("}, [contractDecisive, contractDecisiveTone, contractGlow, contractShake, motion]);");
    expect(trickSrc).toContain("contractDecisiveTone === \"broken\"");
    // الاهتزاز يُطبّق على البطاقة نفسها (liftStyle) لا على الإطار فقط، مع هالة حمراء للكسر
    expect(trickSrc).toMatch(/const liftStyle = useAnimatedStyle\(\(\) => \(\{[\s\S]*?translateX:\s*contractShake\.value/);
    expect(trickSrc).toContain("styles.contractDecisiveGlowBroken");
    // عدم تكرار translateX في travelStyle
    const travelSlice = trickSrc.slice(trickSrc.indexOf("const travelStyle"), trickSrc.indexOf("const liftStyle"));
    expect(travelSlice.match(/translateX:/g)?.length).toBe(1);
    expect(travelSlice.match(/translateY:/g)?.length).toBe(1);
  });

  it("بانر خسارة الطلب ومؤشر العقد يتفاعلان بسلاسة بلا ومضة مبدئية ومع ربط المفتاح بمعرّف المباراة", () => {
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");

    expect(tableSrc).toContain("const milestoneScale = useSharedValue(0.78);");
    expect(tableSrc).toContain("const milestoneKey = milestone ? `${state.matchId}-${state.round}-${milestone.kind}` : null;");
    expect(tableSrc).toContain("milestoneShake");
    expect(tableSrc).toContain('meter.status === "broken" && prevStatus.current !== "broken"');
    expect(tableSrc).toContain("meterShake");
  });
});
