import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "think-hello",
    compatibilityDate: "2026-12-17",
    entrypoint: "./src/index.ts",
    compatibilityFlags: ["nodejs_compat"],
    exports: {
      Conversation: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
    },
  },
});
