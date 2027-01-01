import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(process.cwd(), "app/(tabs)/index.tsx"), "utf8");
const statsSource = readFileSync(join(process.cwd(), "app/(tabs)/stats.tsx"), "utf8");
const htmlSource = readFileSync(join(process.cwd(), "app/+html.tsx"), "utf8");
const manifestSource = readFileSync(join(process.cwd(), "public/manifest.webmanifest"), "utf8");

describe("تلميع الشاشة الرئيسية", () => {
  it("يستخدم توزيع space-between لثلاث مناطق (شعار/ميزات/أزرار-حاشية)", () => {
    expect(source).toContain('justifyContent: "space-between"');
    expect(source).toContain("homeFooter");
  });

  it("يزيل بطاقات الميزات الثلاث الثابتة ويُبقي بطاقة التقدّم ولغز اليوم مع عنوان صفحة ويب", () => {
    expect(source).not.toContain("featureGrid");
    expect(source).not.toContain("featureValue");
    expect(source).toContain("ProgressionCard");
    expect(source).toContain("dailyPuzzleBanner");
    expect(htmlSource).toContain("<title>طرنيب — لعبة الورق العربية</title>");
  });

  it("يزيل شارة 13 لطشة لتخفيف الازدحام ويصحح اتجاه +40 XP مع بقاء الحاشية والشعار المتوازن", () => {
    expect(source).not.toContain("homeRoundPill");
    expect(source).not.toContain("homeRoundNumber");
    expect(source).not.toContain("لطشة في كل جولة");
    expect(source).not.toContain("١٣");
    expect(source).toContain("homeFootnote");
    expect(source).toMatch(/dailyPuzzleBadgeXp:\s*\{[^}]*writingDirection:\s*"ltr"/);
    expect(source).toContain("Math.min(188, Math.max(136, Math.round(height * 0.22)))");
  });

  it("ينظف شريط الأدوات العلوي في الرئيسية بإزالة أزرار حسابي وإعدادات المكررة مع إبقاء شارة الترتيب", () => {
    const homeSection = source.slice(
      source.indexOf("function Home("),
      source.indexOf("function ConnectionLostScreen("),
    );
    expect(homeSection).toContain("homeUtilityRow");
    expect(homeSection).toContain("مجلس طرنيب");
    expect(homeSection).toContain("🏅");
    expect(homeSection).toContain("#{councilRank}");
    expect(homeSection).not.toContain("فتح حسابي");
    expect(homeSection).not.toContain("فتح الإعدادات");
    expect(homeSection).not.toContain("/(tabs)/account");
    expect(homeSection).not.toContain("/(tabs)/settings");
    expect(homeSection).not.toContain("useRouter");
  });

  it("يوحد مصطلح اللطوش في النصوص الظاهرة وبيانات PWA", () => {
    const visibleCopy = [source, statsSource, htmlSource, manifestSource].join("\n");
    expect(visibleCopy).toContain("اجمع اللطوش");
    expect(visibleCopy).toContain("اللطوش");
    expect(visibleCopy).not.toContain("اللمم");
  });

  it("الزخرفة السفلية مكتملة وخافتة ضمن الشاشة (بلا قطع)", () => {
    expect(source).not.toContain("left: -90");
  });

  it("يبقي عناصر زر البدء/المحلي بلا تغيير أفعالها", () => {
    expect(source).toContain("onStart={game.startMatch}");
    expect(source).toContain("onLocal={handleOpenLocalOrLobby}");
    expect(source).toMatch(
      /const handleOpenLocalOrLobby = useCallback\(\(\) => \{\s*if \(livingLobbyEnabled\) setOnlineLobbyVisible\(true\);\s*else setRoomSheetVisible\(true\);\s*\}, \[livingLobbyEnabled\]\);/,
    );
  });
});
