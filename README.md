# EasyBook

EasyBook is a conversational booking assistant for guesthouses, small hotels
and holiday rentals. Guests will be able to check availability, get a quote,
book a stay or manage a reservation by chat or email. The browser demo will
use a simulated property so anyone can try it without an account.

## Try the chat MVP

Use Node 24, pnpm and a Cloudflare account with Workers AI access.

```sh
pnpm install
pnpm exec cf auth login  # skip if already signed in
pnpm dev
```

Open the local URL printed by Vite and select “Help me request a late check-in”.
Guests need no login. Each POST to `/chat` sends one plain-text message to
Llama 3.3 through the remote Workers AI binding, which uses account quota even
in development. The transcript lives only on the page and clears on refresh.
There are no sessions, availability checks or reservation actions yet.

Run `pnpm test` for offline tests, `pnpm typecheck` for TypeScript and
`pnpm build` to bundle the Worker and static assets.

## Contributor setup

Run `git config --local core.hooksPath .githooks` once per clone to enable
the pre-commit hook. It runs `pnpm prompts` and stages the Markdown logs in
`.prompts/` with each commit. The logs include user and assistant messages
from local EasyBook Codex sessions. The hook stops the commit if export fails
or no messages are found.

## Proposed technology choices

Both channel adapters and the conversation router run as stateless code in
the same Cloudflare Worker. Each conversation has its own stateful agent.

| Scope | Technology | Responsibility |
| --- | --- | --- |
| Browser chat | Workers Static Assets | Serve the chat UI without starting an agent. |
| Chat adapter | Worker `fetch()` handler | Issue tab sessions and handle messages, conversation lists and history. |
| Email adapter | Worker `email()` handler and Cloudflare Email Service | Match the guest by sender address and the conversation by thread. |
| Guest and conversation directory | D1 | List conversations by business and guest without loading every agent. |
| Conversation router | Shared TypeScript module in the Worker | Check conversation ownership and route messages to the right agent. |
| Booking agent | Cloudflare Agents SDK on Durable Objects | Manage the conversation, persist history and call booking tools. |
| Language model | Workers AI with Llama 3.3 | Interpret guest requests and draft replies. |
| Booking interface | TypeScript interface | Define availability, pricing, booking, retrieval and cancellation operations. |
| Simulated property | TypeScript provider backed by D1 | Manage units, availability and reservations. |
| Booking workflow | Cloudflare Workflows | Wait for approval when required, recheck terms and retry safely. |
| Demo back office | Workers Static Assets and a Worker `fetch()` handler | Approve a single pending reservation through a scoped demo link. |
| Reminders | Cloudflare Workflows | Check reservation status before sending scheduled reminders. |

## Diagrams

### Proposed architecture

Each channel adapter converts incoming messages to a common format and sends
replies back through the same channel. The agent uses one booking interface
regardless of which provider manages the property.

```mermaid
flowchart TD
    Guest <--> Chat["Browser chat"]
    Guest <--> Email["Email"]
    Chat <--> WebAdapter["Chat adapter"]
    Email <--> MailAdapter["Email adapter"]
    WebAdapter <--> Router["Conversation router"]
    MailAdapter <--> Router
    Router <--> Directory[("Guests and conversations")]
    Router <--> Agent["Booking agent per conversation"]
    Agent <--> AI["Language model"]
    Agent -->|Check, quote, retrieve or cancel| Tools["Booking interface"]
    Agent -->|Guest confirms| Workflow["Booking workflow"]
    Reviewer["Property manager"] --> Office["Demo back office"]
    Office <-->|Review and approve groups of 6 or more| Workflow
    Workflow -->|Recheck and book| Tools
    Workflow -->|Report outcome| Agent
    Tools --> Provider["Simulated property provider"]
    Provider <--> DB[("Units and reservations")]
    Agent --> Jobs["Scheduled reminders"]
    Jobs -->|Check status before reminders| Tools
```

### Guest identity and conversation routing

A guest can have many conversations. Each conversation gets a separate
agent and history. To answer “What bookings do I have?”, any of those
agents can look up reservations by business and guest ID.

| Channel | Guest within a business | Conversation |
| --- | --- | --- |
| Browser | A guest UUID for this tab, with a server-issued session credential in `sessionStorage` | A separate UUID for each chat |
| Email | One guest per sender email address | One conversation per email thread for that guest |

The browser demo requires no email verification. Email and browser guests
stay separate. On email, verify the sender before disclosing or changing
bookings. A matching From address alone is insufficient.

### How browser chat finds its agent

A fresh tab renders an empty conversation list and chat from static assets.
The first message triggers the first backend request.

```mermaid
sequenceDiagram
    participant Tab as Browser tab
    participant Chat as Chat adapter
    participant Router as Conversation router
    participant A as Agent A
    participant B as Agent B

    Tab->>Chat: First message without a session or conversation
    Chat->>Router: Create guest G and route first message
    Router->>A: Create conversation A for G and deliver message
    A-->>Router: Reply
    Router-->>Chat: Conversation A and reply
    Chat-->>Tab: Save session for G and active chat A, display reply

    Tab->>Tab: New chat clears only the active conversation
    Tab->>Chat: First message with session for G, no conversation ID
    Chat->>Router: Route new chat for G
    Router->>B: Create conversation B for G and deliver message
    B-->>Router: Reply
    Router-->>Chat: Conversation B and reply
    Chat-->>Tab: Add B to the list and display reply

    Tab->>Chat: Refresh with session for G
    Chat->>Router: List conversations for G in this business
    Router-->>Chat: A and B
    Chat-->>Tab: Show list and restore active selection
    Tab->>Chat: Select A
    Chat->>Router: Request A for G
    Router->>A: Load history after ownership check
    A-->>Router: History
    Router-->>Chat: History
    Chat-->>Tab: Display A
```

- **Refresh** restores the list and loads the selected conversation through
  the same ownership check. The server derives the guest from the session.
- **New chat** keeps the guest and conversation list. The empty draft stays
  local until the guest sends a message.
- **Reset guest** clears this tab's session, list and chat. The next message
  creates a new guest. Previous bookings remain intact.
- **Duplicate tab** starts fresh too. Since a tab can inherit a copy of
  `sessionStorage`, use an exclusive Web Lock per session before restoring
  it. If another tab holds the lock, discard the copied session locally.

### Human approval for groups of six or more

To try both roles in the proposed demo, request a stay for six guests and
confirm the quote. The chat will show **Awaiting approval** and a link to
the mock back office. The link grants access only to that approval.
Open it in a second tab, review the dates, party size
and price, then click **Approve**. The result returns to the original chat.

```mermaid
flowchart TD
    Confirm["Guest confirms quote"] --> Size{"6 or more guests?"}
    Size -->|No| Check["Recheck availability and price"]
    Size -->|Yes| Pending["Awaiting human approval"]
    Pending -->|Manager approves this quote| Check
    Check -->|Terms changed or unavailable| Revise["Offer updated terms or alternatives"]
    Revise -->|Guest accepts a new quote| Confirm
    Check -->|Available at agreed price| Book["Submit booking to provider"]
    Book -->|Provider confirms| Done["Send booking reference to guest"]
```

Pending requests do not block units. Approval applies only to the exact
quote the guest confirmed. A revised quote goes through the same checks
again. Repeated clicks and workflow retries must produce at most one
reservation per request.

### Conversations and reservations

The agent keeps quotes in conversation history. When the guest explicitly
accepts a quote, the provider creates one reservation with the agreed terms.
That same record tracks approval and booking status.

```mermaid
erDiagram
    BUSINESS ||--o{ GUEST : identifies
    BUSINESS ||--o{ PROPERTY : manages
    PROPERTY ||--o{ UNIT : offers
    GUEST ||--o{ CONVERSATION : starts
    CONVERSATION ||--o{ MESSAGE : contains
    GUEST ||--o{ RESERVATION : holds
    CONVERSATION ||--o{ RESERVATION : originates
    UNIT ||--o{ RESERVATION : accommodates

    UNIT {
        string name
        int capacity
        int price_per_night
    }
    RESERVATION {
        uuid id
        uuid guest_id
        uuid conversation_id
        uuid unit_id
        date check_in
        date check_out
        int party_size
        int agreed_total
        string status
    }
```

- Each reservation covers one unit. The demo needs a unit with capacity
  for at least six guests. Prices use the property's currency in minor units.
- `conversation_id` records where the booking started. It stays fixed when
  the guest retrieves or cancels the booking in another chat. The guest,
  originating conversation and unit must belong to the same business.
- Groups of six or more start at `pending_approval`. Approval moves them to
  `processing`. Smaller groups start at `processing`. Only the provider
  can mark a reservation `confirmed` after rechecking terms and securing
  the unit against overlapping bookings.
- If terms change or the unit becomes unavailable, mark the attempt
  `superseded` and ask again. Use the same reservation ID on retries of
  the same accepted offer. Cancellation requires guest confirmation and
  provider success before the status becomes `cancelled`.
