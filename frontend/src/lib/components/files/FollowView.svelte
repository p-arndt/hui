<script lang="ts">
  // A file followed live in the preview: the follow command (tail -F by default) runs on the
  // server in a terminal that lives as long as this view. Switching files, leaving follow mode
  // or closing the browser ends it; popping it out starts a fresh one in its own tab.
  import { onDestroy, untrack } from "svelte";
  import { SessionService } from "$bindings/hui/services";
  import { Button } from "$lib/components/ui/button";
  import { ws, type Tab } from "$lib/state/workspace.svelte";
  import { errMsg } from "$lib/utils";
  import { followCommandFor } from "$lib/remote";

  let { alias, path }: { alias: string; path: string } = $props();

  const terminal = import("$lib/components/terminal/Terminal.svelte");

  /** The running command, shaped like a tab so Terminal can show it; null while it starts. */
  let session = $state<Tab | null>(null);
  let error = $state<string | null>(null);
  let destroyed = false;
  /** Focus the terminal once, when following starts; not every time the files tab comes back. */
  let focusNow = $state(true);

  async function start(): Promise<void> {
    error = null;
    // After a dropped connection, Restart reconnects first (asking for a password if needed).
    if (!(await ws.ensureConnected(alias, start))) {
      // A host key to confirm calls start again once trusted; anything else is a failure.
      if (!destroyed && !ws.hostKey) error = `Not connected to ${alias}`;
      return;
    }
    if (destroyed) return;
    try {
      const id = await SessionService.OpenCommand(alias, followCommandFor(path), 120, 32);
      if (destroyed) {
        SessionService.CloseShell(id).catch(() => {});
        return;
      }
      session = { id, kind: "editor", alias, title: path, exited: false, path };
    } catch (e) {
      if (!destroyed) error = errMsg(e);
    }
  }

  function stop(): void {
    if (session && !session.exited) SessionService.CloseShell(session.id).catch(() => {});
    session = null;
  }

  function restart(): void {
    focusNow = true;
    stop();
    void start();
  }

  untrack(() => void start());
  onDestroy(() => {
    destroyed = true;
    stop();
  });
</script>

{#if error}
  <div class="grid h-full place-items-center p-8 text-center">
    <div class="max-w-xs">
      <p class="text-sm">Could not follow this file</p>
      <p class="mt-1 text-xs text-muted-foreground">{error}</p>
      <Button size="sm" variant="secondary" class="mt-4" onclick={restart}>Try again</Button>
    </div>
  </div>
{:else if session}
  {#key session.id}
    {#await terminal then { default: Terminal }}
      <Terminal
        tab={session}
        active={focusNow}
        onready={() => (focusNow = false)}
        onexit={() => session && (session.exited = true)}
        onrestart={restart}
      />
    {/await}
  {/key}
{/if}
