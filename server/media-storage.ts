import crypto from "crypto";
import fs from "fs";
import path from "path";
import express, { type Express, type Request, type Response } from "express";
import { eq } from "drizzle-orm";

import { adminAuditLogs, adminMediaAssets, type AdminMediaAssetRow } from "../drizzle/schema";
import { createHttpRateLimiter } from "./game/http-rate-limit";
import { getDb, type DbClient } from "./db";
import { sdk } from "./_core/sdk";

export const MAX_AUDIO_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGE_UPLOAD_BYTES = 3 * 1024 * 1024;
export const MEDIA_ASSET_ID_RE = /^[a-f0-9-]{8,36}$/i;

export type MediaAssetCategory = "music" | "sfx" | "image";

export interface DetectedMediaMagic {
  mimeType: string;
  ext: string;
  kind: "audio" | "image";
}

const VALID_CATEGORIES = new Set<string>(["music", "sfx", "image"]);
const M4A_BRANDS = new Set<string>([
  "M4A ",
  "M4B ",
  "M4P ",
  "mp41",
  "mp42",
  "isom",
  "iso2",
  "avc1",
  "dash",
]);

/**
 * يفحص البصمة الثنائية (Magic Bytes) لملفات الصوت والصور المدعومة.
 * يرفض تلقائيًا SVG / XML / HTML وأي صيغة غير معروفة حتى لو غُيّر الامتداد أو Content-Type.
 */
export function detectMediaMagic(buffer: Buffer): DetectedMediaMagic | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null;

  // رفض صريح لأي محتوى نصي قد يكون SVG/XML/HTML
  const headText = buffer.subarray(0, Math.min(buffer.length, 64)).toString("utf8").trimStart().toLowerCase();
  if (headText.startsWith("<svg") || headText.startsWith("<?xml") || headText.startsWith("<!doctype") || headText.startsWith("<html") || headText.startsWith("<script")) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png", kind: "image" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg", kind: "image" };
  }

  // RIFF container: WEBP or WAV
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF"
  ) {
    const formType = buffer.subarray(8, 12).toString("ascii");
    if (formType === "WEBP") {
      return { mimeType: "image/webp", ext: "webp", kind: "image" };
    }
    if (formType === "WAVE") {
      return { mimeType: "audio/wav", ext: "wav", kind: "audio" };
    }
  }

  // OGG: OggS
  if (buffer.subarray(0, 4).toString("ascii") === "OggS") {
    return { mimeType: "audio/ogg", ext: "ogg", kind: "audio" };
  }

  // M4A / MP4 audio: ....ftyp<brand>
  if (
    buffer.length >= 12 &&
    buffer.subarray(4, 8).toString("ascii") === "ftyp"
  ) {
    const majorBrand = buffer.subarray(8, 12).toString("ascii");
    if (M4A_BRANDS.has(majorBrand)) {
      return { mimeType: "audio/mp4", ext: "m4a", kind: "audio" };
    }
  }

  // MP3: ID3 tag or MPEG audio frame sync
  if (buffer.subarray(0, 3).toString("ascii") === "ID3") {
    return { mimeType: "audio/mpeg", ext: "mp3", kind: "audio" };
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0xff &&
    (buffer[1] & 0xe0) === 0xe0 &&
    (buffer[1] & 0x06) !== 0x00 &&
    (buffer[2] & 0xf0) !== 0xf0 &&
    (buffer[2] & 0x0c) !== 0x0c
  ) {
    return { mimeType: "audio/mpeg", ext: "mp3", kind: "audio" };
  }

  return null;
}

export function isMagicCompatibleWithCategory(
  detected: DetectedMediaMagic,
  category: MediaAssetCategory,
): boolean {
  if (category === "image") return detected.kind === "image";
  return detected.kind === "audio";
}

export function maxBytesForCategory(category: MediaAssetCategory): number {
  return category === "image" ? MAX_IMAGE_UPLOAD_BYTES : MAX_AUDIO_UPLOAD_BYTES;
}

export function resolveMediaStorageRoot(): string {
  const configured = process.env.MEDIA_STORAGE_DIR?.trim();
  return path.resolve(configured || path.join(process.cwd(), ".local-media"));
}

/**
 * يمنع اجتياز المسارات (path traversal): يعيد المسار المطلق فقط إن بقي داخل جذر التخزين.
 */
export function resolveSafeStoragePath(storageRoot: string, relPath: string): string | null {
  if (typeof relPath !== "string" || relPath.length === 0 || relPath.length > 200) return null;
  if (relPath.includes("\0") || relPath.includes("\\") || path.isAbsolute(relPath)) return null;
  const normalizedRoot = path.resolve(storageRoot);
  const resolved = path.resolve(normalizedRoot, relPath);
  const prefix = normalizedRoot.endsWith(path.sep) ? normalizedRoot : normalizedRoot + path.sep;
  if (!resolved.startsWith(prefix)) return null;
  return resolved;
}

export function sanitizeOriginalName(raw: unknown): string {
  if (typeof raw !== "string") return "media-file";
  const base = raw.replace(/[/\\]/g, "").replace(/[\x00-\x1f\x7f]/g, "").trim();
  return base.length > 0 ? base.slice(0, 160) : "media-file";
}

export async function writeMediaBuffer(
  storageRoot: string,
  category: MediaAssetCategory,
  assetId: string,
  ext: string,
  buffer: Buffer,
): Promise<{ relPath: string; fullPath: string; sha256: string }> {
  const relPath = path.posix.join(category, `${assetId}.${ext}`);
  const fullPath = resolveSafeStoragePath(storageRoot, relPath);
  if (!fullPath) {
    throw new Error("Unsafe media storage path");
  }
  await fs.promises.mkdir(path.dirname(fullPath), { recursive: true });
  const tmpPath = `${fullPath}.tmp-${crypto.randomBytes(4).toString("hex")}`;
  await fs.promises.writeFile(tmpPath, buffer);
  await fs.promises.rename(tmpPath, fullPath);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  return { relPath, fullPath, sha256 };
}

export async function deleteMediaFile(storageRoot: string, relPath: string): Promise<void> {
  const fullPath = resolveSafeStoragePath(storageRoot, relPath);
  if (!fullPath) return;
  try {
    await fs.promises.unlink(fullPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw err;
    }
  }
}

export function parseRangeHeader(
  rangeHeader: string | undefined,
  totalSize: number,
): { start: number; end: number } | "unsatisfiable" | null {
  if (typeof rangeHeader !== "string" || !rangeHeader.trim().toLowerCase().startsWith("bytes=")) {
    return null;
  }
  if (!Number.isInteger(totalSize) || totalSize <= 0) return "unsatisfiable";
  const spec = rangeHeader.trim().slice(6).trim();
  // نرفض الطلبات متعددة النطاقات لتبقى المعالجة بسيطة وآمنة
  if (spec.includes(",") || !spec.includes("-")) return null;
  const [rawStart, rawEnd] = spec.split("-", 2);

  if (rawStart === "" && rawEnd === "") return null;
  if (rawStart === "") {
    if (!/^\d+$/.test(rawEnd)) return null;
    const suffix = Number.parseInt(rawEnd, 10);
    if (suffix <= 0) return "unsatisfiable";
    const start = Math.max(0, totalSize - suffix);
    return { start, end: totalSize - 1 };
  }
  if (!/^\d+$/.test(rawStart)) return null;
  const start = Number.parseInt(rawStart, 10);
  if (start >= totalSize) return "unsatisfiable";

  if (rawEnd === "") {
    return { start, end: totalSize - 1 };
  }
  if (!/^\d+$/.test(rawEnd)) return null;
  const parsedEnd = Number.parseInt(rawEnd, 10);
  if (parsedEnd < start) return "unsatisfiable";
  return { start, end: Math.min(totalSize - 1, parsedEnd) };
}

interface MediaAssetMetaCacheEntry {
  asset: Pick<AdminMediaAssetRow, "id" | "storagePath" | "mimeType" | "sha256" | "sizeBytes">;
  fetchedAt: number;
}

const MEDIA_META_CACHE_TTL_MS = 5 * 60_000;
const MEDIA_META_CACHE_MAX = 200;
const mediaMetaCache = new Map<string, MediaAssetMetaCacheEntry>();

export function invalidateMediaAssetCache(assetId?: string): void {
  if (!assetId) {
    mediaMetaCache.clear();
    return;
  }
  mediaMetaCache.delete(assetId);
}

export function getMediaAssetCacheStats(): { entries: number; maxEntries: number; ttlMs: number } {
  const now = Date.now();
  let fresh = 0;
  for (const [key, entry] of mediaMetaCache.entries()) {
    if (now - entry.fetchedAt < MEDIA_META_CACHE_TTL_MS) {
      fresh += 1;
    } else {
      mediaMetaCache.delete(key);
    }
  }
  return {
    entries: fresh,
    maxEntries: MEDIA_META_CACHE_MAX,
    ttlMs: MEDIA_META_CACHE_TTL_MS,
  };
}

function cacheMediaMeta(
  asset: Pick<AdminMediaAssetRow, "id" | "storagePath" | "mimeType" | "sha256" | "sizeBytes">,
): void {
  if (mediaMetaCache.size >= MEDIA_META_CACHE_MAX) {
    const oldestKey = mediaMetaCache.keys().next().value;
    if (oldestKey) mediaMetaCache.delete(oldestKey);
  }
  mediaMetaCache.set(asset.id, { asset, fetchedAt: Date.now() });
}

interface AuthenticatedActor {
  id: number;
  role?: string;
}

export interface MediaRoutesDeps {
  authenticate?: (req: Request) => Promise<AuthenticatedActor | null>;
  getDbClient?: () => Promise<DbClient | null>;
  storageRoot?: string;
  rateLimitAllowed?: (key: string) => boolean;
  lookupAsset?: (
    assetId: string,
  ) => Promise<Pick<AdminMediaAssetRow, "id" | "storagePath" | "mimeType" | "sha256" | "sizeBytes"> | null>;
  insertAsset?: (row: {
    id: string;
    category: MediaAssetCategory;
    originalName: string;
    storagePath: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: number;
  }) => Promise<void>;
}

function decodeHeaderFilename(raw: unknown): string {
  if (typeof raw !== "string") return "media-file";
  try {
    return sanitizeOriginalName(decodeURIComponent(raw));
  } catch {
    return sanitizeOriginalName(raw);
  }
}

function parseBase64Payload(raw: string): Buffer | null {
  const cleaned = raw.trim().replace(/^data:[a-z0-9/+.+-]+;base64,/i, "").replace(/\s+/g, "");
  if (cleaned.length === 0) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  return Buffer.from(cleaned, "base64");
}

export function registerMediaRoutes(app: Express, deps: MediaRoutesDeps = {}): void {
  const authenticate =
    deps.authenticate ??
    (async (req: Request) => {
      try {
        const user = await sdk.authenticateRequest(req);
        return user ? { id: user.id, role: user.role } : null;
      } catch {
        return null;
      }
    });
  const getDbClient = deps.getDbClient ?? (() => getDb());
  const storageRoot = path.resolve(deps.storageRoot ?? resolveMediaStorageRoot());
  const rateLimitAllowed = deps.rateLimitAllowed ?? createHttpRateLimiter({ windowMs: 60_000, max: 30 });

  const defaultLookupAsset = async (assetId: string) => {
    const cached = mediaMetaCache.get(assetId);
    if (cached && Date.now() - cached.fetchedAt < MEDIA_META_CACHE_TTL_MS) {
      return cached.asset;
    }
    const db = await getDbClient();
    if (!db) return null;
    const rows = await db
      .select({
        id: adminMediaAssets.id,
        storagePath: adminMediaAssets.storagePath,
        mimeType: adminMediaAssets.mimeType,
        sha256: adminMediaAssets.sha256,
        sizeBytes: adminMediaAssets.sizeBytes,
      })
      .from(adminMediaAssets)
      .where(eq(adminMediaAssets.id, assetId))
      .limit(1);
    const row = rows[0] ?? null;
    if (row) cacheMediaMeta(row);
    return row;
  };
  const lookupAsset = deps.lookupAsset ?? defaultLookupAsset;

  const defaultInsertAsset = async (row: {
    id: string;
    category: MediaAssetCategory;
    originalName: string;
    storagePath: string;
    mimeType: string;
    sizeBytes: number;
    sha256: string;
    uploadedBy: number;
  }) => {
    const db = await getDbClient();
    if (!db) throw new Error("DATABASE_UNAVAILABLE");
    await db.transaction(async (tx) => {
      await tx.insert(adminMediaAssets).values(row);
      await tx.insert(adminAuditLogs).values({
        actorUserId: row.uploadedBy,
        targetUserId: null,
        action: "media.uploaded",
        details: JSON.stringify({
          assetId: row.id,
          category: row.category,
          originalName: row.originalName,
          mimeType: row.mimeType,
          sizeBytes: row.sizeBytes,
        }),
      });
    });
  };
  const insertAsset = deps.insertAsset ?? defaultInsertAsset;

  const rawUploadParser = express.raw({
    type: ["application/octet-stream", "audio/*", "image/*"],
    limit: MAX_AUDIO_UPLOAD_BYTES + 1024,
  });

  app.post(
    "/api/admin/media/upload",
    async (req: Request, res: Response, next) => {
      const clientKey = req.ip ?? "unknown";
      if (!rateLimitAllowed(clientKey)) {
        res.setHeader("Retry-After", "60");
        res.status(429).json({ error: "عدد محاولات الرفع كبير جدًا، حاول بعد دقيقة." });
        return;
      }
      const actor = await authenticate(req);
      if (!actor) {
        res.status(401).json({ error: "تسجيل الدخول مطلوب." });
        return;
      }
      if (actor.role !== "admin") {
        res.status(403).json({ error: "هذا الإجراء مخصّص للمشرفين فقط." });
        return;
      }
      (req as Request & { __mediaActor?: AuthenticatedActor }).__mediaActor = actor;
      next();
    },
    rawUploadParser,
    async (req: Request, res: Response) => {
      const actor = (req as Request & { __mediaActor?: AuthenticatedActor }).__mediaActor;
      if (!actor) {
        res.status(401).json({ error: "تسجيل الدخول مطلوب." });
        return;
      }

      let rawCategory: unknown;
      let originalName = "media-file";
      let buffer: Buffer | null = null;

      if (Buffer.isBuffer(req.body)) {
        rawCategory = req.headers["x-media-category"];
        originalName = decodeHeaderFilename(req.headers["x-media-filename"]);
        buffer = req.body;
      } else if (req.body && typeof req.body === "object") {
        const payload = req.body as { category?: unknown; originalName?: unknown; base64?: unknown };
        rawCategory = payload.category;
        originalName = sanitizeOriginalName(payload.originalName);
        if (typeof payload.base64 !== "string") {
          res.status(400).json({ error: "بيانات الملف مفقودة." });
          return;
        }
        // تقدير أولي سريع قبل فكّ base64 لتفادي استهلاك الذاكرة
        const approxBytes = Math.ceil(payload.base64.length * 0.75);
        if (approxBytes > MAX_AUDIO_UPLOAD_BYTES + 4096) {
          res.status(413).json({ error: "حجم الملف يتجاوز الحد المسموح به." });
          return;
        }
        buffer = parseBase64Payload(payload.base64);
      }

      const categoryStr = typeof rawCategory === "string" ? rawCategory.trim() : "";
      if (!VALID_CATEGORIES.has(categoryStr)) {
        res.status(400).json({ error: "تصنيف الملف غير صالح (music أو sfx أو image)." });
        return;
      }
      const category = categoryStr as MediaAssetCategory;

      if (!buffer || buffer.length === 0) {
        res.status(400).json({ error: "محتوى الملف فارغ أو غير صالح." });
        return;
      }

      const maxBytes = maxBytesForCategory(category);
      if (buffer.length > maxBytes) {
        const maxMb = Math.round(maxBytes / (1024 * 1024));
        res.status(413).json({ error: `حجم الملف يتجاوز الحد الأقصى (${maxMb} ميجابايت).` });
        return;
      }

      const detected = detectMediaMagic(buffer);
      if (!detected || !isMagicCompatibleWithCategory(detected, category)) {
        res.status(400).json({
          error:
            category === "image"
              ? "نوع الصورة غير مدعوم — يُقبل PNG أو JPEG أو WEBP فقط (يُرفض SVG)."
              : "نوع الصوت غير مدعوم — يُقبل MP3 أو M4A أو OGG أو WAV فقط.",
        });
        return;
      }

      const id = crypto.randomUUID();
      let written: { relPath: string; fullPath: string; sha256: string } | null = null;
      try {
        written = await writeMediaBuffer(storageRoot, category, id, detected.ext, buffer);
        await insertAsset({
          id,
          category,
          originalName,
          storagePath: written.relPath,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
          sha256: written.sha256,
          uploadedBy: actor.id,
        });
        cacheMediaMeta({
          id,
          storagePath: written.relPath,
          mimeType: detected.mimeType,
          sha256: written.sha256,
          sizeBytes: buffer.length,
        });
        res.status(201).json({
          id,
          category,
          originalName,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
          url: `/api/media/${id}`,
        });
      } catch (err) {
        if (written) {
          await deleteMediaFile(storageRoot, written.relPath).catch(() => undefined);
        }
        const message = err instanceof Error && err.message === "DATABASE_UNAVAILABLE"
          ? "قاعدة البيانات غير متاحة حاليًا."
          : "تعذر حفظ الملف على الخادم.";
        res.status(500).json({ error: message });
      }
    },
  );

  app.get("/api/media/:assetId", async (req: Request, res: Response) => {
    const assetId = req.params.assetId ?? "";
    if (!MEDIA_ASSET_ID_RE.test(assetId)) {
      res.status(400).json({ error: "معرّف الملف غير صالح." });
      return;
    }

    let asset: Pick<AdminMediaAssetRow, "id" | "storagePath" | "mimeType" | "sha256" | "sizeBytes"> | null;
    try {
      asset = await lookupAsset(assetId);
    } catch {
      res.status(500).json({ error: "تعذر الوصول إلى بيانات الملف." });
      return;
    }
    if (!asset) {
      res.status(404).json({ error: "الملف غير موجود." });
      return;
    }

    const fullPath = resolveSafeStoragePath(storageRoot, asset.storagePath);
    if (!fullPath) {
      res.status(404).json({ error: "الملف غير موجود." });
      return;
    }

    let stat: fs.Stats;
    try {
      stat = await fs.promises.stat(fullPath);
      if (!stat.isFile()) {
        res.status(404).json({ error: "الملف غير موجود." });
        return;
      }
    } catch {
      res.status(404).json({ error: "الملف غير موجود." });
      return;
    }

    const etag = `"${asset.sha256}"`;
    res.setHeader("Content-Type", asset.mimeType);
    res.setHeader("Accept-Ranges", "bytes");
    res.setHeader("ETag", etag);
    res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", "inline");

    if (req.headers["if-none-match"] === etag) {
      res.status(304).end();
      return;
    }

    const rangeResult = parseRangeHeader(req.headers.range, stat.size);
    if (rangeResult === "unsatisfiable") {
      res.setHeader("Content-Range", `bytes */${stat.size}`);
      res.status(416).end();
      return;
    }

    if (rangeResult) {
      const { start, end } = rangeResult;
      res.status(206);
      res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
      res.setHeader("Content-Length", String(end - start + 1));
      const stream = fs.createReadStream(fullPath, { start, end });
      stream.on("error", () => {
        if (!res.headersSent) res.status(500).end();
        else res.end();
      });
      stream.pipe(res);
      return;
    }

    res.status(200);
    res.setHeader("Content-Length", String(stat.size));
    const stream = fs.createReadStream(fullPath);
    stream.on("error", () => {
      if (!res.headersSent) res.status(500).end();
      else res.end();
    });
    stream.pipe(res);
  });
}
