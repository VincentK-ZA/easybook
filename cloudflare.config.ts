import { bindings, defineConfig, exports } from "cf/config";

export default defineConfig({
  worker: {
    name: "think-hello",
    compatibilityDate: "2026-12-17",
    entrypoint: "./src/index.ts",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      redactQueryString: true,
      logs: { enabled: true, invocationLogs: true, headSamplingRate: 1 },
      traces: { enabled: true, headSamplingRate: 1 },
    },
    exports: {
      Conversation: exports.durableObject({ state: "renamed", renamedTo: "BookingAgent" }),
      BookingAgent: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      AI: bindings.ai({ dev: { remote: true } }),
    },
  },
});
