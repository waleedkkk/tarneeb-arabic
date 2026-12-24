module.exports = function (api) {
  api.cache(true);
  let plugins = [];

  plugins.push(require.resolve("@ammarahmed/react-native-workers/plugin"));
  // لا نضيف react-native-worklets/plugin هنا لتجنّب تكراره قبل الـ presets؛
  // كل من babel-preset-expo وnativewind/babel يُدرجانه تلقائيًا في موضعه الصحيح.

  return {
    presets: [["babel-preset-expo", { jsxImportSource: "nativewind" }], "nativewind/babel"],
    plugins,
  };
};
