<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Clipboard from "@lucide/svelte/icons/copy";

  let { text, label }: { text: string; label: string } = $props();
  let copied = $state(false);
  let code = $state<HTMLElement>();

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      // Not allowed here: select it, so Ctrl+C is all that is left to do.
      if (code) getSelection()?.selectAllChildren(code);
    }
  }
</script>

<div class="copy">
  <code bind:this={code}>{text}</code>
  <button type="button" aria-label={copied ? "Copied" : label} onclick={copy}>
    {#if copied}<Check size={17} />{:else}<Clipboard size={17} />{/if}
  </button>
</div>

<style>
  .copy {
    display: flex;
    align-items: center;
    min-width: 0;
    border-radius: 13px;
    background: color-mix(in oklab, var(--color-paper) 70%, transparent);
    box-shadow: inset 0 0 0 1px var(--color-rule);
  }
  code {
    flex: 1;
    min-width: 0;
    padding: 13px 0 13px 16px;
    overflow-x: auto;
    font-size: 13.5px;
    white-space: nowrap;
    scrollbar-width: none;
    mask-image: linear-gradient(to right, black calc(100% - 24px), transparent);
  }
  button {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    border: 0;
    background: none;
    color: var(--color-ink-2);
    cursor: pointer;
    flex: none;
  }
  button:hover {
    color: var(--color-ink);
  }
</style>
