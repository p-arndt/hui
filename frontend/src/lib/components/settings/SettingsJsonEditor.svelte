<script lang="ts">
  // settings.json, opened from the icon in the Settings sidebar: what the last read could not use,
  // then the file in the editor, with "Open externally".
  import FileJsonIcon from "@lucide/svelte/icons/file-json";
  import { Button } from "$lib/components/ui/button";
  import { settings } from "$lib/state/settings.svelte";
  import { settingsFile } from "$lib/state/settings-file.svelte";

  let dirty = $state(false);
  /** What the editor shows. An outside edit replaces it only while nothing is unsaved. */
  let jsonText = $state(settingsFile.text);
  $effect(() => {
    const t = settingsFile.text;
    if (!dirty) jsonText = t;
  });
</script>

{#if settingsFile.error || settingsFile.problems.length}
  <div class="rounded-xl bg-bad/7 px-4 py-2.5 text-xs ring-1 ring-bad/30" role="alert">
    {#if settingsFile.error}<p class="text-bad">{settingsFile.error}</p>{/if}
    {#if settingsFile.problems.length}
      <p class="text-foreground">settings.json: these entries were skipped and keep their defaults, the rest apply.</p>
      <ul class="mt-1 list-disc pl-4 text-muted-foreground">
        {#each settingsFile.problems as p, i (i)}<li class="measured">{p}</li>{/each}
      </ul>
    {/if}
  </div>
{/if}

<!-- The file itself, in the same editor as remote files. Esc stays here: in vim mode it leaves
     insert mode, and it must not close Settings on the way. -->
<div
  class="flex min-h-64 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-foreground/3.5 ring-1 ring-foreground/4"
  role="presentation"
  onkeydown={(e) => e.key === "Escape" && e.stopPropagation()}
>
  <div class="flex h-9 shrink-0 items-center gap-2 border-b border-foreground/6 px-3 text-xs text-muted-foreground">
    <FileJsonIcon class="size-3.5" />
    <span class="measured min-w-0 truncate" title={settingsFile.path}>{settingsFile.path || "settings.json"}</span>
    {#if dirty}<span class="size-1.5 shrink-0 rounded-full bg-signal" title="Unsaved"></span>{/if}
    <span class="ml-auto shrink-0">{dirty ? "Ctrl+S saves" : "Saved · applies right away"}</span>
    <Button variant="ghost" size="sm" class="h-6 shrink-0 px-2 text-xs" onclick={() => void settingsFile.open()}>Open externally</Button>
  </div>
  <div class="min-h-0 min-w-0 flex-1">
    <!-- .jsonc for the highlighting: comments are fine in this file. -->
    {#await import("$lib/components/files/CodeEditor.svelte") then { default: CodeEditor }}
      <CodeEditor
        value={jsonText}
        filename="settings.jsonc"
        vimMode={settings.vimMode}
        fontSize={settings.fontSize}
        lineWrap
        ondirty={(d) => (dirty = d)}
        onsave={(text) => settingsFile.saveText(text)}
      />
    {/await}
  </div>
</div>
