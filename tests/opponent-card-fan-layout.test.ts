import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  getOpponentCardFanLayout,
  getOpponentDeckMetrics,
  getOpponentTopFanMetrics,
} from "../lib/tarneeb/opponent-card-fan-layout";

describe("مروحة أوراق الخصوم", () => {
  it("تعرض ورقة لكل عنصر متبقٍ في اليد حتى 13 ورقة", () => {
    expect(getOpponentCardFanLayout(13, "top")).toHaveLength(13);
    expect(getOpponentCardFanLayout(7, "left")).toHaveLength(7);
    expect(getOpponentCardFanLayout(0, "right")).toHaveLength(0);
  });

  it("تضغط تباعد المروحة الطويلة داخل مساحة ثابتة", () => {
    const shortHand = getOpponentCardFanLayout(4, "top");
    const fullHand = getOpponentCardFanLayout(13, "top");
    expect(fullHand[0].step).toBeLessThan(shortHand[0].step);
  });

  it("يحافظ على صف مستقيم ومتوازن في مقعد الشريك العلوي", () => {
    const layout = getOpponentCardFanLayout(5, "top");
    expect(layout.every((card) => card.rotation === 0)).toBe(true);
    expect(layout.every((card) => card.lift === 0)).toBe(true);
  });

  it("يغيّر تباعد أوراق الخصوم حسب كثافة التكديس المختارة", () => {
    const compact = getOpponentCardFanLayout(13, "right", "compact");
    const spacious = getOpponentCardFanLayout(13, "right", "spacious");

    expect(compact[0].step).toBeLessThan(spacious[0].step);
  });

  it("يغيّر عدد الطبقات وتباعد الأوراق الفعلية في OpponentDeckStack وOpponentTopFan حسب الكثافة", () => {
    const compactDeck = getOpponentDeckMetrics(13, "compact");
    const balancedDeck = getOpponentDeckMetrics(13, "balanced");
    const spaciousDeck = getOpponentDeckMetrics(13, "spacious");

    expect(compactDeck.layers).toBeLessThan(balancedDeck.layers);
    expect(balancedDeck.layers).toBeLessThan(spaciousDeck.layers);
    expect(compactDeck.layerStep).toBeLessThan(balancedDeck.layerStep);
    expect(balancedDeck.layerStep).toBeLessThan(spaciousDeck.layerStep);
    expect(getOpponentDeckMetrics(0, "spacious").layers).toBe(0);

    const compactFan = getOpponentTopFanMetrics(13, "compact");
    const balancedFan = getOpponentTopFanMetrics(13, "balanced");
    const spaciousFan = getOpponentTopFanMetrics(13, "spacious");

    expect(compactFan.displayCount).toBeLessThan(balancedFan.displayCount);
    expect(balancedFan.displayCount).toBeLessThan(spaciousFan.displayCount);
    expect(compactFan.overlap).toBeLessThan(balancedFan.overlap);
    expect(balancedFan.overlap).toBeLessThan(spaciousFan.overlap);
    expect(getOpponentTopFanMetrics(0, "spacious").displayCount).toBe(0);
  });

  it("يمرّر خاصية density من PlayerSeat في table.tsx إلى مكونات أوراق الخصوم والشريك", () => {
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSrc).toContain("<OpponentDeckStack count={cards} pattern={cardBackPattern} density={density}");
    expect(tableSrc).toContain("<OpponentTopFan count={cards} pattern={cardBackPattern} density={density}");
  });

  it("رزمتا الخصم تعرضان شارة العدّد وتسمية «أوراق … المتبقية» — حرف «ط» ليس عدّاد لمّات", () => {
    // حرف «ط» على ظهر كل ورقة مقلوبة هو شعار الطرنيب، وعدد الأوراق هو
    // أوراق اليد المتبقية — فقُرئ في اللعب الحي عدّاد لمّات (حسن 5 «ط»
    // مع 0–1 لمّة في ج7). الشارة العددية والتسمية توضحان المعنى.
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSrc).toContain("showCountBadge accessibilityLabel={`أوراق ${name} المتبقية: ${cards}`}");
    expect(tableSrc).not.toContain("showCountBadge={false}");
    const cardSrc = readFileSync(join(process.cwd(), "components/tarneeb/card.tsx"), "utf8");
    expect(cardSrc).toContain("accessibilityLabel?: string");
  });
});

