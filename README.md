# Easybook

Try asking “What units do you have?”
The Svelte UI streams replies over a WebSocket to one BookingAgent per
chat. The first message creates a guest ID in local storage. Use the chat
menu to reopen conversations or **New chat** to start another as the same guest.
Refresh reopens the most recently created chat.

## Demo bookings

Ask “Which units fit three guests next weekend?” and confirm the stay in chat.
Open **Host review** in a second tab and approve or decline the request.
Try closing the guest tab first. Reopen the chat to see the result, or ask
“What did I book?” in another chat.

The host view simulates both roles using the same guest cookie. Anyone can
create and review their own demo bookings. There is no authenticated host,
payment or cancellation. **Reset** forgets the guest and chats in this
browser. It leaves server transcripts and bookings intact.

### Follow a booking

The agent's `requestBooking` tool and `POST /bookings` call the same service.
One SQLite row and one Workflow instance share an ID. The calendar owns
inventory and the workflow coordinates the steps in [BookingWorkflow](src/booking-workflow.ts).

1. **Requested** — The service records the stay and starts the workflow.
2. **Hold unit** — The shared calendar checks capacity and overlapping dates.
   A free unit becomes `pending` for five minutes. A conflict ends as
   `unavailable`. Dates use UTC and checkout day is free for another arrival.
3. **Await host decision** — The workflow waits for a `host-decision` event.
   The calendar records the first timely decision before the Worker sends
   the event. If delivery fails, the workflow can still read it at timeout.
4. **Resolve booking** — Approval confirms the booking. Decline and expiry
   release the unit. An unanswered hold stops blocking inventory at its
   deadline even if the workflow wakes late.
5. **Notify guest** — For chat bookings, queue a continuation in the originating
   Think session. The model must call `listBookings` first, then write the update.
   The booking ID deduplicates the operation on workflow retries. This runs
   even if the guest has disconnected and uses additional model calls.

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

## Try the workflow without AI

Use `EASYBOOK_OFFLINE=1 pnpm dev` to run the booking API locally without
Cloudflare credentials. AI chat requires the normal dev command.
Set the base URL to the one printed by Vite. This example uses Node 24 and
curl and creates a real reservation in the local calendar.

```sh
base=http://localhost:5173
guest=$(node -p 'crypto.randomUUID()')
cookie="easybook_guest=$guest"
key=$(node -p 'crypto.randomUUID()')
body='{"unitId":"studio","checkIn":"2030-06-12","checkOut":"2030-06-15","guests":2}'

# Repeat with the same key and body to retrieve the same booking.
result=$(curl -fsS -b "$cookie" -H "Idempotency-Key: $key" --json "$body" "$base/bookings")
echo "$result"
id=$(node -p 'JSON.parse(process.argv[1]).id' "$result")

# Wait until the hold shows up in the host queue.
curl -fsS -b "$cookie" "$base/host/bookings?status=pending"

# Choose approve or decline, or skip this call and wait five minutes.
curl -fsS -b "$cookie" --json '{"decision":"approve"}' "$base/host/bookings/$id/decision"

# Resolution is asynchronous. Repeat to see the final status.
curl -fsS -b "$cookie" "$base/bookings/$id"
```

Use fresh dates or a different unit for another run. For an automated check
run `node scripts/test-bookings.mjs http://localhost:5173`. Add `--expiry`
to test the full five-minute timeout and late decision rejection.
Leave the local dev server running through the wait. During testing, restarting
Vite interrupted local Workflow timers. The API still reported expiry and
released inventory at the deadline, but the final database update and chat
notification depend on the workflow waking up.

## Deployment

[Try the live demo](https://easybook.vincent-v-kruger.workers.dev/).
Anyone with the URL can consume the account’s AI Gateway credits once this version is deployed.

GitHub Actions checks types and builds pull requests and pushes to `main`.
To enable deployment, set the repository secret `CLOUDFLARE_API_TOKEN`
and then the variable `CLOUDFLARE_ACCOUNT_ID`. Runs on `main` will deploy
the build and check that the live demo answers a prompt.

## Observability

In the `pnpm dev` terminal, follow one `operationId` from `chat.message`
through `tool.call` and `tool.result` to `chat.reply`. Each tool call and
its result share a `toolCallId`. The agent logs the completed reply once
after streaming. Local logs include message text and tool inputs and outputs,
so use demo data. Production builds omit those payloads from these events.

Open the `easybook` Worker in Cloudflare and select **Observability**.
Look for WebSocket connections to `/chats/<id>` in logs.
History loads via `GET /chats/<id>/messages`. Both requests carry the guest ID
in the `easybook_guest` cookie shared with the booking endpoints.
Search logs for `bookingId`. In the Cloudflare dashboard, open **Workflows**
and select **easybook-booking**. Open the instance with that ID to inspect
the hold, event wait, resolution and optional chat notification.
The deployment check uses a separate one-shot `POST /chats` request.
The demo samples 100% of requests and redacts URL query strings.

## Telegram demo

Use a dedicated bot from [BotFather](https://t.me/BotFather) (`/newbot`).
Anyone who can message it can consume AI credits and reserve demo inventory.

1. Deploy the Worker with the Telegram changes. In Cloudflare, open **Workers
   & Pages → easybook → Settings → Variables and Secrets**. Add a **Secret**
   named `TELEGRAM_BOT_TOKEN` containing the BotFather token and deploy it.
2. Put the same token in the ignored local file `.dev.vars` as
   `TELEGRAM_BOT_TOKEN=your-token`. Keep it out of chat and Git.
3. Run `node --env-file=.dev.vars scripts/telegram.mjs` to probe the Easybook
   endpoint and register the [Telegram webhook](https://core.telegram.org/bots/api#setwebhook).
   Repeat after rotating the token. The script targets the live demo account.
4. Open the printed bot link and send `/start`. Ask for a stay, then confirm
   in text. Use **Approve** or **Decline** in the same private chat to play
   the demo host. Wait five minutes without deciding to test expiry.

Send `/new` to clear the bot’s conversation context in your private chat.
Existing bookings, pending review buttons and messages visible in Telegram stay intact.

Each Telegram chat has its own guest and BookingAgent history. The shared
calendar and Workflow handle holds and send the final status directly to
Telegram. Browser Host review only sees the browser guest. Groups, bots and
non-text messages are ignored. Run `node --test scripts/telegram.test.mjs`
for offline checks with mocked Telegram and Cloudflare services.

**Tracing and Telegram credentials** — The demo keeps tracing enabled.
Telegram includes the bot token in outbound URL paths, so traces may contain
the token even with query string redaction enabled. Restrict trace access
and redact URLs before sharing screenshots or exports.
