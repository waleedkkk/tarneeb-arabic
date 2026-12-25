import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import esbuild from "esbuild";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MAX_ADMIN_ENTRY_GZIP_BYTES = 160 * 1024;

function escapeHtmlAttr(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function renderAdminHtml({ entryJs, entryCss }) {
  const cssLink = entryCss
    ? `\n    <link rel="stylesheet" href="/admin/${escapeHtmlAttr(entryCss)}" />`
    : "";
  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#0E3B2E" />
    <meta name="google" content="notranslate" />
    <title>لوحة إدارة طرنيب</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap"
      media="print"
      onload="this.media='all'"
    />
    <noscript>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;600;700&display=swap"
      />
    </noscript>${cssLink}
    <style>
      html,body{margin:0;background:#09221B;color:#FFF8E7;font-family:"IBM Plex Sans Arabic",system-ui,-apple-system,sans-serif;direction:rtl}
      .adm-boot{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#09221B}
      .adm-boot-ring{width:34px;height:34px;border-radius:50%;border:3px solid rgba(227,179,65,.22);border-top-color:#E3B341;animation:adm-spin .8s linear infinite}
      @keyframes adm-spin{to{transform:rotate(360deg)}}
    </style>
  </head>
  <body>
    <div id="admin-root">
      <div class="adm-boot" role="status" aria-live="polite">
        <div class="adm-boot-ring" aria-hidden="true"></div>
        <div style="font-size:14px;font-weight:700;color:#F5D889">جارٍ فتح لوحة إدارة طرنيب…</div>
      </div>
    </div>
    <script type="module" src="/admin/${escapeHtmlAttr(entryJs)}"></script>
  </body>
</html>
`;
}

export async function buildAdminWeb(outputDir = "admin-dist") {
  const targetDir = path.resolve(projectRoot, outputDir);
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });

  const result = await esbuild.build({
    entryPoints: {
      admin: path.join(projectRoot, "admin-web", "src", "main.tsx"),
    },
    outdir: targetDir,
    bundle: true,
    format: "esm",
    splitting: true,
    minify: true,
    sourcemap: false,
    jsx: "automatic",
    target: ["es2020", "safari15"],
    tsconfig: path.join(projectRoot, "tsconfig.json"),
    entryNames: "assets/[name]-[hash]",
    chunkNames: "assets/chunk-[name]-[hash]",
    assetNames: "assets/[name]-[hash]",
    metafile: true,
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    logLevel: "silent",
  });

  const outputs = Object.entries(result.metafile.outputs);
  let entryJs = "";
  let entryCss = "";
  const chunks = [];

  for (const [rawPath, meta] of outputs) {
    const rel = path.relative(targetDir, path.resolve(projectRoot, rawPath)).replace(/\\/g, "/");
    if (meta.entryPoint && rel.endsWith(".js")) {
      entryJs = rel;
      if (meta.cssBundle) {
        entryCss = path
          .relative(targetDir, path.resolve(projectRoot, meta.cssBundle))
          .replace(/\\/g, "/");
      }
    } else if (rel.endsWith(".js") || rel.endsWith(".css")) {
      chunks.push(rel);
    }
    if (rel.endsWith(".js")) {
      const content = await readFile(path.join(targetDir, rel), "utf8");
      if (content.includes("react-native")) {
        throw new Error(`Standalone admin bundle leaked react-native reference in ${rel}`);
      }
    }
  }

  if (!entryJs) {
    throw new Error("Standalone admin build did not emit an entry JS bundle.");
  }

  const entryJsBuf = await readFile(path.join(targetDir, entryJs));
  const entryJsGzipBytes = gzipSync(entryJsBuf, { level: 6 }).byteLength;
  const entryCssBytes = entryCss ? (await readFile(path.join(targetDir, entryCss))).byteLength : 0;

  if (entryJsGzipBytes > MAX_ADMIN_ENTRY_GZIP_BYTES) {
    throw new Error(
      `Standalone admin entry exceeds gzip budget (${entryJsGzipBytes} > ${MAX_ADMIN_ENTRY_GZIP_BYTES} bytes).`,
    );
  }

  const html = renderAdminHtml({ entryJs, entryCss });
  await writeFile(path.join(targetDir, "index.html"), html, "utf8");

  const manifest = {
    entryJs,
    entryCss: entryCss || null,
    entryJsBytes: entryJsBuf.byteLength,
    entryJsGzipBytes,
    entryCssBytes,
    chunks: chunks.sort(),
  };
  await writeFile(
    path.join(targetDir, "admin-build-manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
    "utf8",
  );

  return manifest;
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const outArg = process.argv[2] ?? "admin-dist";
  buildAdminWeb(outArg)
    .then((manifest) => {
      console.log(JSON.stringify(manifest));
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
