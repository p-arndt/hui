<script lang="ts">
  import { ARTS, nameOf, scene } from "../lib/scene.svelte";
  import { PAGES, TITLES, type Demo } from "./demo.svelte";
  import { HOSTS } from "./server";

  let { demo, onclose }: { demo: Demo; onclose: () => void } = $props();
  let query = $state("");
  let at = $state(0);

  const ALL = [
    ...PAGES.map((p) => ({ label: TITLES[p], note: "This site", run: () => demo.show(p) })),
    ...HOSTS.map((h) => ({ label: h.name, note: "Host", run: () => void demo.open(h.name, "shell") })),
    { label: "New shell", note: "Ctrl+Shift+T", run: () => demo.here("shell", true) },
    { label: "Files here", note: "Ctrl+Shift+E", run: () => demo.here("files") },
    { label: "Docker", note: "Ctrl+Shift+D", run: () => demo.here("docker") },
    { label: "Toggle sidebar", note: "Ctrl+Shift+B", run: () => (demo.sidebar = !demo.sidebar) },
    ...ARTS.map((a) => ({ label: `Backdrop: ${nameOf(a)}`, note: "Look", run: () => scene.pick(a) })),
  ];
  const found = $derived(ALL.filter((a) => a.label.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 8));

  function pick(i: number): void {
    const chosen = found[i];
    if (!chosen) return;
    chosen.run();
    onclose();
  }
  function onkeydown(e: KeyboardEvent): void {
    if (e.key === "Escape") onclose();
    else if (e.key === "Enter") pick(at);
    else if (e.key === "ArrowDown") at = Math.min(found.length - 1, at + 1);
    else if (e.key === "ArrowUp") at = Math.max(0, at - 1);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="scrim" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="palette" role="dialog" aria-label="Command palette">
    <input
      {@attach (el) => el.focus({ preventScroll: true })}
      placeholder="Search hosts and actions…"
      aria-label="Search hosts and actions"
      bind:value={query}
      oninput={() => (at = 0)}
      {onkeydown}
    />
    {#each found as item, i (item.label)}
      <button type="button" tabindex="-1" class={{ here: i === at }} onpointermove={() => (at = i)} onclick={() => pick(i)}>{item.label}<small>{item.note}</small></button>
    {:else}
      <p>Nothing matches “{query}”</p>
    {/each}
  </div>
</div>

<style>
  .scrim {
    position: absolute;
    inset: 0;
    display: grid;
    justify-items: center;
    align-items: start;
    padding: 56px 16px;
    background: rgb(0 0 0 / 0.25);
  }
  .palette {
    width: min(480px, 100%);
    padding: 7px;
    border-radius: 13px;
    background: var(--color-paper-2);
    box-shadow: var(--shadow-float);
    animation: drop 180ms var(--ease);
  }
  @keyframes drop {
    from {
      opacity: 0;
      transform: translateY(-8px) scale(0.985);
    }
  }
  input {
    width: 100%;
    height: 40px;
    margin-bottom: 5px;
    padding: 0 12px;
    border: 0;
    outline: none;
    background: none;
    color: inherit;
    font: 16px var(--font-display);
  }
  button {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    height: 34px;
    padding: 0 12px;
    border-radius: 8px;
  }
  small,
  p {
    color: var(--color-muted);
    font-size: 12px;
  }
  p {
    padding: 6px 12px;
  }
  .here {
    background: var(--color-hover) !important;
  }
</style>
