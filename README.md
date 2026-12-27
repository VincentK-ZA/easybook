# EasyBook

EasyBook is a conversational booking assistant for guesthouses, small hotels
and holiday rentals. The goal is to let guests check availability, get a quote
and manage a stay by chat or email.

**Try the browser demo without a guest account.** Ask “What’s available for
two guests from 10 to 12 June next year?” Confirm your choice in your own
words, then ask about your bookings to see the result. To cancel, identify
the stay and confirm when asked.

For six to eight guests, open the demo back-office link and approve the
quote first. Anyone with that link can approve that one offer. All prices
are in ZAR and reservations are simulated. Dates use UTC.

Refresh restores your chats in this tab. **New chat** keeps your guest
identity. **Reset guest** or closing the tab loses access to previous
bookings without cancelling them.

## Start with your coding agent

Open this repository in your coding agent and paste this prompt.

> Read [AGENTS.md](AGENTS.md), check that Node 24 and pnpm are installed,
> then install dependencies, apply the local D1 migration below and run the offline tests. Help me sign in to
> Cloudflare if needed. Start the local demo and give me the URL.

Running the demo requires a Cloudflare account with Workers AI access.
Natural language requests use that account’s Workers AI quota, even locally.

## Start manually

With Node 24 and pnpm installed, run these commands from the repository root.

```sh
pnpm install
pnpm exec cf auth login  # skip if already signed in
pnpm exec cf d1 migrations apply 00000000-0000-4000-8000-000000000001 --local
pnpm dev
```

Open the local URL and try the example above. The placeholder D1 ID is
for local development. For a hosted demo, set `EASYBOOK_D1_ID` to the real
database ID when building and deploying, and apply the migrations to that
ID with `pnpm exec cf d1 migrations apply "$EASYBOOK_D1_ID"` before use.

## Test the agent

Run `pnpm test` for offline unit tests and `pnpm test:think` to build and run
the Worker in Miniflare. The integration test streams simulated model
responses through Cloudflare Think, queries an isolated D1 database and
checks the conversation after refresh. It uses no Workers AI quota.

## Debug a conversation

Run `pnpm dev` and watch the terminal while chatting. To keep a local copy,
run `pnpm dev 2>&1 | tee easybook.log`. Logs include chat text and booking
details, so keep them private.

Find the guest message in `turn.start` and search for its `turn` ID. Each
`model.result` shows how many calls the model requested. Compare
`tool.call` arguments with `tool.result` to see validation errors or provider
results. A reply with zero calls in every round never queried the provider.
Follow the reservation ID from `workflow.submit` through `workflow.settled`
and compare it with `reservations.id` in D1. Debug logs are development only.

## Before contributing

Run `git config --local core.hooksPath .githooks` once per clone to enable
the pre-commit hook. It exports and stages user and assistant messages from
local EasyBook Codex sessions in `.prompts/`. Review those logs before sharing
commits.
