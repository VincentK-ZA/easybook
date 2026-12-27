# EasyBook

EasyBook is a conversational booking assistant for guesthouses, small hotels
and holiday rentals. The goal is to let guests check availability, get a quote
and manage a stay by chat or email.

**Today you can try browser chat without a guest account.** The assistant
uses the last ten exchanges for follow-ups. Select **New chat** or refresh
to start fresh. This leaves the previous chat in server storage. Email, availability
checks and reservations are still planned.

## Start with your coding agent

Open this repository in your coding agent and paste this prompt.

> Read [AGENTS.md](AGENTS.md), check that Node 24 and pnpm are installed,
> then install dependencies and run the offline tests. Help me sign in to
> Cloudflare if needed. Start the local demo and give me the URL.

Running the demo requires a Cloudflare account with Workers AI access.
Each chat message uses that account’s Workers AI quota, even locally.

## Start manually

With Node 24 and pnpm installed, run these commands from the repository root.

```sh
pnpm install
pnpm exec cf auth login  # skip if already signed in
pnpm dev
```

Open the local URL and select **Help me request a late check-in**.
Then ask “Can you make it shorter?” to revise the suggested message.

## Before contributing

Run `git config --local core.hooksPath .githooks` once per clone to enable
the pre-commit hook. It exports and stages user and assistant messages from
local EasyBook Codex sessions in `.prompts/`. Review those logs before sharing
commits.
