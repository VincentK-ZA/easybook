<script lang="ts">
  import BookingCard from "./BookingCard.svelte";
  import type { Booking } from "./booking.ts";
  import { getToolName, isToolUIPart, type ToolUIPart, type DynamicToolUIPart } from "ai";
  import { Chat } from "@ai-sdk/svelte";
  import { WebSocketChatTransport } from "agents/chat/transport";
  import { onDestroy, tick } from "svelte";
  import MarkdownIt from "markdown-it";

  const markdown = new MarkdownIt({ html: false, breaks: true }).disable("image");

  type Guest = { id: string; chats: { id: string; title: string }[] };
  const key = "easybook.guest";
  function readGuest(): Guest | null {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  }

  // The browser sends this header on both fetch and WebSocket upgrades.
  function setGuestCookie(id: string) {
    const secure = location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `easybook_guest=${encodeURIComponent(id)}; Path=/; SameSite=Strict; Max-Age=${id ? 31536000 : 0}${secure}`;
  }

  document.cookie = "easybook_guest=; Path=/chats; Max-Age=0";
  const host = location.pathname === "/host";
  const initial = readGuest();
  if (initial) setGuestCookie(initial.id);
  let guest = $state.raw(initial);
  let queue = $state<Booking[]>([]);
  let notice = $state("");
  let deciding = $state(false);

  let reviewCode = $state("");
  const reviewHeaders = $derived<Record<string, string>>(
    reviewCode ? { "X-Easybook-Review": reviewCode } : {}
  );

  async function refreshQueue(signal: AbortSignal) {
    try {
      const response = await fetch("/host/bookings?status=pending", { headers: reviewHeaders, signal });
      if (!response.ok) throw new Error();
      queue = await response.json();
    } catch {
      if (!signal.aborted) notice = "Could not refresh bookings.";
    }
  }

  $effect(() => {
    if (!host) return;
    queue = [];
    notice = "";
    if (reviewCode ? !/^[a-f0-9]{32}$/.test(reviewCode) : !guest) return;
    const controller = new AbortController();
    const refresh = () => refreshQueue(controller.signal);
    void refresh();
    const timer = setInterval(refresh, 2500);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  });

  async function decide(id: string, decision: "approve" | "decline") {
    deciding = true;
    try {
      const result = await fetch(`/host/bookings/${id}/decision`, {
        method: "POST", headers: {...reviewHeaders, "Content-Type":"application/json"},
        body: JSON.stringify({decision})
      });
      if (!result.ok) throw new Error();
      notice = decision === "approve" ? "Approval submitted." : "Decline submitted.";
      queue = queue.filter(row => row.id !== id);
    } catch {
      notice = "Decision could not be submitted. Check the current booking status.";
    } finally {
      deciding = false;
    }
  }

  function requested(part: ToolUIPart | DynamicToolUIPart) {
    if (getToolName(part) === "requestBooking" && part.state === "output-available")
      return (part.output as { booking?: Booking } | null)?.booking;
  }
  let active = $state("");
  let socket: WebSocket | undefined;
  let chat = $state.raw(new Chat({}));
  let connection = $state("Ready");
  let draft = $state("");
  let log = $state<HTMLElement>();
  const busy = $derived(connection === "Connecting" || chat.status === "submitted" || chat.status === "streaming");

  async function openChat(id: string, firstMessage?: string) {
    socket?.close();
    socket = undefined;
    active = id;
    chat = new Chat({});
    connection = "Ready";
    if (!id || !guest) return;

    connection = "Connecting";
    const path = `/chats/${id}`;
    setGuestCookie(guest.id);
    try {
      if (!firstMessage) {
        const response = await fetch(`${path}/messages`);
        if (!response.ok) throw new Error();
        chat.messages = await response.json();
      }
      const ws = new WebSocket(new URL(path, location.href));
      socket = ws;
      chat = new Chat({
        id,
        messages: chat.messages,
        transport: new WebSocketChatTransport({ agent: ws }),
      });
      // A server continuation extends an existing assistant message in place.
      ws.onmessage = ({ data }) => {
        if (socket !== ws || busy || typeof data !== "string" || !data.startsWith("{")) return;
        const frame = JSON.parse(data);
        if (frame.type === "cf_agent_chat_messages" && !frame.connect)
          chat.messages = frame.messages;
      };
      ws.onopen = () => {
        if (socket !== ws) return;
        connection = "Connected";
        if (firstMessage) void chat.sendMessage({ text: firstMessage });
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        if (connection === "Connecting" && firstMessage) draft = firstMessage;
        connection = "Disconnected";
      };
    } catch {
      draft = firstMessage ?? "";
      connection = "Disconnected";
    }
  }

  if (!host && initial?.chats.length) void openChat(initial.chats[0].id);
  onDestroy(() => socket?.close());

  function reset() {
    if (!confirm("Forget this guest and all chats on this browser? Reservations will remain booked.")) return;
    setGuestCookie("");
    localStorage.removeItem(key);
    draft = "";
    guest = null;
    void openChat("");
  }

  function toolStatus(part: ToolUIPart | DynamicToolUIPart) {
    const name = part.title || getToolName(part);
    switch (part.state) {
      case "approval-requested": return `${name} · Awaiting approval`;
      case "output-available": return `✓ ${name} completed`;
      case "output-error": return `${name} failed`;
      case "output-denied": return `${name} denied`;
      default: return `Running ${name}…`;
    }
  }

  async function send(event: SubmitEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || busy || connection === "Disconnected") return;
    if (!active) {
      const current = readGuest() ?? { id: crypto.randomUUID(), chats: [] };
      const id = crypto.randomUUID();
      guest = { id: current.id, chats: [{ id, title: text.slice(0, 60) }, ...current.chats] };
      localStorage.setItem(key, JSON.stringify(guest));
      draft = "";
      return openChat(id, text);
    }
    draft = "";
    await chat.sendMessage({ text });
  }

  $effect(() => {
    const messages = chat.messages;
    if (messages.length) tick().then(() => { if (log) log.scrollTop = log.scrollHeight; });
  });
</script>

<svelte:window onstorage={(event) => {
  if (event.key !== key && event.key !== null) return;
  const current = readGuest();
  if (guest && current?.id !== guest.id) location.reload();
  else guest = current;
}} />

<main>
  {#if host}
    <header><h1>Host review</h1><a href="/">Guest chat</a></header>
    <p>Leave the code blank to review this browser’s bookings.</p>
    <label>Email demo code <input type="password" autocomplete="off" disabled={deciding} bind:value={reviewCode} /></label>
    <small role="status">{notice}</small>
    <section aria-label="Pending requests">
      {#each queue as row (row.id)}
        <article>
          <BookingCard booking={row} />
          <nav aria-label="Host decision">
            <button disabled={deciding} onclick={() => decide(row.id, "approve")}>Approve</button>
            <button disabled={deciding} onclick={() => decide(row.id, "decline")}>Decline</button>
          </nav>
        </article>
      {:else}
        <p>No requests awaiting review.</p>
      {/each}
    </section>
  {:else}
    <header>
      <h1>Easybook</h1>
      <a href="/host" target="_blank" rel="noopener">Host review ↗</a>
      <small class={{ online: connection === "Connected" }}>{connection}</small>
    </header>
    <nav aria-label="Chat history">
      <select aria-label="Previous chats" value={active} disabled={busy}
        onchange={(event) => openChat(event.currentTarget.value)}>
        <option value="">New chat</option>
        {#each guest?.chats ?? [] as item (item.id)}
          <option value={item.id}>{item.title}</option>
        {/each}
      </select>
      <button disabled={busy || !active} onclick={() => openChat("")}>New chat</button>
      <button disabled={busy || !guest} onclick={reset}>Reset</button>
    </nav>
    <section role="log" aria-label="Chat" bind:this={log}>
      {#each chat.messages as message (message.id)}
        <article class={{ mine: message.role === "user" }}>
          <strong>{message.role === "user" ? "You" : "BookingAgent"}</strong>
          {#each message.parts as part}
            {#if part.type === "text" && part.text}
              <div class="message">{@html markdown.render(part.text)}</div>
            {:else if isToolUIPart(part)}
              {const row = $derived(requested(part))}
              {#if row}
                <BookingCard booking={row} live />
              {:else}
                <small class="activity">{toolStatus(part)}</small>
              {/if}
            {/if}
          {/each}
        </article>
      {:else}
        <p>Try asking “What units do you have?”</p>
      {/each}
      {#if chat.status === "submitted"}<p>Thinking…</p>{/if}
    </section>
    {#if connection === "Disconnected"}
      <p role="alert">Connection lost. <button onclick={() => openChat(active)}>Reconnect</button></p>
    {:else if chat.error}
      <p role="alert">Couldn’t get a reply. Please try again.</p>
    {/if}
    <form onsubmit={send}>
      <input aria-label="Message" placeholder="Message BookingAgent" bind:value={draft} />
      <button disabled={busy || !draft.trim() || connection === "Disconnected"}>Send</button>
    </form>
  {/if}
</main>

<style>
  :global(body) { margin: 0; color: #222; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 42rem; margin: auto; padding: 1rem; height: 100dvh; box-sizing: border-box; display: flex; flex-direction: column; }
  header, nav, form { display: flex; align-items: center; gap: .6rem; }
  header { justify-content: space-between; padding-bottom: 1rem; border-bottom: 1px solid #ddd; }
  nav { margin-top: .8rem; }
  nav button, select { background: white; color: #222; font: inherit; font-size: .9rem; border: 1px solid #ccc; border-radius: .6rem; padding: .45rem; }
  select { min-width: 0; flex: 1; }
  h1 { font-size: 1.15rem; margin: 0; }
  small, section > p { color: #666; }
  .activity { display: block; margin: .2rem 0; }
  .online { color: #167049; }
  section { flex: 1; overflow-y: auto; padding: 1rem 0; }
  article { margin-bottom: 1rem; }
  strong { font-size: .85rem; }
  .message { overflow-wrap: anywhere; overflow-x: auto; margin: .2rem 0; }
  .message :global(p), .message :global(ul), .message :global(ol) { margin: .4rem 0; }
  .message > :global(:first-child) { margin-top: 0; }
  .message > :global(:last-child) { margin-bottom: 0; }
  .message :global(pre) { overflow-x: auto; padding: .6rem; background: #0001; }
  .message :global(table) { border-collapse: collapse; }
  .message :global(td), .message :global(th) { padding: .25rem .5rem; border: 1px solid #ccc; }
  .mine { text-align: right; }
  .mine .message { box-sizing: border-box; display: inline-block; text-align: left; background: #f1f3f5; border-radius: 1rem; padding: .5rem 1rem; max-width: 80%; }
  strong { display: block; }
  input, button { font: inherit; border: 1px solid #ccc; border-radius: .6rem; padding: .7rem 1rem; }
  input { min-width: 0; flex: 1; }
  button { background: #222; color: white; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
</style>
