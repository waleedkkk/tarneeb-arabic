import { Platform } from "react-native";
import type { Router } from "expo-router";

/**
 * يفتح لوحة الإدارة بتحميل مستقل كامل على الويب (لتشغيل حزمة admin-dist الخفيفة)
 * وبتوجيه Expo Router داخل التطبيق الأصلي.
 */
export function openAdminRoute(router: Pick<Router, "push">) {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location) {
    window.location.assign("/admin");
    return;
  }
  router.push("/admin");
}
