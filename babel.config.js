module.exports = function (api) {
  api.cache(true);
  let plugins = [];

  plugins.push(require.resolve("@ammarahmed/react-native-workers/plugin"));
  plugins.push("react-native-worklets/plugin");

  return {
    presets: [["babel-preset-expo", { jsxImportSource: "nativewind" }], "nativewind/babel"],
    plugins,
  };
};
