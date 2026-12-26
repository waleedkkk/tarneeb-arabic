import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const source = readFileSync(join(process.cwd(), "app/(tabs)/settings.tsx"), "utf8");

describe("تلميع شاشة الإعدادات", () => {
  it("يضيف هالة خلفية ناعمة داخل حدود الشاشة (بلا قطع خارجي)", () => {
    expect(source).toContain("settingsAccent");
    expect(source).not.toContain("settingsAccent: { position: \"absolute\", width: 300");
    expect(source).not.toMatch(/settingsAccent[\s\S]{0,260}left: -/);
  });

  it("يزيل بطاقات الملخص المكررة ويعرض أقسام هدف المباراة ومستوى الخصوم والمؤقت مباشرة", () => {
    expect(source).not.toContain("SettingsSnapshot");
    expect(source).not.toContain("snapshotGrid");
    expect(source).not.toContain('title="ملخص الإعدادات"');
    expect(source).toContain('title="هدف المباراة"');
    expect(source).toContain('title="مستوى الخصوم"');
    expect(source).toContain('title="مؤقّت الدور"');
  });

  it("التبويبات الأربعة مرئية معًا بعرض متساوٍ بلا قص أفقي وبلا شريط مساحة التحكم المكرر", () => {
    expect(source).toContain('accessibilityRole="tablist"');
    expect(source).toContain("modeCard: { flex: 1");
    expect(source).not.toContain("مساحة التحكم");
    expect(source).not.toMatch(/(?<!ال)هوية البصرية/);
  });

  it("تبويب المظهر يبدأ بالثيم والأوراق مباشرة تحت المعاينة الحية ويحافظ على الوظائف", () => {
    expect(source).toContain("onPress={() => setActiveTab(tab.id)}");
    expect(source).toContain("updateSettings({ themePack: pack.id, themePackCustomized: true })");
    const appearanceSlice = source.slice(source.indexOf('activeTab === "appearance" &&'));
    expect(appearanceSlice.indexOf('title="الثيم"')).toBeLessThan(appearanceSlice.indexOf("<FontThemeSection"));
  });

  it("يُظهر عيّنة لونية لخيارَي لون وجه البطاقة (عاجي / أبيض)", () => {
    expect(source).toContain("swatchColor?: string");
    expect(source).toContain("swatchColor={getThemePack(effectiveThemePack).cardFace.bg}");
    expect(source).toContain('swatchColor="#FFFFFF"');
  });

  it("استعادة الإعدادات الافتراضية تحفظ الشريك المخصص وتعرض رسالة تأكيد وتعيد التحميل عند تبديل الخط", () => {
    expect(source).toContain("activePartnerId: settings.activePartnerId");
    expect(source).toContain("تمت استعادة الإعدادات الافتراضية بنجاح.");
    expect(source).toContain("fontChanged");
    expect(source).toContain("restartForFontChange()");
  });

  it("يوضح حالة الاهتزاز على الويب ويخفت الخيارات التابعة للمفاتيح المطفأة", () => {
    expect(source).toContain('Platform.OS === "web"');
    expect(source).toContain("styles.webInfoBanner");
    expect(source).toContain("styles.subControlDisabled");
    expect(source).toContain("!settings.soundEnabled && styles.subControlDisabled");
    expect(source).toContain("!settings.contractHapticsEnabled && styles.subControlDisabled");
    expect(source).toContain("settings.chatMuted && styles.subControlDisabled");
  });

  it("يعرض قسم موسيقى الخلفية مستقلًا مع غلاف تعطيل تابع لمفتاح الموسيقى", () => {
    const marker = "<View style={!settings.musicEnabled && styles.subControlDisabled}>";
    const start = source.indexOf(marker);
    expect(start).toBeGreaterThan(-1);
    let depth = 0;
    const tagRegex = /<\/?View\b[^>]*>/g;
    tagRegex.lastIndex = start;
    let musicSubControlSlice = "";
    let match: RegExpExecArray | null;
    while ((match = tagRegex.exec(source)) !== null) {
      const tag = match[0];
      if (tag.startsWith("</View")) {
        depth -= 1;
        if (depth === 0) {
          musicSubControlSlice = source.slice(start, match.index + tag.length);
          break;
        }
      } else if (!tag.endsWith("/>")) {
        depth += 1;
      }
    }
    expect(source).toContain('label="موسيقى الخلفية"');
    expect(source).toContain("value={settings.musicEnabled}");
    expect(source).toContain("updateSettings({ musicEnabled })");
    expect(musicSubControlSlice).toContain("settings.musicVolume");
    expect(musicSubControlSlice).toContain("MUSIC_TRACKS");
    expect(musicSubControlSlice).toContain("MUSIC_PLACEMENTS");
    expect(musicSubControlSlice).toContain("settings.musicAutoDuck");
    expect(source).not.toContain('label="أجواء المجلس الهادئة"');
  });

  it("يعزز مقاس «كبير» في إعداد قراءة الطاولة لعناصر الطاولة والمؤشر والأسماء واللطوش", () => {
    const tableSrc = readFileSync(join(process.cwd(), "components/tarneeb/table.tsx"), "utf8");
    expect(tableSrc).toContain("largeText={largeText}");
    expect(tableSrc).toContain("contractMeterPillLarge: { height: 26 }");
    expect(tableSrc).toContain("contractMeterLabelLarge: { fontSize: 12 }");
    expect(tableSrc).toContain("contractMeterCountLarge: { fontSize: 12.5 }");
    expect(tableSrc).toContain("playerNameLarge: { fontSize: 12.5 }");
    expect(tableSrc).toContain("cardCountTextLarge: { fontSize: 13.5 }");
    expect(tableSrc).toContain("nameRowSideLarge: { maxWidth: 78 }");
    expect(tableSrc).toContain("tableHintLarge: { fontSize: 16 }");
  });
});

describe("ترقية الشاشات الداخلية لهوية «إشراقة» الملموسة", () => {
  const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

  it("RoyalScreenHeader يعرض شارة tactile-pill ديناميكية ويقرأ ألوان العنوان والتمهيد من appTheme بلا ثوابت لونية", () => {
    const shell = read("components/ui/royal-screen-shell.tsx");
    expect(shell).toContain('appTheme.style.headerOrnament === "tactile-pill"');
    expect(shell).toContain("appTheme.surfaces.accentSoft");
    expect(shell).toContain("appTheme.colors.gold");
    expect(shell).toContain("color: appTheme.colors.goldDeep");
    expect(shell).toContain("color: appTheme.colors.cream");
    expect(shell).toContain("color: appTheme.colors.goldPale");
    expect(shell).toContain("!appTheme.style.showInnerRim && !appTheme.style.showTopSheen");
    expect(shell).not.toContain('alignItems: "flex-start"');
    expect(shell).not.toMatch(/appTheme\.id\s*[!=]==?\s*["']ishraqa["']/);
  });

  it("SectionCard يحترم showTopSheen وحدود وعتبة البطاقة وألوان العنوان مع دخول صاعد متدرج للهوية الملموسة", () => {
    const card = read("components/ui/section-card.tsx");
    expect(card).toContain("appTheme.style.showTopSheen");
    expect(card).toContain("appTheme.style.cardRadius");
    expect(card).toContain("appTheme.style.cardBorderWidth");
    expect(card).toContain("appTheme.style.cardBottomLedgeWidth");
    expect(card).toContain("appTheme.style.cardBorderColor");
    expect(card).toContain("appTheme.style.cardLedgeColor");
    expect(card).toContain("color: appTheme.colors.cream");
    expect(card).toContain("color: appTheme.colors.mint");
    expect(card).toContain('appTheme.style.styleFamily === "tactile"');
    expect(card).toContain("FadeInDown");
    expect(card).toContain("FadeIn.duration(250)");
    expect(card).not.toMatch(/appTheme\.id\s*[!=]==?\s*["']ishraqa["']/);
  });

  it("ThemePackCard في settings.tsx يراعي pack.screenScheme === light بنص داكن واضح على #EFE4D1", () => {
    const cardStart = source.indexOf("function ThemePackCard");
    expect(cardStart).toBeGreaterThan(-1);
    const cardEnd = source.indexOf("function CosmeticOption", cardStart);
    expect(cardEnd).toBeGreaterThan(cardStart);
    const cardSrc = source.slice(cardStart, cardEnd);
    expect(cardSrc).toContain('pack.screenScheme === "light"');
    expect(cardSrc).toContain("#1F2421");
  });

  it("الشاشات الداخلية الأربع والمكوّنات التابعة خالية من تفرع ishraqa المباشر وتستخدم ألوان appTheme الديناميكية وتباين goldDeep على الشارات الشفافة", () => {
    const files = [
      "app/(tabs)/stats.tsx",
      "app/(tabs)/settings.tsx",
      "app/(tabs)/rules.tsx",
      "app/(tabs)/account.tsx",
      "components/tarneeb/progression-section.tsx",
      "components/account/account-management-section.tsx",
    ];
    for (const rel of files) {
      const src = read(rel);
      expect(src, `${rel} must not branch on appTheme.id === "ishraqa"`).not.toMatch(
        /appTheme\.id\s*[!=]==?\s*["']ishraqa["']/,
      );
      expect(src, `${rel} must use appTheme.colors.cream`).toContain("appTheme.colors.cream");
      expect(src, `${rel} must use appTheme.colors.goldPale`).toContain("appTheme.colors.goldPale");
    }

    const statsSrc = read("app/(tabs)/stats.tsx");
    expect(statsSrc).toContain("appTheme.colors.slate");
    expect(statsSrc).toContain("appTheme.colors.dangerSoft");
    expect(statsSrc).toContain("styles.historyCountText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }");
    expect(read("app/(tabs)/rules.tsx")).toContain("styles.trumpPillText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }");
    expect(read("app/(tabs)/account.tsx")).toContain("{ color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }");
    expect(read("app/(tabs)/settings.tsx")).toContain("styles.adminStatusText, { color: isTactile ? appTheme.colors.goldDeep : appTheme.colors.goldPale }");
    expect(read("components/account/account-management-section.tsx")).toContain("placeholderTextColor={");
  });
});