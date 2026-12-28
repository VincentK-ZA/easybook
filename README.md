# ThinkHarness demo

Send `foo` and the model should reply `bar`. Each submission starts a fresh
Cloudflare Agent running ThinkHarness.

## Run locally

Use Node.js 24, pnpm and a Cloudflare account with Workers AI access.
Local development uses your account’s Workers AI quota.

```sh
pnpm install
pnpm exec cf auth login
pnpm dev
```

Open the URL printed by the dev server and click **Send**.
Edit the system prompt in [src/index.ts](src/index.ts) to change the reply.
