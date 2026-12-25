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
    expect(source).toContain("updateSettings({ themePack: pack.id })");
    const appearanceSlice = source.slice(source.indexOf('activeTab === "appearance" &&'));
    expect(appearanceSlice.indexOf('title="الثيم"')).toBeLessThan(appearanceSlice.indexOf("<FontThemeSection"));
  });

  it("يُظهر عيّنة لونية لخيارَي لون وجه البطاقة (عاجي / أبيض)", () => {
    expect(source).toContain("swatchColor?: string");
    expect(source).toContain("swatchColor={getThemePack(settings.themePack).cardFace.bg}");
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