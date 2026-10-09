import { simulateTrainingHand } from "./training-simulation-core";
import type { TrainingSimulationInput } from "./training-simulation-core";
export { TrainingSimulationCancelledError } from "./training-executor-errors";

/** الاختبارات فقط تستخدم النواة مباشرة؛ Metro يختار منفذ العامل .web أو .native داخل التطبيق. */
export function runTrainingSimulation(input: TrainingSimulationInput): Promise<number | null> {
  return Promise.resolve(simulateTrainingHand(input));
}

export function cancelTrainingSimulation(): void {
  // لا يوجد عامل في التنفيذ الافتراضي.
}
