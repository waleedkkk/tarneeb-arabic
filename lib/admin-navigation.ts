import { Linking, Platform } from "react-native";
import type { Router } from "expo-router";

import { getApiBaseUrl } from "@/constants/oauth";

export const DEFAULT_ADMIN_WEB_URL = "https://tarneb.duckdns.org/admin";

/**
 * يحسب رابط لوحة الإدارة المستقلة.
 * على الويب يكون نفس النطاق `/admin`، وعلى التطبيق الأصلي يفتح المتصفح الخارجي.
 */
export function resolveStandaloneAdminUrl(): string {
  if (Platform.OS === "web") {
    return "/admin";
  }
  const base = getApiBaseUrl().replace(/\/$/, "");
  if (/^https?:\/\//i.test(base)) {
    return `${base}/admin`;
  }
  return DEFAULT_ADMIN_WEB_URL;
}

/**
 * يفتح لوحة الإدارة بتحميل مستقل كامل على الويب (لتشغيل حزمة admin-dist الخفيفة)
 * وبشاشة الإطلاق الخفيفة على التطبيق الأصلي.
 */
export function openAdminRoute(router: Pick<Router, "push">) {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location) {
    window.location.assign("/admin");
    return;
  }
  router.push("/admin");
}

export async function openStandaloneAdminInBrowser(url = resolveStandaloneAdminUrl()): Promise<void> {
  if (Platform.OS === "web" && typeof window !== "undefined" && window.location) {
    window.location.assign(url);
    return;
  }
  await Linking.openURL(url);
}

/**
 * يفتح لوحة التحكم كرابط خارجي (تبويب جديد على الويب حتى لا تغادر المباراة الجارية،
 * والمتصفح الخارجي على التطبيق الأصلي).
 */
export async function openAdminExternalLink(url = resolveStandaloneAdminUrl()): Promise<void> {
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const targetUrl =
      url.startsWith("/") && window.location?.origin ? `${window.location.origin}${url}` : url;
    const opened = typeof window.open === "function" ? window.open(targetUrl, "_blank", "noopener,noreferrer") : null;
    if (!opened && window.location) {
      window.location.assign(targetUrl);
    }
    return;
  }
  await Linking.openURL(url);
}
