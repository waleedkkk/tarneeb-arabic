import type { AdminTabId } from "../../../components/admin/admin-format";
import type { SettingScope } from "../components/ScopeBadge";

export interface AdminQuickSearchItem {
  id: string;
  title: string;
  subtitle: string;
  keywords: string;
  tab: AdminTabId;
  subTab?: string;
  sectionId?: string;
  superAdminOnly?: boolean;
  scope?: SettingScope;
}

export interface AdminJumpRequest {
  subTab?: string;
  sectionId?: string;
  nonce: number;
}

export const ADMIN_QUICK_SEARCH_ITEMS: readonly AdminQuickSearchItem[] = [
  // الواجهات والمظهر — الهوية والرئيسية
  {
    id: "app-theme",
    title: "هوية التطبيق والتحكم بالثيم",
    subtitle: "الواجهات والمظهر · الهوية والرئيسية",
    keywords: "هوية التطبيق ثيم الزمردي الكحلي اشراقة تبديل الهوية الافتراضية الالوان",
    tab: "ui",
    subTab: "identity",
    sectionId: "sec-app-theme",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "home-screen",
    title: "الشاشة الأولى (الرئيسية)",
    subtitle: "الواجهات والمظهر · الهوية والرئيسية",
    keywords: "الرئيسية الشعار الخلفية الترحيب صور الهوية زر البدء بطاقة ترويجية promo pwa",
    tab: "ui",
    subTab: "identity",
    sectionId: "sec-home-screen",
    superAdminOnly: true,
  },
  {
    id: "promo-card",
    title: "البطاقة الترويجية (Promo Card)",
    subtitle: "الواجهات والمظهر · الهوية والرئيسية",
    keywords: "ترويجية اعلان بطاقة حملة لون البطاقة رابط خارجي",
    tab: "ui",
    subTab: "identity",
    sectionId: "sec-home-screen",
    superAdminOnly: true,
  },
  {
    id: "bottom-tabs",
    title: "شريط التبويبات السفلية",
    subtitle: "الواجهات والمظهر · الهوية والرئيسية",
    keywords: "التبويبات السفلية الاحصاءات القواعد شريط",
    tab: "ui",
    subTab: "identity",
    sectionId: "sec-bottom-tabs",
    superAdminOnly: true,
  },
  // الواجهات والمظهر — الطاولة والبطاقات
  {
    id: "table-pack",
    title: "طاولة اللعب الافتراضية وتوحيدها عبر الثيمات",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "طاولة اللعب حزمة الثيم كلاسيكي مقهى منتصف الليل ملكي اشراقة المشمسة تطبيق الطاولة جميع الثيمات لباد",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-table-pack",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "card-back",
    title: "ظهر الورق الافتراضي",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "ظهر الورق البطاقات بلاط اشراقة زمردي كحلي جوزي فخامة ملكي",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cards-appearance",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "card-face",
    title: "لون ونمط وجه الورق",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "وجه الورق عاجي ابيض مجلس كلاسيكي مرسوم اشراقة بطاقات",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cards-appearance",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "card-symbols",
    title: "حجم الرموز والشعار الأوسط للبطاقة",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "حجم الرمز الصغير الزاوية الشعار الاوسط بطاقة بستوني كبة سباتي ديناري",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cards-appearance",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "card-fan",
    title: "انحناء مروحة الأوراق وكثافة أوراق الخصوم",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "انحناء المروحة تقوس الاوراق تكديس كثافة عرض اوراق الخصوم قوس",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cards-appearance",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "fonts-table-text",
    title: "حزمة الخطوط وحجم نص الطاولة",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "الخطوط خط plex cairo noto حجم نص الطاولة",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cards-appearance",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "cosmetics-custom",
    title: "تخصيص ألوان الطاولات وصور ظهور الورق",
    subtitle: "الواجهات والمظهر · الطاولة والبطاقات",
    keywords: "تخصيص الوان لباد الطاولة اطار خلفية رفع صورة ظهر الورقة المخصصة 7 حزم 9 تصاميم",
    tab: "ui",
    subTab: "tableCards",
    sectionId: "sec-cosmetics-custom",
    superAdminOnly: true,
  },
  // الواجهات والمظهر — التحميل والدخول + القوانين
  {
    id: "boot-splash",
    title: "شاشة التحميل والبداية",
    subtitle: "الواجهات والمظهر · التحميل والدخول",
    keywords: "شاشة التحميل الاقلاع البداية نصائح شعار التحميل لون التمييز",
    tab: "ui",
    subTab: "bootAuth",
    sectionId: "sec-boot-splash",
    superAdminOnly: true,
  },
  {
    id: "welcome-auth",
    title: "بوابة الترحيب وتسجيل الدخول والضيوف",
    subtitle: "الواجهات والمظهر · التحميل والدخول",
    keywords: "تسجيل الحسابات الجديدة الدخول كضيف بوابة الترحيب البريد الهاتف كلمة المرور رمز الدولة",
    tab: "ui",
    subTab: "bootAuth",
    sectionId: "sec-welcome-auth",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "rules-cards",
    title: "بطاقات القوانين والبطولات الإضافية",
    subtitle: "الواجهات والمظهر · القوانين",
    keywords: "القوانين القواعد بطاقات بطولات",
    tab: "ui",
    subTab: "rules",
    sectionId: "sec-rules-cards",
    superAdminOnly: true,
  },
  // إعدادات اللعبة — التشغيل والصيانة
  {
    id: "maintenance",
    title: "وضع الصيانة والجدولة",
    subtitle: "إعدادات اللعبة · التشغيل والصيانة",
    keywords: "الصيانة توقف رسالة الصيانة جدولة",
    tab: "config",
    subTab: "operations",
    sectionId: "sec-maintenance",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "announcement",
    title: "الإعلان العام",
    subtitle: "إعدادات اللعبة · التشغيل والصيانة",
    keywords: "اعلان شريط تنبيه لون الاعلان اغلاق",
    tab: "config",
    subTab: "operations",
    sectionId: "sec-maintenance",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "game-features",
    title: "أوضاع اللعبة والميزات",
    subtitle: "إعدادات اللعبة · التشغيل والصيانة",
    keywords: "الغرف الشبكية الشريك المخصص تدريب رحلة المجلس لغز اليوم لوحة المتصدرين دردشة الاصدقاء",
    tab: "config",
    subTab: "operations",
    sectionId: "sec-features",
    superAdminOnly: true,
    scope: "live",
  },
  // إعدادات اللعبة — اللعب والخصوم
  {
    id: "gameplay-rules",
    title: "هدف المباراة والمؤقت والذكاء الاصطناعي",
    subtitle: "إعدادات اللعبة · اللعب والخصوم",
    keywords: "هدف المباراة 31 41 61 مؤقت الدور مستوى اسلوب الذكاء الاصطناعي حذر متوازن مبادر",
    tab: "config",
    subTab: "gameplay",
    sectionId: "sec-gameplay-rules",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "motion-haptics",
    title: "سرعة الحركات والاهتزازات",
    subtitle: "إعدادات اللعبة · اللعب والخصوم",
    keywords: "سرعة الحركات تقليل الحركة الاهتزازات اهتزاز حسم العقد شدة الاهتزاز",
    tab: "config",
    subTab: "gameplay",
    sectionId: "sec-motion-haptics",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "table-hud-chat",
    title: "مؤشر قوة اليد وبطاقات الخصوم والدردشة",
    subtitle: "إعدادات اللعبة · اللعب والخصوم",
    keywords: "مؤشر قوة اليد بطاقات ملفات الخصوم اشعار اللطشة كثافة حوار فقاعات الدردشة",
    tab: "config",
    subTab: "gameplay",
    sectionId: "sec-table-hud-chat",
    superAdminOnly: true,
    scope: "live",
  },
  // إعدادات اللعبة — الفعاليات والغرف
  {
    id: "xp-events",
    title: "مضاعف الخبرة والفعاليات",
    subtitle: "إعدادات اللعبة · الفعاليات والغرف",
    keywords: "مضاعف الخبرة xp فعالية سهرة الجمعة جدولة",
    tab: "config",
    subTab: "eventsRooms",
    sectionId: "sec-xp-events",
    superAdminOnly: true,
  },
  {
    id: "seasons",
    title: "مواسم لوحة المتصدرين",
    subtitle: "إعدادات اللعبة · الفعاليات والغرف",
    keywords: "موسم جديد مواسم ارشفة المتصدرين رمضان",
    tab: "config",
    subTab: "eventsRooms",
    sectionId: "sec-seasons",
    superAdminOnly: true,
  },
  {
    id: "room-limits",
    title: "حدود الغرف وعمر رمز الدعوة",
    subtitle: "إعدادات اللعبة · الفعاليات والغرف",
    keywords: "حدود الغرف النشطة عمر رمز الدعوة القصير",
    tab: "config",
    subTab: "eventsRooms",
    sectionId: "sec-room-limits",
    superAdminOnly: true,
  },
  {
    id: "chat-moderation",
    title: "إشراف دردشة الأصدقاء والكلمات المحظورة",
    subtitle: "إعدادات اللعبة · الفعاليات والغرف",
    keywords: "اشراف دردشة الكلمات المحظورة فاصل الرسائل نافذة",
    tab: "config",
    subTab: "eventsRooms",
    sectionId: "sec-chat-mod",
    superAdminOnly: true,
  },
  // الصوت والوسائط
  {
    id: "audio-global",
    title: "التحكم العام بالموسيقى وتوجيه المراحل",
    subtitle: "الصوت والوسائط · التحكم والافتراضيات",
    keywords: "كتم الموسيقى اخفاء خيارات موسيقى الخلفية سقف الصوت توجيه المقطوعات شدة الخفض التلقائي",
    tab: "audio",
    subTab: "controls",
    sectionId: "sec-audio-global",
    superAdminOnly: true,
    scope: "live",
  },
  {
    id: "audio-defaults",
    title: "افتراضيات الصوت والموسيقى وأجواء المجلس",
    subtitle: "الصوت والوسائط · التحكم والافتراضيات",
    keywords: "تشغيل الموسيقى المقطوعة الافتراضية مستوى صوت موضع تشغيل خفض ذكي المؤثرات الصوتية اجواء المجلس",
    tab: "audio",
    subTab: "controls",
    sectionId: "sec-audio-defaults",
    superAdminOnly: true,
    scope: "default",
  },
  {
    id: "music-tracks",
    title: "مكتبة المقطوعات الموسيقية",
    subtitle: "الصوت والوسائط · مكتبة المقطوعات",
    keywords: "مكتبة المقطوعات اضافة مقطوعة رفع mp3 رابط مقام",
    tab: "audio",
    subTab: "tracks",
    sectionId: "sec-music-tracks",
    superAdminOnly: true,
  },
  {
    id: "sfx-studio",
    title: "استوديو المؤثرات الصوتية (17 مؤثرًا)",
    subtitle: "الصوت والوسائط · المؤثرات والوسائط",
    keywords: "استوديو المؤثرات الصوتية كتم المؤثرات رفع بديل رمي ورقة قطع طرنيب",
    tab: "audio",
    subTab: "sfxMedia",
    sectionId: "sec-sfx-studio",
    superAdminOnly: true,
  },
  {
    id: "media-library",
    title: "مكتبة الوسائط المرفوعة",
    subtitle: "الصوت والوسائط · المؤثرات والوسائط",
    keywords: "مكتبة الوسائط رفع صورة ملفات تخزين حذف",
    tab: "audio",
    subTab: "sfxMedia",
    sectionId: "sec-media-library",
    superAdminOnly: true,
  },
  // التقدّم والمكافآت
  {
    id: "xp-economy",
    title: "اقتصاد الخبرة والترقية (XP Economy)",
    subtitle: "التقدّم والمكافآت · اقتصاد الخبرة",
    keywords: "اقتصاد الخبرة مستوى ترقية مكافات الجولات سلسلة الايام",
    tab: "progression",
    subTab: "xp",
    sectionId: "sec-xp-economy",
    superAdminOnly: true,
  },
  {
    id: "unlock-matrix",
    title: "مصفوفة فتح المكافآت",
    subtitle: "التقدّم والمكافآت · فتح المكافآت",
    keywords: "فتح المكافات مستوى الفتح مجاني للجميع معطل ثيمات ظهور",
    tab: "progression",
    subTab: "rewards",
    sectionId: "sec-unlock-matrix",
    superAdminOnly: true,
  },
  {
    id: "challenges",
    title: "التحديات اليومية والأسبوعية",
    subtitle: "التقدّم والمكافآت · التحديات",
    keywords: "التحديات اليومية الاسبوعية تثبيت مضاعف",
    tab: "progression",
    subTab: "challenges",
    sectionId: "sec-challenges",
    superAdminOnly: true,
  },
  // بقية الأقسام
  {
    id: "content-personas",
    title: "المحتوى والشخصيات والألغاز والأفتار",
    subtitle: "المحتوى والشخصيات",
    keywords: "رحلة المجلس الالغاز اليومية شخصيات الذكاء الاصطناعي حزم العبارات صور الافتار",
    tab: "content",
    superAdminOnly: true,
  },
  {
    id: "users",
    title: "المشتركون وإدارة الحسابات",
    subtitle: "المجتمع والتشغيل",
    keywords: "المشتركون اللاعبين البحث الصلاحيات الايقاف الكتم",
    tab: "users",
  },
  {
    id: "analytics",
    title: "التحليلات والتشخيص وصحة الخادم",
    subtitle: "المجتمع والتشغيل",
    keywords: "التحليلات مؤشرات التفاعل صحة الخادم قاعدة البيانات",
    tab: "analytics",
  },
  {
    id: "rooms",
    title: "الغرف المباشرة",
    subtitle: "المجتمع والتشغيل",
    keywords: "الغرف المباشرة النشطة اغلاق غرفة",
    tab: "rooms",
  },
  {
    id: "system",
    title: "إصدارات التطبيق (APK) واستعادة النسخ",
    subtitle: "التقدّم والنظام",
    keywords: "الاصدار apk تحديث استعادة النسخ سجل النسخ rollback",
    tab: "system",
    superAdminOnly: true,
  },
  {
    id: "audit",
    title: "سجل التدقيق الإداري",
    subtitle: "المجتمع والتشغيل",
    keywords: "سجل التدقيق العمليات التغييرات",
    tab: "audit",
  },
  {
    id: "chat-insights",
    title: "تعلّم الدردشة: رسائل لم تفهمها الشخصيات",
    subtitle: "المجتمع والتشغيل",
    keywords: "الدردشة رسائل غير مفهومة معجم كلمات ردود الشخصيات تعلم مصنف دلالي onnx",
    tab: "chat",
  },
  {
    id: "server-caches",
    title: "إدارة كاش الخادم والذاكرة",
    subtitle: "التحليلات والتشخيص",
    keywords: "كاش cache الذاكرة تفريغ مسح الكاش etag swr",
    tab: "analytics",
  },
];

export function normalizeArabicQuery(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

export function filterQuickSearchItems(
  query: string,
  isSuperAdmin: boolean,
): AdminQuickSearchItem[] {
  const allowed = ADMIN_QUICK_SEARCH_ITEMS.filter(
    (item) => isSuperAdmin || !item.superAdminOnly,
  );
  const normalized = normalizeArabicQuery(query);
  if (!normalized) return allowed;
  const tokens = normalized.split(" ").filter(Boolean);
  return allowed.filter((item) => {
    const haystack = normalizeArabicQuery(`${item.title} ${item.subtitle} ${item.keywords}`);
    return tokens.every((tok) => haystack.includes(tok));
  });
}
