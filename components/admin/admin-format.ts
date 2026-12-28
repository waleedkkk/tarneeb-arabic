export type AdminTabId =
  | "users"
  | "analytics"
  | "config"
  | "ui"
  | "audio"
  | "progression"
  | "content"
  | "rooms"
  | "system"
  | "audit"
  | "chat";

export type AdminTabIconKey =
  | "people"
  | "chart"
  | "sliders"
  | "image"
  | "sound"
  | "crown"
  | "book"
  | "cards"
  | "gear"
  | "scroll"
  | "chat";

export type AdminTabGroupId = "community" | "experience" | "system";

export interface AdminTabMeta {
  id: AdminTabId;
  label: string;
  shortLabel: string;
  description: string;
  icon: AdminTabIconKey;
  group: AdminTabGroupId;
  superAdminOnly?: boolean;
}

export interface AdminTabGroup {
  id: AdminTabGroupId;
  title: string;
  items: AdminTabMeta[];
}

const GROUP_ORDER: { id: AdminTabGroupId; title: string }[] = [
  { id: "community", title: "المجتمع والتشغيل" },
  { id: "experience", title: "التجربة والواجهات" },
  { id: "system", title: "التقدّم والنظام" },
];

export const ADMIN_TABS: readonly AdminTabMeta[] = [
  {
    id: "users",
    label: "المشتركون",
    shortLabel: "المشتركون",
    description: "الحسابات، الصلاحيات، الإيقاف والبحث",
    icon: "people",
    group: "community",
  },
  {
    id: "analytics",
    label: "التحليلات والتشخيص",
    shortLabel: "التحليلات",
    description: "مؤشرات التفاعل وصحة الخادم وقاعدة البيانات",
    icon: "chart",
    group: "community",
  },
  {
    id: "config",
    label: "إعدادات اللعبة",
    shortLabel: "الإعدادات",
    description: "الصيانة، اللعب، الفعاليات وحدود الغرف",
    icon: "sliders",
    group: "experience",
    superAdminOnly: true,
  },
  {
    id: "ui",
    label: "الواجهات والمظهر",
    shortLabel: "المظهر",
    description: "الهوية، الطاولة، البطاقات وشاشة البداية",
    icon: "image",
    group: "experience",
    superAdminOnly: true,
  },
  {
    id: "audio",
    label: "الصوت والوسائط",
    shortLabel: "الصوت",
    description: "الموسيقى، الافتراضيات، المؤثرات والوسائط",
    icon: "sound",
    group: "experience",
    superAdminOnly: true,
  },
  {
    id: "progression",
    label: "التقدّم والمكافآت",
    shortLabel: "التقدّم",
    description: "نقاط الخبرة، فتح المكافآت والتحديات",
    icon: "crown",
    group: "system",
    superAdminOnly: true,
  },
  {
    id: "content",
    label: "المحتوى والشخصيات",
    shortLabel: "المحتوى",
    description: "الرحلة، الشخصيات، الألغاز والعبارات",
    icon: "book",
    group: "system",
    superAdminOnly: true,
  },
  {
    id: "rooms",
    label: "الغرف المباشرة",
    shortLabel: "الغرف",
    description: "مراقبة وإغلاق غرف اللعب النشطة",
    icon: "cards",
    group: "community",
  },
  {
    id: "system",
    label: "الإصدار والسجل",
    shortLabel: "الإصدار",
    description: "إصدارات التطبيق واستعادة النسخ",
    icon: "gear",
    group: "system",
    superAdminOnly: true,
  },
  {
    id: "audit",
    label: "سجل التدقيق",
    shortLabel: "التدقيق",
    description: "تتبع العمليات الإدارية والتغييرات",
    icon: "scroll",
    group: "community",
  },
  {
    id: "chat",
    label: "تعلّم الدردشة",
    shortLabel: "الدردشة",
    description: "رسائل لم تفهمها الشخصيات لتوسيع المعجم",
    icon: "chat",
    group: "community",
  },
];

/**
 * يعزل اسم المستخدم اللاتيني بعلامات Unicode LTR Isolate حتى لا ينقلب
 * الرمز @ إلى نهاية الاسم داخل النصوص العربية ذات الاتجاه RTL.
 */
export function formatAdminHandle(username?: string | null): string {
  const raw = (username ?? "").trim();
  if (!raw) return "";
  const clean = raw.replace(/^@+/, "");
  if (!clean) return "";
  return `\u2066@${clean}\u2069`;
}

export function getVisibleAdminTabs(isSuperAdmin: boolean): AdminTabMeta[] {
  return ADMIN_TABS.filter((tab) => isSuperAdmin || !tab.superAdminOnly);
}

export function getVisibleAdminGroups(isSuperAdmin: boolean): AdminTabGroup[] {
  const visible = getVisibleAdminTabs(isSuperAdmin);
  return GROUP_ORDER.map((group) => ({
    id: group.id,
    title: group.title,
    items: visible.filter((item) => item.group === group.id),
  })).filter((group) => group.items.length > 0);
}

export function getAdminTabMeta(tab: AdminTabId): AdminTabMeta {
  return ADMIN_TABS.find((item) => item.id === tab) ?? ADMIN_TABS[0];
}

export type AdminDataScope =
  | "users"
  | "analytics"
  | "config"
  | "seasons"
  | "rooms"
  | "history"
  | "music"
  | "media"
  | "audit";

export const ADMIN_TAB_SCOPES: Record<AdminTabId, readonly AdminDataScope[]> = {
  users: ["users"],
  analytics: ["analytics"],
  config: ["config", "seasons", "music"],
  ui: ["config", "media"],
  audio: ["config", "music", "media"],
  progression: ["config", "media"],
  content: ["config", "media"],
  rooms: ["rooms"],
  system: ["config", "history"],
  audit: ["audit"],
  chat: [],
};

export function getAdminTabScopes(tab: AdminTabId): readonly AdminDataScope[] {
  return ADMIN_TAB_SCOPES[tab];
}
