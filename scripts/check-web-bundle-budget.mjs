import { readdir, readFile, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const MIN_BROTLI_SIDECAR_BYTES = 1024;

export const DEFAULT_WEB_BUNDLE_BUDGET = {
  bootJsBrotliBytes: 790 * 1024,
  bootJsRawBytes: 4100 * 1024,
  commonChunkBrotliBytes: 465 * 1024,
  entryChunkBrotliBytes: 245 * 1024,
  totalJsBrotliBytes: 1100 * 1024,
};

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function extractBootScriptPaths(html) {
  const seen = new Set();
  const out = [];
  const scriptRe = /<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi;
  let match;
  while ((match = scriptRe.exec(html)) !== null) {
    const rawSrc = match[1].trim();
    const cleanPath = rawSrc.split(/[?#]/)[0];
    if (!cleanPath.startsWith("/_expo/static/js/web/") || !cleanPath.endsWith(".js")) continue;
    if (seen.has(cleanPath)) continue;
    seen.add(cleanPath);
    out.push(cleanPath);
  }
  return out;
}

async function measureJsFile(absPath, displayPath, violations) {
  const info = await stat(absPath);
  if (!info.isFile()) {
    violations.push(`JS asset is not a regular file: ${displayPath}`);
    return { rawBytes: 0, brotliBytes: 0 };
  }
  const rawBytes = info.size;
  let brotliBytes = rawBytes;
  if (rawBytes >= MIN_BROTLI_SIDECAR_BYTES) {
    const brPath = `${absPath}.br`;
    try {
      const brInfo = await stat(brPath);
      if (!brInfo.isFile() || brInfo.size <= 0) {
        violations.push(`Missing or empty Brotli sidecar for ${displayPath}`);
      } else if (brInfo.size >= rawBytes) {
        violations.push(`Brotli sidecar is not smaller than raw file for ${displayPath} (${brInfo.size} >= ${rawBytes})`);
      } else {
        brotliBytes = brInfo.size;
      }
    } catch {
      violations.push(`Missing Brotli sidecar (.br) for ${displayPath}`);
    }
  } else {
    try {
      const brInfo = await stat(`${absPath}.br`);
      if (brInfo.isFile() && brInfo.size > 0 && brInfo.size < rawBytes) {
        brotliBytes = brInfo.size;
      }
    } catch {
      // Optional below 1024 bytes.
    }
  }
  return { rawBytes, brotliBytes };
}

export async function checkWebBundleBudget(exportDirectory, limits = DEFAULT_WEB_BUNDLE_BUDGET) {
  const exportDir = resolve(exportDirectory);
  const violations = [];
  const indexPath = resolve(exportDir, "index.html");
  const jsDir = resolve(exportDir, "_expo/static/js/web");

  let indexHtml = "";
  try {
    indexHtml = await readFile(indexPath, "utf8");
  } catch {
    violations.push(`Missing index.html at ${indexPath}`);
  }

  let jsEntries = [];
  try {
    jsEntries = (await readdir(jsDir)).filter((name) => name.endsWith(".js")).sort();
  } catch {
    violations.push(`Missing JS bundle directory at ${jsDir}`);
  }

  const byWebPath = new Map();
  let totalJsBrotliBytes = 0;
  let totalJsRawBytes = 0;
  let commonChunkBrotliBytes = 0;
  let entryChunkBrotliBytes = 0;

  for (const name of jsEntries) {
    const absPath = resolve(jsDir, name);
    const webPath = `/_expo/static/js/web/${name}`;
    const measured = await measureJsFile(absPath, webPath, violations);
    byWebPath.set(webPath, measured);
    totalJsRawBytes += measured.rawBytes;
    totalJsBrotliBytes += measured.brotliBytes;
    if (/^__common-.*\.js$/.test(name)) {
      commonChunkBrotliBytes += measured.brotliBytes;
    }
    if (/^entry-.*\.js$/.test(name)) {
      entryChunkBrotliBytes += measured.brotliBytes;
    }
  }

  const bootScripts = extractBootScriptPaths(indexHtml);
  if (indexHtml && bootScripts.length === 0) {
    violations.push("No initial /_expo/static/js/web/*.js <script> tags found in index.html");
  }

  let bootJsBrotliBytes = 0;
  let bootJsRawBytes = 0;
  for (const webPath of bootScripts) {
    const candidate = resolve(exportDir, webPath.replace(/^\/+/, ""));
    if (!candidate.startsWith(`${exportDir}${sep}`)) {
      violations.push(`Unsafe boot script path in index.html: ${webPath}`);
      continue;
    }
    let measured = byWebPath.get(webPath);
    if (!measured) {
      try {
        measured = await measureJsFile(candidate, webPath, violations);
      } catch {
        violations.push(`Boot script referenced by index.html is missing: ${webPath}`);
        continue;
      }
    }
    bootJsRawBytes += measured.rawBytes;
    bootJsBrotliBytes += measured.brotliBytes;
  }

  const metrics = {
    bootJsBrotliBytes,
    bootJsRawBytes,
    commonChunkBrotliBytes,
    entryChunkBrotliBytes,
    totalJsBrotliBytes,
    totalJsRawBytes,
    jsFileCount: jsEntries.length,
    bootScriptCount: bootScripts.length,
  };

  const checks = [
    ["bootJsBrotliBytes", "Boot JS (Brotli)"],
    ["bootJsRawBytes", "Boot JS (raw)"],
    ["commonChunkBrotliBytes", "Common chunk (Brotli)"],
    ["entryChunkBrotliBytes", "Entry chunk (Brotli)"],
    ["totalJsBrotliBytes", "Total JS (Brotli)"],
  ];
  for (const [key, label] of checks) {
    const actual = metrics[key];
    const limit = limits[key];
    if (typeof limit === "number" && actual > limit) {
      violations.push(`${label} exceeded budget: ${formatKb(actual)} > ${formatKb(limit)}`);
    }
  }

  return {
    ok: violations.length === 0,
    metrics,
    limits,
    violations,
    bootScripts,
  };
}

async function runCli() {
  const targetDir = process.argv[2] ?? "web-dist";
  const result = await checkWebBundleBudget(targetDir);
  const { metrics, limits, violations } = result;
  console.log(`Web bundle budget report (${targetDir}):`);
  console.log(`  Boot scripts:        ${metrics.bootScriptCount} (${formatKb(metrics.bootJsBrotliBytes)} br / ${formatKb(limits.bootJsBrotliBytes)} budget)`);
  console.log(`  Boot JS (raw):       ${formatKb(metrics.bootJsRawBytes)} / ${formatKb(limits.bootJsRawBytes)}`);
  console.log(`  __common chunk (br): ${formatKb(metrics.commonChunkBrotliBytes)} / ${formatKb(limits.commonChunkBrotliBytes)}`);
  console.log(`  entry chunk (br):    ${formatKb(metrics.entryChunkBrotliBytes)} / ${formatKb(limits.entryChunkBrotliBytes)}`);
  console.log(`  Total JS (br):       ${formatKb(metrics.totalJsBrotliBytes)} / ${formatKb(limits.totalJsBrotliBytes)} across ${metrics.jsFileCount} files`);
  if (!result.ok) {
    for (const violation of violations) {
      console.error(`  FAIL: ${violation}`);
    }
    process.exitCode = 1;
    return;
  }
  console.log("  PASS: All web bundle budgets and .br sidecars satisfied.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
