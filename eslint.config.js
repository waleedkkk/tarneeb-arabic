// https://docs.expo.dev/guides/using-eslint/
import { defineConfig } from "eslint/config";
import expoConfig from "eslint-config-expo/flat.js";

export default defineConfig([
  expoConfig,
  {
    ignores: ["dist/*", "web-dist/*", "admin-dist/*", "admin-dist.next/*", "admin-dist.prev/*"],
  },
]);
