<script lang="ts">
  // What the leader (Ctrl+O by default) offers right now, floating above the status bar (hop turns its footer into this
  // menu). Also the full key card for `?`.
  import { fly, fade } from "svelte/transition";
  import { prefersReducedMotion } from "svelte/motion";
  import { keys } from "$lib/keys.svelte";
  import { LEADER_LABEL, settings } from "$lib/state/settings.svelte";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Kbd, KbdGroup } from "$lib/components/ui/kbd";

  const leader = $derived(LEADER_LABEL[settings.leaderKey]);

  const available = $derived(keys.leader ? keys.chords.filter((c) => c.when?.() ?? true) : []);

  const CARD = $derived<{ title: string; rows: [string[], string][] }[]>([
    {
      title: "Anywhere",
      rows: [
        ...(settings.leaderKey === "off" ? [] : ([[[leader], "Leader — then one key"]] as [string[], string][])),
        [["Ctrl+Shift+R"], "Reconnect"],
        [["Ctrl+Shift+F"], "Files"],
        [["Ctrl+Shift+B"], "Toggle sidebar"],
        [["Ctrl+Shift+P"], "Command palette"],
        [["Ctrl+Shift+T"], "New shell"],
        [["Ctrl+Shift+W"], "Close tab"],
        [["Ctrl+Tab"], "Next tab"],
        [["Alt+1…9"], "Tab n"],
        [["Ctrl+,"], "Settings"],
      ],
    },
    {
      title: "In a terminal",
      rows: [
        [["Esc", "Esc"], "Hosts (the first Esc still reaches the shell)"],
        [["Ctrl+Shift+C"], "Copy"],
        [["Ctrl+Shift+V"], "Paste"],
      ],
    },
    {
      title: "In lists",
      rows: [
        [["j", "k"], "Down / up"],
        [["h", "l"], "Out / in (fold, parent, open)"],
        [["gg", "G"], "First / last"],
        [["Ctrl+D", "Ctrl+U"], "Half page"],
        [["/"], "Filter"],
        [["Enter"], "Open"],
        [["Esc"], "Back to the tab"],
      ],
    },
  ]);
</script>

{#if keys.leader}
  <div
    class="pointer-events-none absolute inset-x-0 bottom-9 z-50 flex justify-center px-4"
    in:fly={{ y: prefersReducedMotion.current ? 0 : 8, duration: 160 }}
    out:fade={{ duration: 90 }}
  >
    <div class="palette pointer-events-auto w-full max-w-[680px] rounded-xl border bg-popover p-3 shadow-lg">
      <div class="mb-2 flex items-center gap-2 px-1 text-xs text-muted-foreground">
        <Kbd>{leader}</Kbd>
        <span>then</span>
        <span class="ml-auto">any other key closes</span>
      </div>
      <div class="grid grid-cols-3 gap-x-4 gap-y-0.5">
        {#each available as c (c.label)}
          <div class="flex h-7 items-center gap-2 rounded-md px-1 text-[13px]">
            <KbdGroup class="min-w-12">
              {#each c.keys as k (k)}<Kbd>{k}</Kbd>{/each}
            </KbdGroup>
            <span class="truncate text-ink-2">{c.label}</span>
          </div>
        {/each}
      </div>
    </div>
  </div>
{/if}

<Dialog.Root bind:open={keys.cardOpen}>
  <Dialog.Content class="sm:max-w-[720px]">
    <Dialog.Header>
      <Dialog.Title>Keys</Dialog.Title>
      <Dialog.Description>
        Vim motions in lists are {settings.vimKeys ? "on" : "off"} — change it in Settings → Terminal.
      </Dialog.Description>
    </Dialog.Header>
    <div class="grid gap-6 sm:grid-cols-3">
      {#each CARD as group (group.title)}
        <section>
          <h3 class="mb-2 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">{group.title}</h3>
          <dl class="grid gap-1.5 text-[13px]">
            {#each group.rows as [ks, label] (label)}
              {#if group.title !== "In lists" || settings.vimKeys || !/^[jhg]|Ctrl\+D/.test(ks[0])}
                <div class="flex items-start gap-2">
                  <dt class="flex shrink-0 gap-1">{#each ks as k, i (i)}<Kbd>{k}</Kbd>{/each}</dt>
                  <dd class="text-ink-2">{label}</dd>
                </div>
              {/if}
            {/each}
          </dl>
        </section>
      {/each}
    </div>
  </Dialog.Content>
</Dialog.Root>
