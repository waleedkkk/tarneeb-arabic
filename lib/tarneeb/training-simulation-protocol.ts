import type { TrainingSimulationInput } from "./training-simulation-core";

export interface TrainingSimulationRequest {
  requestId: number;
  input: TrainingSimulationInput;
}

export interface TrainingSimulationResponse {
  requestId: number;
  fitness?: number | null;
  error?: string;
}

export interface TrainingSimulationWorkerScope {
  onmessage: ((event: { data: TrainingSimulationRequest }) => void) | null;
  postMessage(message: TrainingSimulationResponse): void;
}
