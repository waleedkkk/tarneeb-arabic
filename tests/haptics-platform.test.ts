import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = { OS: "web" as "web" | "android" | "ios" };
const impactAsync = vi.fn(() => Promise.resolve());
const notificationAsync = vi.fn(() => Promise.resolve());
const getBatteryLevelAsync = vi.fn(() => Promise.resolve(1));
const isLowPowerModeEnabledAsync = vi.fn(() => Promise.resolve(false));

vi.mock("react-native", () => ({ Platform: platform }));
vi.mock("expo-haptics", () => ({
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: { Success: "success", Error: "error" },
  impactAsync,
  notificationAsync,
}));
vi.mock("expo-battery", () => ({ getBatteryLevelAsync, isLowPowerModeEnabledAsync }));

async function loadHaptic() {
  vi.resetModules();
  return import("../lib/haptics");
}

describe("Haptic Feedback عبر المنصات", () => {
  beforeEach(() => {
    platform.OS = "web";
    impactAsync.mockClear();
    notificationAsync.mockClear();
    getBatteryLevelAsync.mockClear();
    isLowPowerModeEnabledAsync.mockClear();
    getBatteryLevelAsync.mockResolvedValue(1);
    isLowPowerModeEnabledAsync.mockResolvedValue(false);
  });

  it.each(["android", "ios"] as const)("يشغل feedback الأصلي على %s", async (os) => {
    platform.OS = os;
    const { haptic } = await loadHaptic();

    haptic.light();
    haptic.success();
    haptic.error();

    expect(impactAsync).toHaveBeenCalledWith("light");
    expect(notificationAsync).toHaveBeenNthCalledWith(1, "success");
    expect(notificationAsync).toHaveBeenNthCalledWith(2, "error");
  });

  it("لا يشغل أي haptic على الويب", async () => {
    const { haptic } = await loadHaptic();

    haptic.light();
    haptic.success();
    haptic.error();

    expect(impactAsync).not.toHaveBeenCalled();
    expect(notificationAsync).not.toHaveBeenCalled();
  });

  it.each([
    ["هادئة", "light"],
    ["متوازنة", "medium"],
    ["بارزة", "heavy"],
  ] as const)("يربط قوة العقد %s بأسلوب %s", async (strength, style) => {
    platform.OS = "android";
    const { haptic } = await loadHaptic();

    await haptic.contract(strength);

    expect(impactAsync).toHaveBeenCalledWith(style);
  });

  it("يخفض القوة درجة واحدة تحت 30%", async () => {
    platform.OS = "android";
    getBatteryLevelAsync.mockResolvedValue(0.2);
    const { haptic } = await loadHaptic();

    await haptic.contract("بارزة");

    expect(impactAsync).toHaveBeenCalledWith("medium");
  });

  it("يستخدم Light عند البطارية الحرجة أو وضع توفير الطاقة", async () => {
    platform.OS = "android";
    getBatteryLevelAsync.mockResolvedValue(0.5);
    isLowPowerModeEnabledAsync.mockResolvedValue(true);
    const { haptic } = await loadHaptic();

    await haptic.contract("بارزة");

    expect(impactAsync).toHaveBeenCalledWith("light");
  });
});
