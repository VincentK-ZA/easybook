import { svelte } from "@sveltejs/vite-plugin-svelte";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  ssr: { noExternal: true },
  plugins: [svelte(), cloudflare({ persistState: mode !== "test" })],
}));
