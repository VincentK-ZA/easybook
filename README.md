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

## Email demo

Cloudflare offers [workers.dev email](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#receive-email-on-workersdev)
(beta). After deploying, open the easybook Worker in the Cloudflare
dashboard and enable its workers.dev email address. The demo address is
`easybook@vincent-v-kruger.workers.dev`. No custom domain or MX changes
are needed. Incoming messages can consume AI credits.

The pinned cf 1.4.0 types only accept a boolean for `workersDev`. Recheck
the dashboard after each deploy because deployment can reset the address
until the CLI supports `workersDev: { url: true, email: true }`.

1. Email “Which units fit three guests next weekend?” in the plain-text body.
   Include a text part, keep the email under 512 KB and the request under
   8,000 characters. The agent ignores attachments and the subject as input.
2. Reply above quoted text from the same address, keeping the Easybook
   subject tag. Explicitly confirm a stay to request a hold.
3. Open `/host` and paste the private code from the reply footer within
   five minutes. Anyone with this code can review and decide that thread’s
   requests. Keep the thread private. Clear the field to return to browser bookings.
4. Reply “What’s my booking status?” to check the decision. The Worker uses
   [message.reply](https://developers.cloudflare.com/changelog/post/2025-03-12-reply-limits/)
   once per inbound email. Workflow completion does not send unsolicited mail.

Each thread gets its own BookingAgent session and guest identity, separate
from browser chats. All channels share inventory and the booking workflow.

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

Open the `easybook` Worker in Cloudflare and select **Observability**.
Look for WebSocket connections to `/chats/<id>` in logs and traces.
History loads via `GET /chats/<id>/messages`. Both requests carry the guest ID
in the `easybook_guest` cookie shared with the booking endpoints.
Search logs for `bookingId`. In the Cloudflare dashboard, open **Workflows**
and select **easybook-booking**. Open the instance with that ID to inspect
the hold, event wait, resolution and optional chat notification.
The deployment check uses a separate one-shot `POST /chats` request.
The demo samples 100% of requests and redacts URL query strings.
