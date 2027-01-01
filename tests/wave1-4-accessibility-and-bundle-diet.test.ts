import { spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => {
  const store = new Map<string, string>();
  return {
    default: {
      getItem: (key: string) => Promise.resolve(store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, value);
        return Promise.resolve();
      },
      removeItem: (key: string) => {
        store.delete(key);
        return Promise.resolve();
      },
      multiRemove: (keys: string[]) => {
        keys.forEach((k) => store.delete(k));
        return Promise.resolve();
      },
      __clear: () => store.clear(),
    },
  };
});

import AsyncStorage from "@react-native-async-storage/async-storage";
import { DEFAULT_SETTINGS } from "../lib/tarneeb/engine";
import { loadStoredSettings } from "../lib/tarneeb/storage";
import {
  FOUR_COLOR_ON_DARK_TOKENS,
  FOUR_COLOR_SUIT_TOKENS,
  getThemePack,
  resolveCardFace,
  resolveSuitInkColor,
} from "../lib/tarneeb/themes";
import {
  chatLexiconConfigSchema,
  DEFAULT_CHAT_LEXICON,
  normalizeChatLexiconConfig,
} from "../shared/chat-lexicon";
import {
  customAvatarEntrySchema,
  DEFAULT_GAME_ADMIN_CONFIG,
  gameAdminConfigSchema,
  normalizeCustomAvatarEntry,
  normalizeGameAdminConfig,
  normalizePublicMusicTrack,
  publicMusicTrackSchema,
} from "../shared/game-admin-config";
import { checkWebBundleBudget } from "../scripts/check-web-bundle-budget.mjs";

const ROOT = resolve(__dirname, "..");
const readRepoFile = (rel: string) => readFile(join(ROOT, rel), "utf8");

async function findFreePort(): Promise<number> {
  return await new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("Could not acquire free port")));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

async function waitForServerReady(child: ChildProcess, timeoutMs = 5_000): Promise<void> {
  await new Promise<void>((resolveReady, rejectReady) => {
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      rejectReady(new Error(`serve-web.mjs timed out waiting for ready. stdout=${stdout} stderr=${stderr}`));
    }, timeoutMs);
    const onData = (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
      if (stdout.includes("Web server listening")) {
        clearTimeout(timer);
        cleanup();
        resolveReady();
      }
    };
    const onErr = (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    };
    const onExit = (code: number | null) => {
      clearTimeout(timer);
      cleanup();
      rejectReady(new Error(`serve-web.mjs exited early with code ${code}. stderr=${stderr}`));
    };
    const cleanup = () => {
      child.stdout?.off("data", onData);
      child.stderr?.off("data", onErr);
      child.off("exit", onExit);
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onErr);
    child.once("exit", onExit);
  });
}

describe("Wave 1.4: 4-color deck tokens and persistence", () => {
  beforeEach(() => {
    (AsyncStorage as unknown as { __clear: () => void }).__clear();
  });

  it("exposes distinct high-contrast 4-color suit tokens and resolves ivory/white faces", () => {
    expect(FOUR_COLOR_SUIT_TOKENS.spades).not.toBe(FOUR_COLOR_SUIT_TOKENS.clubs);
    expect(FOUR_COLOR_SUIT_TOKENS.hearts).not.toBe(FOUR_COLOR_SUIT_TOKENS.diamonds);
    expect(FOUR_COLOR_ON_DARK_TOKENS.clubs).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(FOUR_COLOR_ON_DARK_TOKENS.diamonds).toMatch(/^#[0-9A-Fa-f]{6}$/);

    const pack = getThemePack("classic");
    const ivory2 = resolveCardFace(pack, "ivory", false);
    const ivory4 = resolveCardFace(pack, "ivory", true);
    const white4 = resolveCardFace(pack, "white", true);

    expect(ivory2.clubs).toBeUndefined();
    expect(ivory2.diamonds).toBeUndefined();
    expect(resolveSuitInkColor("clubs", ivory2)).toBe(ivory2.black);
    expect(resolveSuitInkColor("diamonds", ivory2)).toBe(ivory2.red);

    expect(ivory4.clubs).toBe(FOUR_COLOR_SUIT_TOKENS.clubs);
    expect(ivory4.diamonds).toBe(FOUR_COLOR_SUIT_TOKENS.diamonds);
    expect(white4.clubs).toBe(FOUR_COLOR_SUIT_TOKENS.clubs);
    expect(white4.diamonds).toBe(FOUR_COLOR_SUIT_TOKENS.diamonds);
    expect(resolveSuitInkColor("clubs", ivory4)).toBe(FOUR_COLOR_SUIT_TOKENS.clubs);
    expect(resolveSuitInkColor("diamonds", ivory4)).toBe(FOUR_COLOR_SUIT_TOKENS.diamonds);
    expect(resolveSuitInkColor("clubs", ivory4, true)).toBe(FOUR_COLOR_SUIT_TOKENS.clubs);
    expect(resolveSuitInkColor("diamonds", ivory4, true)).toBe(FOUR_COLOR_SUIT_TOKENS.diamonds);
  });

  it("defaults fourColorDeck to false and persists valid booleans", async () => {
    expect(DEFAULT_SETTINGS.fourColorDeck).toBe(false);

    await AsyncStorage.setItem("tarneeb.settings.v1", JSON.stringify({ themePack: "classic" }));
    expect((await loadStoredSettings())?.fourColorDeck).toBe(false);

    await AsyncStorage.setItem("tarneeb.settings.v1", JSON.stringify({ fourColorDeck: true }));
    expect((await loadStoredSettings())?.fourColorDeck).toBe(true);

    await AsyncStorage.setItem("tarneeb.settings.v1", JSON.stringify({ fourColorDeck: "yes" }));
    expect((await loadStoredSettings())?.fourColorDeck).toBe(false);
  });

  it("wires fourColorDeck across gameplay, bidding, preview, and settings screens", async () => {
    const [card, table, bidding, preview, index, settings] = await Promise.all([
      readRepoFile("components/tarneeb/card.tsx"),
      readRepoFile("components/tarneeb/table.tsx"),
      readRepoFile("components/tarneeb/bidding-table-stage.tsx"),
      readRepoFile("components/tarneeb/settings-live-preview.tsx"),
      readRepoFile("app/(tabs)/index.tsx"),
      readRepoFile("app/(tabs)/settings.tsx"),
    ]);
    expect(card).toContain("resolveSuitInkColor");
    expect(table).toContain("effectiveFourColorDeck");
    expect(bidding).toContain("FOUR_COLOR_ON_DARK_TOKENS");
    expect(bidding).toContain("fourColorDeck");
    expect(preview).toContain("fourColorDeck");
    expect(index).toContain("fourColorDeck={game.settings.fourColorDeck}");
    expect(settings).toContain("أوراق بأربعة ألوان");
    expect(settings).toContain("fourColorDeck={settings.fourColorDeck}");
  });
});

describe("Wave 1.4: maxFontSizeMultiplier compact UI guards", () => {
  it("caps font scaling on cards, player seats, badges, podium, and preview labels", async () => {
    const [card, table, preview, layout, leaderboard, levelUp] = await Promise.all([
      readRepoFile("components/tarneeb/card.tsx"),
      readRepoFile("components/tarneeb/table.tsx"),
      readRepoFile("components/tarneeb/settings-live-preview.tsx"),
      readRepoFile("app/(tabs)/_layout.tsx"),
      readRepoFile("components/tarneeb/leaderboard-card.tsx"),
      readRepoFile("components/tarneeb/level-up-modal.tsx"),
    ]);
    expect(card.match(/maxFontSizeMultiplier=\{1\.08\}/g)?.length ?? 0).toBeGreaterThanOrEqual(7);
    expect(table).toContain("maxFontSizeMultiplier={1.25} style={[styles.avatarText");
    expect(table).toContain("maxFontSizeMultiplier={1.25} style={[styles.leaderChipText");
    expect(table).toContain("maxFontSizeMultiplier={1.25} style={[styles.playerName");
    expect(preview.match(/maxFontSizeMultiplier=\{1\.25\}/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(layout).toContain("maxFontSizeMultiplier={1.2}");
    expect(leaderboard.match(/maxFontSizeMultiplier=\{1\.25\}/g)?.length ?? 0).toBeGreaterThanOrEqual(6);
    expect(levelUp.match(/maxFontSizeMultiplier=\{1\.25\}/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });
});

describe("Wave 1.4: zero-zod boot runtime split and parity", () => {
  const zeroZodFiles = [
    "shared/chat-lexicon-runtime.ts",
    "shared/game-admin-runtime.ts",
    "lib/tarneeb/chat/lexicon.ts",
    "lib/tarneeb/remote-config.tsx",
    "lib/tarneeb/app-themes.ts",
    "lib/tarneeb/themes.ts",
    "lib/tarneeb/storage.ts",
    "lib/tarneeb/music.ts",
    "lib/tarneeb/progression/progression-context.tsx",
    "components/tarneeb/app-version-gate.tsx",
    "components/tarneeb/maintenance-gate.tsx",
    "components/tarneeb/announcement-banner.tsx",
  ];

  it("removes zod and game-admin-config imports from boot runtime modules", async () => {
    for (const rel of zeroZodFiles) {
      const source = await readRepoFile(rel);
      expect(source, `${rel} should not import zod`).not.toMatch(/from\s+["']zod["']/);
      expect(source, `${rel} should not import shared/game-admin-config`).not.toMatch(/shared\/game-admin-config["']/);
    }
    const indexSrc = await readRepoFile("app/(tabs)/index.tsx");
    const settingsSrc = await readRepoFile("app/(tabs)/settings.tsx");
    expect(indexSrc).toContain("@/shared/game-admin-runtime");
    expect(settingsSrc).toContain("@/shared/game-admin-runtime");
  });

  it("keeps runtime normalizers in parity with Zod schemas on valid and malformed inputs", () => {
    const validConfig = normalizeGameAdminConfig(DEFAULT_GAME_ADMIN_CONFIG);
    expect(gameAdminConfigSchema.safeParse(validConfig).success).toBe(true);

    const malformedConfig = normalizeGameAdminConfig({
      defaults: { targetScore: 99, musicVolume: 500, appTheme: "neon" },
      lobbySimulation: { simulatedInGameRoomsMin: 10, simulatedInGameRoomsMax: 2 },
      content: { customAvatars: [{ id: "bad-id" }] },
    });
    expect(gameAdminConfigSchema.safeParse(malformedConfig).success).toBe(true);
    expect(malformedConfig.lobbySimulation.simulatedInGameRoomsMax).toBe(10);
    expect(malformedConfig.content.customAvatars).toEqual([]);

    const validTrack = {
      id: "custom-oud_1",
      title: "تقسيم مسائي",
      maqam: "حجاز",
      subtitle: "مقطوعة مخصصة",
      sourceType: "url",
      audioUrl: "https://example.com/oud.mp3",
      mediaAssetId: null,
      enabled: true,
      isDefault: false,
      unlockLevel: 3,
      sortOrder: 10,
      stageTag: "match",
    };
    const normTrack = normalizePublicMusicTrack(validTrack);
    expect(normTrack).toEqual(publicMusicTrackSchema.parse(validTrack));
    expect(normalizePublicMusicTrack({ ...validTrack, audioUrl: "javascript:alert(1)" })).toBeNull();
    expect(normalizePublicMusicTrack({ ...validTrack, id: "invalid id!" })).toBeNull();

    const validAvatar = {
      id: "adm-av-royal_1",
      label: "صورة ملكية",
      imageUrl: "/api/media/avatar-1.png",
      category: "symbolic",
      audience: "both",
      enabled: true,
    };
    expect(normalizeCustomAvatarEntry(validAvatar)).toEqual(customAvatarEntrySchema.parse(validAvatar));
    expect(normalizeCustomAvatarEntry({ ...validAvatar, imageUrl: "http://insecure.test/a.png" })).toBeNull();

    const normLex = normalizeChatLexiconConfig(DEFAULT_CHAT_LEXICON);
    expect(chatLexiconConfigSchema.safeParse(normLex).success).toBe(true);
    const badLex = normalizeChatLexiconConfig({
      enabled: "yes",
      semanticDailyLimit: -5,
      extraReplies: [{ voice: "invalid", intent: "greeting", audience: "both", text: "مرحبا" }],
    });
    expect(chatLexiconConfigSchema.safeParse(badLex).success).toBe(true);
    expect(badLex.extraReplies).toEqual([]);
  });
});

describe("Wave 1.4: web bundle budget script and streaming serve-web.mjs", () => {
  it("validates passing bundle, missing .br sidecar, and exceeded budget in temp directories", async () => {
    const dir = await mkdtemp(join(tmpdir(), "tarneeb-budget-"));
    try {
      const jsDir = join(dir, "_expo", "static", "js", "web");
      await mkdir(jsDir, { recursive: true });
      const commonRaw = Buffer.from("console.log('common');".repeat(120), "utf8");
      const entryRaw = Buffer.from("console.log('entry');".repeat(100), "utf8");
      const commonBr = brotliCompressSync(commonRaw);
      const entryBr = brotliCompressSync(entryRaw);

      await writeFile(join(jsDir, "__common-abc.js"), commonRaw);
      await writeFile(join(jsDir, "__common-abc.js.br"), commonBr);
      await writeFile(join(jsDir, "entry-xyz.js"), entryRaw);
      await writeFile(join(jsDir, "entry-xyz.js.br"), entryBr);
      await writeFile(
        join(dir, "index.html"),
        `<html><body><script src="/_expo/static/js/web/__common-abc.js"></script><script src="/_expo/static/js/web/entry-xyz.js"></script></body></html>`,
      );

      const passResult = await checkWebBundleBudget(dir, {
        bootJsBrotliBytes: 4096,
        bootJsRawBytes: 16384,
        commonChunkBrotliBytes: 4096,
        entryChunkBrotliBytes: 4096,
        totalJsBrotliBytes: 4096,
      });
      expect(passResult.ok).toBe(true);
      expect(passResult.metrics.bootJsBrotliBytes).toBe(commonBr.byteLength + entryBr.byteLength);

      const tightResult = await checkWebBundleBudget(dir, {
        bootJsBrotliBytes: 10,
        bootJsRawBytes: 16384,
        commonChunkBrotliBytes: 4096,
        entryChunkBrotliBytes: 4096,
        totalJsBrotliBytes: 4096,
      });
      expect(tightResult.ok).toBe(false);
      expect(tightResult.violations.some((v: string) => v.includes("Boot JS (Brotli)"))).toBe(true);

      await rm(join(jsDir, "entry-xyz.js.br"));
      const missingBrResult = await checkWebBundleBudget(dir, {
        bootJsBrotliBytes: 16384,
        bootJsRawBytes: 16384,
        commonChunkBrotliBytes: 16384,
        entryChunkBrotliBytes: 16384,
        totalJsBrotliBytes: 16384,
      });
      expect(missingBrResult.ok).toBe(false);
      expect(missingBrResult.violations.some((v: string) => v.includes("entry-xyz.js"))).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("streams .br sidecars, HEAD, 304, suffix Range 206, and rejects malformed suffix Range with 416", async () => {
    const webDir = await mkdtemp(join(tmpdir(), "tarneeb-serve-web-"));
    const adminDir = await mkdtemp(join(tmpdir(), "tarneeb-serve-admin-"));
    const port = await findFreePort();
    let child: ChildProcess | null = null;
    try {
      const payload = Buffer.from(`/* stream test */ ${"ABCDEFGH12345678".repeat(120)}TAIL`, "utf8");
      const brPayload = brotliCompressSync(payload);
      await writeFile(join(webDir, "bundle.js"), payload);
      await writeFile(join(webDir, "bundle.js.br"), brPayload);

      child = spawn(process.execPath, [join(ROOT, "scripts", "serve-web.mjs")], {
        env: {
          ...process.env,
          WEB_DIST_DIR: webDir,
          ADMIN_DIST_DIR: adminDir,
          WEB_HOST: "127.0.0.1",
          WEB_PORT: String(port),
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      await waitForServerReady(child);

      const baseUrl = `http://127.0.0.1:${port}`;
      const brRes = await fetch(`${baseUrl}/bundle.js`, { headers: { "Accept-Encoding": "br" } });
      expect(brRes.status).toBe(200);
      expect(brRes.headers.get("content-encoding")).toBe("br");
      expect(brRes.headers.get("content-length")).toBe(String(brPayload.byteLength));
      // Node fetch auto-decompresses br responses, or read raw via http if needed.
      const brText = await brRes.text();
      expect(brText).toBe(payload.toString("utf8"));

      const headRes = await fetch(`${baseUrl}/bundle.js`, {
        method: "HEAD",
        headers: { "Accept-Encoding": "br" },
      });
      expect(headRes.status).toBe(200);
      expect(headRes.headers.get("content-length")).toBe(String(brPayload.byteLength));
      expect((await headRes.arrayBuffer()).byteLength).toBe(0);

      const etag = brRes.headers.get("etag");
      expect(etag).toBeTruthy();
      const notModRes = await fetch(`${baseUrl}/bundle.js`, {
        headers: { "If-None-Match": etag! },
      });
      expect(notModRes.status).toBe(304);

      const suffixRes = await fetch(`${baseUrl}/bundle.js`, {
        headers: { Range: "bytes=-4" },
      });
      expect(suffixRes.status).toBe(206);
      expect(suffixRes.headers.get("content-range")).toBe(
        `bytes ${payload.byteLength - 4}-${payload.byteLength - 1}/${payload.byteLength}`,
      );
      expect(await suffixRes.text()).toBe("TAIL");

      const emptyRangeRes = await fetch(`${baseUrl}/bundle.js`, { headers: { Range: "bytes=-" } });
      expect(emptyRangeRes.status).toBe(416);

      const zeroSuffixRes = await fetch(`${baseUrl}/bundle.js`, { headers: { Range: "bytes=-0" } });
      expect(zeroSuffixRes.status).toBe(416);

      // Verify brotliDecompressSync matches original payload sanity.
      expect(brotliDecompressSync(brPayload).equals(payload)).toBe(true);
    } finally {
      if (child && !child.killed) {
        child.kill("SIGTERM");
        await new Promise<void>((res) => child?.once("exit", () => res()));
      }
      await rm(webDir, { recursive: true, force: true });
      await rm(adminDir, { recursive: true, force: true });
    }
  });
});
