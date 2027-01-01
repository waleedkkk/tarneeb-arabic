/**
 * خيط عامل معزول (worker_threads) لتشغيل استدلال ONNX INT8 خارج حلقة أحداث Node.js.
 * يُحزم عبر esbuild إلى `dist/chat-semantic-worker.mjs`.
 */
import { parentPort } from "node:worker_threads";

type WorkerRequest =
  | { id: number; type: "init"; modelId: string; cacheDir: string }
  | { id: number; type: "embed"; texts: string[] }
  | { id: number; type: "ping" };

type ExtractorFn = (
  texts: string[],
  options: { pooling: "mean"; normalize: boolean },
) => Promise<{ data: Float32Array; dims: number[] }>;

let extractor: ExtractorFn | null = null;
let activeBackend: "onnx-cpu" | "onnx-wasm" | null = null;

function l2NormalizeInPlace(buffer: Float32Array, offset: number, dim: number): void {
  let sumSq = 0;
  for (let i = 0; i < dim; i += 1) {
    const v = buffer[offset + i];
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm <= 1e-12) return;
  for (let i = 0; i < dim; i += 1) {
    buffer[offset + i] /= norm;
  }
}

async function handleInit(modelId: string, cacheDir: string): Promise<"onnx-cpu" | "onnx-wasm"> {
  if (extractor && activeBackend) return activeBackend;
  const transformers = await import("@huggingface/transformers");
  transformers.env.cacheDir = cacheDir;
  transformers.env.allowLocalModels = true;
  if (transformers.env.backends?.onnx?.wasm) {
    transformers.env.backends.onnx.wasm.numThreads = 2;
  }

  const createPipe = async (device: "cpu" | "wasm") =>
    transformers.pipeline("feature-extraction", modelId, {
      dtype: "q8",
      device,
      session_options: {
        intraOpNumThreads: 2,
        interOpNumThreads: 1,
      },
    });

  try {
    extractor = (await createPipe("cpu")) as unknown as ExtractorFn;
    activeBackend = "onnx-cpu";
  } catch {
    extractor = (await createPipe("wasm")) as unknown as ExtractorFn;
    activeBackend = "onnx-wasm";
  }
  return activeBackend;
}

if (parentPort) {
  const port = parentPort;
  port.on("message", (msg: WorkerRequest) => {
    void (async () => {
      try {
        if (msg.type === "ping") {
          port.postMessage({ id: msg.id, ok: true });
          return;
        }
        if (msg.type === "init") {
          const backend = await handleInit(msg.modelId, msg.cacheDir);
          port.postMessage({ id: msg.id, ok: true, backend });
          return;
        }
        if (msg.type === "embed") {
          if (!extractor) {
            port.postMessage({ id: msg.id, ok: false, error: "WORKER_NOT_INITIALIZED" });
            return;
          }
          const output = await extractor(msg.texts, { pooling: "mean", normalize: true });
          const raw = output.data as Float32Array;
          const dim = output.dims[output.dims.length - 1] ?? 384;
          const count = msg.texts.length;
          const data = new Float32Array(count * dim);
          for (let i = 0; i < count; i += 1) {
            const srcOffset = i * dim;
            const dstOffset = i * dim;
            data.set(raw.subarray(srcOffset, srcOffset + dim), dstOffset);
            l2NormalizeInPlace(data, dstOffset, dim);
          }
          port.postMessage(
            { id: msg.id, ok: true, data, dim, count },
            [data.buffer],
          );
        }
      } catch (error) {
        const message = error instanceof Error ? error.message.slice(0, 180) : "ONNX worker error";
        port.postMessage({ id: msg.id, ok: false, error: message });
      }
    })();
  });
}
