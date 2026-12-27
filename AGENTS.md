# EasyBook

Build a conversational booking assistant for a Cloudflare job application.
Keep the browser demo accessible to reviewers without a guest account.

## Development

- Use strict TypeScript, pnpm and the installed `cf` CLI with
  `cloudflare.config.ts`. Consult the Cloudflare and cf-cli skills first.
  Add relevant Cloudflare marketplace skills as needed.
- Follow [README.md](README.md) for local setup. Keep it focused on the
  current demo and human onboarding. Record design decisions and plans here.
- Run relevant checks before committing. Use `pnpm test` for offline tests,
  `pnpm typecheck` for types and `pnpm build` for the Worker and static assets.

## Architecture and direction

Browser chat now uses a D1 guest directory, one SQLite-backed Agent per
chat and the D1 demo provider. Each Conversation installs Cloudflare ThinkHarness
to persist the transcript and run server-side tools. Agent state keeps the
owner, prior offers and reviewed stays separate from the current turn.
Llama can call multiple tools and writes guest-facing replies.
The system prompt directs it to obtain explicit natural-language confirmation
before booking an earlier quote or cancelling a previously retrieved stay.
The Reserve Workflow waits for group approval and rechecks inventory atomically.
Guests can ask about bookings in their own words. Email and reminders remain planned.

### Target architecture

```mermaid
flowchart TD
    Browser["Browser chat"] <--> Chat["Chat adapter"]
    Email["Email"] <--> Mail["Email adapter"]
    subgraph Worker["Stateless Worker"]
        Chat <--> Router["Conversation router"]
        Mail <--> Router
    end
    Router <-->|Check ownership and list chats| Directory[("D1 · Guests and conversations")]
    Router <-->|Route by business and chat ID| Agent["One Agent per conversation"]
    Agent <--> AI["Workers AI · Llama"]
    Agent <-->|Quote, look up or cancel| Provider["Booking provider"]
    Agent <-->|Submit booking and receive result| Workflow["Cloudflare Workflows"]
    Manager["Demo back office"] -->|Approve groups of 6 or more| Workflow
    Workflow -->|Book or verify stay before reminder| Provider
    Provider <--> Records[("D1 · Units and reservations")]
```

- Serve the UI with Workers Static Assets. Keep the browser (`fetch`) and
  Cloudflare Email Service (`email`) adapters and shared TypeScript router
  stateless in one Worker. Adapters normalize messages and deliver replies
  through the originating channel. Keep channel logic out of the agent.
- Index guests and conversations in D1 so the router can list chats without
  loading agents. Scope all data to the business. Check ownership before
  routing messages or loading history.
- Use one Cloudflare Agents SDK Durable Object per conversation. Persist
  messages, preferences, dates, party size, quotes and booking references.
  Track conversation progress separately from reservation status.
- Expose availability, pricing, creation, retrieval and cancellation through
  one TypeScript provider interface. Start with a simulated D1 property.
  Store unit capacity and nightly rates, including a unit for at least six.
  Use the property's currency in minor units.

## Guest identity and chat lifecycle

- Render a fresh tab locally. On first send, issue a guest UUID, a session
  credential and a separate chat UUID. Store the credential and active chat
  in `sessionStorage`. Derive the guest from the session on the server.
- On refresh, restore the list and selected history. Acquire an exclusive
  Web Lock per session first. If another tab holds it, discard the copied
  session locally and start fresh.
- **New chat** keeps the guest and list. Create the chat on first send.
  **Reset guest** clears this tab's session, list and chat. Preserve bookings.
- Keep email guests separate. Match by business and sender, then by thread
  within that guest. Verify the sender independently of the From address
  before disclosing or changing reservations.

## Reservation lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending_approval : Guest accepts quote for 6 or more
    [*] --> processing : Guest accepts quote for 1 to 5
    pending_approval --> processing : Manager approves exact quote
    processing --> superseded : Price changes or unit unavailable
    processing --> confirmed : Provider rechecks terms and secures unit
    confirmed --> cancelled : Guest confirms and provider cancels
```

A revised offer starts a new attempt after guest acceptance. Retrying the
same offer keeps the original reservation ID.

1. Verify access by business and guest across chats. Keep the originating
   conversation ID fixed. The guest, conversation and unit must belong to
   the same business.
2. Require explicit quote acceptance. Create one provider record for one
   unit with dates, party size and agreed total. Reuse its ID for retries
   of that offer. Use Cloudflare Workflows for approval and safe retries.
3. Parties of six or more start in `pending_approval` without holding stock.
   Show **Awaiting approval** and a scoped demo back-office link to review
   dates, party size and price. Approval covers only that exact quote.
   Move to `processing` on approval. Smaller parties start there.
4. Recheck price and availability before booking. If terms change or the
   unit is unavailable, mark the attempt `superseded`, offer alternatives
   and repeat confirmation and any required approval.
5. Have the provider prevent overlapping stays and duplicate writes on
   retries or repeated clicks. Return the reference to the original chat
   only after the provider marks the reservation `confirmed`.
6. Require explicit guest confirmation to cancel. Report `cancelled` only
   after provider success. Scheduled Workflows must check current provider
   status before sending reminders.
