#!/usr/bin/env node

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const DEFAULT_PACKAGE = "com.app.tarneebarabic";
const DEFAULT_DURATION_SECONDS = 30;
const DEFAULT_REPORT_DIR = join(ROOT, "artifacts", "haptics-performance");

function parseArgs(argv) {
  const options = {
    duration: DEFAULT_DURATION_SECONDS,
    packageName: DEFAULT_PACKAGE,
    reportDir: DEFAULT_REPORT_DIR,
    device: null,
    full: false,
    web: false,
    interactive: true,
  };
  for (const arg of argv) {
    if (arg === "--full") options.full = true;
    else if (arg === "--web") options.web = true;
    else if (arg === "--non-interactive") options.interactive = false;
    else if (arg.startsWith("--duration=")) options.duration = Math.max(5, Number(arg.slice(11)) || DEFAULT_DURATION_SECONDS);
    else if (arg.startsWith("--device=")) options.device = arg.slice(9);
    else if (arg.startsWith("--package=")) options.packageName = arg.slice(10);
    else if (arg.startsWith("--report-dir=")) options.reportDir = resolve(arg.slice(13));
    else if (arg === "--help") {
      console.log(`Usage: node scripts/test-haptics-performance.mjs [options]

Options:
  --full                    Run the full Vitest suite instead of targeted tests.
  --web                     Run the web export verification.
  --duration=30             Profiling window in seconds (minimum 5).
  --device=SERIAL           Profile one Android device only.
  --package=PACKAGE        Android package to profile (default: ${DEFAULT_PACKAGE}).
  --report-dir=PATH        Output directory (default: artifacts/haptics-performance).
  --non-interactive         Do not wait for manual gameplay scenarios.
`);
      process.exit(0);
    }
  }
  return options;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: options.capture === false ? "inherit" : ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0 && options.allowFailure !== true) {
    const detail = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
    throw new Error(`${command} ${args.join(" ")} failed${detail ? `:\n${detail}` : ""}`);
  }
  return { status: result.status ?? 1, stdout: result.stdout ?? "", stderr: result.stderr ?? "" };
}

function commandExists(command) {
  return spawnSync(command, ["version"], { stdio: "ignore" }).status === 0;
}

function runStaticChecks(options) {
  const checks = [];
  const targetedTests = [
    "tests/haptics-platform.test.ts",
    "tests/contract-feedback-haptics.test.ts",
    "tests/contract-milestone.test.ts",
  ];
  const testArgs = options.full ? ["test", "--", "--run"] : ["exec", "vitest", "run", ...targetedTests];
  const testCommand = options.full ? "pnpm" : "pnpm";
  const testResult = run(testCommand, testArgs);
  checks.push({ name: options.full ? "full-vitest" : "haptics-vitest", status: "passed", output: testResult.stdout.trim().split("\n").slice(-4).join("\n") });

  const typecheck = run("pnpm", ["check"]);
  checks.push({ name: "typescript", status: "passed", output: typecheck.stdout.trim().split("\n").slice(-3).join("\n") });

  if (options.web) {
    const web = run("pnpm", ["export:web"]);
    checks.push({ name: "web-export", status: "passed", output: web.stdout.trim().split("\n").slice(-5).join("\n") });
  }
  return checks;
}

function adbShell(serial, args, allowFailure = true) {
  const result = run("adb", ["-s", serial, "shell", ...args], { allowFailure });
  return result.stdout.trim();
}

function listAndroidDevices() {
  if (!commandExists("adb")) return [];
  const output = run("adb", ["devices", "-l"]).stdout;
  return output.split("\n").slice(1).map((line) => line.trim()).filter((line) => line && !line.startsWith("*"))
    .map((line) => {
      const [serial, state] = line.split(/\s+/);
      const model = line.match(/model:([^\s]+)/)?.[1]?.replace(/_/g, " ") ?? "unknown";
      return { serial, state, model };
    }).filter((device) => device.state === "device");
}

function readDeviceProfile(device) {
  const serial = device.serial;
  const memKb = Number(adbShell(serial, ["cat", "/proc/meminfo"]).match(/MemTotal:\s+(\d+)/)?.[1] ?? 0);
  const cores = Number(adbShell(serial, ["sh", "-c", "getconf _NPROCESSORS_ONLN"])) || 0;
  const release = adbShell(serial, ["getprop", "ro.build.version.release"]);
  const manufacturer = adbShell(serial, ["getprop", "ro.product.manufacturer"]);
  const ramGb = memKb / 1024 / 1024;
  const category = ramGb <= 3.5 || cores <= 4 ? "A-weak" : "B-mid";
  return { ...device, manufacturer, release, ramGb: Number(ramGb.toFixed(2)), cores, category };
}

function resetAndroidMetrics(serial, packageName) {
  adbShell(serial, ["dumpsys", "gfxinfo", packageName, "reset"]);
  adbShell(serial, ["dumpsys", "batterystats", "--reset"]);
  adbShell(serial, ["monkey", "-p", packageName, "1"]);
}

function collectAndroidMetrics(serial, packageName) {
  const gfx = adbShell(serial, ["dumpsys", "gfxinfo", packageName, "framestats"]);
  const battery = adbShell(serial, ["dumpsys", "batterystats", "--charged"]);
  const thermal = adbShell(serial, ["dumpsys", "thermalservice"]);
  const frames = gfx.match(/\b(\d+)ms\b/g)?.length ?? 0;
  const janky = Number(gfx.match(/Janky frames:\s+(\d+)/i)?.[1] ?? 0);
  const totalFrames = Number(gfx.match(/Total frames rendered:\s+(\d+)/i)?.[1] ?? frames);
  const batteryLevel = Number(adbShell(serial, ["dumpsys", "battery"]).match(/level:\s*(\d+)/)?.[1] ?? -1);
  const thermalStatus = thermal.match(/Current thermal status:\s*(.+)/i)?.[1]?.trim() ?? "unknown";
  return {
    capturedAt: new Date().toISOString(),
    frameSamples: frames,
    totalFrames,
    jankyFrames: janky,
    jankRate: totalFrames > 0 ? Number((janky / totalFrames).toFixed(4)) : null,
    batteryLevel,
    thermalStatus,
    raw: { gfx, battery, thermal },
  };
}

async function waitForManualScenario(options, device) {
  if (!options.interactive) return { mode: "non-interactive", promptCompleted: false };
  const rl = createInterface({ input, output });
  console.log(`\n[${device.serial}] نفّذ الآن سيناريوهات الحسم: نجاح العقد، كسر العقد، ثم حسمين متتاليين.`);
  console.log(`اترك التطبيق يعمل لمدة ${options.duration} ثانية، ثم اضغط Enter لجمع القياسات.`);
  await rl.question("");
  rl.close();
  return { mode: "interactive", promptCompleted: true };
}

async function profileDevice(device, options) {
  const profile = readDeviceProfile(device);
  console.log(`\n${profile.model} (${profile.category}, ${profile.ramGb}GB RAM, ${profile.cores} cores)`);
  resetAndroidMetrics(profile.serial, options.packageName);
  const scenario = await waitForManualScenario(options, profile);
  if (!scenario.promptCompleted) await new Promise((resolvePromise) => setTimeout(resolvePromise, options.duration * 1000));
  const metrics = collectAndroidMetrics(profile.serial, options.packageName);
  return { profile, scenario, metrics };
}

function writeReport(options, checks, devices, failures) {
  mkdirSync(options.reportDir, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const jsonPath = join(options.reportDir, `run-${timestamp}.json`);
  const markdownPath = join(options.reportDir, `run-${timestamp}.md`);
  const result = { generatedAt: new Date().toISOString(), options, checks, devices, failures };
  writeFileSync(jsonPath, `${JSON.stringify(result, null, 2)}\n`);
  const rows = devices.map(({ profile, metrics }) => `| ${profile.model} | ${profile.category} | ${profile.ramGb} | ${profile.cores} | ${metrics.jankyFrames} | ${metrics.jankRate ?? "—"} | ${metrics.batteryLevel} | ${metrics.thermalStatus} |`).join("\n");
  const markdown = `# Haptic Performance Run\n\n- Generated: ${result.generatedAt}\n- Duration: ${options.duration}s\n- Package: ${options.packageName}\n\n## Static checks\n\n${checks.map((check) => `- ${check.name}: **${check.status}**`).join("\n")}\n\n## Android device metrics\n\n| Device | Category | RAM GB | Cores | Janky frames | Jank rate | Battery | Thermal |\n|---|---:|---:|---:|---:|---:|---:|---|\n${rows || "| No connected Android device | — | — | — | — | — | — | — |"}\n\n## Notes\n\n- Haptic invocation count and perceived strength require the manual gameplay scenario or an instrumented development build.\n- Web does not execute native Haptic Feedback.\n${failures.length ? `\n## Failures\n\n${failures.map((failure) => `- ${failure}`).join("\n")}\n` : ""}`;
  writeFileSync(markdownPath, markdown);
  return { jsonPath, markdownPath };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const failures = [];
  let checks = [];
  try {
    checks = runStaticChecks(options);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
    console.error("Static checks failed.");
  }

  let devices = [];
  try {
    devices = listAndroidDevices();
    if (options.device) devices = devices.filter((device) => device.serial === options.device);
  } catch (error) {
    failures.push(error instanceof Error ? error.message : String(error));
  }

  const deviceResults = [];
  for (const device of devices) {
    try {
      deviceResults.push(await profileDevice(device, options));
    } catch (error) {
      failures.push(`${device.serial}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const report = writeReport(options, checks, deviceResults, failures);
  console.log(`\nReport JSON: ${report.jsonPath}`);
  console.log(`Report Markdown: ${report.markdownPath}`);
  if (!devices.length) console.log("No Android device detected; static checks completed and device profiling was skipped.");
  if (failures.length) process.exitCode = 1;
}

await main();
