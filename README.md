# Easybook

An AI booking assistant for small accommodation providers. Guests can check
availability and request a stay through web chat or Telegram.

[Prompt history](PROMPTS.md)

## Try a booking

[Web chat demo](https://easybook.vincent-v-kruger.workers.dev/) · [Telegram bot](https://t.me/EasyBookCFBot)

1. Ask “What’s available for three guests next weekend?” and request a stay.
2. Open **Host review** in the same browser and approve the request within five minutes.
3. Start a **New chat** and ask “What did I book?”

You play both roles. Use demo data. **Reset** clears your browser’s guest
identity but leaves bookings and chat history on the server.

## How it works

```mermaid
flowchart LR
    A[Web / Telegram] --> B[BookingAgent]
    B <--> C[Workers AI]
    B --> D[BookingWorkflow]
    B --> E[BookingCalendar]
    D --> E
```

- **[BookingAgent](src/booking-agent.ts)** keeps each conversation in a Durable Object and uses GPT-6 Luna through Workers AI to handle messages and call booking tools.
- **[BookingCalendar](src/booking-calendar.ts)** uses a shared SQLite-backed Durable Object to prevent double bookings across both channels.
- **[BookingWorkflow](src/booking-workflow.ts)** waits for approval, decline or expiry and notifies the guest even if they close the chat.

## Run locally

Requires Node.js 24, pnpm, Workers AI access and AI Gateway credits.

```sh
pnpm install
pnpm exec cf auth login
pnpm dev
```

## Tests

After `pnpm install`, both suites run without Cloudflare credentials.

- `pnpm test` runs unit tests alongside the source in `src/`.
- `pnpm test:integration` starts an isolated offline Worker, runs the booking tests in `tests/integration/`, then stops the Worker.

CI runs both commands. To also check the five-minute hold timeout and late decisions locally, run `pnpm test:integration --expiry`.
