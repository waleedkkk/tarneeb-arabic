import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

describe("ربط واجهة طور الحملة وعقد RTL", () => {
  it("CampaignSheet يحافظ على عقد RTL (direction ltr على الجذر + arabicRow + rtlTextAlign)", () => {
    const sheet = read("components/tarneeb/campaign-sheet.tsx");
    expect(sheet).toContain('direction: "ltr"');
    expect(sheet).toContain("arabicRow()");
    expect(sheet).toContain("rtlTextAlign()");
    expect(sheet).toContain("رحلة المجلس");
    expect(sheet).toContain("بطل المجلس");
  });

  it("الشاشة الرئيسية وRoundResult تعرضان مدخل رحلة المجلس ومكافآتها", () => {
    const home = read("app/(tabs)/index.tsx");
    expect(home).toContain("CampaignSheet");
    expect(home).toContain("رحلة المجلس");
    expect(home).toContain("startCampaignMatch");
    expect(home).toContain("خريطة رحلة المجلس");
  });

  it("شاشة الحساب والجذر يربطان CampaignProvider ولقب بطل المجلس", () => {
    const layout = read("app/_layout.tsx");
    expect(layout).toContain("CampaignProvider");
    expect(layout.indexOf("<ProgressionProvider>")).toBeLessThan(layout.indexOf("<CampaignProvider>"));
    expect(layout.indexOf("<CampaignProvider>")).toBeLessThan(layout.indexOf("<GameProvider>"));

    const account = read("app/(tabs)/account.tsx");
    expect(account).toContain("withCampaignTitle");
    expect(account).toContain("useCampaign");
  });
});
