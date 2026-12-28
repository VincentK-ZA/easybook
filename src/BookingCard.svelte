<script lang="ts">
  import type { Booking } from "./booking.ts";

  let { booking, live = false }: { booking: Booking; live?: boolean } = $props();
  let current = $state<Booking>();
  let row = $derived(current ?? booking);
  let now = $state(Date.now());
  let seconds = $derived(Math.max(0, (row.expiresAt ?? 0) - Math.floor(now / 1000)));
  let stale = $state(false);

  $effect(() => {
    if (row.status !== "requested" && row.status !== "pending") return;
    const clock = setInterval(() => now = Date.now(), 1000);
    const refresh = live && setTimeout(async () => {
      try {
        const result = await fetch(`/bookings/${row.id}`);
        if (!result.ok) throw new Error();
        current = await result.json();
        stale = false;
      } catch {
        stale = true;
        current = {...row};
      }
    }, 2000);
    return () => {
      clearInterval(clock);
      if (refresh) clearTimeout(refresh);
    };
  });
</script>

<div class="card">
  <strong>{row.name} · {row.guests} {row.guests === 1 ? "guest" : "guests"}</strong>
  <div>{row.checkIn} → {row.checkOut}</div>
  <small>
    {#if stale}Reconnecting…
    {:else if row.status === "pending"}
      Awaiting host · {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2,"0")} left
    {:else if row.status === "requested"}Checking availability…
    {:else if row.status === "confirmed"}Confirmed · {row.id}
    {:else}{row.status}{/if}
  </small>
</div>

<style>
  .card { margin: .6rem 0; padding: .85rem 1rem; border: 1px solid #c9dbd4; border-radius: .75rem; background: #f3faf7; overflow-wrap: anywhere; }
  small { color: #166046; }
</style>
