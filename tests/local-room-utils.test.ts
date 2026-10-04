import { createHomeState, createNetworkRound } from "../lib/tarneeb/engine";
import { generateNumericRoomCode, LOCAL_ROOM_JOIN_TIMEOUT_MS, normalizeRoomCodeInput, parseManualRoomDetails, parseRoomQrData, resolveRoomInput, roomConnectionCountdownCopy, roomDetailsToQrData, shouldPromptProfileSave, stateForViewer, validateRoomQrData } from "../lib/tarneeb/local-room-utils";
import { describe, expect, it } from "vitest";

describe("الغرفة المحلية", () => {
  it("يعيد ترتيب الطاولة للاعب المنضم دون كشف أوراق بقية اللاعبين", () => {
    const source = createNetworkRound(createHomeState(), {
      0: { name: "أحمد", isHuman: true },
      1: { name: "سارة", isHuman: true },
      2: { name: "ليان", isHuman: true },
      3: { name: "رامي", isHuman: true },
    }, true);
    source.scores = { 0: 19, 1: 8 };

    const viewer = stateForViewer(source, 3);

    expect(viewer.players[0].name).toBe("رامي");
    expect(viewer.players[2].name).toBe("سارة");
    expect(viewer.players[0].hand).toEqual(source.players[3].hand);
    expect(viewer.players[1].hand).toEqual([]);
    expect(viewer.players[1].handCount).toBe(13);
    expect(viewer.scores).toEqual({ 0: 8, 1: 19 });
  });

  it("يرمز بيانات الغرفة ويفكها دون فقدان المفتاح أو المنفذ", () => {
    const details = { host: "192.168.1.21", port: 42872, roomId: "ABCD23", key: "ZXCV1234" };
    expect(parseRoomQrData(roomDetailsToQrData(details))).toEqual(details);
  });

  it("يرفض رمز غرفة غير آمن أو لا يتضمن عنوان شبكة صالحًا", () => {
    expect(parseRoomQrData("tarneeb://local?host=999.1.1.1&port=42872&room=A&key=B")).toBeNull();
    expect(parseRoomQrData("tarneeb://local?host=192.168.1.1&port=80&room=A&key=B")).toBeNull();
  });

  it("يوضح سبب رفض رمز الغرفة للمسح أو الإدخال اليدوي", () => {
    expect(validateRoomQrData("").message).toContain("ضع رمز الغرفة");
    expect(validateRoomQrData("https://example.com").message).toContain("ليس رمز غرفة طرنيب");
    expect(validateRoomQrData("tarneeb://local?host=999.1.1.1&port=42872&room=A&key=B").message).toContain("عنوان شبكة محلية");
    expect(validateRoomQrData("tarneeb://local?host=192.168.1.1&port=80&room=A&key=B").message).toContain("منفذ اتصال");
  });

  it("يحدد مهلة اتصال مفهومة ويصوغ العد التنازلي للمستخدم", () => {
    expect(LOCAL_ROOM_JOIN_TIMEOUT_MS).toBe(12_000);
    expect(roomConnectionCountdownCopy(12_000)).toContain("12");
    expect(roomConnectionCountdownCopy(1)).toContain("1");
    expect(roomConnectionCountdownCopy(0)).toContain("انتهت");
  });

  it("يولد كود غرفة رقمي مكون من ٦ أرقام فقط ويعكس عنوان IP المضيف", () => {
    const code = generateNumericRoomCode("192.168.1.45");
    expect(code).toMatch(/^\d{6}$/);
    expect(code.startsWith("045")).toBe(true);

    const hotspotCode = generateNumericRoomCode("192.168.43.1");
    expect(hotspotCode).toMatch(/^\d{6}$/);
    expect(hotspotCode.startsWith("001")).toBe(true);
  });

  it("يحول الأرقام العربية/الفارسية ويزيل المسافات والرموز من كود الغرفة", () => {
    expect(normalizeRoomCodeInput("٠٤٥ ٨٢١")).toBe("045821");
    expect(normalizeRoomCodeInput("045-821")).toBe("045821");
    expect(normalizeRoomCodeInput("  ۰۴۵۸۲۱  ")).toBe("045821");
    expect(normalizeRoomCodeInput("tarneeb://local?host=1.1.1.1&port=42872&room=1&key=1")).toContain("tarneeb://local");
  });

  it("يحلل كود الغرفة المكون من ٦ أرقام ويربطه بعنوان IP المضيف الصحيح عبر شبكة العميل", () => {
    const resolved = resolveRoomInput("045821", { clientIp: "192.168.1.102" });
    expect(resolved.details).toEqual({
      host: "192.168.1.45",
      port: 42872,
      roomId: "045821",
      key: "045821",
    });
    expect(resolved.message).toBeNull();
  });

  it("يدعم الانضمام بنقطة اتصال الهاتف (Hotspot) حتى دون توفر IP العميل مسبقًا", () => {
    const resolved = resolveRoomInput("001452");
    expect(resolved.details?.host).toBe("192.168.43.1");
    expect(resolved.details?.port).toBe(42872);
  });

  it("يطابق الغرفة المكتشفة تلقائياً عبر الشبكة عند إدخال الكود", () => {
    const resolved = resolveRoomInput("123456", {
      discoveredRooms: [{ name: "غرفة أحمد", roomId: "123456", host: "10.0.0.5", port: 42872 }],
    });
    expect(resolved.details?.host).toBe("10.0.0.5");
    expect(resolved.details?.roomId).toBe("123456");
  });

  it("يرفض المدخلات غير الصالحة برسالة توضيحية بالعربية تطلب ٦ أرقام", () => {
    expect(resolveRoomInput("").message).toContain("أدخل رمز الغرفة");
    expect(resolveRoomInput("12").message).toContain("٦ أرقام");
    expect(resolveRoomInput("INVALID").message).toContain("٦ أرقام");
  });

  it("يسأل عن حفظ الاسم فقط عند كتابته مع غياب اسم الحساب", () => {
    expect(shouldPromptProfileSave(null, "سارة")).toBe(true);
    expect(shouldPromptProfileSave(undefined, "سارة")).toBe(true);
    expect(shouldPromptProfileSave("   ", "سارة")).toBe(true);
    expect(shouldPromptProfileSave("أحمد", "سارة")).toBe(false);
    expect(shouldPromptProfileSave(null, "")).toBe(false);
    expect(shouldPromptProfileSave(null, "   ")).toBe(false);
  });

  it("الإدخال اليدوي الكامل (IP ومنفذ ورمز ومفتاح) يتصل دون إنترنت", () => {
    const parsed = parseManualRoomDetails({ host: "192.168.1.21", port: "42872", roomId: "045821", key: "a3F9xQ2mZ7tY1wE5r" });
    expect(parsed.message).toBeNull();
    expect(parsed.details).toEqual({ host: "192.168.1.21", port: 42872, roomId: "045821", key: "a3F9xQ2mZ7tY1wE5r" });
  });

  it("الإدخال اليدوي يرفض المضيف والمنفذ والمفتاح الفاسد برسائل عربية", () => {
    expect(parseManualRoomDetails({ host: "999.1.1.1", port: "42872", roomId: "045821", key: "k".repeat(16) }).message).toContain("عنوان شبكة");
    expect(parseManualRoomDetails({ host: "192.168.1.21", port: "80", roomId: "045821", key: "k".repeat(16) }).message).toContain("منفذ");
    expect(parseManualRoomDetails({ host: "192.168.1.21", port: "42872", roomId: "", key: "k".repeat(16) }).message).toContain("ناقص");
    expect(parseManualRoomDetails({ host: "192.168.1.21", port: "42872", roomId: "045821", key: "  " }).message).toContain("ناقص");
  });
});
