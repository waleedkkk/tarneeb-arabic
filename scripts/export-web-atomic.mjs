import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function ensureWorldReadable(directory) {
  await chmod(directory, 0o755);
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await ensureWorldReadable(entryPath);
    } else if (entry.isFile()) {
      await chmod(entryPath, 0o644);
    }
  }
}

export async function atomicSwapDirectory({
  stagingDir,
  targetDir,
  backupDir,
  renameFn = rename,
  rmFn = rm,
  existsFn = existsSync,
}) {
  await rmFn(backupDir, { recursive: true, force: true });
  const hadTarget = existsFn(targetDir);
  if (hadTarget) {
    await renameFn(targetDir, backupDir);
  }
  try {
    await renameFn(stagingDir, targetDir);
  } catch (error) {
    if (hadTarget && existsFn(backupDir)) {
      try {
        await renameFn(backupDir, targetDir);
      } catch (rollbackError) {
        console.error("Failed to roll back backup web export directory:", rollbackError);
      }
    }
    throw error;
  }
  await rmFn(backupDir, { recursive: true, force: true });
}

function runCommand(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? "unknown"}): ${command} ${args.join(" ")}`);
  }
}

async function assertNonEmptyFile(filePath) {
  const info = await stat(filePath);
  if (!info.isFile() || info.size === 0) {
    throw new Error(`Required exported file missing or empty: ${filePath}`);
  }
}

async function exportWebAtomic() {
  const stagingName = "web-dist.next";
  const stagingDir = path.join(projectRoot, stagingName);
  const targetDir = path.join(projectRoot, "web-dist");
  const backupDir = path.join(projectRoot, "web-dist.prev");

  await rm(stagingDir, { recursive: true, force: true });
  try {
    runCommand("pnpm", ["exec", "expo", "export", "--platform", "web", "--output-dir", stagingName]);
    runCommand(process.execPath, ["scripts/build-training-worker.mjs", stagingName]);
    runCommand(process.execPath, ["scripts/optimize-web-html.mjs", stagingName]);
    runCommand(process.execPath, ["scripts/generate-precache-manifest.mjs", stagingName]);
    runCommand(process.execPath, ["scripts/compress-web-dist.mjs", stagingName]);

    await Promise.all([
      assertNonEmptyFile(path.join(stagingDir, "index.html")),
      assertNonEmptyFile(path.join(stagingDir, "index.html.br")),
      assertNonEmptyFile(path.join(stagingDir, "sw.js")),
      assertNonEmptyFile(path.join(stagingDir, "precache-manifest.json")),
      assertNonEmptyFile(path.join(stagingDir, "workers", "tarneeb-training.worker.js")),
    ]);

    await ensureWorldReadable(stagingDir);
    await atomicSwapDirectory({ stagingDir, targetDir, backupDir });
    console.log("Atomically exported web bundle to web-dist");
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  exportWebAtomic().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
