import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  PHASE_FADE_START_OPACITY,
  resolvePhaseFadeKey,
} from "../lib/tarneeb/phase-transition";
import type { GamePhase } from "../lib/tarneeb/types";

describe("منع الومضات السوداء أثناء اللعب وانتقالات أطوار الطاولة", () => {
  it("يثبّت مفتاح PhaseFadeFrame على match:live طوال المزايدة والطرنيب واللطشات الـ13 بلا أي تلاشي", () => {
    const roundSequence: GamePhase[] = ["bidding", "trump"];
    for (let trick = 0; trick < 13; trick += 1) {
      roundSequence.push("playing", "trickResult");
    }

    const keys = roundSequence.map((phase) => resolvePhaseFadeKey(phase, "done"));
    const uniqueKeys = new Set(keys);

    expect(uniqueKeys.size).toBe(1);
    expect(keys[0]).toBe("match:live");
  });

  it("يفصل فقط بين مراحل الشاشة الكبرى (الرئيسية ↔ الطاولة الحية ↔ شاشة النتيجة)", () => {
    expect(resolvePhaseFadeKey("home", "checking")).toBe("home:checking");
    expect(resolvePhaseFadeKey("home", "show")).toBe("home:welcome");
    expect(resolvePhaseFadeKey("home", "done")).toBe("home:main");
    expect(resolvePhaseFadeKey("bidding", "done")).toBe("match:live");
    expect(resolvePhaseFadeKey("trump", "done")).toBe("match:live");
    expect(resolvePhaseFadeKey("playing", "done")).toBe("match:live");
    expect(resolvePhaseFadeKey("trickResult", "done")).toBe("match:live");
    expect(resolvePhaseFadeKey("roundResult", "done")).toBe("match:result");
  });

  it("يبقي أرضية شفافية الانتقال مرتفعة (>= 0.85) ولا يسقط الشاشة إلى السواد (opacity 0)", () => {
    expect(PHASE_FADE_START_OPACITY).toBeGreaterThanOrEqual(0.85);
    expect(PHASE_FADE_START_OPACITY).toBeLessThan(1);

    const indexSrc = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    const phaseFadeStart = indexSrc.indexOf("function PhaseFadeFrame(");
    expect(phaseFadeStart).toBeGreaterThan(0);
    const phaseFadeSlice = indexSrc.slice(phaseFadeStart, phaseFadeStart + 1200);

    expect(phaseFadeSlice).toContain("cancelAnimation(opacity)");
    expect(phaseFadeSlice).toContain("opacity.value = PHASE_FADE_START_OPACITY");
    expect(phaseFadeSlice).not.toMatch(/opacity\.value\s*=\s*0\b/);
    expect(indexSrc).toContain("resolvePhaseFadeKey(state.phase, welcomeGateState)");
  });

  it("يوفر مسارًا متزامنًا لمكوّنات match-stage-bundle ويمنع إعادة قلب الأوراق في طور اختيار الطرنيب", () => {
    const indexSrc = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
    expect(indexSrc).toContain("let resolvedMatchStageBundle: MatchStageBundleModule | null = null;");
    expect(indexSrc).toContain("resolvedMatchStageBundle = mod;");
    expect(indexSrc).toContain("resolvedMatchStageBundle?.GameTable");
    expect(indexSrc).toContain("resolvedMatchStageBundle?.BiddingTableStage");

    const biddingStageSrc = readFileSync(
      join(process.cwd(), "components/tarneeb/bidding-table-stage.tsx"),
      "utf8",
    );
    expect(biddingStageSrc).toContain('dealFlip={phase === "bidding"}');
  });
});
