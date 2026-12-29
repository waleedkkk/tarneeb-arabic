import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  getActiveTrickStreak,
  getTrumpRevealMode,
} from "../lib/tarneeb/table-ux";

const root = process.cwd();
const readSource = (relPath: string) => readFileSync(join(root, relPath), "utf8");

function extractFunctionBlock(source: string, functionName: string): string {
  const marker = `function ${functionName}(`;
  const start = source.indexOf(marker);
  if (start === -1) return "";
  const nextFn = source.indexOf("\nfunction ", start + marker.length);
  const nextConstStyles = source.indexOf("\nconst styles =", start + marker.length);
  const candidates = [nextFn, nextConstStyles].filter((idx) => idx !== -1);
  const end = candidates.length > 0 ? Math.min(...candidates) : source.length;
  return source.slice(start, end);
}

describe("getActiveTrickStreak", () => {
  it("returns null when no tricks have been won yet", () => {
    expect(getActiveTrickStreak([])).toBeNull();
  });

  it("counts two consecutive team 0 tricks as not hot", () => {
    expect(getActiveTrickStreak([{ winnerId: 0 }, { winnerId: 2 }])).toEqual({
      team: 0,
      count: 2,
      isHot: false,
    });
  });

  it("marks three consecutive team 0 tricks at the tail as hot", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 1 },
        { winnerId: 0 },
        { winnerId: 2 },
        { winnerId: 0 },
      ]),
    ).toEqual({
      team: 0,
      count: 3,
      isHot: true,
    });
  });

  it("resets streak count when broken by team 1", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 0 },
        { winnerId: 2 },
        { winnerId: 0 },
        { winnerId: 3 },
      ]),
    ).toEqual({
      team: 1,
      count: 1,
      isHot: false,
    });
  });

  it("marks a team 1 streak of four tricks as hot", () => {
    expect(
      getActiveTrickStreak([
        { winnerId: 0 },
        { winnerId: 1 },
        { winnerId: 3 },
        { winnerId: 1 },
        { winnerId: 3 },
      ]),
    ).toEqual({
      team: 1,
      count: 4,
      isHot: true,
    });
  });
});

describe("getTrumpRevealMode", () => {
  it("returns full-burst when the human chooses trump in solo mode", () => {
    expect(getTrumpRevealMode(0, "solo")).toBe("full-burst");
  });

  it("returns crest-flash when an AI seat chose trump in solo mode", () => {
    expect(getTrumpRevealMode(2, "solo")).toBe("crest-flash");
  });

  it("returns full-burst in localRoom mode regardless of bidder seat", () => {
    expect(getTrumpRevealMode(2, "localRoom")).toBe("full-burst");
  });

  it("returns full-burst when bidderSeat is null", () => {
    expect(getTrumpRevealMode(null, "solo")).toBe("full-burst");
  });
});

describe("CelebrationParticles contract", () => {
  it("exports CelebrationVariant and CelebrationParticles with non-interactive overlay", () => {
    const src = readSource("components/tarneeb/celebration-particles.tsx");
    expect(src).toContain('export type CelebrationVariant = "victory" | "levelUp" | "contract13"');
    expect(src).toContain("export function CelebrationParticles(");
    expect(src).toContain("active: boolean");
    expect(src).toContain("variant: CelebrationVariant");
    expect(src).toContain("animationSpeed?: AnimationSpeed");
    expect(src).toContain("triggerKey?: string");
    expect(src).toContain('pointerEvents="none"');
    expect(src).toContain("StyleSheet.absoluteFillObject");
    expect(src).toContain("APP_COLORS");
    expect(src).toContain("if (!visible) return null");
  });

  it("defines a deterministic 18-particle burst with royal glyphs and gold dots", () => {
    const src = readSource("components/tarneeb/celebration-particles.tsx");
    expect(src).not.toContain("Math.random");
    const specMatch = src.match(/const\s+PARTICLE_SPECS\b[\s\S]*?\n\];/);
    expect(specMatch).not.toBeNull();
    const specBlock = specMatch![0];
    const entries = specBlock.match(/\{[^{}]+\}/g) ?? [];
    expect(entries).toHaveLength(18);
    for (const glyph of ["✦", "♠", "♥", "♣", "♦"]) {
      expect(specBlock).toContain(`"${glyph}"`);
    }
    expect(specBlock).toContain('"dot"');
  });

  it("runs a single-shot ~1800ms * motion Reanimated trajectory without infinite loops", () => {
    const src = readSource("components/tarneeb/celebration-particles.tsx");
    expect(src).toContain("1800");
    expect(src).toContain("withTiming");
    expect(src).toContain("cancelAnimation");
    expect(src).toContain("triggerKey");
    expect(src).toContain("1.25");
    expect(src).toContain("0.72");
    expect(src).not.toContain("withRepeat");
    expect(src).toContain("clearTimeout");
  });

  it("mounts CelebrationParticles in RoundResult gated by showVictoryParticles && !celebration", () => {
    const indexSrc = readSource("app/(tabs)/index.tsx");
    const roundResult = extractFunctionBlock(indexSrc, "RoundResult");
    expect(roundResult).not.toBe("");
    expect(roundResult).toContain("const { celebration } = useProgression()");
    expect(roundResult).toMatch(
      /const\s+showVictoryParticles\s*=\s*isMatchVictory\s*\|\|\s*\(summary\.bid\s*===\s*13\s*&&\s*summary\.madeContract\s*&&\s*summary\.bidderTeam\s*===\s*0\)/,
    );
    const jsxTag = roundResult.match(/<CelebrationParticles[\s\S]*?\/>/)?.[0] ?? "";
    expect(jsxTag).toContain("active={showVictoryParticles && !celebration}");
    expect(jsxTag).toContain('variant={isMatchVictory ? "victory" : "contract13"}');
    expect(jsxTag).toContain("animationSpeed={game.settings.animationSpeed}");
    expect(jsxTag).toContain("triggerKey={resultAnimKey}");
  });

  it("mounts CelebrationParticles in LevelUpModal behind the modal card", () => {
    const modalSrc = readSource("components/tarneeb/level-up-modal.tsx");
    const levelUpModal = extractFunctionBlock(modalSrc, "LevelUpModal");
    expect(levelUpModal).not.toBe("");
    const particlesIdx = levelUpModal.indexOf("<CelebrationParticles");
    const cardIdx = levelUpModal.indexOf("styles.card");
    expect(particlesIdx).toBeGreaterThan(-1);
    expect(cardIdx).toBeGreaterThan(particlesIdx);
    const jsxTag = levelUpModal.match(/<CelebrationParticles[\s\S]*?\/>/)?.[0] ?? "";
    expect(jsxTag).toContain("active={Boolean(celebration)}");
    expect(jsxTag).toContain('variant="levelUp"');
  });
});

describe("Table dramatic VFX wave 2 contracts", () => {
  const tableSrc = () => readSource("components/tarneeb/table.tsx");

  it("TrumpRevealBurst consumes getTrumpRevealMode, triggers once per round trump, skips center bloom for crest-flash, and pulses crestShield with crestFlashStyle", () => {
    const src = tableSrc();
    expect(src).toContain("getTrumpRevealMode");
    expect(src).toContain("getTrumpRevealMode(state.bidding.highestBidder, state.matchMode)");
    expect(src).toContain("`${state.matchId}-${state.round}-${trump}`");
    expect(src).toMatch(/const TrumpRevealBurst = memo\(function TrumpRevealBurst/);
    expect(src).toContain("<TrumpRevealBurst");
    expect(src).toContain('mode === "crest-flash"');
    expect(src).toContain("crestFlashStyle");

    const burstStart = src.indexOf("const TrumpRevealBurst = memo(");
    const burstEnd = src.indexOf("const CUT_SPARK_ANGLES");
    expect(burstStart).toBeGreaterThan(-1);
    const burstSrc = src.slice(burstStart, burstEnd > burstStart ? burstEnd : src.indexOf("const styles ="));
    expect(burstSrc).toContain('pointerEvents="none"');
    expect(burstSrc).toContain('mode === "crest-flash"');
    expect(burstSrc).toContain("cancelAnimation");
    expect(burstSrc).toContain("clearTimeout");

    const burstHostStyle = src.match(/trumpRevealHost:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(burstHostStyle).toContain('top: "20%"');

    const crestFn = extractFunctionBlock(src, "TrumpCrestShield");
    expect(crestFn).toContain("crestFlashStyle");
    expect(crestFn).toContain('pointerEvents="none"');
  });

  it("TrumpCutImpact renders dual shockwave rings and 6 diamond sparks on isTrumpCut and thumps trickArea ±2.5px via trumpCutPulseKey", () => {
    const src = tableSrc();
    expect(src).toMatch(/const TrumpCutImpact = memo\(function TrumpCutImpact/);
    expect(src).toContain("<TrumpCutImpact");
    expect(src).toContain("trumpCutPulseKey");
    expect(src).toContain("trickAreaThumpStyle");

    const sparkSectionStart = src.indexOf("const CUT_SPARK_ANGLES");
    const impactStart = src.indexOf("const TrumpCutImpact = memo(");
    const impactEnd = src.indexOf("const FloatingTrickGain = memo(");
    expect(sparkSectionStart).toBeGreaterThan(-1);
    expect(impactStart).toBeGreaterThan(sparkSectionStart);
    const sparkSrc = src.slice(sparkSectionStart, impactStart);
    const impactSrc = src.slice(impactStart, impactEnd > impactStart ? impactEnd : src.indexOf("const styles ="));
    expect(impactSrc).toContain('pointerEvents="none"');
    expect(impactSrc).toContain("trumpCutShockRingOuter");
    expect(impactSrc).toContain("trumpCutShockRingInner");
    expect(impactSrc).toContain("CUT_SPARK_ANGLES");
    expect(impactSrc).toContain("0.75");
    expect(impactSrc).toContain("0.73");
    expect(impactSrc).toContain("0.9");
    expect(impactSrc).toContain("480 * motion");
    expect(impactSrc).toContain("cancelAnimation");

    const sparkAngles = src.match(/const CUT_SPARK_ANGLES = \[([^\]]+)\]/);
    expect(sparkAngles).not.toBeNull();
    expect(sparkAngles![1].split(",").map((v) => v.trim()).filter(Boolean)).toHaveLength(6);

    const sparkStyle = src.match(/trumpCutSpark:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(sparkStyle).not.toBe("");
    expect(sparkSrc).toContain('"45deg"');

    // TrickCard preserves PR #35 split and renders TrumpCutImpact under isTrumpCut
    const trickStart = src.indexOf("const TrickCard = memo(");
    const trickEnd = src.indexOf("const TRICK_TRAVEL =");
    const trickSrc = src.slice(trickStart, trickEnd);
    expect(trickSrc).toContain("}, [card.id, cutRing, cutTag, impact, isTrumpCut, motion, progress]);");
    expect(trickSrc).toContain("}, [contractDecisive, contractDecisiveTone, contractGlow, contractShake, motion]);");
    expect(trickSrc).toMatch(/\{isTrumpCut && \([\s\S]*?<TrumpCutImpact/);

    // Subtle ±2.5px (180ms * motion) micro-thump inside trickArea while preserving styles.trickArea}
    expect(src).toContain("-2.5");
    expect(src).toContain("2.5");
    expect(src).toContain("180 * milestoneMotion");
    expect(src).toContain("<View style={styles.trickArea}>");
    expect(src).toContain("styles.trickAreaMotion, trickAreaThumpStyle");
    expect(src).toContain("transform: [{ translateX: trickAreaThump.value }]");
    expect(src).toContain("didInitTrumpCutRef");
  });

  it("FloatingTrickGain displays +1 gliding from trick center toward winnerId with pointerEvents none", () => {
    const src = tableSrc();
    expect(src).toMatch(/const FloatingTrickGain = memo\(function FloatingTrickGain/);
    expect(src).toContain("<FloatingTrickGain");
    expect(src).toContain("state.lastTrick?.winnerId");
    expect(src).toContain("FLOATING_GAIN_TARGETS");

    const gainStart = src.indexOf("const FloatingTrickGain = memo(");
    const gainEnd = src.indexOf("const TrickCard = memo(");
    expect(gainStart).toBeGreaterThan(-1);
    const gainSrc = src.slice(gainStart, gainEnd > gainStart ? gainEnd : src.indexOf("const styles ="));
    expect(gainSrc).toContain('pointerEvents="none"');
    expect(gainSrc).toContain("+1");
    expect(gainSrc).toContain("FLOATING_GAIN_TARGETS[winnerId]");
    expect(gainSrc).toContain("cancelAnimation");
    expect(gainSrc).toContain("clearTimeout");

    const targetsMatch = src.match(/const FLOATING_GAIN_TARGETS = \{[\s\S]*?\} as const;/);
    expect(targetsMatch).not.toBeNull();
    for (const seat of ["0:", "1:", "2:", "3:"]) {
      expect(targetsMatch![0]).toContain(seat);
    }

    const pillStyle = src.match(/floatingGainPill:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(pillStyle).toContain("elevation: 14");
  });

  it("PlayerSeat renders leader chip ◈ and warm hot-streak halo ring without elevation or nameRowSide shrinkage", () => {
    const src = tableSrc();
    expect(src).toContain("getActiveTrickStreak");
    expect(src).toContain("getActiveTrickStreak(state.matchLog?.tricks ?? [])");

    const seatCalls = [...src.matchAll(/<PlayerSeat\b(?:(?!\/>)[\s\S])*\/>/g)].map((m) => m[0]);
    expect(seatCalls).toHaveLength(4);
    for (const [idx, seat] of ([2, 3, 1, 0] as const).entries()) {
      expect(seatCalls[idx]).toContain(`isLeader={state.phase === "playing" && state.trick.leaderId === ${seat}}`);
      expect(seatCalls[idx]).toContain(`isHotStreak={Boolean(trickStreak?.isHot && teamOf(${seat}) === trickStreak.team)}`);
    }

    const playerSeatSrc = src.slice(src.indexOf("const PlayerSeat = memo("), src.indexOf("function PersonaInfoCard("));
    expect(playerSeatSrc).toMatch(/isLeader\?:\s*boolean/);
    expect(playerSeatSrc).toMatch(/isHotStreak\?:\s*boolean/);
    expect(playerSeatSrc).toContain("◈");
    expect(playerSeatSrc).toContain("hotStreakRing");
    expect(playerSeatSrc).toContain("leaderChip");
    expect(playerSeatSrc).toContain("cancelAnimation(hotStreakPulse)");

    // Keep leader chip inside avatarWrapper so nameRowSide keeps its full 66px budget
    const avatarWrapEnd = playerSeatSrc.indexOf("styles.seatInfoRow");
    const leaderChipIdx = playerSeatSrc.indexOf("styles.leaderChip");
    expect(leaderChipIdx).toBeGreaterThan(-1);
    expect(leaderChipIdx).toBeLessThan(avatarWrapEnd);

    // No elevation on ring layers or avatar (preserves Android z-order contract)
    const hotStreakRingStyle = src.match(/hotStreakRing:\s*\{[^}]+\}/)?.[0] ?? "";
    expect(hotStreakRingStyle).not.toBe("");
    expect(hotStreakRingStyle).not.toContain("elevation:");
    expect(src).toMatch(/nameRowSide:\s*\{[^}]*maxWidth:\s*66/);
    expect(playerSeatSrc).toMatch(/pointerEvents="none"[\s\S]*?styles\.hotStreakRing/);
    expect(playerSeatSrc).toMatch(/pointerEvents="none"[\s\S]*?styles\.leaderChip/);
  });
});
