import { spawn } from "node:child_process";

const processes = [
  spawn(process.execPath, ["dist/index.js"], {
    env: { ...process.env, NODE_ENV: "production" },
    stdio: "inherit",
  }),
  spawn(process.execPath, ["scripts/serve-web.mjs"], {
    env: { ...process.env, NODE_ENV: "production" },
    stdio: "inherit",
  }),
];

let stopping = false;
let exitCode = 0;

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  exitCode = code;
  for (const child of processes) {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGTERM");
  }
  const killTimer = setTimeout(() => {
    for (const child of processes) {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    }
  }, 15_000);
  killTimer.unref();
}

for (const child of processes) {
  child.once("error", (error) => {
    console.error("A production service process could not be started.", error.message);
    stop(1);
  });
  child.once("exit", (code) => {
    if (!stopping) stop(code ?? 1);
    if (processes.every((process) => process.exitCode !== null || process.signalCode !== null)) {
      process.exitCode = exitCode;
    }
  });
}

process.once("SIGTERM", () => stop(0));
process.once("SIGINT", () => stop(0));
