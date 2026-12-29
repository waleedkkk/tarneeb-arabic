import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const PRIMARY_FONT_PATTERNS = [
  /IBMPlexSansArabic_400Regular\.[^/"']+\.woff2$/i,
  /IBMPlexSansArabic_700Bold\.[^/"']+\.woff2$/i,
];

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const files = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

function toUrlPath(root, filePath) {
  const rootUrl = pathToFileURL(`${root}${sep}`).href;
  return `/${pathToFileURL(filePath).href.slice(rootUrl.length)}`;
}

/**
 * يزيل وسوم preload المكررة، يرفع أولوية حزمة entry.js بوسم preload + fetchpriority="high"،
 * ويضيف preload للخطين الأساسيين (WOFF2) ليبدأ تنزيلهما بالتوازي مع الجافاسكربت.
 */
export function optimizeExportedHtml(html, primaryFontUrls = []) {
  if (typeof html !== "string" || !html) return html;

  let out = html;

  // 1) إزالة تكرار وسوم <link rel="preload" ...> لنفس href + as
  const seenPreloads = new Set();
  out = out.replace(/<link\b[^>]*\brel=["']preload["'][^>]*>/gi, (tag) => {
    const href = /\bhref=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    const asType = /\bas=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    if (!href) return tag;
    const key = `${asType}|${href}`;
    if (seenPreloads.has(key)) return "";
    seenPreloads.add(key);
    return tag;
  });

  // 2) اكتشاف الحزم الحرجة (__common و entry) وإضافة fetchpriority="high" للوسمين (بحد أقصى سكربتين)
  const criticalScriptUrls = [];
  out = out.replace(
    /<script\b([^>]*)\bsrc=["'](\/_expo\/static\/js\/web\/(?:__common|entry)-[^"']+\.js)["']([^>]*)><\/script>/gi,
    (full, before, src, after) => {
      if (criticalScriptUrls.length < 2 && !criticalScriptUrls.includes(src)) {
        criticalScriptUrls.push(src);
      }
      if (/\bfetchpriority=/i.test(full)) return full;
      return `<script${before}src="${src}"${after} fetchpriority="high"></script>`;
    },
  );

  // 3) حقن preload للحزم الحرجة والخطوط الأساسية (WOFF2) في أعلى <head>
  const injectTags = [];
  for (const scriptUrl of criticalScriptUrls) {
    if (seenPreloads.has(`script|${scriptUrl}`)) continue;
    injectTags.push(`<link rel="preload" href="${scriptUrl}" as="script" fetchpriority="high"/>`);
    seenPreloads.add(`script|${scriptUrl}`);
  }
  for (const fontUrl of primaryFontUrls) {
    if (!fontUrl || seenPreloads.has(`font|${fontUrl}`)) continue;
    injectTags.push(`<link rel="preload" href="${fontUrl}" as="font" type="font/woff2" crossorigin="anonymous"/>`);
    seenPreloads.add(`font|${fontUrl}`);
  }

  if (injectTags.length > 0) {
    const injection = injectTags.join("");
    if (/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i.test(out)) {
      out = out.replace(/(<meta\b[^>]*\bname=["']viewport["'][^>]*>)/i, `$1${injection}`);
    } else if (/<head\b[^>]*>/i.test(out)) {
      out = out.replace(/(<head\b[^>]*>)/i, `$1${injection}`);
    }
  }

  return out;
}

export async function optimizeWebHtmlDirectory(exportDirectory) {
  const root = resolve(exportDirectory);
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error(`Not a directory: ${root}`);

  const allFiles = await collectFiles(root);
  const urlPaths = allFiles.map((filePath) => ({ filePath, urlPath: toUrlPath(root, filePath) }));

  const primaryFontUrls = [];
  for (const pattern of PRIMARY_FONT_PATTERNS) {
    const match = urlPaths.find(({ urlPath }) => pattern.test(urlPath));
    if (match) primaryFontUrls.push(match.urlPath);
  }

  let updatedCount = 0;
  for (const { filePath } of urlPaths) {
    if (extname(filePath).toLowerCase() !== ".html") continue;
    const raw = await readFile(filePath, "utf8");
    const optimized = optimizeExportedHtml(raw, primaryFontUrls);
    if (optimized !== raw) {
      await writeFile(filePath, optimized, "utf8");
      updatedCount += 1;
    }
  }

  return { updatedCount, primaryFontUrls };
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const outputDirectory = process.argv[2] ?? "web-dist";
  const result = await optimizeWebHtmlDirectory(outputDirectory);
  console.log(JSON.stringify(result));
}
