const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");
const path = require("path");

const config = getDefaultConfig(__dirname);

// تقييد المراقبة على مجلدات المصدر فقط: حد inotify منخفض في بيئات الحاويات
// المشتركة (~61k للنظام كله)، ومراقبة node_modules كاملة (~11k مجلد) مع
// بقية الحاويات كانت تتجاوز الحد (ENOSPC) فتنهار Metro بحلقة إعادة تشغيل.
// node_modules تُحلّ عند الطلب كالمعتاد — فقط تغيير الاعتماديات
// (pnpm install) وتعديل global.css يتطلبان إعادة تشغيل الحاوية.
config.watchFolders = ["app", "components", "lib", "assets", "constants", "hooks"].map((dir) =>
  path.join(__dirname, dir),
);

// يمنع حلّ ملفات مخلفات البناء الأصلية (.cxx) و.git كوحدات، ويُبقي خريطة
// الملفات نظيفة. (تقليل المراقبة نفسها يتم بحذف مجلدات .cxx الميتة من
// node_modules — هي مولّدة محليًا من بناء APK سابق وليست بالgit).
const existingBlockList = config.resolver.blockList
  ? (Array.isArray(config.resolver.blockList) ? config.resolver.blockList : [config.resolver.blockList])
  : [];
config.resolver.blockList = [
  ...existingBlockList,
  /.*\/\.cxx\/.*/,
  /.*\/\.git\/.*/,
];

module.exports = withNativeWind(config, {
  input: "./global.css",
  // Force write CSS to file system instead of virtual modules
  // This fixes iOS styling issues in development mode
  forceWriteFileSystem: true,
});
