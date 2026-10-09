import { simulateTrainingHand } from "./training-simulation-core";
import type { TrainingSimulationRequest, TrainingSimulationWorkerScope } from "./training-simulation-protocol";

const workerScope = globalThis as unknown as TrainingSimulationWorkerScope;

workerScope.onmessage = ({ data }: { data: TrainingSimulationRequest }) => {
  try {
    const fitness = simulateTrainingHand(data.input);
    workerScope.postMessage({ requestId: data.requestId, fitness });
  } catch (error) {
    workerScope.postMessage({
      requestId: data.requestId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
