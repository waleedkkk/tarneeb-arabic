const { getDefaultConfig } = require("expo/metro-config");
const { withNativeWind } = require("nativewind/metro");

const config = getDefaultConfig(__dirname);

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
