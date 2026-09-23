import { describe, expect, it } from "vitest";
import { getWeightedPartnerCandidate, type PartnershipLedger } from "../lib/tarneeb/partnership-ledger";
import type { AiPersonaId } from "../lib/tarneeb/types";

describe("كيمياء الشراكة (partnership-ledger)", () => {
  it("يرجح الشريك صاحب التوافق العالي دون حرمان الباقين", () => {
    const ledger: PartnershipLedger = {
      walid: { rounds: 10, wins: 8, winRate: 80 }, // كيمياء عالية
      layaan: { rounds: 10, wins: 3, winRate: 30 },
    };

    const pool: AiPersonaId[] = ["walid", "layaan"];
    const counts: Record<string, number> = { walid: 0, layaan: 0 };

    for (let i = 0; i < 500; i++) {
      const picked = getWeightedPartnerCandidate(ledger, pool);
      counts[picked] = (counts[picked] ?? 0) + 1;
    }

    // وليد وزنه 2 مقابل ليان وزن 1، لذا يجب أن يُختار أكثر منها إحصائيًا
    expect(counts.walid).toBeGreaterThan(counts.layaan);
  });
});
