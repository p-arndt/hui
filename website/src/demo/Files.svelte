<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import FileCode from "@lucide/svelte/icons/file-code";
  import Folder from "@lucide/svelte/icons/folder-open";
  import type { Demo } from "./demo.svelte";
  import { highlight } from "./server";

  let { demo }: { demo: Demo } = $props();
  const IN_APP = ["main.py"];
  const names = $derived(Object.keys(demo.saved));
  const lines = $derived(demo.file ? demo.draft[demo.file].split("\n") : []);
  let note = $state("");

  function save(): void {
    if (!demo.dirty) return;
    demo.save();
  }
  // Also when the tour saves: the note follows the file, not the button.
  // svelte-ignore non_reactive_update
  let was = false;
  $effect(() => {
    const dirty = demo.dirty;
    if (was && !dirty) {
      note = `Saved on ${demo.tab?.host.name}`;
      const t = setTimeout(() => (note = ""), 2400);
      was = dirty;
      return () => clearTimeout(t);
    }
    was = dirty;
  });
</script>

{#snippet file(name: string, deep = false)}
  <button type="button" class={{ deep, here: demo.file === name }} onclick={() => (demo.file = name)}>
    <FileCode size={14} />{name}{#if demo.draft[name] !== demo.saved[name]}<i></i>{/if}
  </button>
{/snippet}

<div class="files">
  <div class="tree" role="group" aria-label="Files">
    <span class="folder"><ChevronDown size={13} /><Folder size={14} />app</span>
    {#each names.filter((n) => IN_APP.includes(n)) as name (name)}{@render file(name, true)}{/each}
    {#each names.filter((n) => !IN_APP.includes(n)) as name (name)}{@render file(name)}{/each}
  </div>
  {#if demo.file}
    <div class="editor">
      <div class="bar">
        <strong>{demo.file}</strong>
        <span class="note" role="status">{note}</span>
        <button type="button" class={["save", { dirty: demo.dirty }]} disabled={!demo.dirty} onclick={save}>Save <kbd>Ctrl+S</kbd></button>
      </div>
      <div class="scroll">
        <div class="code">
          <div class="gutter" aria-hidden="true">{#each lines as _, i (i)}<div>{i + 1}</div>{/each}</div>
          <div class="text">
            <pre aria-hidden="true">{#each lines as line, i (i)}<div>{#each highlight(line) as t, j (j)}<span class={t.kind}>{t.text}</span>{/each}&#8203;</div>{/each}</pre>
            <textarea
              data-focus
              aria-label={demo.file}
              spellcheck="false"
              autocapitalize="off"
              wrap="off"
              bind:value={demo.draft[demo.file]}
              onkeydown={(e) => {
                if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
                e.preventDefault();
                save();
              }}
            ></textarea>
          </div>
        </div>
      </div>
    </div>
  {:else}
    <p class="empty">Click a file to edit it on the server.</p>
  {/if}
</div>

<style>
  .files {
    display: grid;
    grid-template-columns: minmax(130px, 27%) minmax(0, 1fr);
    height: 100%;
    border-top: 1px solid var(--color-rule);
  }
  .tree {
    padding: 8px 6px;
    overflow: auto;
    border-right: 1px solid var(--color-rule);
  }
  .tree button,
  .folder {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    height: 27px;
    padding: 0 8px;
    border-radius: 6px;
    white-space: nowrap;
  }
  .tree :global(svg) {
    color: var(--color-cool);
    flex: none;
  }
  .tree button {
    padding-left: 28px;
  }
  .tree .deep {
    padding-left: 44px;
  }
  .tree button:hover {
    background: var(--color-hover);
  }
  .tree .here {
    background: var(--color-accent-soft);
  }
  .tree i {
    width: 7px;
    height: 7px;
    margin-left: auto;
    border-radius: 50%;
    background: var(--color-accent);
  }
  .editor {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 40px;
    padding: 0 8px 0 14px;
    flex: none;
    white-space: nowrap;
  }
  .note {
    margin-left: auto;
    color: var(--color-ok);
  }
  .save {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 28px;
    padding: 0 7px 0 12px;
    border-radius: 7px;
    background: var(--color-hover) !important;
    transition: background 200ms;
  }
  .save:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .save.dirty {
    background: var(--color-action) !important;
    color: var(--color-action-ink) !important;
  }
  .save.dirty kbd {
    background: rgb(128 128 128 / 0.25);
    color: inherit;
  }
  .scroll {
    flex: 1;
    overflow: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: var(--color-rule-2) transparent;
  }
  .code {
    display: flex;
    width: max-content;
    min-width: 100%;
    font: 13.5px/21px var(--font-outlier);
  }
  .gutter {
    width: 44px;
    padding-right: 14px;
    color: var(--color-muted);
    text-align: right;
    flex: none;
  }
  .text {
    position: relative;
    flex: 1;
  }
  pre,
  textarea {
    margin: 0;
    padding: 0 20px 0 0;
    font: inherit;
    white-space: pre;
    tab-size: 4;
  }
  textarea {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    border: 0;
    outline: none;
    overflow: hidden;
    resize: none;
    background: none;
    color: transparent;
    caret-color: var(--color-accent);
  }
  textarea::selection {
    background: var(--syntax-selection);
  }
  .key {
    color: var(--syntax-property);
  }
  .string {
    color: var(--syntax-string);
  }
  .number {
    color: var(--syntax-number);
  }
  .word {
    color: var(--syntax-keyword);
  }
  .comment,
  .empty {
    color: var(--color-muted);
  }
  .empty {
    place-self: center;
    padding: 16px;
    text-align: center;
  }
  /* No room for a tree beside the text: the files become a row above it. */
  @container (max-width: 560px) {
    .files {
      grid-template: auto minmax(0, 1fr) / minmax(0, 1fr);
    }
    .tree {
      display: flex;
      gap: 4px;
      border-right: 0;
      border-bottom: 1px solid var(--color-rule);
    }
    .folder {
      display: none;
    }
    .tree button,
    .tree .deep {
      width: auto;
      height: 36px;
      padding: 0 11px;
      flex: none;
    }
  }
  @container (max-width: 760px) {
    .save kbd {
      display: none;
    }
    .gutter {
      width: 34px;
      padding-right: 10px;
    }
  }
</style>
