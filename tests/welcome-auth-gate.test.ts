import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shouldShowWelcomeGate } from "../lib/tarneeb/welcome-gate";

const store = new Map<string, string>();
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => store.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      store.delete(key);
    }),
    multiRemove: vi.fn(async (keys: string[]) => {
      for (const key of keys) store.delete(key);
    }),
  },
}));

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

beforeEach(() => {
  store.clear();
});

describe("first-run welcome and auth gate", () => {
  it("shows only for a fresh guest with no stored choice and no active match", () => {
    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: false,
      }),
    ).toBe(true);

    expect(
      shouldShowWelcomeGate({
        storedChoice: "guest",
        hasSignedInUser: false,
        hasActiveMatch: false,
      }),
    ).toBe(false);

    expect(
      shouldShowWelcomeGate({
        storedChoice: "member",
        hasSignedInUser: false,
        hasActiveMatch: false,
      }),
    ).toBe(false);

    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: true,
        hasActiveMatch: false,
      }),
    ).toBe(false);

    expect(
      shouldShowWelcomeGate({
        storedChoice: null,
        hasSignedInUser: false,
        hasActiveMatch: true,
      }),
    ).toBe(false);
  });

  it("persists and clears welcome gate choice and includes the key in clearAllGameData", async () => {
    const {
      LOCAL_GAME_DATA_KEYS,
      WELCOME_GATE_KEY,
      clearWelcomeGateChoice,
      loadWelcomeGateChoice,
      saveWelcomeGateChoice,
    } = await import("../lib/tarneeb/storage");

    expect(LOCAL_GAME_DATA_KEYS).toContain(WELCOME_GATE_KEY);
    expect(await loadWelcomeGateChoice()).toBeNull();

    await saveWelcomeGateChoice("guest");
    expect(await loadWelcomeGateChoice()).toBe("guest");

    await saveWelcomeGateChoice("member");
    expect(await loadWelcomeGateChoice()).toBe("member");

    store.set(WELCOME_GATE_KEY, "invalid");
    expect(await loadWelcomeGateChoice()).toBeNull();

    await saveWelcomeGateChoice("guest");
    await clearWelcomeGateChoice();
    expect(await loadWelcomeGateChoice()).toBeNull();
  });

  it("keeps WelcomeAuthGate compliant with RTL and action contracts", () => {
    const gateSrc = read("components/account/welcome-auth-gate.tsx");
    expect(gateSrc).toContain('direction: "ltr"');
    expect(gateSrc).toContain("arabicRow()");
    expect(gateSrc).toContain("rtlTextAlign()");
    expect(gateSrc).not.toContain('textAlign: "left"');
    expect(gateSrc).not.toContain('alignItems: "flex-start"');
    expect(gateSrc).toContain("إنشاء حساب جديد");
    expect(gateSrc).toContain("تسجيل الدخول");
    expect(gateSrc).toContain("الدخول كضيف");
  });

  it("wires onSuccess, controller persistence, tab-bar hiding, and guest Home shortcut cleanly", () => {
    const sheetSrc = read("components/account/membership-auth-sheet.tsx");
    const controllerSrc = read("hooks/useAccountController.ts");
    const indexSrc = read("app/(tabs)/index.tsx");

    expect(sheetSrc).toContain("onSuccess?: () => void;");
    expect(sheetSrc).toContain("onSuccess?.();");

    expect(controllerSrc).toContain('void saveWelcomeGateChoice("member");');
    expect(controllerSrc).toContain('void saveWelcomeGateChoice("guest");');

    expect(indexSrc).toContain("shouldShowWelcomeGate");
    expect(indexSrc).toContain("<WelcomeAuthGate");
    expect(indexSrc).toContain("تسجيل / دخول");
    expect(indexSrc).toContain('welcomeGateState !== "done"');
  });
});
