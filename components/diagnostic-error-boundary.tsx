import { Component, type ErrorInfo, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { recordDiagnostic } from "@/lib/tarneeb/diagnostics";
import { APP_COLORS } from "@/lib/tarneeb/theme-tokens";

export class DiagnosticErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean; message: string | null; stack: string | null }> {
  state = { failed: false, message: null, stack: null };

  static getDerivedStateFromError(error: unknown) {
    return { failed: true, message: error instanceof Error ? error.message : String(error), stack: null };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // على الشاشة نعرض مكدس المكونات فقط (أسماء واضحة ومختصر يلائم الشاشة
    // بلا تمرير)، بينما يُحفظ المكدس الكامل في التقرير المخزن.
    const stack = `${error.stack ?? ""}\n${info.componentStack ?? ""}`.slice(0, 2000);
    const namesOnly = (info.componentStack ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("at "))
      .slice(0, 14)
      .join("\n");
    this.setState({ stack: namesOnly || stack.slice(0, 600) });
    void recordDiagnostic({ kind: "react", message: error.message, stack, fatal: true });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <View style={styles.screen}><ScrollView contentContainerStyle={styles.scroll}><Text style={styles.title}>تم حفظ تقرير تشخيص آمن</Text><Text style={styles.copy}>أغلق اللعبة ثم افتحها مرة أخرى. بعد الفتح، ستجد التقرير في الإعدادات ضمن «التشخيص» لتنسخه أو تشاركه.</Text>{this.state.message !== null && <Text style={styles.error} selectable>الخطأ: {this.state.message}</Text>}{this.state.stack !== null && <Text style={styles.stack} selectable>{this.state.stack}</Text>}</ScrollView></View>;
  }
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: APP_COLORS.ink },
  scroll: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  title: { color: APP_COLORS.cream, fontSize: 20, fontWeight: "900", textAlign: "center", writingDirection: "rtl" },
  copy: { color: APP_COLORS.mintPale, fontSize: 14, lineHeight: 22, marginTop: 12, textAlign: "center", writingDirection: "rtl" },
  error: { color: "#FFB4A8", fontSize: 14, fontWeight: "700", marginTop: 16, textAlign: "center" },
  stack: { color: APP_COLORS.mint, fontSize: 10, lineHeight: 14, marginTop: 10, textAlign: "left", writingDirection: "ltr" },
});
