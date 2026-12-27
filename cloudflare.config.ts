import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "easybook",
    compatibilityDate: "2026-12-17",
    entrypoint: "./src/index.ts",
    compatibilityFlags: ["nodejs_compat"],
    exports: {
      Reserve: exports.workflow({ name: "easybook-reserve" }),
      Conversation: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      DB: bindings.d1({
        name: "easybook",
        id: process.env.EASYBOOK_D1_ID ?? "00000000-0000-4000-8000-000000000001",
      }),
      AI: bindings.ai({ dev: { remote: true } }),
    },
  },
});
