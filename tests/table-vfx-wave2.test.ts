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

