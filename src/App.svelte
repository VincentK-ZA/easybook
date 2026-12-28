<script lang="ts">
  import { getToolName, isToolUIPart, type ToolUIPart, type DynamicToolUIPart } from "ai";
  import { Chat } from "@ai-sdk/svelte";
  import { WebSocketChatTransport } from "agents/chat/transport";
  import { onDestroy, tick } from "svelte";
  import MarkdownIt from "markdown-it";

  const markdown = new MarkdownIt({ html: false, breaks: true }).disable("image");

  const id = crypto.randomUUID();
  const socket = new WebSocket(new URL(`/chat/${id}`, location.href));
  const chat = new Chat({
    id,
    transport: new WebSocketChatTransport({ agent: socket }),
  });

  let connection = $state("Connecting");
  let draft = $state("");
  let log: HTMLElement;
  const busy = $derived(chat.status === "submitted" || chat.status === "streaming");

  socket.onopen = () => connection = "Connected";
  socket.onclose = () => connection = "Disconnected";
  onDestroy(() => socket.close());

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
    if (!text || busy || connection !== "Connected") return;
    draft = "";
    await chat.sendMessage({ text });
  }

  $effect(() => {
    const messages = chat.messages;
    if (messages.length) tick().then(() => log.scrollTop = log.scrollHeight);
  });
</script>

<main>
  <header>
    <h1>Easybook</h1>
    <small class={{ online: connection === "Connected" }}>{connection}</small>
  </header>
  <section role="log" aria-label="Chat" bind:this={log}>
    {#each chat.messages as message (message.id)}
      <article class={{ mine: message.role === "user" }}>
        <strong>{message.role === "user" ? "You" : "BookingAgent"}</strong>
        {#each message.parts as part}
          {#if part.type === "text" && part.text}
            <div class="message">{@html markdown.render(part.text)}</div>
          {:else if isToolUIPart(part)}
            <small class="activity">{toolStatus(part)}</small>
          {/if}
        {/each}
      </article>
    {:else}
      <p>Try asking “What units do you have?”</p>
    {/each}
    {#if chat.status === "submitted"}<p>Thinking…</p>{/if}
  </section>
  {#if connection === "Disconnected"}
    <p role="alert">Connection lost. <a href="/">Start a new chat</a></p>
  {:else if chat.error}
    <p role="alert">Couldn’t get a reply. Please try again.</p>
  {/if}
  <form onsubmit={send}>
    <input aria-label="Message" placeholder="Message BookingAgent" bind:value={draft} />
    <button disabled={busy || !draft.trim() || connection !== "Connected"}>Send</button>
  </form>
</main>

<style>
  :global(body) { margin: 0; color: #222; font: 16px/1.5 system-ui, sans-serif; }
  main { max-width: 42rem; margin: auto; padding: 1rem; height: 100dvh; box-sizing: border-box; display: flex; flex-direction: column; }
  header, form { display: flex; align-items: center; gap: .6rem; }
  header { justify-content: space-between; padding-bottom: 1rem; border-bottom: 1px solid #ddd; }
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
