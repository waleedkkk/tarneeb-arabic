import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

import {
  BUILTIN_MUSIC_SOUND_URLS,
  BUILTIN_SFX_SOUND_URLS,
  PREVIEW_STAGES,
  computePreviewMusicState,
  computePreviewSfxState,
  formatPlaybackRate,
  formatVolumePercent,
  isSameOriginAudioUrl,
  resolveMusicTrackPreviewUrl,
  resolveSfxCuePreviewUrl,
  type PreviewStage,
} from "../admin-web/src/lib/audio-preview";
import { computeEffectiveMusicVolume } from "../lib/tarneeb/music";
import { syncLoopingPlayer } from "../lib/tarneeb/sound-playback";
import { ADMIN_BUILTIN_SOUND_FILES, buildAdminWeb } from "../scripts/build-admin-web.mjs";
import {
  BUILTIN_MUSIC_TRACK_IDS,
  DEFAULT_GAME_ADMIN_CONFIG,
  DEFAULT_PUBLIC_MUSIC_CATALOG,
  SFX_CUE_IDS,
  type GameAdminConfig,
  type PublicMusicTrack,
} from "../shared/game-admin-config";

const root = process.cwd();
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close();
        reject(new Error("Could not allocate port"));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

function cloneConfig(): GameAdminConfig {
  return structuredClone(DEFAULT_GAME_ADMIN_CONFIG);
}

afterAll(() => {
  for (const dir of tempDirs) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Admin live audio preview URL resolution", () => {
  it("maps every built-in music track and all 17 SFX cues to real bundled assets", () => {
    const allowedFiles = new Set<string>(ADMIN_BUILTIN_SOUND_FILES);
    expect(ADMIN_BUILTIN_SOUND_FILES).toHaveLength(20);

    for (const trackId of BUILTIN_MUSIC_TRACK_IDS) {
      const url = BUILTIN_MUSIC_SOUND_URLS[trackId];
      expect(url).toMatch(/^\/admin\/sounds\/music-.+\.mp3$/);
      const file = url.replace("/admin/sounds/", "");
      expect(allowedFiles.has(file), file).toBe(true);
      expect(existsSync(join(root, "assets", "sounds", file)), file).toBe(true);
      expect(
        resolveMusicTrackPreviewUrl({ id: trackId, sourceType: "builtin", audioUrl: null }),
      ).toBe(url);
    }

    const customTrack: Pick<PublicMusicTrack, "id" | "sourceType" | "audioUrl"> = {
      id: "custom-andalus",
      sourceType: "uploaded",
      audioUrl: "/api/media/abc-123",
    };
    expect(resolveMusicTrackPreviewUrl(customTrack)).toBe("/api/media/abc-123");

    expect(
      resolveMusicTrackPreviewUrl({
        id: "custom-remote",
        sourceType: "url",
        audioUrl: "https://example.com/song.mp3",
      }),
    ).toBe("https://example.com/song.mp3");

    for (const cueId of SFX_CUE_IDS) {
      const url = BUILTIN_SFX_SOUND_URLS[cueId];
      expect(url).toMatch(/^\/admin\/sounds\/.+\.(mp3|wav)$/);
      const file = url.replace("/admin/sounds/", "");
      expect(allowedFiles.has(file), file).toBe(true);
      expect(existsSync(join(root, "assets", "sounds", file)), file).toBe(true);
      expect(resolveSfxCuePreviewUrl(cueId, null)).toBe(url);
      expect(resolveSfxCuePreviewUrl(cueId, "/api/media/sfx-9")).toBe("/api/media/sfx-9");
    }
  });

  it("detects same-origin audio URLs safely without marking external HTTPS hosts", () => {
    expect(isSameOriginAudioUrl("/admin/sounds/music-cafe-nights.mp3")).toBe(true);
    expect(isSameOriginAudioUrl("/api/media/abc")).toBe(true);
    expect(isSameOriginAudioUrl("//cdn.example.com/a.mp3")).toBe(false);
    expect(isSameOriginAudioUrl("https://cdn.example.com/a.mp3")).toBe(false);
  });
});

describe("computePreviewMusicState parity with live game", () => {
  it("matches computeEffectiveMusicVolume across stages, duck intensities, and SFX ducking", () => {
    const intensities: GameAdminConfig["audio"]["musicAutoDuckIntensity"][] = [
      "soft",
      "balanced",
      "strong",
    ];
    for (const intensity of intensities) {
      for (const stage of PREVIEW_STAGES) {
        for (const autoDuck of [false, true]) {
          for (const isDuckingForSfx of [false, true]) {
            const cfg = cloneConfig();
            cfg.audio.musicAutoDuckIntensity = intensity;
            cfg.audio.musicMaxVolumeCap = 75;
            cfg.defaults.musicVolume = 85;
            cfg.defaults.musicAutoDuck = autoDuck;
            cfg.defaults.musicPlacement = "always";

            const preview = computePreviewMusicState({
              audio: cfg.audio,
              defaults: cfg.defaults,
              tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
              stage: stage.id as PreviewStage,
              isDuckingForSfx,
            });
            const game = computeEffectiveMusicVolume({
              enabled: true,
              volumePercent: 85,
              phase: stage.phase,
              placement: "always",
              autoDuck,
              isDuckingForSfx,
              isHighTension: stage.isHighTension,
              isForeground: true,
              globalMute: false,
              maxVolumeCap: 75,
              autoDuckIntensity: intensity,
            });

            expect(preview.shouldPlay).toBe(game.shouldPlay);
            expect(preview.volume).toBe(game.volume);
            expect(preview.wasCapped).toBe(true);
            expect(preview.clampedPercent).toBe(75);
          }
        }
      }
    }
  });

  it("reports Arabic mute reasons accurately and supports bypassMute auditioning", () => {
    const cfg = cloneConfig();
    cfg.audio.musicGlobalMute = true;
    const muted = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
    });
    expect(muted.shouldPlay).toBe(false);
    expect(muted.volume).toBe(0);
    expect(muted.muteReason).toContain("كتم الموسيقى العالمي");

    const bypassed = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
      bypassMute: true,
    });
    expect(bypassed.shouldPlay).toBe(true);
    expect(bypassed.volume).toBeGreaterThan(0);
    expect(bypassed.muteReason).toContain("كتم الموسيقى العالمي");

    cfg.audio.musicGlobalMute = false;
    cfg.audio.musicMaxVolumeCap = 0;
    const zeroCap = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
    });
    expect(zeroCap.shouldPlay).toBe(false);
    expect(zeroCap.muteReason).toContain("0%");

    cfg.audio.musicMaxVolumeCap = 100;
    cfg.defaults.musicPlacement = "homeOnly";
    const mismatch = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "playing",
    });
    expect(mismatch.shouldPlay).toBe(false);
    expect(mismatch.muteReason).toContain("موضع التشغيل");
  });

  it("applies stageMusicRouting and forcedTrackId accurately", () => {
    const cfg = cloneConfig();
    cfg.audio.stageMusicRouting = {
      enabled: true,
      homeTrackId: "oud-taqasim",
      matchTrackId: "cafe-nights",
      tensionTrackId: "tarab-evening",
    };

    const home = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
    });
    expect(home.resolvedTrack?.id).toBe("oud-taqasim");
    expect(home.routedByStage).toBe(true);

    const tension = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "tension",
    });
    expect(tension.resolvedTrack?.id).toBe("tarab-evening");
    expect(tension.routedByStage).toBe(true);

    const forced = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "tension",
      forcedTrackId: "cafe-nights",
    });
    expect(forced.resolvedTrack?.id).toBe("cafe-nights");
    expect(forced.routedByStage).toBe(false);
    expect(forced.playbackRate).toBe(1);
  });

  it("applies musicPlaybackRate and playbackRateOverride with clamping and formatting", () => {
    const cfg = cloneConfig();
    cfg.audio.musicPlaybackRate = 1.25;

    const fromConfig = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
    });
    expect(fromConfig.playbackRate).toBe(1.25);
    expect(formatPlaybackRate(fromConfig.playbackRate)).toBe("1.25×");
    expect(formatPlaybackRate(1)).toBe("1×");
    expect(formatPlaybackRate(1.5)).toBe("1.5×");

    const overridden = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
      playbackRateOverride: 0.75,
    });
    expect(overridden.playbackRate).toBe(0.75);

    const clampedHigh = computePreviewMusicState({
      audio: cfg.audio,
      defaults: cfg.defaults,
      tracks: DEFAULT_PUBLIC_MUSIC_CATALOG,
      stage: "home",
      playbackRateOverride: 3,
    });
    expect(clampedHigh.playbackRate).toBe(1.5);
  });
});

describe("computePreviewSfxState parity with use-game-sounds", () => {
  it("applies profile volumes, per-cue base scales, volumeScale, and playbackRate overrides", () => {
    const cfg = cloneConfig();
    cfg.defaults.soundProfile = "متوازنة";
    cfg.audio.sfxOverrides.bubblePop = {
      enabled: true,
      volumeScale: 1.2,
      playbackRate: 1.3,
      customUrl: null,
      mediaAssetId: null,
    };
    cfg.audio.sfxOverrides.trumpCut = {
      enabled: true,
      volumeScale: 1.5,
      playbackRate: 0.9,
      customUrl: "/api/media/cut-custom",
      mediaAssetId: "cut-custom",
    };

    const bubble = computePreviewSfxState({
      cueId: "bubblePop",
      audio: cfg.audio,
      defaults: cfg.defaults,
    });
    expect(bubble.volume).toBeCloseTo(0.7 * 0.55 * 1.2, 4);
    expect(bubble.playbackRate).toBe(1.3);
    expect(bubble.isLooping).toBe(false);
    expect(bubble.isCustom).toBe(false);

    const bubbleInstantOverride = computePreviewSfxState({
      cueId: "bubblePop",
      audio: cfg.audio,
      defaults: cfg.defaults,
      volumeScaleOverride: 0.5,
      playbackRateOverride: 1.5,
    });
    expect(bubbleInstantOverride.volume).toBeCloseTo(0.7 * 0.55 * 0.5, 4);
    expect(bubbleInstantOverride.playbackRate).toBe(1.5);

    const cut = computePreviewSfxState({
      cueId: "trumpCut",
      audio: cfg.audio,
      defaults: cfg.defaults,
      profileOverride: "بارزة",
    });
    expect(cut.volume).toBe(1);
    expect(cut.playbackRate).toBe(0.9);
    expect(cut.isCustom).toBe(true);
    expect(cut.url).toBe("/api/media/cut-custom");

    const ambience = computePreviewSfxState({
      cueId: "majlisAmbience",
      audio: cfg.audio,
      defaults: cfg.defaults,
      profileOverride: "هادئة",
    });
    expect(ambience.volume).toBeCloseTo(0.42 * 0.28, 4);
    expect(ambience.playbackRate).toBe(1);
    expect(ambience.isLooping).toBe(true);
    expect(formatVolumePercent(ambience.volume)).toBe("12%");
  });

  it("handles global mute, per-cue disable, default ambient off, and bypassMute", () => {
    const cfg = cloneConfig();
    cfg.defaults.ambientAudioEnabled = false;
    const ambOff = computePreviewSfxState({
      cueId: "majlisAmbience",
      audio: cfg.audio,
      defaults: cfg.defaults,
      requireAmbientDefault: true,
    });
    expect(ambOff.shouldPlay).toBe(false);
    expect(ambOff.muteReason).toContain("أجواء المجلس");

    cfg.audio.sfxOverrides.cardPlay = {
      enabled: false,
      volumeScale: 1,
      playbackRate: 1,
      customUrl: null,
      mediaAssetId: null,
    };
    const disabledCue = computePreviewSfxState({
      cueId: "cardPlay",
      audio: cfg.audio,
      defaults: cfg.defaults,
    });
    expect(disabledCue.shouldPlay).toBe(false);
    expect(disabledCue.muteReason).toContain("معطّل");

    const bypassed = computePreviewSfxState({
      cueId: "cardPlay",
      audio: cfg.audio,
      defaults: cfg.defaults,
      bypassMute: true,
    });
    expect(bypassed.shouldPlay).toBe(true);
    expect(bypassed.volume).toBeGreaterThan(0);

    cfg.audio.sfxGlobalEnabled = false;
    const globalMuted = computePreviewSfxState({
      cueId: "trickWin",
      audio: cfg.audio,
      defaults: cfg.defaults,
    });
    expect(globalMuted.shouldPlay).toBe(false);
    expect(globalMuted.muteReason).toContain("مكتومة عالميًا");
  });

  it("applies clamped playbackRate in syncLoopingPlayer and wires speed/volume instant preview in AudioMediaTab", () => {
    let appliedRate = 1;
    let played = false;
    const fakePlayer = {
      loop: false,
      volume: 0,
      setPlaybackRate(rate: number) {
        appliedRate = rate;
      },
      play() {
        played = true;
      },
      pause() {
        played = false;
      },
    };

    syncLoopingPlayer(fakePlayer, true, 0.35, 1.25);
    expect(fakePlayer.loop).toBe(true);
    expect(fakePlayer.volume).toBe(0.35);
    expect(appliedRate).toBe(1.25);
    expect(played).toBe(true);

    syncLoopingPlayer(fakePlayer, false, 0, 5);
    expect(appliedRate).toBe(2);
    expect(played).toBe(false);

    const tabSrc = readFileSync(join(root, "admin-web/src/tabs/AudioMediaTab.tsx"), "utf8");
    expect(tabSrc).toContain("علوّ الصوت (معاينة فورية)");
    expect(tabSrc).toContain("سرعة التشغيل (معاينة فورية)");
    expect(tabSrc).toContain("سرعة تشغيل الموسيقى");
    expect(tabSrc).toContain("handleSelectMusicPlaybackRate");
    expect(tabSrc).toContain("playSfxCuePreview");
  });
});

describe("Admin build sound bundling and HTTP serving", () => {
  it("bundles all 20 built-in sounds without inflating initial JS and serves Range requests", async () => {
    const adminDir = makeTempDir("tarneeb-admin-sounds-");
    const gameDir = makeTempDir("tarneeb-game-sounds-");
    mkdirSync(gameDir, { recursive: true });
    writeFileSync(join(gameDir, "index.html"), "<!doctype html><html><body>OK</body></html>", "utf8");

    const manifest = await buildAdminWeb(adminDir);
    expect(manifest.initialJsGzipBytes).toBeLessThan(140 * 1024);
    expect(manifest.soundFiles).toHaveLength(20);
    for (const rel of manifest.soundFiles) {
      expect(existsSync(join(adminDir, rel)), rel).toBe(true);
    }
    for (const file of manifest.initialJsFiles) {
      const content = readFileSync(join(adminDir, file), "utf8");
      expect(content, file).not.toContain("/admin/sounds/");
    }

    const port = await getFreePort();
    const proc = spawn("node", [join(root, "scripts/serve-web.mjs")], {
      env: {
        ...process.env,
        ADMIN_DIST_DIR: adminDir,
        WEB_DIST_DIR: gameDir,
        WEB_PORT: String(port),
        WEB_HOST: "127.0.0.1",
      },
      stdio: "ignore",
    });

    try {
      const base = `http://127.0.0.1:${port}`;
      let ready = false;
      for (let i = 0; i < 40; i += 1) {
        try {
          const r = await fetch(`${base}/`);
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {
          // retry until ready
        }
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(ready).toBe(true);

      const mp3Res = await fetch(`${base}/admin/sounds/music-cafe-nights.mp3`);
      expect(mp3Res.status).toBe(200);
      expect(mp3Res.headers.get("content-type")).toBe("audio/mpeg");
      expect(mp3Res.headers.get("accept-ranges")).toBe("bytes");
      expect(mp3Res.headers.get("cache-control")).toBe("public, max-age=86400");

      const rangeRes = await fetch(`${base}/admin/sounds/music-cafe-nights.mp3`, {
        headers: { Range: "bytes=0-15" },
      });
      expect(rangeRes.status).toBe(206);
      expect((await rangeRes.arrayBuffer()).byteLength).toBe(16);

      const wavRes = await fetch(`${base}/admin/sounds/bubble-pop.wav`);
      expect(wavRes.status).toBe(200);
      expect(wavRes.headers.get("content-type")).toBe("audio/wav");
    } finally {
      proc.kill("SIGTERM");
    }
  }, 30_000);
});
