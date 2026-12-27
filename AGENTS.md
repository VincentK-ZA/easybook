# EasyBook

EasyBook is a Cloudflare job application project. Build a conversational booking
assistant for guesthouses, small hotels and holiday rentals. Keep the demo easy
for reviewers to try from a browser without an account.

## Initial architecture

- Serve browser chat with Workers Static Assets. Use Cloudflare Email Service
  for email. Normalize incoming messages in channel adapters and send replies
  through the originating adapter. Keep channel details out of the agent.
- Run the agent on Workers using the Cloudflare Agents SDK, Durable Objects
  and Workers AI with Llama 3.3. Persist history, preferences, dates, party
  size, quotes and booking references per conversation. Track conversation
  progress separately from reservation status.
- Give the agent tools to check availability, quote prices, create, retrieve
  and cancel bookings. Put provider-specific logic behind a common booking
  interface. Start with a simulated property and persistent D1 inventory.
- Use Workflows for multi-step operations, retries and scheduled reminders.
  Check current reservation status before sending a reminder.

## Booking rules

- Scope conversations, inventory and reservations to the business. Verify the
  guest's access before sharing or changing an existing booking.
- Require explicit guest confirmation before booking or cancelling. Recheck
  availability and price before booking. Ask again if the terms change.
- Prevent double bookings and duplicate writes on retries. Only report success
  after the provider confirms the operation. Treat its records as authoritative.

## Development

- Prefer strict TypeScript and pnpm. Keep setup and demo instructions current.
- Prefer the installed `cf` CLI and `cloudflare.config.ts`. Consult the Cloudflare
  and cf-cli skills first. Add relevant Cloudflare marketplace skills as needed.
- Automatically commit each meaningful iteration after running relevant checks.
  Stage only the changes for that iteration and leave unrelated work untouched.
  Keep commits local unless the user asks to push.
