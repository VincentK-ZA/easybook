# Easybook

Try asking “What units do you have?”
The Svelte UI streams replies over a WebSocket to one BookingAgent per
chat. The first message creates a guest ID in local storage. Use the chat
menu to reopen conversations or **New chat** to start another as the same guest.
Refresh reopens the most recently created chat.

## Demo bookings

Ask “Which units fit three guests next weekend?” and confirm the dates and unit to book.
All chats share one SQLite calendar per environment. Try “What did I book?” in a new chat.
**Reset** forgets the guest ID and chat list in this browser. It does not delete
server transcripts or cancel reservations. Dates use UTC and checkout day is free for another arrival.

The assistant asks for confirmation in chat. Anyone with access can create demo
reservations. There are no accounts, payments or cancellations yet.

## Run locally

Use Node.js 24, pnpm and a Cloudflare account with Workers AI access.
Local development calls GPT-6 Luna through the remote AI binding and requires Cloudflare AI Gateway unified billing credits.

```sh
pnpm install
pnpm exec cf auth login
pnpm dev
```

Open the URL printed by the dev server and send a message.
Edit the system prompt in [src/system-prompt.ts](src/system-prompt.ts) to change the reply.

## Deployment

[Try the live demo](https://easybook.vincent-v-kruger.workers.dev/).
Anyone with the URL can consume the account’s AI Gateway credits once this version is deployed.

GitHub Actions checks types and builds pull requests and pushes to `main`.
To enable deployment, set the repository secret `CLOUDFLARE_API_TOKEN`
and then the variable `CLOUDFLARE_ACCOUNT_ID`. Runs on `main` will deploy
the build and check that the live demo answers a prompt.

## Observability

Open the `easybook` Worker in Cloudflare and select **Observability**.
Look for WebSocket connections to `/chats/<id>` in logs and traces.
History loads via `GET /chats/<id>/messages`. Both requests carry the guest ID
in the `easybook_guest` cookie scoped to `/chats`.
The deployment check uses a separate one-shot `POST /chats` request.
The demo samples 100% of requests and redacts URL query strings.
