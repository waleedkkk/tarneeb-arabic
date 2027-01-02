import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import esbuild from "esbuild";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const MAX_ADMIN_ENTRY_GZIP_BYTES = 160 * 1024;
export const ADMIN_BUILTIN_SOUND_FILES = [
  "music-cafe-nights.mp3",
  "music-tarab-evening.mp3",
  "music-oud-taqasim.mp3",
  "card-shuffle.mp3",
  "card-place.mp3",
  "card-slam.mp3",
  "trump-cut.mp3",
  "bid-raise.mp3",
  "bid-pass.mp3",
  "trump-reveal.mp3",
  "trick-win.mp3",
  "trick-loss.mp3",
  "timer-alert.mp3",
  "contract-success-glass.mp3",
  "contract-failure-glass.mp3",
  "bubble-pop.wav",
  "match-victory.mp3",
  "match-defeat.mp3",
  "level-up.mp3",
  "majlis-ambience.mp3",
  "room-enter.mp3",
  "room-player-join.mp3",
  "room-player-leave.mp3",
  "room-invite.mp3",
  "room-match-start.mp3",
];
export const ADMIN_BUILTIN_FONT_FILES = [
  "IBMPlexSansArabic_400Regular.woff2",
  "IBMPlexSansArabic_700Bold.woff2",
];

function escapeHtmlAttr(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function renderAdminHtml({ entryJs, entryCss, preloadJs }) {
  const cssLink = entryCss
    ? `\n    <link rel="stylesheet" href="/admin/${escapeHtmlAttr(entryCss)}" />`
    : "";
  const preloadLinks = (preloadJs ?? [])
    .map((file) => `\n    <link rel="modulepreload" href="/admin/${escapeHtmlAttr(file)}" />`)
    .join("");
  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <meta name="theme-color" content="#070B14" />
    <meta name="google" content="notranslate" />
    <title>لوحة إدارة طرنيب</title>
    <link rel="preload" href="/admin/fonts/IBMPlexSansArabic_400Regular.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/admin/fonts/IBMPlexSansArabic_700Bold.woff2" as="font" type="font/woff2" crossorigin />${cssLink}${preloadLinks}
    <script src="/api/boot-theme.js"></script>
    <script>try{var m={emerald:"#0E3B2E",sapphire:"#0B1B34",ishraqa:"#F7F1E4"};var srv=window.__TAR_NEEB_SERVER_THEME__;var s=srv&&typeof srv.defaultAppTheme==="string"&&m[srv.defaultAppTheme]?srv.defaultAppTheme:localStorage.getItem("tarneeb.admin_ui_theme_resolved.v1");var t=s&&m[s]?s:"emerald";document.documentElement.setAttribute("data-admin-theme",t);var mt=document.querySelector('meta[name="theme-color"]');if(mt){mt.setAttribute("content",m[t])}localStorage.setItem("tarneeb.admin_ui_theme_resolved.v1",t)}catch(e){}</script>
    <style>
      @font-face{font-family:"IBM Plex Sans Arabic";font-style:normal;font-weight:400;font-display:swap;src:url("/admin/fonts/IBMPlexSansArabic_400Regular.woff2") format("woff2")}
      @font-face{font-family:"IBM Plex Sans Arabic";font-style:normal;font-weight:600 700;font-display:swap;src:url("/admin/fonts/IBMPlexSansArabic_700Bold.woff2") format("woff2")}
      html,body{margin:0;background:#070B14;color:#FFF8E7;font-family:"IBM Plex Sans Arabic",system-ui,-apple-system,sans-serif;direction:rtl}
      .adm-boot{min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:#070B14}
      html[data-admin-theme="emerald"],html[data-admin-theme="emerald"] body,html[data-admin-theme="emerald"] .adm-boot{background:#09221B}
      html[data-admin-theme="sapphire"],html[data-admin-theme="sapphire"] body,html[data-admin-theme="sapphire"] .adm-boot{background:#0B1B34}
      html[data-admin-theme="ishraqa"],html[data-admin-theme="ishraqa"] body,html[data-admin-theme="ishraqa"] .adm-boot{background:#F7F1E4;color:#3B3028}
      .adm-boot-ring{width:34px;height:34px;border-radius:50%;border:3px solid rgba(227,179,65,.22);border-top-color:#E3B341;animation:adm-spin .8s linear infinite}
      html[data-admin-theme="ishraqa"] .adm-boot-ring{border-color:rgba(23,107,87,.2);border-top-color:#176B57}
      .adm-boot-label{font-size:14px;font-weight:700;color:#F5D889}
      html[data-admin-theme="ishraqa"] .adm-boot-label{color:#3B3028}
      @keyframes adm-spin{to{transform:rotate(360deg)}}
    </style>
  </head>
  <body>
    <div id="admin-root">
      <div class="adm-boot" role="status" aria-live="polite">
        <div class="adm-boot-ring" aria-hidden="true"></div>
        <div class="adm-boot-label">جارٍ فتح لوحة إدارة طرنيب…</div>
      </div>
    </div>
    <script type="module" src="/admin/${escapeHtmlAttr(entryJs)}"></script>
  </body>
</html>
`;
}

export async function buildAdminWeb(outputDir = "admin-dist") {
  const targetDir = path.resolve(projectRoot, outputDir);
  const expectedEntryAbs = path.resolve(projectRoot, "admin-web", "src", "main.tsx");
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });

  const result = await esbuild.build({
    entryPoints: {
      admin: expectedEntryAbs,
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
  const outputByRawKey = new Map(outputs);
  let entryRawKey = "";
  let entryJs = "";
  let entryCss = "";
  const chunks = [];

  for (const [rawPath, meta] of outputs) {
    const rel = path.relative(targetDir, path.resolve(projectRoot, rawPath)).replace(/\\/g, "/");
    const isMainEntry =
      Boolean(meta.entryPoint) &&
      path.resolve(projectRoot, meta.entryPoint) === expectedEntryAbs &&
      rel.endsWith(".js");
    if (isMainEntry) {
      entryRawKey = rawPath;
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

  if (!entryJs || !entryRawKey) {
    throw new Error("Standalone admin build did not emit an entry JS bundle for admin-web/src/main.tsx.");
  }

  // Walk transitive static imports (import-statement) to measure true initial load budget.
  const visitedKeys = new Set();
  const initialJsSet = new Set();
  const queue = [entryRawKey];
  while (queue.length > 0) {
    const currentKey = queue.shift();
    if (!currentKey || visitedKeys.has(currentKey)) continue;
    visitedKeys.add(currentKey);
    const meta = outputByRawKey.get(currentKey);
    if (!meta) continue;
    const rel = path.relative(targetDir, path.resolve(projectRoot, currentKey)).replace(/\\/g, "/");
    if (rel.endsWith(".js")) {
      initialJsSet.add(rel);
    }
    for (const imp of meta.imports ?? []) {
      if (imp.kind === "import-statement" && !imp.external && imp.path.endsWith(".js")) {
        queue.push(imp.path);
      }
    }
  }

  const initialJsFiles = Array.from(initialJsSet).sort();
  const preloadJs = initialJsFiles.filter((file) => file !== entryJs);

  let initialJsBytes = 0;
  let initialJsGzipBytes = 0;
  let entryJsBytes = 0;
  let entryJsGzipBytes = 0;

  for (const rel of initialJsFiles) {
    const buf = await readFile(path.join(targetDir, rel));
    const gz = gzipSync(buf, { level: 6 }).byteLength;
    initialJsBytes += buf.byteLength;
    initialJsGzipBytes += gz;
    if (rel === entryJs) {
      entryJsBytes = buf.byteLength;
      entryJsGzipBytes = gz;
    }
  }

  const entryCssBytes = entryCss ? (await readFile(path.join(targetDir, entryCss))).byteLength : 0;

  if (initialJsGzipBytes > MAX_ADMIN_ENTRY_GZIP_BYTES) {
    throw new Error(
      `Standalone admin initial JS closure exceeds gzip budget (${initialJsGzipBytes} > ${MAX_ADMIN_ENTRY_GZIP_BYTES} bytes). Files: ${initialJsFiles.join(", ")}`,
    );
  }

  const soundsOutDir = path.join(targetDir, "sounds");
  await mkdir(soundsOutDir, { recursive: true });
  await Promise.all(
    ADMIN_BUILTIN_SOUND_FILES.map((file) =>
      copyFile(path.join(projectRoot, "assets", "sounds", file), path.join(soundsOutDir, file)),
    ),
  );
  const soundFiles = ADMIN_BUILTIN_SOUND_FILES.map((file) => `sounds/${file}`);

  const fontsOutDir = path.join(targetDir, "fonts");
  await mkdir(fontsOutDir, { recursive: true });
  await Promise.all(
    ADMIN_BUILTIN_FONT_FILES.map((file) =>
      copyFile(path.join(projectRoot, "assets", "fonts", file), path.join(fontsOutDir, file)),
    ),
  );
  const fontFiles = ADMIN_BUILTIN_FONT_FILES.map((file) => `fonts/${file}`);

  const html = renderAdminHtml({ entryJs, entryCss, preloadJs });
  await writeFile(path.join(targetDir, "index.html"), html, "utf8");

  const manifest = {
    entryJs,
    entryCss: entryCss || null,
    entryJsBytes,
    entryJsGzipBytes,
    initialJsFiles,
    initialJsBytes,
    initialJsGzipBytes,
    entryCssBytes,
    chunks: chunks.sort(),
    soundFiles,
    fontFiles,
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
