import { describe, expect, it } from "vitest";
import { chooseAiCard } from "../lib/tarneeb/ai";
import { createReplay, parseReplay, recordReplayDecision, replayCardOutput, serializeReplay, verifyReplay } from "../lib/tarneeb/ai-replay";
import { compareBenchmarkReports, runBenchmark } from "../lib/tarneeb/benchmark";
import { createBenchmarkScenarios } from "../lib/tarneeb/benchmark/scenarios";

describe("Replay الحتمي واكتشاف التراجعات", () => {
  it("يعيد التحقق من القرار نفسه دون تسجيل اليد أو معلومات مخفية", () => {
    const scenario = createBenchmarkScenarios(19)[0];
    const state = scenario.state;
    const card = chooseAiCard(state, scenario.playerId, "خبير", "متوازن", undefined, { seed: 19 });
    let replay = createReplay({ matchId: state.matchId, matchSeed: 19, generation: 2, personaId: "benchmark", benchmarkVersion: 1 });
    replay = recordReplayDecision(replay, state, scenario.playerId, "card", replayCardOutput(card), 19);
    const restored = parseReplay(serializeReplay(replay));
    const verification = verifyReplay(restored, [state], [replayCardOutput(card)]);
    expect(verification.deterministic).toBe(true);
    expect(serializeReplay(replay)).not.toContain('"hand"');
    expect(serializeReplay(replay)).not.toContain("players");
  });

  it("يكتشف تغير الحالة أو المخرج في Replay", () => {
    const scenario = createBenchmarkScenarios(21)[0];
    const card = chooseAiCard(scenario.state, scenario.playerId, "خبير", "متوازن");
    const replay = recordReplayDecision(createReplay({ matchId: scenario.state.matchId, matchSeed: 21, generation: 1, personaId: "benchmark", benchmarkVersion: 1 }), scenario.state, scenario.playerId, "card", replayCardOutput(card));
    const verification = verifyReplay(replay, [{ ...scenario.state, sequence: scenario.state.sequence + 1 }], ["wrong-output"]);
    expect(verification.deterministic).toBe(false);
    expect(verification.mismatches.map((item) => item.reason)).toEqual(expect.arrayContaining(["state", "output"]));
  });

  it("يقارن تقارير الجيلين ويرفض التراجع في التعاون", () => {
    const previous = runBenchmark({ seed: 33, personaId: "walid", generation: 1 });
    const current = { ...previous, partnerProtectionRate: Math.max(0, previous.partnerProtectionRate - 0.2) };
    const result = compareBenchmarkReports(previous, current);
    expect(result.comparable).toBe(true);
    expect(result.accepted).toBe(false);
    expect(result.regressions.some((item) => item.kind === "partner-cooperation")).toBe(true);
  });
});
