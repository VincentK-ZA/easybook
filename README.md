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
Edit the system prompt in [src/booking-agent.ts](src/booking-agent.ts) to change the reply.

## Deployment

[Try the live demo](https://think-hello.vincent-v-kruger.workers.dev/).
Anyone with the URL can use the account’s Workers AI quota.

GitHub Actions checks types and builds pull requests and pushes to `main`.
To enable deployment, set the repository secret `CLOUDFLARE_API_TOKEN`
and then the variable `CLOUDFLARE_ACCOUNT_ID`. Runs on `main` will deploy
the build and check that the live demo answers a prompt.

## Observability

Open the `think-hello` Worker in Cloudflare and select **Observability**.
Send a message and look for `POST /chat` in logs and traces.
The demo samples 100% of requests and redacts URL query strings.
