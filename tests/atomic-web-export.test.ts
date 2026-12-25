import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { rename } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

type ExportWebAtomicModule = {
  atomicSwapDirectory: (options: {
    stagingDir: string;
    targetDir: string;
    backupDir: string;
    renameFn?: (from: string, to: string) => Promise<void>;
    rmFn?: typeof import("node:fs/promises").rm;
    existsFn?: typeof existsSync;
  }) => Promise<void>;
  ensureWorldReadable: (directory: string) => Promise<void>;
};

const root = process.cwd();
const scriptPath = join(root, "scripts", "export-web-atomic.mjs");
const ciWorkflow = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");
const fastDeployWorkflow = readFileSync(join(root, ".github", "workflows", "fast-deploy.yml"), "utf8");
const accountController = readFileSync(join(root, "hooks", "useAccountController.ts"), "utf8");
const tempDirs: string[] = [];

async function loadExportModule(): Promise<ExportWebAtomicModule> {
  const moduleUrl = pathToFileURL(scriptPath).href;
  return (await import(moduleUrl)) as ExportWebAtomicModule;
}

function makeWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "tarneeb-atomic-export-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("atomic web export and deploy contracts", () => {
  it("swaps staging into target cleanly and removes backup directory", async () => {
    const { atomicSwapDirectory } = await loadExportModule();
    const base = makeWorkspace();
    const targetDir = join(base, "web-dist");
    const stagingDir = join(base, "web-dist.next");
    const backupDir = join(base, "web-dist.prev");

    mkdirSync(targetDir, { recursive: true });
    writeFileSync(join(targetDir, "index.html"), "old-shell");
    mkdirSync(stagingDir, { recursive: true });
    writeFileSync(join(stagingDir, "index.html"), "new-shell");
    mkdirSync(backupDir, { recursive: true });
    writeFileSync(join(backupDir, "stale.txt"), "stale");

    await atomicSwapDirectory({ stagingDir, targetDir, backupDir });

    expect(readFileSync(join(targetDir, "index.html"), "utf8")).toBe("new-shell");
    expect(existsSync(stagingDir)).toBe(false);
    expect(existsSync(backupDir)).toBe(false);
  });

  it("creates target directly when no previous export exists", async () => {
    const { atomicSwapDirectory } = await loadExportModule();
    const base = makeWorkspace();
    const targetDir = join(base, "web-dist");
    const stagingDir = join(base, "web-dist.next");
    const backupDir = join(base, "web-dist.prev");

    mkdirSync(stagingDir, { recursive: true });
    writeFileSync(join(stagingDir, "index.html"), "fresh-shell");

    await atomicSwapDirectory({ stagingDir, targetDir, backupDir });

    expect(readFileSync(join(targetDir, "index.html"), "utf8")).toBe("fresh-shell");
    expect(existsSync(stagingDir)).toBe(false);
    expect(existsSync(backupDir)).toBe(false);
  });

  it("rolls back backup directory when promoting staging fails", async () => {
    const { atomicSwapDirectory } = await loadExportModule();
    const base = makeWorkspace();
    const targetDir = join(base, "web-dist");
    const stagingDir = join(base, "web-dist.next");
    const backupDir = join(base, "web-dist.prev");

    mkdirSync(targetDir, { recursive: true });
    writeFileSync(join(targetDir, "index.html"), "live-shell");
    mkdirSync(stagingDir, { recursive: true });
    writeFileSync(join(stagingDir, "index.html"), "broken-shell");

    const failingRename = async (from: string, to: string) => {
      if (from === stagingDir && to === targetDir) {
        throw new Error("simulated rename failure");
      }
      await rename(from, to);
    };

    await expect(
      atomicSwapDirectory({ stagingDir, targetDir, backupDir, renameFn: failingRename }),
    ).rejects.toThrow("simulated rename failure");

    expect(readFileSync(join(targetDir, "index.html"), "utf8")).toBe("live-shell");
    expect(existsSync(stagingDir)).toBe(true);
    expect(existsSync(backupDir)).toBe(false);
  });

  it("normalizes directory and file permissions for Nginx serving", async () => {
    const { ensureWorldReadable } = await loadExportModule();
    const base = makeWorkspace();
    const nestedDir = join(base, "workers");
    const nestedFile = join(nestedDir, "tarneeb-training.worker.js");

    mkdirSync(nestedDir, { recursive: true });
    writeFileSync(nestedFile, "self.onmessage = () => {};");
    chmodSync(base, 0o700);
    chmodSync(nestedDir, 0o700);
    chmodSync(nestedFile, 0o600);

    await ensureWorldReadable(base);

    expect(statSync(base).mode & 0o777).toBe(0o755);
    expect(statSync(nestedDir).mode & 0o777).toBe(0o755);
    expect(statSync(nestedFile).mode & 0o777).toBe(0o644);
  });

  it("uses pnpm export:web:atomic and excludes staging dirs in deploy workflows", () => {
    const atomicCallsInCi = ciWorkflow.match(/docker compose run -T --rm --no-deps tarneeb-app pnpm export:web:atomic <\/dev\/null/g) ?? [];
    expect(atomicCallsInCi).toHaveLength(2);
    expect(ciWorkflow).not.toMatch(/tarneeb-app pnpm export:web <\/dev\/null/);
    expect(ciWorkflow.match(/--exclude='web-dist\.next\/'/g) ?? []).toHaveLength(3);
    expect(ciWorkflow.match(/--exclude='web-dist\.prev\/'/g) ?? []).toHaveLength(3);
    expect(ciWorkflow.match(/docker compose run -T --rm --no-deps tarneeb-app pnpm export:admin:atomic <\/dev\/null/g) ?? []).toHaveLength(3);
    expect(ciWorkflow.match(/--exclude='admin-dist\.next\/'/g) ?? []).toHaveLength(3);
    expect(ciWorkflow.match(/--exclude='admin-dist\.prev\/'/g) ?? []).toHaveLength(3);

    expect(fastDeployWorkflow).toContain("tarneeb-app pnpm export:web:atomic </dev/null");
    expect(fastDeployWorkflow).toContain("--exclude='web-dist.next/'");
    expect(fastDeployWorkflow).toContain("--exclude='web-dist.prev/'");
  });

  it("guards account cloud mutations against guest-mode web requests", () => {
    const guardMatches = accountController.match(/if \(!snapshot\.user \|\| \(!sessionToken && Platform\.OS !== "web"\)\)/g) ?? [];
    expect(guardMatches).toHaveLength(3);
    expect(accountController).toContain('if (snapshot.user && (sessionToken || Platform.OS === "web"))');
  });
});
