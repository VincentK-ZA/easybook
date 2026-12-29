---
title: "Check AI app requirements"
---

# EasyBook conversation

## User · 2026-12-29T18:22:47.050Z

    > We plan to fast track candidates who complete an assignment to build a type of AI-powered application on Cloudflare. An AI-powered application should include the following components:
    > LLM (recommend using Llama 3.3 on Workers AI), or an external LLM of your choice
    > Workflow / coordination (recommend using Workflows, Workers or Durable Objects)
    > User input via chat or voice (recommend using Pages or Realtime)
    > Memory or state

    do you think we check all these boxes at the moment?

## Assistant · 2026-12-29T18:22:50.116Z

    I’ll check the chat, Worker, and BookingAgent against the four requirements and flag anything that still needs a live test.

*2 tool calls*

## Assistant · 2026-12-29T18:23:03.837Z

    **Yes, we check all four boxes.** I think Easybook is already a strong fit for this assignment.

    | Requirement | Easybook implementation | Status |
    |---|---|---|
    | LLM | `openai/gpt-6-luna` through Cloudflare's AI binding, with tool calling | ✅ |
    | Workflow / coordination | Cloudflare Workflows, Workers, Durable Objects and Agents SDK | ✅ |
    | User input | Svelte chat with real-time WebSocket communication | ✅ |
    | Memory or state | Persistent conversation history and SQLite-backed booking state in Durable Objects | ✅ |

    ### Where we go beyond the requirements

    - **Agentic behaviour** — The LLM can use tools to interact with the booking system.
    - **Human-in-the-loop** — A host can approve or decline booking requests.
    - **Durable execution** — A Workflow holds a unit, waits for a decision, handles timeouts and resolves the booking.
    - **Proactive communication** — The Workflow can wake the agent to notify the guest when a booking is resolved.
    - **Conversation continuity** — Guests can return to previous conversations.

    ### What I'd prioritise before submitting

    1. A polished README with an architecture diagram explaining the Cloudflare services.
    2. A publicly accessible deployment.
    3. A short demo showing the complete guest-to-host booking lifecycle.
    4. An end-to-end test of the deployed application.

    I wouldn't switch to Llama 3.3 purely for the assignment. Their wording explicitly allows other LLMs.

    **My assessment is that the architecture already exceeds the brief.** I'd focus on reliability, presentation and making the Cloudflare integration obvious to whoever reviews it.

    I've verified this against the current source code and configuration, although I haven't tested the live deployment in this review.

## User · 2026-12-29T18:26:29.168Z

    I'd like to add one more thing, as learning for me, is another communication channel, email (if that's easiest?)

    So same agent, same booking system, but you can email some address, and get email responses from the agent back

## Assistant · 2026-12-29T18:26:32.940Z

    I’ll use the Cloudflare, cf-cli, Agents SDK, and email service skills to check how incoming mail and replies can fit the existing booking flow.

*7 tool calls*

## Assistant · 2026-12-29T18:27:11.443Z

    The host page only shows bookings tied to the browser’s guest cookie. I’ll give email guests a private code they can use in Host review, so they can try the full demo without exposing anyone else’s bookings. Cloudflare’s reply API supports one reply per incoming message, so guests can email again for a status update.

*4 tool calls*

## Assistant · 2026-12-29T18:27:54.959Z

    The email handler now calls the existing BookingAgent and uses the shared calendar. I’ll test the reply format, thread continuity, and automatic-reply filtering locally with a simulated inbox.

*3 tool calls*

## Assistant · 2026-12-29T18:28:27.253Z

    Implemented email as a second communication channel using **Cloudflare Email Routing**.

    Both channels use the same booking system.

    ```text
    Svelte Chat ──┐
                  ├── BookingAgent ── BookingCalendar
    Email ────────┘         │
                      BookingWorkflow
    ```

    ### How it works

    - Email an address such as `book@yourdomain.com`.
    - The AI responds directly by email.
    - Reply to continue the conversation with persistent memory.
    - Request a booking using the existing tools and workflow.
    - Use the private code in the email footer to approve or decline it through Host review.

    Email conversations have their own guest identity and share inventory with web guests.

    ### What's left

    We need to deploy the updated Worker and configure an email address in Cloudflare Email Routing.

    For now, guests can reply to check booking status. Proactive email notifications would require outbound email sending configuration.

    **Verification:** Typecheck, build and simulated email reply tests passed. Live email delivery remains untested.

    I've also documented the setup in `README.md`.

    Which domain would you like to use for the email address?

## User · 2026-12-29T18:35:29.406Z

    okay lets commit this, but keep iterating. do I need a custom domain for this email demo? or is there one from cloudflare we can use?

## Assistant · 2026-12-29T18:35:32.859Z

    I’ll commit the email changes and check Cloudflare’s current options for a demo inbox and local testing.

*5 tool calls*

## Assistant · 2026-12-29T18:36:06.894Z

    Cloudflare now offers a `workers.dev` email address in beta. I’ll update the config and README in a separate commit, then check that the project’s pinned CLI accepts the setting.

*5 tool calls*

## Assistant · 2026-12-29T18:36:46.999Z

    **Good news! We don't need a custom domain.**

    Cloudflare now supports receiving emails directly on `workers.dev` in beta.

    Our email address would be **`easybook@vincent-v-kruger.workers.dev`**

    [Cloudflare documentation](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#receive-email-on-workersdev)

    There's one catch. Our current Cloudflare CLI version doesn't support configuring this feature yet, so we'll need to enable it in the dashboard after deployment.

    ### Committed

    - `7997a62` — Email integration and host review
    - `c6a10f9` — Cloudflare-provided email setup documentation

    Typecheck and build pass. Working tree is clean. Nothing has been pushed or deployed yet.

    I'd definitely use the Cloudflare-provided address for this assignment.

## User · 2026-12-29T18:42:09.876Z

    give me a link or instructions on where to configure the email

## Assistant · 2026-12-29T18:42:12.773Z

    I’ll check Cloudflare’s dashboard instructions and look for a direct link to Easybook’s settings.

*5 tool calls*

## Assistant · 2026-12-29T18:42:47.677Z

    👉 [Open Cloudflare Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages)

    1. Select **easybook**.
    2. Open **Settings**.
    3. Scroll down to **Trigger Events**.
    4. Find **Email triggers**.
    5. Enable the **workers.dev email address**.

    Your address should then be `easybook@vincent-v-kruger.workers.dev`.

    **Note:** We'll need to deploy our latest changes first so Cloudflare recognises the `email()` handler.

    [Official instructions with screenshots](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#receive-email-on-workersdev)

## User · 2026-12-29T18:52:42.877Z

    <image name=[Image #1] path="/tmp/codex-clipboard-TYFAoH.png">
    </image>
    <image name=[Image #2] path="/tmp/codex-clipboard-3s519j.png">
    </image>
    <image name=[Image #3] path="/tmp/codex-clipboard-mlPnwS.png">
    </image>
    [Image #1][Image #2][Image #3]

## Assistant · 2026-12-29T18:52:48.110Z

    I’ll check whether the email changes have reached the deployed Worker and what Cloudflare says about the missing toggle. Leave `zielo.app` unchanged for now.

*4 tool calls*

## Assistant · 2026-12-29T18:53:20.870Z

    You're in the right place in screenshot 1, but **the `workers.dev` email toggle is missing**.

    I verified that our [latest deployment succeeded](https://github.com/VincentK-ZA/easybook/actions/runs/52588974271), including the email handler.

    Cloudflare [documents this feature as beta](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/#receive-email-on-workersdev). It may not be available on your account yet.

    **Don't onboard `zielo.app` just yet.** That could affect its existing email delivery.

    I'd suggest we investigate enabling the `workers.dev` address through Cloudflare's API directly. My local Cloudflare authentication has expired, so we'll need to reauthenticate first.

## User · 2026-12-29T19:05:29.129Z

    you have access again

## Assistant · 2026-12-29T19:05:32.332Z

    I’ll check the live Worker’s email handler and see whether Cloudflare exposes the `workers.dev` email setting through the API. I’ll leave `zielo.app` untouched.

*6 tool calls*

## Assistant · 2026-12-29T19:06:26.923Z

    Cloudflare confirms that Easybook version 5 is live and its `workers.dev` URL is enabled. The Worker details don’t show an email setting, so I’ll check Cloudflare’s published API schema before trying any changes.

*8 tool calls*

## Assistant · 2026-12-29T19:07:39.907Z

    Access is working again. I've checked the live Cloudflare account.

    - ✅ Easybook version 5 is deployed.
    - ✅ The `workers.dev` endpoint is enabled.
    - ❌ The public API currently exposes no email toggle.
    - ❌ The dashboard toggle is missing from your screenshots.

    Cloudflare documents the feature as beta, but I couldn't enable it for your account.

    **My recommendation:** use `book@easybook.zielo.app` as a dedicated email subdomain, keeping your existing root-domain email separate.

    I haven't changed any DNS records or Cloudflare settings.

## User · 2026-12-29T19:26:00.951Z

    okay, then let's revert the email commits

    any other coms channel we could look at adding?

## Assistant · 2026-12-29T19:26:04.681Z

    I’ll check the branch, revert just the two email commits, then run typecheck and build. I’ll also look at which other channels would fit the existing agent.

*5 tool calls*

## Assistant · 2026-12-29T19:26:44.658Z

    Reverted both email commits in `a8926e0`. Typecheck and build pass. The revert hasn't been pushed yet.

    ### Alternative communication channels

    | Channel | Difficulty | Learning value |
    |---|---|---|
    | **Telegram** | Easy | Webhooks, bot integration, proactive notifications |
    | **Browser voice** | Medium | Speech-to-text, text-to-speech, realtime AI |
    | **Discord** | Easy–Medium | Bot interactions, event-driven architecture |
    | **WhatsApp** | Medium | Business messaging APIs and webhooks |
    | **SMS via Twilio** | Medium | Telephony integration |

    ### My recommendation — Telegram

    [Telegram's Bot API](https://core.telegram.org/bots/api) fits our existing architecture particularly well.

    - No custom domain required.
    - Uses our existing Worker endpoint.
    - Persistent conversation memory per Telegram user.
    - Same BookingAgent, tools and booking workflow.
    - Proactive notifications when the host approves or declines.
    - Native interactive buttons for booking confirmation.

    ### Alternatively — Voice

    If we're optimising specifically for the Cloudflare assignment, I'd seriously consider **voice using Workers AI and Cloudflare Realtime**.

    It would demonstrate another set of Cloudflare capabilities and explicitly matches the assignment's suggested technologies.

    **Telegram for learning multi-channel architecture. Voice for showcasing Cloudflare.**

## User · 2026-12-29T19:27:42.716Z

    yeah let's do telegram

## Assistant · 2026-12-29T19:27:46.737Z

    I’ll use the Cloudflare, cf-cli, and Agents SDK skills to wire Telegram into BookingAgent, including host review and booking updates. I’ll check what we can test before connecting a real bot.

*6 tool calls*

## Assistant · 2026-12-29T19:28:26.126Z

    I’ll keep Telegram bookings in private chats. Once a hold starts, the bot will show Approve and Decline buttons for the demo host role. The workflow will send the final status directly to that chat, including when a hold expires.

*3 tool calls*

## Assistant · 2026-12-29T19:29:15.004Z

    The webhook and booking buttons pass typecheck. I’ll test that invalid requests and group messages can’t reach the agent, and that a guest can only act on their own holds. Telegram puts the bot token in outgoing API URLs, so I’ll also disable request tracing to keep it out of traces.

*2 tool calls*

## Assistant · 2026-12-29T19:30:01.881Z

    Telegram is implemented locally. 🤖

    - Private conversations with the existing BookingAgent.
    - Persistent memory per Telegram user.
    - Shared booking calendar and workflow.
    - Interactive **Approve** and **Decline** buttons.
    - Automatic booking confirmation, decline and expiry notifications.

    Typecheck, build and both offline Telegram tests pass. I've also disabled Worker tracing to protect the bot token.

    ### Let's connect the bot

    1. Open [@BotFather](https://t.me/BotFather) in Telegram.
    2. Send `/newbot`.
    3. Choose a name and username.
    4. Save the resulting token in `.dev.vars` in the project root:

    ```env
    TELEGRAM_BOT_TOKEN=your-token-here
    ```

    That file is already ignored by Git. Don't paste the token into this chat.

    Let me know when that's done and we can connect the webhook, deploy and test it together.

    The changes are currently uncommitted, and no live Telegram connection has been made.

## User · 2026-12-29T19:32:35.053Z

    the token is added

## Assistant · 2026-12-29T19:32:37.962Z

    I’ll validate the token with Telegram, check the deployment target, and connect the webhook once the Worker is ready. I’ll keep the token out of logs and Git.

*6 tool calls*

## Assistant · 2026-12-29T19:33:47.736Z

    Telegram confirmed the token belongs to @EasyBookCFBot, and the Worker is deployed with the token stored as a Cloudflare secret. I’ll register the webhook and check that the live endpoint rejects unauthenticated requests.

*6 tool calls*

## Assistant · 2026-12-29T19:34:48.552Z

    🟢 **EasyBook is live on Telegram!**

    [Open @EasyBookCFBot](https://t.me/EasyBookCFBot)

    Send `/start`, then try:

    > I'd like to book accommodation for three people next weekend.

    - ✅ Worker deployed
    - ✅ Bot token securely stored in Cloudflare
    - ✅ Webhook registered and verified
    - ✅ No Telegram delivery errors
    - ✅ Live booking agent responding

    The remaining test is an actual Telegram conversation, including the approval buttons.

    The Telegram changes are deployed but still uncommitted locally.

## User · 2026-12-29T19:39:47.739Z

    okay, did a quick test and it works

    buildSystemPrompt is already a function, that function should handle the telegram adjustments. while we are there, the agent is too defensive in terms of confirming a confirmation.
    it said both units are available, which would I like, and that it'll place a five minute hold for host review. I then replied with family cottage please. Then it said Please confirm: request the family cottage for ...

## Assistant · 2026-12-29T19:39:51.047Z

    I’ll move the Telegram guidance into `buildSystemPrompt` and update the booking rule so “Family Cottage please” counts as confirmation when the stay and hold are already clear.

*2 tool calls*

## Assistant · 2026-12-29T19:40:15.067Z

    Updated both the system prompt and the `requestBooking` tool description.

    The expected conversation is now:

    **Agent:** Both units are available for those dates. Which would you like me to hold for five minutes while the host reviews your request?

    **Guest:** Family Cottage please.

    **Agent:** I've requested the Family Cottage. It's awaiting host approval.

    A clear selection counts as confirmation. The agent should only seek clarification when the choice is ambiguous or the booking details change.

    I've also moved all Telegram-specific prompt instructions into `buildSystemPrompt()`.

    Typecheck, build and Telegram tests pass. Changes are local and haven't been deployed yet.

## User · 2026-12-29T19:44:15.793Z

    lets strip the instructions around tools etc from the system prompt, and see how it performs with just the tool descriptions.

    also, on the tools, I want to allow check availability without the number of guests being known

## Assistant · 2026-12-29T19:44:18.833Z

    I’ll move the booking guidance into the tool descriptions, make guest count optional for availability searches, and test how the agent handles a dates-only request.

*5 tool calls*

## Assistant · 2026-12-29T19:44:59.042Z

    With dates alone, the agent returned both units and their capacities without asking for a headcount. I’ll check that it filters for three guests and that the booking API still rejects a hold without a guest count.

*2 tool calls*

## Assistant · 2026-12-29T19:45:13.479Z

    Done. The system prompt now contains only the assistant's identity, current date, brevity and Telegram-specific presentation guidance. Tool behaviour is defined in the tool descriptions.

    Guest count is now optional for availability checks and remains mandatory for booking requests.

    **Tested against the actual LLM locally:**

    | Request | Result |
    |---|---|
    | Availability with dates only | Both units and their capacities |
    | Availability for three guests | Family Cottage only |
    | Booking without guest count | Rejected |

    Typecheck, build and Telegram tests pass.

    Changes are local, awaiting deployment.

## User · 2026-12-29T19:46:18.265Z

    let's commit the main telegram logic in a separate clean commit, except cloudflare config for now (still want to get to that)

## Assistant · 2026-12-29T19:46:21.614Z

    I’ll stage the Telegram integration separately, keep the prompt and availability changes out of it, and leave `cloudflare.config.ts` untouched. I’ll test the staged version before committing.

*2 tool calls*

## User · 2026-12-29T19:46:34.523Z

    no need to test

*2 tool calls*

## Assistant · 2026-12-29T19:47:00.666Z

    Committed `c1b0092` — Add Telegram chat, inline host review and booking notifications.

    Left uncommitted:
    - Cloudflare configuration and tracing changes
    - System prompt simplification
    - Tool description updates
    - Optional guest count for availability

    Skipped tests and prompt export for this clean commit. Nothing pushed.

## User · 2026-12-29T19:48:46.254Z

    okay lets commit this tool and system prompt changes, so everything except cloudflare config ts

## Assistant · 2026-12-29T19:48:49.149Z

    I’ll check the remaining diff and commit everything except `cloudflare.config.ts`, keeping the prompt export out as before.

*2 tool calls*

## Assistant · 2026-12-29T19:49:01.052Z

    Committed `510f4cb` — Move booking guidance into tool descriptions and allow dates-only availability searches.

    Only `cloudflare.config.ts` remains uncommitted. Nothing pushed.

## User · 2026-12-29T19:50:02.229Z

    lets do some logging and other observability improvements.

    firstly, I dont see any log messages in dev when I send a browser chat message, nor when the model does tool calls or replies

## Assistant · 2026-12-29T19:50:05.676Z

    I’ll trace the browser chat through the Agents SDK and add logs for incoming messages, tool calls, and replies. I’ll use the Cloudflare, cf-cli, and Agents SDK skills and verify the output in `pnpm dev`.

*7 tool calls*

## Assistant · 2026-12-29T19:50:35.771Z

    Browser messages go through `ThinkChat` over WebSockets, so logging inside `BookingAgent.reply()` would miss them. I’ll use the shared harness hooks and keep message text and tool payloads local to development. Production logs will include event names, IDs, and outcomes.

*5 tool calls*

## Assistant · 2026-12-29T19:51:28.321Z

    Added structured logging to the shared `ThinkHarness` hooks.

    You'll now see these events in your `pnpm dev` terminal:

    | Event | Details |
    |---|---|
    | `chat.message` | Incoming user message |
    | `tool.call` | Tool name and arguments |
    | `tool.result` | Tool output and success status |
    | `chat.reply` | Completed assistant response |
    | `chat.continue` | Background continuation |
    | `chat.error` | Execution error |
    | `chat.unanswered` | Incomplete response |

    Every event includes a channel (`web`, `telegram`, or `api`) and an `operationId` for correlation.

    **Development** includes message content and tool payloads. **Production** omits those payloads for privacy.

    Verified using a real WebSocket conversation against the development server. All four expected conversation events appeared. Typecheck and build pass.

    Changes remain uncommitted.

## User · 2026-12-29T19:54:13.599Z

    okay, can commit that, and then lets chat about the cloudflare config. why tracing was disabled, can we not just exclude telegram's bot token?

## Assistant · 2026-12-29T19:54:16.553Z

    I’ll commit the logging changes separately, then check whether Cloudflare can redact the Telegram token from outbound traces while keeping the rest of tracing enabled.

*8 tool calls*

## Assistant · 2026-12-29T19:55:23.388Z

    Committed `dbf9ba2` — Log chat turns and tool calls with development-only payloads.

    ### Why I disabled tracing

    Telegram requires its bot token in the URL path for every API request.

    ```text
    https://api.telegram.org/bot<TOKEN>/sendMessage
    ```

    Cloudflare automatically captures these attributes for outbound `fetch()` calls:

    - `url.full`
    - `url.path`
    - `url.query`

    Our existing `redactQueryString: true` only protects query parameters. The Telegram token is in the path.

    [Cloudflare trace attributes](https://developers.cloudflare.com/workers/observability/traces/spans-and-attributes/) · [Redaction configuration](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

    Unfortunately, I couldn't find a supported configuration option to selectively redact URL paths or exclude individual fetch calls from automatic tracing.

    ### What are our options?

    | Approach | Tracing | Complexity |
    |---|---|---|
    | Keep tracing disabled, use structured logs | Disabled | Low |
    | Separate Telegram sender Worker with tracing disabled | Enabled for Easybook | Medium |
    | Custom OpenTelemetry instrumentation with redaction | Customisable | High |

    **I'd favour the separate Worker approach** if we want to retain native Cloudflare tracing.

    ```text
    Easybook Worker (tracing ON)
        ├── BookingAgent
        ├── BookingCalendar
        ├── BookingWorkflow
        └── Service Binding
               └── Telegram Worker (tracing OFF)
                      └── Telegram API
    ```

    It would also give us an opportunity to learn about Cloudflare Service Bindings and isolate the bot credential. We'd need to verify trace propagation across that boundary before relying on it.

    That said, it adds infrastructure to an intentionally small example.

    I've left `cloudflare.config.ts` uncommitted. **The committed configuration still enables tracing**, so we should resolve this before pushing.

## User · 2026-12-29T19:57:52.878Z

    it's a demo, and it's something to raise and discuss should I get an interview opportunity.
    I'd say we just keep tracing on.

## Assistant · 2026-12-29T19:57:56.745Z

    I’ll restore the committed tracing settings locally and leave the live Worker unchanged. I’ll also check the README for any conflicting setup instructions.

*4 tool calls*

## Assistant · 2026-12-29T19:58:21.394Z

    Restored tracing at 100% sampling and documented the Telegram token exposure risk in the README.

    It's a useful interview discussion point around observability, credential isolation and production hardening.

    Only the README remains uncommitted. Tracing will be active on the next deployment.

## User · 2026-12-29T19:58:38.906Z

    commit and push it all

## Assistant · 2026-12-29T19:58:42.072Z

    I’ll run the required checks, commit the README, push all five commits to `main`, and verify the deployment. Tracing will be enabled as requested.

*6 tool calls*

## Assistant · 2026-12-29T19:59:57.203Z

    All five commits pushed to `main`. Working tree is clean.

    - ✅ Typecheck and build passed
    - ✅ Telegram tests passed
    - ✅ Cloudflare deployment succeeded
    - ✅ Live chat smoke test passed
    - ✅ Tracing enabled

    [Deployment logs](https://github.com/VincentK-ZA/easybook/actions/runs/52601971268) · [Live demo](https://easybook.vincent-v-kruger.workers.dev/) · [Telegram bot](https://t.me/EasyBookCFBot)
