import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "easybook",
    compatibilityDate: "2026-12-17",
    entrypoint: "./src/index.ts",
    env: { AI: bindings.ai({ dev: { remote: true } }) },
  },
});
