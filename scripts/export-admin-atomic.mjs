import { rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { buildAdminWeb } from "./build-admin-web.mjs";
import { precompressWebDirectory } from "./compress-web-dist.mjs";
import { atomicSwapDirectory, ensureWorldReadable } from "./export-web-atomic.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function assertNonEmptyFile(filePath) {
  const info = await stat(filePath);
  if (!info.isFile() || info.size === 0) {
    throw new Error(`Required admin export file missing or empty: ${filePath}`);
  }
}

async function exportAdminAtomic() {
  const stagingName = "admin-dist.next";
  const stagingDir = path.join(projectRoot, stagingName);
  const targetDir = path.join(projectRoot, "admin-dist");
  const backupDir = path.join(projectRoot, "admin-dist.prev");

  await rm(stagingDir, { recursive: true, force: true });
  try {
    const manifest = await buildAdminWeb(stagingName);
    await Promise.all([
      assertNonEmptyFile(path.join(stagingDir, "index.html")),
      assertNonEmptyFile(path.join(stagingDir, "admin-build-manifest.json")),
      assertNonEmptyFile(path.join(stagingDir, manifest.entryJs)),
    ]);
    await precompressWebDirectory(stagingDir);
    await ensureWorldReadable(stagingDir);
    await atomicSwapDirectory({ stagingDir, targetDir, backupDir });
    console.log(
      `Atomically exported standalone admin bundle to admin-dist (${(manifest.initialJsGzipBytes / 1024).toFixed(1)} KB initial gzip)`,
    );
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  exportAdminAtomic().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
