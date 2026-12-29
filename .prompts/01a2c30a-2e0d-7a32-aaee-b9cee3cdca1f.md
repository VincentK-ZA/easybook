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

*4 tool calls*
