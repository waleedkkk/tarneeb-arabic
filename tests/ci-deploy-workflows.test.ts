import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const classifierScript = join(root, "scripts/classify-deploy-mode.sh");

function readWorkflow(name: string): string {
  return readFileSync(join(root, ".github/workflows", name), "utf8");
}

function classify(event: string, input: string): string {
  return execFileSync("bash", [classifierScript, "--event", event], {
    input,
    encoding: "utf8",
  }).trim();
}

function extractTopLevelBlock(yaml: string, key: string): string {
  const lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (start < 0) return "";
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^[A-Za-z0-9_-]+:/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

function extractJobBlock(yaml: string, jobName: string): string {
  const jobsBlock = extractTopLevelBlock(yaml, "jobs");
  const lines = jobsBlock.split(/\r?\n/);
  const start = lines.findIndex((line) => line === `  ${jobName}:`);
  if (start < 0) return "";
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^  [A-Za-z0-9_-]+:$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

function extractStepBlock(section: string, stepName: string): string {
  const lines = section.split(/\r?\n/);
  const start = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
  if (start < 0) return "";
  const indent = lines[start].match(/^(\s*)/)?.[1].length ?? 0;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.trim() === "") continue;
    const lineIndent = line.match(/^(\s*)/)?.[1].length ?? 0;
    if (lineIndent <= indent && line.trimStart().startsWith("- ")) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join("\n");
}

describe("scripts/classify-deploy-mode.sh", () => {
  it("returns rebuild for non-push events even with empty stdin", () => {
    expect(classify("workflow_dispatch", "")).toBe("rebuild");
    expect(classify("pull_request", "")).toBe("rebuild");
  });

  it.each([
    "server/routers.ts",
    "Dockerfile",
    "docker-compose.yml",
    "package.json",
    "pnpm-lock.yaml",
    "shared/const.ts",
    "drizzle/schema.ts",
    "app.config.ts",
    "scripts/classify-deploy-mode.sh",
    "scripts/serve-web.mjs",
    "scripts/build-training-worker.mjs",
    "metro.config.js",
    "babel.config.js",
    "eas.json",
    "lib/tarneeb/ai.ts",
    "lib/tarneeb/ai-endgame.ts",
    "lib/tarneeb/ai-probability.ts",
    "lib/tarneeb/ai-knowledge.ts",
    "lib/tarneeb/engine.ts",
    "lib/tarneeb/game-session.ts",
    "lib/tarneeb/network-protocol.ts",
    "lib/tarneeb/chat/free-text.ts",
    "lib/tarneeb/progression/state.ts",
    "lib/tarneeb/sync-schemas.ts",
  ])("returns rebuild for push touching %s", (changedPath) => {
    expect(classify("push", `${changedPath}\n`)).toBe("rebuild");
  });

  it("classifies every lib/ module imported (directly or transitively) by server/ as rebuild", () => {
    // Pure UI token/metadata files only pulled in by progression/cosmetics or sync-schemas
    // for cosmetic display metadata; their edits stay on the fast web-only path.
    const UI_ONLY_ALLOWLIST = new Set([
      "lib/tarneeb/themes.ts",
      "lib/tarneeb/theme-tokens.ts",
      "lib/tarneeb/font-theme.ts",
      "lib/tarneeb/music.ts",
      "lib/tarneeb/achievements.ts",
      "lib/tarneeb/career-stats.ts",
      "lib/tarneeb/chat-types.ts",
      "lib/tarneeb/onboarding-hints.ts",
      "lib/tarneeb/storage.ts",
      "lib/tarneeb/welcome-gate.ts",
    ]);

    const walkTs = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTs(full));
        else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const resolveImport = (fromFile: string, spec: string): string | null => {
      let base: string;
      if (spec.startsWith("@/")) base = join(root, spec.slice(2));
      else if (spec.startsWith(".")) base = resolve(dirname(fromFile), spec);
      else return null;
      for (const cand of [
        base,
        `${base}.ts`,
        `${base}.tsx`,
        `${base}.js`,
        `${base}.mjs`,
        join(base, "index.ts"),
        join(base, "index.tsx"),
      ]) {
        if (existsSync(cand) && statSync(cand).isFile()) return cand;
      }
      return null;
    };

    const visited = new Set<string>();
    const queue = walkTs(join(root, "server"));
    for (const file of queue) visited.add(file);

    while (queue.length > 0) {
      const current = queue.shift()!;
      const src = readFileSync(current, "utf8");
      const importRe = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g;
      let match: RegExpExecArray | null;
      while ((match = importRe.exec(src)) !== null) {
        const target = resolveImport(current, match[1]);
        if (target && !visited.has(target)) {
          visited.add(target);
          queue.push(target);
        }
      }
    }

    const serverReachableLibFiles = [...visited]
      .map((full) => relative(root, full).replace(/\\/g, "/"))
      .filter((rel) => rel.startsWith("lib/") && !UI_ONLY_ALLOWLIST.has(rel))
      .sort();

    expect(serverReachableLibFiles.length).toBeGreaterThan(20);
    const misclassified = serverReachableLibFiles.filter(
      (rel) => classify("push", `${rel}\n`) !== "rebuild",
    );
    expect(misclassified).toEqual([]);
  });

  it.each([
    "app/(tabs)/index.tsx",
    "components/tarneeb/table.tsx",
    "lib/tarneeb/themes.ts",
    "lib/tarneeb/phase-transition.ts",
    "public/sw.js",
    "global.css",
    "tailwind.config.js",
    "theme.config.js",
    "assets/images/icon.png",
    "constants/theme.ts",
    "hooks/use-colors.ts",
  ])("returns fast for push touching web/UI path %s", (changedPath) => {
    expect(classify("push", `${changedPath}\n`)).toBe("fast");
  });

  it("returns rebuild when UI and rebuild paths are mixed", () => {
    expect(classify("push", "app/(tabs)/index.tsx\nserver/db.ts\n")).toBe("rebuild");
  });

  it("returns none for docs, tests, workflows, and empty stdin", () => {
    expect(
      classify(
        "push",
        "README.md\nnotes/vps-deployment-workflow.md\ntests/tarneeb-engine.test.ts\n.github/workflows/ci.yml\n",
      ),
    ).toBe("none");
    expect(classify("push", "")).toBe("none");
    expect(classify("push", "\n   \n")).toBe("none");
  });
});

describe("GitHub Actions workflow security and gating contracts", () => {
  it("passes GH_TOKEN to Monitor dispatched run in dispatch-fast-deploy.yml", () => {
    const workflow = readWorkflow("dispatch-fast-deploy.yml");
    const step = extractStepBlock(workflow, "Monitor dispatched run");
    expect(step).not.toBe("");
    expect(step).toMatch(/^\s*GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}\s*$/m);
  });

  it("keeps fast-deploy.yml manual-only, serialized on tarneeb-vps-production, and hardened", () => {
    const workflow = readWorkflow("fast-deploy.yml");
    const onBlock = extractTopLevelBlock(workflow, "on");
    const concurrencyBlock = extractTopLevelBlock(workflow, "concurrency");

    expect(onBlock).toContain("workflow_dispatch:");
    expect(onBlock).not.toMatch(/^\s*push:/m);
    expect(concurrencyBlock).toMatch(/group:\s*tarneeb-vps-production\b/);
    expect(concurrencyBlock).toMatch(/cancel-in-progress:\s*false\b/);
    expect(workflow).toContain("scripts/classify-deploy-mode.sh");
    expect(workflow).toContain('"$VPS_APP_DIR" != */..');

    const cleanupStep = extractStepBlock(workflow, "Clean up temporary SSH files");
    expect(cleanupStep).toContain("if: always()");
    expect(cleanupStep).toContain("tarneeb-vps-key");
    expect(cleanupStep).toContain("tarneeb-known-hosts");
  });

  it("gates both deploy-vps and fast-deploy-vps behind verify in ci.yml with shared concurrency and cleanup", () => {
    const workflow = readWorkflow("ci.yml");
    const classifyStep = extractStepBlock(workflow, "Classify deployment mode");
    expect(classifyStep).toContain("scripts/classify-deploy-mode.sh");
    expect(classifyStep).not.toMatch(/^\s*run:[\s\S]*\$\{\{\s*github\.event\.before\s*\}\}/m);
    expect(classifyStep).toMatch(/BEFORE_SHA:\s*\$\{\{\s*github\.event\.before\s*\}\}/);

    for (const [jobName, expectedMode] of [
      ["deploy-vps", "rebuild"],
      ["fast-deploy-vps", "fast"],
    ] as const) {
      const job = extractJobBlock(workflow, jobName);
      expect(job).not.toBe("");
      expect(job).toMatch(/needs:\s*verify\b/);
      expect(job).toContain(`needs.verify.outputs.deploy_mode == '${expectedMode}'`);
      expect(job).toMatch(/environment:\s*production\b/);
      expect(job).toMatch(/group:\s*tarneeb-vps-production\b/);
      expect(job).toMatch(/cancel-in-progress:\s*false\b/);
      expect(job).toContain('"$VPS_APP_DIR" != */..');

      const cleanupStep = extractStepBlock(job, "Clean up temporary SSH files");
      expect(cleanupStep).toContain("if: always()");
      expect(cleanupStep).toContain("tarneeb-vps-key");
      expect(cleanupStep).toContain("tarneeb-known-hosts");
    }
  });

  it("prevents docker compose run from consuming SSH heredoc stdin across deploy jobs", () => {
    const ciWorkflow = readWorkflow("ci.yml");
    const fastDeployWorkflow = readWorkflow("fast-deploy.yml");
    const targets = [
      { label: "ci.yml deploy-vps", section: extractJobBlock(ciWorkflow, "deploy-vps") },
      { label: "ci.yml fast-deploy-vps", section: extractJobBlock(ciWorkflow, "fast-deploy-vps") },
      { label: "fast-deploy.yml fast-deploy", section: extractJobBlock(fastDeployWorkflow, "fast-deploy") },
    ];

    for (const { label, section } of targets) {
      expect(section, label).not.toBe("");
      expect(section, label).not.toMatch(/docker compose run --rm\b/);
      const runLines = section.split(/\r?\n/).filter((line) => line.includes("docker compose run"));
      expect(runLines.length, `${label} should contain docker compose run`).toBeGreaterThan(0);
      for (const line of runLines) {
        expect(line, `${label}: ${line}`).toMatch(/docker compose run -T --rm\b/);
        expect(line, `${label}: ${line}`).toContain("</dev/null");
      }
      expect(section, label).toMatch(/^\s*deploy\(\)\s*\{$/m);
      expect(section, label).toMatch(/^\s*deploy\s+<\/dev\/null$/m);
    }

    const deployVps = extractJobBlock(ciWorkflow, "deploy-vps");
    expect(deployVps).toContain("docker compose logs --tail 80 tarneeb-app </dev/null");
  });

  it("disables COMPOSE_BAKE before docker compose commands in VPS deploy jobs", () => {
    const ciWorkflow = readWorkflow("ci.yml");
    const fastDeployWorkflow = readWorkflow("fast-deploy.yml");
    const targets = [
      { label: "ci.yml deploy-vps", section: extractJobBlock(ciWorkflow, "deploy-vps") },
      { label: "ci.yml fast-deploy-vps", section: extractJobBlock(ciWorkflow, "fast-deploy-vps") },
      { label: "fast-deploy.yml fast-deploy", section: extractJobBlock(fastDeployWorkflow, "fast-deploy") },
    ];

    for (const { label, section } of targets) {
      expect(section, label).not.toBe("");
      const bakeMatch = section.match(/^\s*export COMPOSE_BAKE=false$/m);
      expect(bakeMatch, `${label} should export COMPOSE_BAKE=false`).not.toBeNull();
      const bakeIndex = bakeMatch?.index ?? -1;
      const composeIndex = section.indexOf("docker compose");
      expect(composeIndex, `${label} should invoke docker compose`).toBeGreaterThan(-1);
      expect(bakeIndex, `${label} should export COMPOSE_BAKE=false before docker compose`).toBeLessThan(composeIndex);
    }
  });

  it("builds image before replacing any unmanaged tarneeb-app container in deploy-vps", () => {
    const ciWorkflow = readWorkflow("ci.yml");
    const deployVps = extractJobBlock(ciWorkflow, "deploy-vps");

    expect(deployVps).not.toBe("");
    const buildCmd = "docker compose build tarneeb-app </dev/null";
    const rmCmd = 'docker rm -f "$existing_id" </dev/null';
    const upCmd = "docker compose up -d --no-build --force-recreate tarneeb-app </dev/null";

    const buildIndex = deployVps.indexOf(buildCmd);
    const rmIndex = deployVps.indexOf(rmCmd);
    const upIndex = deployVps.indexOf(upCmd);

    expect(buildIndex, "deploy-vps should build image separately").toBeGreaterThan(-1);
    expect(rmIndex, "deploy-vps should remove unmanaged existing container").toBeGreaterThan(-1);
    expect(upIndex, "deploy-vps should run compose up --no-build").toBeGreaterThan(-1);
    expect(buildIndex).toBeLessThan(rmIndex);
    expect(rmIndex).toBeLessThan(upIndex);
    expect(deployVps).toContain('[[ -n "$existing_id" ]] && [[ "$existing_id" != "$compose_id" ]]');
    expect(deployVps).not.toContain(".Config.Env");
  });

  it("restricts opencode.yml to OWNER, MEMBER, or COLLABORATOR author associations", () => {
    const workflow = readWorkflow("opencode.yml");
    const job = extractJobBlock(workflow, "opencode");
    expect(job).toContain("author_association");
    expect(job).toContain("OWNER");
    expect(job).toContain("MEMBER");
    expect(job).toContain("COLLABORATOR");
  });

  it("provisions a private persistent MySQL 8 service and runs idempotent migrations in deploy-vps", () => {
    const compose = readFileSync(join(root, "docker-compose.yml"), "utf8");
    const dbServiceMatch = compose.match(/^  tarneeb-db:\n([\s\S]*?)^  tarneeb-app:/m);
    expect(dbServiceMatch, "docker-compose.yml should define tarneeb-db before tarneeb-app").not.toBeNull();
    const dbService = dbServiceMatch?.[1] ?? "";

    expect(dbService).toContain("image: mysql:8.0");
    expect(dbService).toContain("tarneeb-mysql-data:/var/lib/mysql");
    expect(dbService).toContain("healthcheck:");
    expect(dbService).not.toMatch(/^\s*ports:/m);

    expect(compose).toContain("tarneeb-mysql-data:");
    expect(compose).toContain("condition: service_healthy");
    expect(compose).toMatch(/DATABASE_URL:\s*\$\{DATABASE_URL:-mysql:\/\//);

    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      scripts?: Record<string, string>;
    };
    expect(pkg.scripts?.["db:migrate"]).toBe("drizzle-kit migrate");

    const deployVps = extractJobBlock(readWorkflow("ci.yml"), "deploy-vps");
    expect(deployVps).toContain("chmod 600 .env");
    expect(deployVps).toContain("docker compose up -d --wait tarneeb-db </dev/null");
    expect(deployVps).toContain("docker compose exec -T tarneeb-app pnpm db:migrate </dev/null");

    const upAppIndex = deployVps.indexOf("docker compose up -d --no-build --force-recreate tarneeb-app </dev/null");
    const migrateIndex = deployVps.indexOf("docker compose exec -T tarneeb-app pnpm db:migrate </dev/null");
    expect(upAppIndex).toBeGreaterThan(-1);
    expect(migrateIndex).toBeGreaterThan(upAppIndex);
  });

  it("guards all VPS deploy jobs in ci.yml against deploying a stale commit over newer main", () => {
    const ciWorkflow = readWorkflow("ci.yml");
    for (const jobName of ["deploy-vps", "fast-deploy-vps", "admin-deploy-vps"] as const) {
      const job = extractJobBlock(ciWorkflow, jobName);
      expect(job, jobName).not.toBe("");

      const guardStep = extractStepBlock(job, "Guard against deploying stale commit");
      expect(guardStep, `${jobName} guard step`).toContain("id: freshness");
      expect(guardStep, `${jobName} guard step`).toContain("git ls-remote origin refs/heads/main");
      expect(guardStep, `${jobName} guard step`).toContain('is_latest=false');
      expect(guardStep, `${jobName} guard step`).toContain('is_latest=true');

      const sshStep = extractStepBlock(job, "Prepare pinned SSH connection");
      expect(sshStep, `${jobName} ssh step`).toContain("steps.freshness.outputs.is_latest == 'true'");

      const guardIndex = job.indexOf("Guard against deploying stale commit");
      const sshIndex = job.indexOf("Prepare pinned SSH connection");
      expect(guardIndex, `${jobName} guard before ssh`).toBeGreaterThan(-1);
      expect(guardIndex, `${jobName} guard before ssh`).toBeLessThan(sshIndex);
    }
  });

  it("uses Debian glibc base image for onnxruntime-node and builds image before pnpm install in deploy-vps", () => {
    const dockerfile = readFileSync(join(root, "Dockerfile"), "utf8");
    expect(dockerfile).toMatch(/^FROM node:22-bookworm-slim\b/m);
    expect(dockerfile).not.toMatch(/^FROM node:22-alpine\b/m);
    expect(dockerfile).toContain("ca-certificates");
    expect(dockerfile).toContain("wget");
    expect(dockerfile).toContain("ONNXRUNTIME_NODE_INSTALL_CUDA=skip");

    const deployVps = extractJobBlock(readWorkflow("ci.yml"), "deploy-vps");
    const buildIndex = deployVps.indexOf("docker compose build tarneeb-app </dev/null");
    const installIndex = deployVps.indexOf(
      "docker compose run -T --rm --no-deps -e NODE_ENV=development tarneeb-app pnpm install --frozen-lockfile </dev/null",
    );
    expect(buildIndex).toBeGreaterThan(-1);
    expect(installIndex).toBeGreaterThan(-1);
    expect(buildIndex).toBeLessThan(installIndex);
  });
});



