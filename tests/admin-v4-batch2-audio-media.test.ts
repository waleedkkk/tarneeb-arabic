import express from "express";
import fs from "fs";
import http from "http";
import os from "os";
import path from "path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  DEFAULT_GAME_ADMIN_CONFIG,
  DEFAULT_PUBLIC_MUSIC_CATALOG,
  gameAdminConfigSchema,
  normalizeGameAdminConfig,
  shouldShowPlayerMusicControls,
  summarizeConfigDiff,
} from "../shared/game-admin-config";
import {
  computeEffectiveMusicVolume,
  normalizeMusicTrack,
  resolveEffectiveMusicTrack,
  resolveMediaAssetUri,
} from "../lib/tarneeb/music";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import { mergeRemoteDefaultsIntoSettings } from "../lib/tarneeb/remote-config-store";
import {
  detectMediaMagic,
  invalidateMediaAssetCache,
  isMagicCompatibleWithCategory,
  parseRangeHeader,
  registerMediaRoutes,
  resolveSafeStoragePath,
  type MediaAssetCategory,
} from "../server/media-storage";
import { appRouter } from "../server/routers";

function makeMp3Buffer(): Buffer {
  // ID3v2 header + dummy audio frame bytes
  return Buffer.concat([Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00", "binary"), Buffer.alloc(64, 0xaa)]);
}

function makePngBuffer(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(32, 0x11),
  ]);
}

function makeJpegBuffer(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32, 0x22)]);
}

function makeWebpBuffer(): Buffer {
  return Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4, 0x20), Buffer.from("WEBP"), Buffer.alloc(16, 0x33)]);
}

function makeWavBuffer(): Buffer {
  return Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4, 0x20), Buffer.from("WAVE"), Buffer.alloc(16, 0x44)]);
}

function makeOggBuffer(): Buffer {
  return Buffer.concat([Buffer.from("OggS"), Buffer.alloc(24, 0x55)]);
}

function makeM4aBuffer(): Buffer {
  return Buffer.concat([Buffer.from([0x00, 0x00, 0x00, 0x20]), Buffer.from("ftypM4A "), Buffer.alloc(24, 0x66)]);
}

describe("media-storage magic bytes, path safety, and Range parsing", () => {
  it("يكتشف جميع الصيغ الصوتية والصورية المسموح بها ويرفض SVG/HTML/النصوص", () => {
    expect(detectMediaMagic(makeMp3Buffer())).toEqual({ mimeType: "audio/mpeg", ext: "mp3", kind: "audio" });
    expect(detectMediaMagic(Buffer.from([0xff, 0xfb, 0x90, 0x00, 0x01]))).toEqual({
      mimeType: "audio/mpeg",
      ext: "mp3",
      kind: "audio",
    });
    expect(detectMediaMagic(makeWavBuffer())).toEqual({ mimeType: "audio/wav", ext: "wav", kind: "audio" });
    expect(detectMediaMagic(makeOggBuffer())).toEqual({ mimeType: "audio/ogg", ext: "ogg", kind: "audio" });
    expect(detectMediaMagic(makeM4aBuffer())).toEqual({ mimeType: "audio/mp4", ext: "m4a", kind: "audio" });
    expect(detectMediaMagic(makePngBuffer())).toEqual({ mimeType: "image/png", ext: "png", kind: "image" });
    expect(detectMediaMagic(makeJpegBuffer())).toEqual({ mimeType: "image/jpeg", ext: "jpg", kind: "image" });
    expect(detectMediaMagic(makeWebpBuffer())).toEqual({ mimeType: "image/webp", ext: "webp", kind: "image" });

    expect(detectMediaMagic(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(detectMediaMagic(Buffer.from("<?xml version='1.0'?><svg/>"))).toBeNull();
    expect(detectMediaMagic(Buffer.from("  <!DOCTYPE html><html></html>"))).toBeNull();
    expect(detectMediaMagic(Buffer.from("random-unknown-bytes-here"))).toBeNull();
    expect(detectMediaMagic(Buffer.alloc(0))).toBeNull();

    const png = detectMediaMagic(makePngBuffer())!;
    const mp3 = detectMediaMagic(makeMp3Buffer())!;
    expect(isMagicCompatibleWithCategory(png, "image")).toBe(true);
    expect(isMagicCompatibleWithCategory(png, "music")).toBe(false);
    expect(isMagicCompatibleWithCategory(mp3, "music")).toBe(true);
    expect(isMagicCompatibleWithCategory(mp3, "sfx")).toBe(true);
    expect(isMagicCompatibleWithCategory(mp3, "image")).toBe(false);
  });

  it("يمنع اجتياز المسارات داخل جذر التخزين", () => {
    const root = path.join(os.tmpdir(), "tarneeb-media-safe-test");
    expect(resolveSafeStoragePath(root, "music/abc.mp3")).toBe(path.resolve(root, "music/abc.mp3"));
    expect(resolveSafeStoragePath(root, "../etc/passwd")).toBeNull();
    expect(resolveSafeStoragePath(root, "music/../../etc/passwd")).toBeNull();
    expect(resolveSafeStoragePath(root, "/etc/passwd")).toBeNull();
    expect(resolveSafeStoragePath(root, "music\\abc.mp3")).toBeNull();
    expect(resolveSafeStoragePath(root, "music/abc\0.mp3")).toBeNull();
  });

  it("يحلّل ترويسة Range بدقة لحالات البث 206 و 416", () => {
    expect(parseRangeHeader("bytes=0-9", 100)).toEqual({ start: 0, end: 9 });
    expect(parseRangeHeader("bytes=10-", 100)).toEqual({ start: 10, end: 99 });
    expect(parseRangeHeader("bytes=-5", 100)).toEqual({ start: 95, end: 99 });
    expect(parseRangeHeader("bytes=0-500", 100)).toEqual({ start: 0, end: 99 });
    expect(parseRangeHeader("bytes=100-", 100)).toBe("unsatisfiable");
    expect(parseRangeHeader("bytes=20-10", 100)).toBe("unsatisfiable");
    expect(parseRangeHeader("bytes=0-2,5-8", 100)).toBeNull();
    expect(parseRangeHeader(undefined, 100)).toBeNull();
  });
});

describe("media-storage HTTP upload and Range streaming endpoints", () => {
  let tmpDir = "";
  let server: http.Server;
  let baseUrl = "";
  const store = new Map<
    string,
    {
      id: string;
      category: MediaAssetCategory;
      originalName: string;
      storagePath: string;
      mimeType: string;
      sizeBytes: number;
      sha256: string;
      uploadedBy: number;
    }
  >();

  beforeAll(async () => {
    tmpDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "tarneeb-media-http-"));
    invalidateMediaAssetCache();
    const app = express();
    app.use(express.json({ limit: "20mb" }));
    registerMediaRoutes(app, {
      storageRoot: tmpDir,
      authenticate: async (req) => {
        const auth = req.headers.authorization;
        if (auth === "Bearer admin-token") return { id: 1, role: "admin" };
        if (auth === "Bearer user-token") return { id: 2, role: "user" };
        return null;
      },
      lookupAsset: async (id) => store.get(id) ?? null,
      insertAsset: async (row) => {
        store.set(row.id, row);
      },
    });
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Failed to bind test server");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await fs.promises.rm(tmpDir, { recursive: true, force: true }).catch(() => undefined);
    invalidateMediaAssetCache();
  });

  it("يرفض الرفع لغير المسجلين (401) ولغير المشرفين (403) ويرفض SVG المزيف (400)", async () => {
    const mp3 = makeMp3Buffer();
    const unauth = await fetch(`${baseUrl}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "x-media-category": "music",
        "x-media-filename": "song.mp3",
      },
      body: new Uint8Array(mp3),
    });
    expect(unauth.status).toBe(401);

    const nonAdmin = await fetch(`${baseUrl}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        Authorization: "Bearer user-token",
        "Content-Type": "application/octet-stream",
        "x-media-category": "music",
        "x-media-filename": "song.mp3",
      },
      body: new Uint8Array(mp3),
    });
    expect(nonAdmin.status).toBe(403);

    const svgRes = await fetch(`${baseUrl}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        category: "image",
        originalName: "fake.png",
        base64: Buffer.from('<svg onload="alert(1)"></svg>').toString("base64"),
      }),
    });
    expect(svgRes.status).toBe(400);
  });

  it("يرفع MP3 ثنائيًا وصورة PNG بـ base64 ويبثهما مع 206 Partial Content و 304 و 416", async () => {
    const mp3 = makeMp3Buffer();
    const uploadRes = await fetch(`${baseUrl}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/octet-stream",
        "x-media-category": "music",
        "x-media-filename": encodeURIComponent("سهرة.mp3"),
      },
      body: new Uint8Array(mp3),
    });
    expect(uploadRes.status).toBe(201);
    const uploaded = (await uploadRes.json()) as { id: string; url: string; mimeType: string; sizeBytes: number };
    expect(uploaded.mimeType).toBe("audio/mpeg");
    expect(uploaded.sizeBytes).toBe(mp3.length);
    expect(uploaded.url).toBe(`/api/media/${uploaded.id}`);

    const fullRes = await fetch(`${baseUrl}${uploaded.url}`);
    expect(fullRes.status).toBe(200);
    expect(fullRes.headers.get("accept-ranges")).toBe("bytes");
    expect(fullRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(fullRes.headers.get("cache-control")).toContain("immutable");
    const etag = fullRes.headers.get("etag");
    expect(etag).toBeTruthy();

    const notMod = await fetch(`${baseUrl}${uploaded.url}`, { headers: { "If-None-Match": etag! } });
    expect(notMod.status).toBe(304);

    const rangeRes = await fetch(`${baseUrl}${uploaded.url}`, { headers: { Range: "bytes=0-2" } });
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toBe(`bytes 0-2/${mp3.length}`);
    expect(Buffer.from(await rangeRes.arrayBuffer()).toString("ascii")).toBe("ID3");

    const badRange = await fetch(`${baseUrl}${uploaded.url}`, { headers: { Range: "bytes=99999-" } });
    expect(badRange.status).toBe(416);

    const badId = await fetch(`${baseUrl}/api/media/bad%21id`);
    expect(badId.status).toBe(400);

    const pngRes = await fetch(`${baseUrl}/api/admin/media/upload`, {
      method: "POST",
      headers: {
        Authorization: "Bearer admin-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        category: "image",
        originalName: "logo.png",
        base64: makePngBuffer().toString("base64"),
      }),
    });
    expect(pngRes.status).toBe(201);
  });
});

describe("shared audio config schema, normalization, and diff summary", () => {
  it("يدمج الحقول الجديدة الـ 16 وقسم الصوت وينقّي القيم الخطرة", () => {
    const normalized = normalizeGameAdminConfig({
      defaults: {
        musicTrack: "custom-andalusi_01",
        soundEnabled: false,
        soundProfile: "بارزة",
        ambientAudioEnabled: true,
        hapticsEnabled: false,
        contractHapticsEnabled: false,
        contractHapticsStrength: "هادئة",
        musicAutoDuck: false,
        fontTheme: "noto",
        cardPipSize: "large",
        cardEmblemSize: "small",
        cardFanCurve: "deep",
        tableTextSize: "large",
        opponentCardDensity: "spacious",
        showStrengthIndicator: true,
        showOpponentProfileCards: false,
        showTrickAdvanceNotice: true,
      },
      audio: {
        musicGlobalMute: true,
        musicMaxVolumeCap: 180,
        musicPlaybackRate: 2.4,
        musicAutoDuckIntensity: "strong",
        stageMusicRouting: {
          enabled: true,
          homeTrackId: "custom-home_1",
          matchTrackId: "invalid track id!!",
          tensionTrackId: "oud-taqasim",
        },
        sfxGlobalEnabled: false,
        sfxOverrides: {
          cardPlay: { enabled: false, volumeScale: 99, playbackRate: 1.3, customUrl: "/api/media/abc-123", mediaAssetId: "abc-123" },
          trumpCut: { enabled: true, volumeScale: 0.01, playbackRate: 9, customUrl: "javascript:alert(1)", mediaAssetId: "bad" },
          unknownCue: { enabled: false, volumeScale: 1, customUrl: null, mediaAssetId: null },
        },
      },
    });

    expect(normalized.defaults.musicTrack).toBe("custom-andalusi_01");
    expect(normalized.defaults.soundEnabled).toBe(false);
    expect(normalized.defaults.soundProfile).toBe("بارزة");
    expect(normalized.defaults.fontTheme).toBe("noto");
    expect(normalized.defaults.showTrickAdvanceNotice).toBe(true);
    expect(normalized.audio.musicGlobalMute).toBe(true);
    expect(normalized.audio.musicMaxVolumeCap).toBe(100);
    expect(normalized.audio.musicPlaybackRate).toBe(1.5);
    expect(normalized.audio.musicAutoDuckIntensity).toBe("strong");
    expect(normalized.audio.stageMusicRouting).toEqual({
      enabled: true,
      homeTrackId: "custom-home_1",
      matchTrackId: null,
      tensionTrackId: "oud-taqasim",
    });
    expect(normalized.audio.sfxOverrides.cardPlay).toEqual({
      enabled: false,
      volumeScale: 1.5,
      playbackRate: 1.3,
      customUrl: "/api/media/abc-123",
      mediaAssetId: "abc-123",
    });
    expect(normalized.audio.sfxOverrides.trumpCut).toEqual({
      enabled: true,
      volumeScale: 0.2,
      playbackRate: 2,
      customUrl: null,
      mediaAssetId: null,
    });
    expect(summarizeConfigDiff(DEFAULT_GAME_ADMIN_CONFIG, normalized)).toContain("الصوتيات والموسيقى");

    const invalid = gameAdminConfigSchema.safeParse({
      ...DEFAULT_GAME_ADMIN_CONFIG,
      audio: {
        ...DEFAULT_GAME_ADMIN_CONFIG.audio,
        sfxOverrides: {
          cardPlay: { enabled: true, volumeScale: 1, customUrl: "javascript:alert(1)", mediaAssetId: null },
        },
      },
    });
    expect(invalid.success).toBe(false);
  });
});

describe("music helpers, stage routing, and remote defaults merging", () => {
  it("يدعم المعرّفات المخصصة ويحترم الكتم العالمي وسقف الصوت وشدة الخفض", () => {
    expect(normalizeMusicTrack("custom-tarab_01")).toBe("custom-tarab_01");
    expect(normalizeMusicTrack("oud-taqasim")).toBe("oud-taqasim");
    expect(normalizeMusicTrack("unknown-track")).toBe("cafe-nights");

    const muted = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 80,
      phase: "home",
      placement: "always",
      autoDuck: true,
      isDuckingForSfx: false,
      isHighTension: false,
      isForeground: true,
      globalMute: true,
    });
    expect(muted).toEqual({ shouldPlay: false, volume: 0 });

    const capped = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 100,
      phase: "home",
      placement: "always",
      autoDuck: false,
      isDuckingForSfx: false,
      isHighTension: false,
      isForeground: true,
      maxVolumeCap: 30,
    });
    const direct30 = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 30,
      phase: "home",
      placement: "always",
      autoDuck: false,
      isDuckingForSfx: false,
      isHighTension: false,
      isForeground: true,
    });
    expect(capped.volume).toBe(direct30.volume);

    const soft = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 70,
      phase: "playing",
      placement: "always",
      autoDuck: true,
      isDuckingForSfx: true,
      isHighTension: false,
      isForeground: true,
      autoDuckIntensity: "soft",
    });
    const balanced = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 70,
      phase: "playing",
      placement: "always",
      autoDuck: true,
      isDuckingForSfx: true,
      isHighTension: false,
      isForeground: true,
      autoDuckIntensity: "balanced",
    });
    const strong = computeEffectiveMusicVolume({
      enabled: true,
      volumePercent: 70,
      phase: "playing",
      placement: "always",
      autoDuck: true,
      isDuckingForSfx: true,
      isHighTension: false,
      isForeground: true,
      autoDuckIntensity: "strong",
    });
    expect(soft.volume).toBeGreaterThan(balanced.volume);
    expect(balanced.volume).toBeGreaterThan(strong.volume);
  });

  it("يحوّل المقطوعات حسب المرحلة ومستوى الفتح وينقّي روابط الوسائط", () => {
    const catalog = [
      ...DEFAULT_PUBLIC_MUSIC_CATALOG,
      {
        id: "custom-vip-1",
        title: "جلسة خاصة",
        maqam: "حجاز",
        subtitle: "",
        sourceType: "uploaded" as const,
        audioUrl: "/api/media/abc-123",
        mediaAssetId: "abc-123",
        enabled: true,
        isDefault: false,
        unlockLevel: 5,
        sortOrder: 3,
        stageTag: "tension" as const,
      },
    ];
    expect(
      resolveEffectiveMusicTrack({
        selectedTrack: "custom-vip-1",
        phase: "home",
        isHighTension: false,
        catalog,
        playerLevel: 2,
      }),
    ).toBe("cafe-nights");

    expect(
      resolveEffectiveMusicTrack({
        selectedTrack: "cafe-nights",
        phase: "playing",
        isHighTension: true,
        catalog,
        playerLevel: 10,
        stageMusicRouting: {
          enabled: true,
          homeTrackId: "tarab-evening",
          matchTrackId: "oud-taqasim",
          tensionTrackId: "custom-vip-1",
        },
      }),
    ).toBe("custom-vip-1");

    expect(resolveMediaAssetUri("/api/media/abc-123", "https://tarneb.duckdns.org")).toBe(
      "https://tarneb.duckdns.org/api/media/abc-123",
    );
    expect(resolveMediaAssetUri("/api/media/../secret", "https://tarneb.duckdns.org")).toBeNull();
    expect(resolveMediaAssetUri("javascript:alert(1)", "https://tarneb.duckdns.org")).toBeNull();
  });

  it("يدمج الافتراضيات الموسّعة عند أول فتح فقط ولا يمسح تفضيلات اللاعب", () => {
    const remoteDefaults = {
      ...DEFAULT_GAME_ADMIN_CONFIG.defaults,
      soundEnabled: false,
      fontTheme: "noto" as const,
      cardPipSize: "large" as const,
      musicTrack: "custom-home_1",
      showTrickAdvanceNotice: true,
    };
    const mergedFirstRun = mergeRemoteDefaultsIntoSettings(DEFAULT_SETTINGS, remoteDefaults, false);
    expect(mergedFirstRun.soundEnabled).toBe(false);
    expect(mergedFirstRun.fontTheme).toBe("noto");
    expect(mergedFirstRun.cardPipSize).toBe("large");
    expect(mergedFirstRun.musicTrack).toBe("custom-home_1");
    expect(mergedFirstRun.showTrickAdvanceNotice).toBe(true);

    const preserved = mergeRemoteDefaultsIntoSettings(DEFAULT_SETTINGS, remoteDefaults, true);
    expect(preserved).toBe(DEFAULT_SETTINGS);
  });
});

describe("tRPC admin audio/media authorization", () => {
  it("يحجب إجراءات الموسيقى والوسائط الإدارية عن غير المشرفين", async () => {
    const anonCaller = appRouter.createCaller({
      user: null,
      req: {} as any,
      res: {} as any,
    });
    const playerCaller = appRouter.createCaller({
      user: { id: 9, role: "user" } as any,
      req: {} as any,
      res: {} as any,
    });

    await expect(anonCaller.admin.listMusicTracks()).rejects.toThrow();
    await expect(anonCaller.admin.listMediaAssets()).rejects.toThrow();
    await expect(playerCaller.admin.listMusicTracks()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(playerCaller.admin.listMediaAssets()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      playerCaller.admin.createMusicTrack({
        title: "تجربة",
        maqam: "راست",
        subtitle: "",
        sourceType: "url",
        externalUrl: "https://example.com/a.mp3",
        enabled: true,
        isDefault: false,
        unlockLevel: 1,
        sortOrder: 5,
        stageTag: "any",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(playerCaller.admin.deleteMusicTrack({ id: "custom-abc123" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(playerCaller.admin.deleteMediaAsset({ id: "abc-123" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("يدعم إخفاء خيارات موسيقى الخلفية عن الأعضاء مع بقائها ظاهرة للمشرف العام", () => {
    expect(DEFAULT_GAME_ADMIN_CONFIG.audio.hideMusicControlsForPlayers).toBe(false);

    const normalized = normalizeGameAdminConfig({
      audio: { hideMusicControlsForPlayers: true },
    });
    expect(normalized.audio.hideMusicControlsForPlayers).toBe(true);
    expect(gameAdminConfigSchema.safeParse(DEFAULT_GAME_ADMIN_CONFIG).success).toBe(true);
    expect(gameAdminConfigSchema.safeParse(normalized).success).toBe(true);

    expect(
      shouldShowPlayerMusicControls({ musicGlobalMute: false, hideMusicControlsForPlayers: true }, false),
    ).toBe(false);
    expect(
      shouldShowPlayerMusicControls({ musicGlobalMute: false, hideMusicControlsForPlayers: true }, true),
    ).toBe(true);
    expect(
      shouldShowPlayerMusicControls({ musicGlobalMute: true, hideMusicControlsForPlayers: false }, false),
    ).toBe(true);

    const root = process.cwd();
    const audioTab = fs.readFileSync(path.join(root, "admin-web/src/tabs/AudioMediaTab.tsx"), "utf8");
    const settingsSrc = fs.readFileSync(path.join(root, "app/(tabs)/settings.tsx"), "utf8");
    const indexSrc = fs.readFileSync(path.join(root, "app/(tabs)/index.tsx"), "utf8");
    expect(audioTab).toContain("إخفاء خيارات موسيقى الخلفية عن الأعضاء");
    expect(settingsSrc).toContain("shouldShowPlayerMusicControls");
    expect(indexSrc).toContain("shouldShowPlayerMusicControls");
  });
});
