import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { brotliCompress, constants as zlibConstants, gzip } from "node:zlib";
import { promisify } from "node:util";

const brotliCompressAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const COMPRESSIBLE_EXTENSIONS = new Set([
  ".css",
  ".html",
  ".js",
  ".json",
  ".svg",
  ".ttf",
  ".txt",
  ".webmanifest",
  ".xml",
]);
const MIN_COMPRESS_BYTES = 1024;
const CONCURRENCY = 4;

async function collectCompressibleFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const files = [];
  for (const entry of entries) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectCompressibleFiles(full)));
    } else if (entry.isFile()) {
      const ext = extname(entry.name).toLowerCase();
      if (COMPRESSIBLE_EXTENSIONS.has(ext)) {
        const info = await stat(full);
        if (info.size >= MIN_COMPRESS_BYTES) {
          files.push({ filePath: full, size: info.size });
        }
      }
    }
  }
  return files;
}

export async function precompressWebDirectory(exportDirectory) {
  const root = resolve(exportDirectory);
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error(`Not a directory: ${root}`);

  const targets = await collectCompressibleFiles(root);
  let brotliCount = 0;
  let gzipCount = 0;
  let rawBytes = 0;
  let brotliBytes = 0;
  let gzipBytes = 0;

  let index = 0;
  async function worker() {
    while (index < targets.length) {
      const current = targets[index++];
      const body = await readFile(current.filePath);
      rawBytes += body.byteLength;

      const [brBuf, gzBuf] = await Promise.all([
        brotliCompressAsync(body, {
          params: {
            [zlibConstants.BROTLI_PARAM_QUALITY]: 11,
            [zlibConstants.BROTLI_PARAM_SIZE_HINT]: body.byteLength,
          },
        }),
        gzipAsync(body, { level: 9 }),
      ]);

      if (brBuf.byteLength < body.byteLength) {
        await writeFile(`${current.filePath}.br`, brBuf);
        brotliCount += 1;
        brotliBytes += brBuf.byteLength;
      }
      if (gzBuf.byteLength < body.byteLength) {
        await writeFile(`${current.filePath}.gz`, gzBuf);
        gzipCount += 1;
        gzipBytes += gzBuf.byteLength;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, targets.length)) }, () => worker()));

  return {
    scanned: targets.length,
    brotliCount,
    gzipCount,
    rawBytes,
    brotliBytes,
    gzipBytes,
  };
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : "";
if (import.meta.url === invokedPath) {
  const outputDirectory = process.argv[2] ?? "web-dist";
  const result = await precompressWebDirectory(outputDirectory);
  console.log(JSON.stringify(result));
}
