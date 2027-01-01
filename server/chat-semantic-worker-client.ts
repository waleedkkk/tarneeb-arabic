/**
 * عميل جسر `worker_threads` للمصنّف الدلالي ONNX مع مهلة زمنية واستعادة تلقائية بعد التعطّل.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

type WorkerReply = {
  id: number;
  ok: boolean;
  backend?: "onnx-cpu" | "onnx-wasm";
  data?: Float32Array;
  dim?: number;
  count?: number;
  error?: string;
};

interface PendingCall {
  resolve: (value: WorkerReply) => void;
  reject: (reason: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface OnnxWorkerClientOptions {
  workerScriptPath: string;
  modelId: string;
  cacheDir: string;
  initTimeoutMs?: number;
  embedTimeoutMs?: number;
  maxRestarts?: number;
}

export interface OnnxWorkerStats {
  isolated: boolean;
  alive: boolean;
  restarts: number;
  backend: "onnx-cpu" | "onnx-wasm" | null;
}

export interface OnnxWorkerClient {
  init: () => Promise<"onnx-cpu" | "onnx-wasm">;
  embed: (texts: readonly string[]) => Promise<Float32Array[]>;
  dispose: () => Promise<void>;
  getStats: () => OnnxWorkerStats;
}

export function resolveSemanticWorkerScriptPath(customPath?: string): string | null {
  const candidates: string[] = [];
  if (customPath) candidates.push(path.resolve(customPath));
  try {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.resolve(dir, "chat-semantic-worker.mjs"));
    candidates.push(path.resolve(dir, "../dist/chat-semantic-worker.mjs"));
  } catch {
    // تجاهل بيئات بدون import.meta.url قياسي.
  }
  candidates.push(path.resolve(process.cwd(), "dist/chat-semantic-worker.mjs"));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // تجاهل أخطاء الصلاحيات/المسار.
    }
  }
  return null;
}

export function createOnnxWorkerClient(options: OnnxWorkerClientOptions): OnnxWorkerClient {
  const initTimeoutMs = options.initTimeoutMs ?? 45_000;
  const embedTimeoutMs = options.embedTimeoutMs ?? 3_000;
  const maxRestarts = options.maxRestarts ?? 3;

  let worker: Worker | null = null;
  let nextId = 1;
  let disposed = false;
  let restarts = 0;
  let hasSpawnedOnce = false;
  let backend: "onnx-cpu" | "onnx-wasm" | null = null;
  let initPromise: Promise<"onnx-cpu" | "onnx-wasm"> | null = null;
  const pending = new Map<number, PendingCall>();

  function rejectAllPending(reason: Error) {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(reason);
    }
    pending.clear();
  }

  function detachWorker(target: Worker, reason: Error, countAsCrash: boolean) {
    if (worker === target) {
      worker = null;
      backend = null;
      initPromise = null;
    }
    rejectAllPending(reason);
    if (countAsCrash && !disposed && hasSpawnedOnce) {
      restarts += 1;
    }
  }

  function ensureWorker(): Worker {
    if (disposed) {
      throw new Error("WORKER_DISPOSED");
    }
    if (worker) return worker;
    if (restarts > maxRestarts) {
      throw new Error("WORKER_MAX_RESTARTS_EXCEEDED");
    }
    const created = new Worker(options.workerScriptPath);
    hasSpawnedOnce = true;
    created.on("message", (reply: WorkerReply) => {
      const entry = pending.get(reply.id);
      if (!entry) return;
      pending.delete(reply.id);
      clearTimeout(entry.timer);
      if (reply.ok) {
        entry.resolve(reply);
      } else {
        entry.reject(new Error(reply.error || "WORKER_ERROR"));
      }
    });
    created.on("error", (err) => {
      detachWorker(created, err instanceof Error ? err : new Error("WORKER_ERROR"), true);
    });
    created.on("exit", (code) => {
      if (worker === created) {
        const crashed = !disposed && code !== 0;
        detachWorker(created, new Error(`WORKER_EXIT_${code}`), crashed);
      }
    });
    worker = created;
    return created;
  }

  function callWorker(
    message: Record<string, unknown>,
    timeoutMs: number,
    timeoutErrorMessage: string,
    terminateOnTimeout = false,
  ): Promise<WorkerReply> {
    const activeWorker = ensureWorker();
    const id = nextId++;
    return new Promise<WorkerReply>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(timeoutErrorMessage));
        if (terminateOnTimeout && worker === activeWorker) {
          detachWorker(activeWorker, new Error(timeoutErrorMessage), true);
          void activeWorker.terminate().catch(() => undefined);
        }
      }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      try {
        activeWorker.postMessage({ id, ...message });
      } catch (err) {
        pending.delete(id);
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error("WORKER_POST_FAILED"));
      }
    });
  }

  async function init(): Promise<"onnx-cpu" | "onnx-wasm"> {
    if (backend && worker) return backend;
    if (initPromise) return initPromise;
    initPromise = (async () => {
      try {
        const reply = await callWorker(
          { type: "init", modelId: options.modelId, cacheDir: options.cacheDir },
          initTimeoutMs,
          "WORKER_INIT_TIMEOUT",
          true,
        );
        backend = reply.backend === "onnx-wasm" ? "onnx-wasm" : "onnx-cpu";
        return backend;
      } finally {
        initPromise = null;
      }
    })();
    return initPromise;
  }

  async function embed(texts: readonly string[]): Promise<Float32Array[]> {
    if (texts.length === 0) return [];
    if (!worker || !backend) {
      await init();
    }
    const reply = await callWorker(
      { type: "embed", texts: Array.from(texts) },
      embedTimeoutMs,
      "SEMANTIC_TIMEOUT",
      true,
    );
    const data = reply.data;
    const dim = reply.dim ?? 0;
    const count = reply.count ?? texts.length;
    if (!(data instanceof Float32Array) || dim <= 0) {
      throw new Error("WORKER_INVALID_EMBEDDING");
    }
    const vectors: Float32Array[] = [];
    for (let i = 0; i < count; i += 1) {
      const slice = new Float32Array(dim);
      slice.set(data.subarray(i * dim, (i + 1) * dim));
      vectors.push(slice);
    }
    return vectors;
  }

  async function dispose(): Promise<void> {
    disposed = true;
    const active = worker;
    worker = null;
    backend = null;
    initPromise = null;
    rejectAllPending(new Error("WORKER_DISPOSED"));
    if (active) {
      await active.terminate().catch(() => undefined);
    }
  }

  function getStats(): OnnxWorkerStats {
    return {
      isolated: true,
      alive: Boolean(worker && !disposed),
      restarts,
      backend,
    };
  }

  return { init, embed, dispose, getStats };
}
