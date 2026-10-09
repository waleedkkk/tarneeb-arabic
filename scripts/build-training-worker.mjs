import { mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outputDir = path.join(projectRoot, "web-dist", "workers");
await mkdir(outputDir, { recursive: true });

await build({
  absWorkingDir: projectRoot,
  entryPoints: ["lib/tarneeb/training-simulation.worker.ts"],
  outfile: path.join(outputDir, "tarneeb-training.worker.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: ["es2022"],
  loader: { ".jpg": "empty", ".jpeg": "empty", ".png": "empty" },
  sourcemap: false,
  minify: true,
  legalComments: "none",
});

console.log("Built web training worker: web-dist/workers/tarneeb-training.worker.js");
