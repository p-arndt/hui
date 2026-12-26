<script lang="ts">
  // The menu of a container or a project, from a right click. Anchored to an
  // invisible trigger at the pointer, so x and y are relative to the Docker tab, as in FileMenu.
  import type { Component } from "svelte";
  import FilePenLine from "@lucide/svelte/icons/file-pen-line";
  import Play from "@lucide/svelte/icons/play";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import Square from "@lucide/svelte/icons/square";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import Download from "@lucide/svelte/icons/download";
  import * as DropdownMenu from "$lib/components/ui/dropdown-menu";
  import { isUp } from "$lib/docker";
  import type { Command, Target } from "./commands";

  let {
    target,
    x,
    y,
    open = $bindable(false),
    busy,
    onrun,
    onclose,
  }: {
    target: Target | null;
    x: number;
    y: number;
    open?: boolean;
    /** A command of this container or project is under way: its actions wait. */
    busy: boolean;
    onrun: (cmd: Command) => void;
    /** The menu has closed; focus goes back to the list. */
    onclose: () => void;
  } = $props();

  const hasConfig = $derived(target?.kind === "project" ? target.g.configFiles.length > 0 : false);
</script>

{#snippet item(label: string, Icon: Component, run: () => void, disabled = false)}
  <DropdownMenu.Item {disabled} onSelect={run}>
    <Icon />
    {label}
  </DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root bind:open>
  <DropdownMenu.Trigger
    class="pointer-events-none absolute size-px opacity-0"
    style="left: {x}px; top: {y}px"
    tabindex={-1}
    aria-hidden="true"
  />
  <DropdownMenu.Content class="w-48" align="start" collisionPadding={8} onCloseAutoFocus={(e) => { e.preventDefault(); onclose(); }}>
    {#if target?.kind === "container"}
      {@const c = target.c}
      {@render item("Logs in a tab", ScrollText, () => onrun({ op: "logs" }))}
      {@render item("Open shell", SquareTerminal, () => onrun({ op: "shell" }), c.state !== "running" || busy)}
      <DropdownMenu.Separator />
      {#if isUp(c)}
        {@render item("Stop", Square, () => onrun({ op: "verb", verb: "stop" }), busy)}
      {:else}
        {@render item("Start", Play, () => onrun({ op: "verb", verb: "start" }), busy)}
      {/if}
      {@render item("Restart", RotateCw, () => onrun({ op: "verb", verb: "restart" }), busy)}
    {:else if target?.kind === "project"}
      {@render item("Edit compose file", FilePenLine, () => onrun({ op: "edit" }), !hasConfig)}
      {@render item("Logs in a tab", ScrollText, () => onrun({ op: "compose", kind: "logs" }))}
      <DropdownMenu.Separator />
      {@render item("Update", Download, () => onrun({ op: "compose", kind: "update" }), !hasConfig || busy)}
      {@render item("Start", Play, () => onrun({ op: "compose", kind: "up" }), !hasConfig || busy)}
      {@render item("Restart", RotateCw, () => onrun({ op: "compose", kind: "restart" }), busy)}
      {@render item("Stop", Square, () => onrun({ op: "compose", kind: "stop" }), busy)}
    {/if}
  </DropdownMenu.Content>
</DropdownMenu.Root>
