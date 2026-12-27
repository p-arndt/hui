<script lang="ts">
  import { prompt, type Demo, type Tab } from "./demo.svelte";

  let { demo, tab }: { demo: Demo; tab: Tab } = $props();
  let field = $state<HTMLInputElement>();
  let screen = $state<HTMLElement>();
  let focused = $state(false);
  let past = $state<string[]>([]);
  let at = 0;

  $effect(() => {
    void tab.lines.length;
    if (screen) screen.scrollTop = screen.scrollHeight;
  });

  function onkeydown(e: KeyboardEvent): void {
    if (e.key === "Enter") {
      if (tab.input.trim()) past.push(tab.input);
      at = past.length;
      demo.enter(tab);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      at = Math.max(0, Math.min(past.length, at + (e.key === "ArrowUp" ? -1 : 1)));
      tab.input = past[at] ?? "";
    } else if (e.ctrlKey && e.key === "l") {
      e.preventDefault();
      tab.lines = [];
    }
  }
</script>

{#snippet who(name: string)}<span class="who">{name}</span>:<span class="dir">~</span>${" "}{/snippet}

<!-- A click anywhere in the terminal types into it, unless it was to select text. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="screen" bind:this={screen} onclick={() => getSelection()?.isCollapsed && field?.focus({ preventScroll: true })}>
  {#each tab.lines as line, i (i)}
    <div>{#if line.prompt}{@render who(line.prompt)}{/if}{line.text}&#8203;</div>
  {/each}
  <div class="live">{@render who(prompt(tab.host))}{tab.input}<i class={{ focused: focused || demo.touring }}></i></div>
  <input
    bind:this={field}
    bind:value={tab.input}
    data-focus
    aria-label="Shell on {tab.host.name}"
    autocomplete="off"
    autocapitalize="off"
    spellcheck="false"
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
    {onkeydown}
  />
</div>

<style>
  .screen {
    position: relative;
    height: 100%;
    padding: 10px 14px;
    overflow: auto;
    overscroll-behavior: contain;
    font: 13.5px/1.5 var(--font-outlier);
    cursor: text;
    scrollbar-width: thin;
    scrollbar-color: var(--color-rule-2) transparent;
  }
  .screen > div {
    white-space: pre;
  }
  .who {
    color: var(--color-ok);
    font-weight: 500;
  }
  .dir {
    color: var(--color-cool);
  }
  i {
    display: inline-block;
    width: 8px;
    height: 17px;
    vertical-align: -3px;
    box-shadow: inset 0 0 0 1px var(--color-accent);
  }
  i.focused {
    background: var(--color-accent);
    animation: blink 1.1s steps(1) infinite;
  }
  @keyframes blink {
    50% {
      opacity: 0;
    }
  }
  /* What is typed is drawn at the prompt; the field only takes the keys. */
  input {
    position: sticky;
    left: 0;
    bottom: 0;
    display: block;
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    outline: none;
    opacity: 0;
    font-size: 16px;
  }
</style>
