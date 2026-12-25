import { createHash } from "node:crypto";
import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { basename, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const STATIC_ASSET_PATTERN = /\.(?:aac|css|flac|gif|ico|jpe?g|js|json|m4a|map|mp3|mp4|ogg|png|svg|ttf|wasm|wav|webm|webmanifest|webp|woff2?|xml)$/i;
const NETWORK_ONLY_PREFIXES = ["/api", "/trpc", "/ws", "/rtc", "/admin"];
const CACHE_VERSION_PATTERN = /const CACHE_VERSION = (?:"__TAR_NEEB_CACHE_VERSION__"|"[a-f0-9]{64}");/;
const CACHE_VERSION_PLACEHOLDER = 'const CACHE_VERSION = "__TAR_NEEB_CACHE_VERSION__";';

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
  const files = [];
  for (const entry of entries) {
    const absolutePath = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(absolutePath)));
    else if (entry.isFile()) files.push(absolutePath);
  }
  return files;
}

function toUrlPath(root, filePath) {
  const rootUrl = pathToFileURL(`${root}${sep}`).href;
  return `/${pathToFileURL(filePath).href.slice(rootUrl.length)}`;
}

function isNetworkOnlyPath(pathname) {
  return NETWORK_ONLY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export async function generatePrecacheManifest(exportDirectory) {
  const root = resolve(exportDirectory);
  const rootInfo = await stat(root);
  if (!rootInfo.isDirectory()) throw new Error(`Web export directory is not a directory: ${root}`);

  const files = await collectFiles(root);
  const indexPath = join(root, "index.html");
  const serviceWorkerPath = join(root, "sw.js");
  const serviceWorkerSource = await readFile(serviceWorkerPath, "utf8");
  const normalizedServiceWorker = serviceWorkerSource.replace(
    CACHE_VERSION_PATTERN,
    CACHE_VERSION_PLACEHOLDER,
  );
  if (!CACHE_VERSION_PATTERN.test(serviceWorkerSource)) {
    throw new Error("Web export service worker is missing the deterministic cache version marker");
  }

  const shell = ["/index.html"];
  const assetFiles = files
    .filter((filePath) => filePath !== indexPath && filePath !== serviceWorkerPath)
    .map((filePath) => ({ filePath, urlPath: toUrlPath(root, filePath) }))
    .filter(({ filePath, urlPath }) => {
      const name = basename(filePath);
      return name !== "precache-manifest.json" && STATIC_ASSET_PATTERN.test(urlPath) && !isNetworkOnlyPath(urlPath);
    })
    .sort((left, right) => (left.urlPath < right.urlPath ? -1 : left.urlPath > right.urlPath ? 1 : 0));

  const hash = createHash("sha256");
  hash.update("tarneeb-precache-v1\0");
  hash.update(Buffer.from(normalizedServiceWorker));
  for (const { filePath, urlPath } of [{ filePath: indexPath, urlPath: "/index.html" }, ...assetFiles]) {
    hash.update("\0");
    hash.update(urlPath);
    hash.update("\0");
    hash.update(await readFile(filePath));
  }
  const version = hash.digest("hex");
  const manifest = { version, shell, assets: assetFiles.map(({ urlPath }) => urlPath) };
  const manifestPath = join(root, "precache-manifest.json");
  const temporaryPath = `${manifestPath}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  await rename(temporaryPath, manifestPath);
  await writeFile(
    serviceWorkerPath,
    serviceWorkerSource.replace(CACHE_VERSION_PATTERN, `const CACHE_VERSION = "${version}";`),
    "utf8",
  );
  return { manifestPath, version, shell, assets: manifest.assets };
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const outputDirectory = process.argv[2] ?? "web-dist";
  const result = await generatePrecacheManifest(outputDirectory);
  console.log(
    JSON.stringify({
      manifest: result.manifestPath,
      version: result.version,
      shell: result.shell,
      assetCount: result.assets.length,
    }),
  );
}
