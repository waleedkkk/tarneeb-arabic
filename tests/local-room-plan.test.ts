import { describe, expect, it } from "vitest";
import { createNetworkRound, createHomeState } from "../lib/tarneeb/engine";
import { AVAILABLE_AI_PERSONA_IDS } from "../lib/tarneeb/personas";
import { assignBotPersonas, canStartFlexibleRoom, connectedHumanCount, createFlexibleLobby, partnerSeat, toNetworkPlayerConfig, virtualMember } from "../lib/tarneeb/local-room-plan";

describe("تشكيل الغرفة المحلية المرنة", () => {
  it("يبدأ البهو بمضيف بشري وثلاثة مقاعد افتراضية", () => {
    const lobby = createFlexibleLobby("أحمد");

    expect(lobby).toHaveLength(4);
    expect(connectedHumanCount(lobby)).toBe(1);
    expect(lobby[0]).toMatchObject({ seat: 0, name: "أحمد", connected: true, isVirtual: false });
    expect(lobby.slice(1).every((member) => member.isVirtual && !member.connected)).toBe(true);
    expect(canStartFlexibleRoom(lobby)).toBe(false);
  });

  it("يبني مباراة للاعبين بشريين مع شريك افتراضي لكل منهما", () => {
    const lobby = createFlexibleLobby("أحمد").map((member) => {
      if (member.seat === 1) return { seat: 1 as const, name: "سارة", connected: true, isVirtual: false };
      return member.seat === 2 ? virtualMember(2, "nader") : member;
    });
    const config = toNetworkPlayerConfig(lobby);
    const round = createNetworkRound(createHomeState(), config, true);

    expect(canStartFlexibleRoom(lobby)).toBe(true);
    expect(config).toMatchObject({
      0: { name: "أحمد", isHuman: true },
      1: { name: "سارة", isHuman: true },
      2: { name: "عبد السلام", isHuman: false, personaId: "nader" },
      3: { isHuman: false },
    });
    expect(round.players[2]).toMatchObject({ isHuman: false, personaId: "nader", name: "عبد السلام" });
  });

  it("يضيف لاعبًا افتراضيًا واحدًا تلقائيًا عند اتصال ثلاثة بشر", () => {
    const lobby = createFlexibleLobby("أحمد").map((member) => {
      if (member.seat === 1) return { seat: 1 as const, name: "سارة", connected: true, isVirtual: false };
      if (member.seat === 2) return { seat: 2 as const, name: "خالد", connected: true, isVirtual: false };
      return member;
    });
    const config = toNetworkPlayerConfig(lobby);

    expect(connectedHumanCount(lobby)).toBe(3);
    expect(canStartFlexibleRoom(lobby)).toBe(true);
    expect(config[3]).toMatchObject({ isHuman: false, personaId: "rania" });
  });

  it("يحافظ على مباراة بشرية كاملة عندما تملأ الأجهزة الأربعة المقاعد", () => {
    const lobby = [
      { seat: 0 as const, name: "أحمد", connected: true, isVirtual: false },
      { seat: 1 as const, name: "سارة", connected: true, isVirtual: false },
      { seat: 2 as const, name: "خالد", connected: true, isVirtual: false },
      { seat: 3 as const, name: "نور", connected: true, isVirtual: false },
    ];
    const config = toNetworkPlayerConfig(lobby);
    const round = createNetworkRound(createHomeState(), config, true);

    expect(connectedHumanCount(lobby)).toBe(4);
    expect(round.players.every((player) => player.isHuman)).toBe(true);
  });

  it("يثبت الشراكة في المقاعد المتقابلة ويحتفظ بالشخصية الافتراضية المختارة", () => {
    expect(partnerSeat(0)).toBe(2);
    expect(partnerSeat(1)).toBe(3);
    expect(virtualMember(3, "nader")).toMatchObject({ isVirtual: true, personaId: "nader", name: "عبد السلام" });
  });
});

describe("التوزيع العشوائي للبوتات عند بدء المباراة", () => {
  const twoHumanLobby = () => createFlexibleLobby("أحمد").map((member) =>
    member.seat === 1 ? { seat: 1 as const, name: "سارة", connected: true, isVirtual: false } : member,
  );

  it("يسند شخصيات ثابتة مميزة للبوتين ولا يمس البشر", () => {
    const assigned = assignBotPersonas(twoHumanLobby());

    expect(assigned[0]).toMatchObject({ name: "أحمد", isVirtual: false });
    expect(assigned[1]).toMatchObject({ name: "سارة", isVirtual: false });
    const botIds = [assigned[2].personaId, assigned[3].personaId];
    expect(botIds[0]).not.toBe(botIds[1]);
    for (const id of botIds) expect(AVAILABLE_AI_PERSONA_IDS).toContain(id);
  });

  it("ينوّع النتائج عبر الاستدعاءات (عشوائية حقيقية)", () => {
    const outcomes = new Set(
      Array.from({ length: 50 }, () => assignBotPersonas(twoHumanLobby()).slice(2).map((m) => m.personaId).join("+")),
    );
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it("يثبّت الشريك المخصص لزميل اللاعب ويعشوئ البوت الآخر", () => {
    const customs = new Map([[0 as const, { personaId: "custom-uuid-1", name: "شريكي" }]]);
    const assigned = assignBotPersonas(twoHumanLobby(), customs);

    expect(assigned[2]).toMatchObject({ personaId: "custom-uuid-1", name: "شريكي", isVirtual: true });
    expect(AVAILABLE_AI_PERSONA_IDS).toContain(assigned[3].personaId);
    expect(assigned[3].personaId).not.toBe("custom-uuid-1");
  });

  it("يتجاهل تثبيتًا يستهدف مقعدًا بشريًا", () => {
    const assigned = assignBotPersonas(twoHumanLobby(), new Map([[1 as const, { personaId: "x", name: "y" }]]));

    expect(assigned[1]).toMatchObject({ name: "سارة", isVirtual: false });
    expect(assigned[3].isVirtual).toBe(true);
  });

  it("يعبر الشريك المخصص إلى إعداد المباراة والجولة", () => {
    const customs = new Map([[0 as const, { personaId: "custom-uuid-9", name: "شريكي" }]]);
    const assigned = assignBotPersonas(twoHumanLobby(), customs);
    const config = toNetworkPlayerConfig(assigned);
    const round = createNetworkRound(createHomeState(), config, true);

    expect(config[2]).toMatchObject({ isHuman: false, personaId: "custom-uuid-9" });
    expect(round.players[2]).toMatchObject({ isHuman: false, personaId: "custom-uuid-9" });
  });

  it("لا يغيّر المدخل الأصلي (نسخة جديدة)", () => {
    const lobby = twoHumanLobby();
    const before = JSON.stringify(lobby);
    assignBotPersonas(lobby);
    expect(JSON.stringify(lobby)).toBe(before);
  });

  it("الجولة الشبكية التالية تحافظ على الشريك المخصص كما هو (لا تضييق للثابتة)", () => {
    const customs = new Map([[0 as const, { personaId: "custom-uuid-9", name: "شريكي" }]]);
    const assigned = assignBotPersonas(twoHumanLobby(), customs);
    const round1 = createNetworkRound(createHomeState(), toNetworkPlayerConfig(assigned), true);
    // يحاكي NEXT_NETWORK_ROUND بعد الإصلاح: يعيد البناء من اللاعبين الحاليين دون تضييق.
    const nextConfig = round1.players.reduce(
      (config, player) => ({ ...config, [player.id]: { name: player.name, isHuman: player.isHuman, personaId: player.personaId } }),
      {} as Record<0 | 1 | 2 | 3, { name: string; isHuman: boolean; personaId?: string }>,
    );
    const round2 = createNetworkRound(round1, nextConfig, false);

    expect(round2.players[2]).toMatchObject({ isHuman: false, personaId: "custom-uuid-9", name: "شريكي" });
  });
});
