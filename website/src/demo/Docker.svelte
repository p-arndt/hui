<script lang="ts">
  import type { Demo } from "./demo.svelte";

  let { demo }: { demo: Demo } = $props();

  const PROJECTS = [
    { name: "deploy", note: "412 MB", bad: false },
    { name: "monitoring", note: "286 MB", bad: false },
    { name: "proxy", note: "38 MB", bad: false },
  ];
  const CONTAINERS = $derived([
    { name: "web", detail: demo.updating ? "Updating" : demo.web.up, busy: demo.updating },
    { name: "db", detail: "Up 37 days", busy: false },
    { name: "cache", detail: "Up 37 days", busy: false },
  ]);
  const OTHER: Record<string, string[]> = {
    db: ["LOG  checkpoint starting: time", "LOG  checkpoint complete: wrote 42 buffers (0.3%)", "LOG  automatic vacuum of table \"shop.orders\""],
    cache: ["* 100 changes in 300 seconds. Saving...", "* Background saving started by pid 218", "* DB saved on disk"],
  };
  let picked = $state("web");
  const logs = $derived(picked === "web" ? demo.logs : OTHER[picked]);
  let pane = $state<HTMLElement>();

  $effect(() => {
    void logs.length;
    if (pane) pane.scrollTop = pane.scrollHeight;
  });
  $effect(() => {
    const t = setInterval(() => demo.updating || demo.log(), 1500);
    return () => clearInterval(t);
  });
</script>

<div class="docker">
  <div class="projects">
    <p class="bad">Needs attention</p>
    <span class="row">backup<i></i><small>exited (1)</small></span>
    <p>Running</p>
    {#each PROJECTS as p (p.name)}
      <span class={["row", { here: p.name === "deploy" }]}>{p.name}<small>{p.note}</small></span>
    {/each}
  </div>
  <div class="detail">
    <div class="head">
      <div><strong>deploy</strong><span>3 containers, 412 MB</span></div>
      <button type="button" class="go" disabled={demo.updating} onclick={() => ((picked = "web"), void demo.update())}>{demo.updating ? "Updating…" : "Update"}</button>
    </div>
    <div class="pills">
      {#each CONTAINERS as c (c.name)}
        <button type="button" class={["row", { here: picked === c.name }]} onclick={() => (picked = c.name)}>
          {c.name}{#if c.busy}<i class="busy"></i>{/if}<small>{c.detail}</small>
        </button>
      {/each}
    </div>
    <div class="logs" bind:this={pane} data-focus tabindex="-1">
      {#each logs as line, i (i)}
        <div class={{ warn: line.startsWith("WARN"), step: /^(Pulling|Recreating)/.test(line) }}>{line}</div>
      {/each}
    </div>
  </div>
</div>

<style>
  .docker {
    display: grid;
    grid-template-columns: minmax(150px, 27%) minmax(0, 1fr);
    height: 100%;
    border-top: 1px solid var(--color-rule);
  }
  .projects {
    padding: 4px 8px;
    border-right: 1px solid var(--color-rule);
  }
  p {
    margin: 12px 12px 5px;
    color: var(--color-muted);
    font-size: 12px;
    font-weight: 500;
  }
  .bad {
    color: var(--color-bad);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 33px;
    padding: 0 13px;
    border-radius: 99px;
    color: var(--color-ink-2);
    white-space: nowrap;
  }
  .row small {
    margin-left: auto;
    padding-left: 6px;
    color: var(--color-muted);
    font-size: 12px;
  }
  .here {
    background: var(--color-hover) !important;
    color: var(--color-ink);
    font-weight: 500;
  }
  i {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--color-bad);
  }
  .busy {
    background: var(--color-warn);
    animation: pulse 700ms ease-in-out infinite alternate;
  }
  @keyframes pulse {
    to {
      opacity: 0.25;
    }
  }
  .detail {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 14px 16px 10px 20px;
  }
  .head strong {
    display: block;
    font-size: 17px;
  }
  .head span {
    color: var(--color-muted);
  }
  .go {
    height: 32px;
    padding: 0 16px;
    border-radius: 99px;
    background: var(--color-action) !important;
    color: var(--color-action-ink) !important;
    font-weight: 500 !important;
  }
  .go:disabled {
    opacity: 0.6;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 0 12px 12px;
  }
  .pills .row:hover {
    background: var(--color-hover);
  }
  .logs {
    flex: 1;
    padding: 12px 20px;
    overflow: auto;
    outline: none;
    overscroll-behavior: contain;
    border-top: 1px solid var(--color-rule);
    font: 13px/1.65 var(--font-outlier);
    white-space: pre;
    scrollbar-width: none;
  }
  .warn {
    color: var(--color-warn);
  }
  .step {
    color: var(--color-cool);
  }
  @container (max-width: 760px) {
    .docker {
      grid-template-columns: minmax(0, 1fr);
    }
    .projects {
      display: none;
    }
  }
</style>
