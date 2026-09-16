import { arabicRow } from "@/lib/rtl-style";
import { APP_COLORS, APP_FONTS } from "@/lib/tarneeb/theme-tokens";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { getTabScreenBottomPadding, TAB_SCREEN_SAFE_EDGES } from "@/lib/tarneeb/native-screen-layout";
import { SectionCard } from "@/components/ui/section-card";

const rules = [
  ["التوزيع", "تلعب أربعة مقاعد بفريقين متقابلين. يحصل كل لاعب على 13 ورقة في بداية الجولة."],
  ["المزايدة", "يتنافس اللاعبون على طلب من 7 إلى 13. أعلى طلب يحدد المتعهد، ثم يختار المتعهد نوع الطرنيب."],
  ["اتباع النوع", "عند قيادة نوعٍ ما، يجب لعب ورقة منه عند توفرها. إن لم تتوفر، يمكنك لعب أي ورقة أخرى."],
  ["حسم اللمّة", "تفوز أعلى ورقة من النوع المقاد، إلا إذا لعبت ورقة طرنيب؛ عندها تفوز أعلى ورقة من نوع الطرنيب."],
  ["النقاط", "إذا حقق فريق المتعهد طلبه، يضيف عدد لممه. أما إذا أخفق فيُخصم منه مقدار الطلب، ويحصل الفريق الآخر على لممه."],
];

export default function RulesScreen() {
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView edges={TAB_SCREEN_SAFE_EDGES} style={styles.safe}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: getTabScreenBottomPadding(insets.bottom, 40) }]}>
        <Text style={styles.title}>قواعد النسخة المحلية</Text>
        <Text style={styles.intro}>هذه هي القواعد المعتمدة داخل التطبيق، ويمكن تكييف سياسة النقاط لاحقًا بما يلائم مجموعتك.</Text>
        {rules.map(([title, text], index) => (
          <SectionCard key={title} index={index}>
            <View style={styles.ruleInner}>
              <View style={styles.ruleNumber}>
                <Text style={styles.ruleNumberText}>{index + 1}</Text>
              </View>
              <View style={styles.ruleCopy}>
                <Text style={styles.ruleTitle}>{title}</Text>
                <Text style={styles.ruleText}>{text}</Text>
              </View>
            </View>
          </SectionCard>
        ))}
        <View style={styles.tip}>
          <Text style={styles.tipTitle}>تلميح سريع</Text>
          <Text style={styles.tipText}>راقب الأنواع التي خرجت، وحافظ على أوراق الطرنيب القوية للحظة المناسبة.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: APP_COLORS.ink, direction: "ltr" },
  content: { padding: 22, paddingBottom: 40 },
  title: { color: APP_COLORS.cream, fontSize: 29, fontWeight: "900", fontFamily: APP_FONTS.extraBold, textAlign: "right", writingDirection: "rtl" },
  intro: { color: APP_COLORS.mint, fontSize: 14, lineHeight: 22, textAlign: "right", marginTop: 8, marginBottom: 20, writingDirection: "rtl" },
  ruleInner: { flexDirection: arabicRow(), gap: 12, alignItems: "flex-start" },
  ruleNumber: { width: 30, height: 30, borderRadius: 15, backgroundColor: APP_COLORS.gold, alignItems: "center", justifyContent: "center" },
  ruleNumberText: { color: APP_COLORS.night, fontSize: 14, fontWeight: "900" },
  ruleCopy: { flex: 1 },
  ruleTitle: { color: APP_COLORS.cream, fontSize: 15, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  ruleText: { color: APP_COLORS.mintPale, fontSize: 13, lineHeight: 20, marginTop: 3, textAlign: "right", writingDirection: "rtl" },
  tip: { backgroundColor: APP_COLORS.cream, borderRadius: 18, padding: 16, marginTop: 10 },
  tipTitle: { color: APP_COLORS.ink, fontSize: 15, fontWeight: "900", textAlign: "right", writingDirection: "rtl" },
  tipText: { color: APP_COLORS.slate, fontSize: 13, lineHeight: 20, marginTop: 4, textAlign: "right", writingDirection: "rtl" },
});
