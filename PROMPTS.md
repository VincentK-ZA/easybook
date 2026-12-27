# EasyBook development prompts

## 2026-12-27 — Repository setup

### Initial request

```text
I'd like to setup this repo in git, and a basic AGENTS.md

it's for a job application at cloudflare, to make an ai-powered application that includes the following:
- LLM (recommend using Llama 3.3 on Workers AI), or an external LLM of your choice
- Workflow / coordination (recommend using Workflows, Workers or Durable Objects)
- User input via chat or voice (recommend using Pages or Realtime)
- Memory or state

the `cf` cli is installed, and should be preferred when interacting with cloudflare. the cloudflare skill marketplace and cloudflare@cloudflare skill is already active, we can add more skills from their marketplace as we need them

my coneptual idea is for an accomodation/booking platform for SME's, think people running guest homes, small hotels etc, or even airbnbs

I'd like to support 2 communication channels for a start, email and one other, whichever is easiest to demo with, perhaps telegram?
That would show we've built a platform agnostic interface for communication to go through.

Then, for the integration with the various booking systems, that should also be behind a generic interface, where the exact details is maybe implemented in a workflow?
So our agent just has tools available for looking up availability, pricing, making a booking, cancelling a booking etc, perhaps a simple reminder mechanism too.
Each conversation would probably also need memory/state to keep track of what state it's in, i.e. conversation-in-progress, booking-made etc etc
```

### Clarifications

**Git setup**

> Local main branch, AGENTS.md, .gitignore and first commit

**Second channel alongside email**

> Browser chat so reviewers can try it without an account

**Application documentation requirements**

> yes, just prompt logs are required

### Implementation request

> Implement the plan.
