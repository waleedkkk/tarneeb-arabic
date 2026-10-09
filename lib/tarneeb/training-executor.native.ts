import { Worker } from "@ammarahmed/react-native-workers";
import type { TrainingSimulationInput } from "./training-simulation-core";
import type { TrainingSimulationRequest, TrainingSimulationResponse } from "./training-simulation-protocol";
import { TrainingSimulationCancelledError } from "./training-executor-errors";

interface PendingRequest {
  resolve: (fitness: number | null) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

const WORKER_TIMEOUT_MS = 30_000;
let worker: Worker | null = null;
let nextRequestId = 1;
const pending = new Map<number, PendingRequest>();

function settleAll(error: Error): void {
  for (const entry of pending.values()) {
    clearTimeout(entry.timeout);
    entry.reject(error);
  }
  pending.clear();
}

function disposeWorker(error?: Error): void {
  const active = worker;
  worker = null;
  active?.terminate();
  if (error) settleAll(error);
}

function getWorker(): Worker {
  if (worker) return worker;
  // Babel plugin يحول المسار النسبي إلى worker bundle مستقل في التطوير والإنتاج.
  const created = new Worker("./training-simulation.worker", {
    name: "tarneeb-partner-training",
    maxHeapMb: 64,
  });
  created.onmessage = (event: MessageEvent<TrainingSimulationResponse>) => {
    const response = event.data;
    const entry = pending.get(response.requestId);
    if (!entry) return;
    clearTimeout(entry.timeout);
    pending.delete(response.requestId);
    if (response.error) entry.reject(new Error(response.error));
    else entry.resolve(response.fitness ?? null);
  };
  created.onerror = (event: ErrorEvent) => {
    const message = event.message || "Native training worker failed";
    disposeWorker(new Error(message));
  };
  worker = created;
  return created;
}

export async function runTrainingSimulation(input: TrainingSimulationInput): Promise<number | null> {
  try {
    const activeWorker = getWorker();
    const requestId = nextRequestId++;
    const request: TrainingSimulationRequest = { requestId, input };
    return await new Promise<number | null>((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(requestId);
        disposeWorker(new Error("Native training worker timed out"));
        reject(new Error("Native training worker timed out"));
      }, WORKER_TIMEOUT_MS);
      pending.set(requestId, { resolve, reject, timeout });
      try {
        activeWorker.postMessage(request);
      } catch (error) {
        clearTimeout(timeout);
        pending.delete(requestId);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  } catch (error) {
    if (error instanceof TrainingSimulationCancelledError) throw error;
    disposeWorker(error instanceof Error ? error : new Error(String(error)));
    throw error;
  }
}

export function cancelTrainingSimulation(): void {
  if (pending.size === 0) return;
  disposeWorker(new TrainingSimulationCancelledError());
}
