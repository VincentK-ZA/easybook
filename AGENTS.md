# Easybook

Keep the example small. The Svelte chat lives in `src/App.svelte`.
The Worker lives in `src/index.ts` and BookingAgent in `src/booking-agent.ts`.

Use strict TypeScript, pnpm and the Cloudflare CLI with `cloudflare.config.ts`.
Consult the Cloudflare, cf-cli and Agents SDK skills for Cloudflare changes.

Run `pnpm typecheck` and `pnpm build` before committing.
Never bypass the pre-commit hook. It updates .prompts/ and PROMPTS.md.
