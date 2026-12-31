import { spawn } from "node:child_process";

const SHUTDOWN_TIMEOUT_MS = 8_000;

const env = {
  ...process.env,
  NODE_ENV: "production",
};

const children = [
  {
    name: "api",
    proc: spawn(process.execPath, ["dist/index.js"], { stdio: "inherit", env }),
  },
  {
    name: "web",
    proc: spawn(process.execPath, ["scripts/serve-web.mjs"], { stdio: "inherit", env }),
  },
];

let shuttingDown = false;
let forceExitTimer = null;

function stopAll(signal) {
  for (const child of children) {
    if (child.proc.exitCode === null && child.proc.signalCode === null) {
      try {
        child.proc.kill(signal);
      } catch {
        // Process already exited.
      }
    }
  }
}

function waitForExitOrForceKill(exitCode) {
  if (forceExitTimer) return;
  const checkDone = () =>
    children.every((child) => child.proc.exitCode !== null || child.proc.signalCode !== null);

  if (checkDone()) {
    process.exit(exitCode);
    return;
  }

  forceExitTimer = setTimeout(() => {
    stopAll("SIGKILL");
    process.exit(exitCode);
  }, SHUTDOWN_TIMEOUT_MS);
  forceExitTimer.unref?.();

  for (const child of children) {
    child.proc.once("exit", () => {
      if (checkDone()) {
        if (forceExitTimer) clearTimeout(forceExitTimer);
        process.exit(exitCode);
      }
    });
  }
}

function handleSignal(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[supervisor] received ${signal}; shutting down api and web servers`);
  stopAll(signal);
  waitForExitOrForceKill(0);
}

process.on("SIGTERM", () => handleSignal("SIGTERM"));
process.on("SIGINT", () => handleSignal("SIGINT"));

for (const child of children) {
  child.proc.on("exit", (code, signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const reason = signal ? `signal ${signal}` : `code ${code ?? 1}`;
    console.error(`[supervisor] child "${child.name}" exited unexpectedly (${reason}); stopping sibling`);
    stopAll("SIGTERM");
    waitForExitOrForceKill(typeof code === "number" && code !== 0 ? code : 1);
  });
}
