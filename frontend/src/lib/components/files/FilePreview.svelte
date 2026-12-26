<script lang="ts">
  // The open file: a header with its actions, then the editor, the image, a loading state, or why
  // it can't be shown here.
  import { fade } from "svelte/transition";
  import Copy from "@lucide/svelte/icons/copy";
  import Download from "@lucide/svelte/icons/download";
  import ScrollText from "@lucide/svelte/icons/scroll-text";
  import SquareArrowOutUpRight from "@lucide/svelte/icons/square-arrow-out-up-right";
  import SquarePen from "@lucide/svelte/icons/square-pen";
  import SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import { Badge } from "$lib/components/ui/badge";
  import { Button } from "$lib/components/ui/button";
  import { Kbd } from "$lib/components/ui/kbd";
  import { Skeleton } from "$lib/components/ui/skeleton";
  import * as ToggleGroup from "$lib/components/ui/toggle-group";
  import IconButton from "$lib/components/common/IconButton.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import type CodeEditor from "./CodeEditor.svelte";
  import FollowView from "./FollowView.svelte";
  import ImagePreview from "./ImagePreview.svelte";
  import { absTime, humanSize, parentPath, relTime, type TreeNode } from "./format";
  import { fileIcon } from "./icons";
  import type { ShownImage } from "./image";

  let {
    alias,
    node,
    text,
    error,
    image,
    source,
    loading,
    dirty = $bindable(false),
    saving,
    truncated,
    following,
    onsave,
    onsource,
    oncopy,
    ondownload,
    onopenremote,
    onfollow,
    onpopout,
  }: {
    alias: string;
    node: TreeNode;
    text: string | null;
    error: string | null;
    /** The file as a picture; with text as well when it is an SVG. */
    image: ShownImage | null;
    /** Show that SVG's text instead of the picture. */
    source: boolean;
    loading: boolean;
    dirty?: boolean;
    saving: boolean;
    /** text is only the end of the file. */
    truncated: boolean;
    /** Following the file live instead of showing its text. */
    following: boolean;
    onsave: (text: string, quiet?: boolean) => Promise<void>;
    /** Switches an SVG between picture and source, given the editor's current text. */
    onsource: (on: boolean, text: string) => void;
    oncopy: () => void;
    ondownload: () => void;
    onopenremote: () => void;
    onfollow: (on: boolean) => void;
    onpopout: () => void;
  } = $props();

  // Loaded while the first file is still on its way.
  const editorModule = import("./CodeEditor.svelte");
  let editor = $state<ReturnType<typeof CodeEditor> | null>(null);

  /** Saves the editor's text; rejects when saving failed. quiet: as auto save does. */
  export function save(quiet = false): Promise<void> {
    return editor?.save(quiet) ?? Promise.resolve();
  }

  export function focus(): void {
    if (!showImage) editor?.focus();
  }

  const Icon = $derived(fileIcon(node.name));

  const showImage = $derived(image !== null && !source);
  /** The URL of an image the webview could not decode. */
  let broken = $state<string | null>(null);

  const reason = $derived(
    error === "binary file"
      ? "This looks like a binary file."
      : error?.includes("512 KiB")
        ? "It is larger than 512 KiB — open it in the terminal editor instead."
        : error === "image is larger than 20 MiB"
          ? "The image is larger than 20 MiB. Download it to look at it."
          : error,
  );
</script>

{#snippet cannotOpen(why: string | null)}
  <div class="grid h-full place-items-center p-8 text-center" in:fade={{ duration: 120 }}>
    <div class="max-w-xs">
      <Icon class="mx-auto size-8 text-muted-foreground/60" strokeWidth={1.25} />
      <p class="mt-3 text-sm">Can't open this here</p>
      <p class="mt-1 text-xs text-muted-foreground">{why}</p>
      <div class="mt-4 flex justify-center gap-2">
        <Button size="sm" variant="secondary" onclick={onopenremote}>
          <SquareTerminal /> Open in {settings.editor}
        </Button>
        <Button size="sm" variant="secondary" onclick={ondownload}><Download /> Download</Button>
      </div>
    </div>
  </div>
{/snippet}

<div class="relative flex h-9 shrink-0 items-center gap-2 px-3 before:absolute before:inset-x-3 before:bottom-0 before:h-px before:bg-foreground/6">
  <Icon class="size-3.5 shrink-0 text-muted-foreground" />
  <span class="truncate text-[13px] font-medium">{node.name}</span>
  {#if dirty}
    <span class="size-2 shrink-0 rounded-full bg-signal" title="Unsaved changes"></span>
  {/if}
  <span class="measured hidden truncate text-[11px] text-muted-foreground [direction:rtl] lg:inline">
    <bdo dir="ltr">{parentPath(node.path)}</bdo>
  </span>
  <div class="ml-auto flex shrink-0 items-center gap-1">
    {#if following}
      <Badge variant="signal" class="measured mr-1 text-[10px]" title="Running {settings.followCommand} on {alias}">LIVE</Badge>
    {:else if truncated}
      <Badge class="measured mr-1 text-[10px]" title="The file is larger than 512 KiB: this is its end, read-only. Follow it or download it for the rest.">LAST 512 KiB</Badge>
    {:else if settings.vimMode && text !== null && !showImage}
      <Badge class="measured mr-1 text-[10px]" title="Vim mode — :w saves. Turn it off in Settings.">VIM</Badge>
    {/if}
    {#if image && text !== null && !following}
      <!-- The setter drops the empty value that a click on the active item sends. -->
      <ToggleGroup.Root
        type="single"
        size="sm"
        class="mr-1"
        aria-label="View"
        bind:value={() => (source ? "source" : "image"), (v) => v && onsource(v === "source", editor?.text() ?? text)}
      >
        <ToggleGroup.Item value="image" class="h-6 text-xs">Image</ToggleGroup.Item>
        <ToggleGroup.Item value="source" class="h-6 text-xs">Source</ToggleGroup.Item>
      </ToggleGroup.Root>
    {/if}
    <span class="measured mr-2 hidden text-[11px] text-muted-foreground xl:inline" title={absTime(node.entry.modTime)}>
      {humanSize(node.entry.size)} · {relTime(node.entry.modTime)}
    </span>
    <IconButton
      label={following ? "Stop following" : dirty ? "Save before following" : `Follow (${settings.followCommand})`}
      aria-pressed={following}
      class={following ? "bg-accent text-foreground" : undefined}
      disabled={dirty}
      onclick={() => onfollow(!following)}
    >
      <ScrollText class="size-3.5" />
    </IconButton>
    {#if following}
      <IconButton label="Open in its own tab" onclick={onpopout}><SquareArrowOutUpRight class="size-3.5" /></IconButton>
    {/if}
    <IconButton label="Copy path" onclick={oncopy}><Copy class="size-3.5" /></IconButton>
    <IconButton label="Download" onclick={ondownload}><Download class="size-3.5" /></IconButton>
    <IconButton label="Open in {settings.editor} on the server" onclick={onopenremote}>
      <SquareTerminal class="size-3.5" />
    </IconButton>
    {#if !following && !truncated && !(image && text === null)}
      <Button size="sm" class="ml-1" disabled={!dirty || saving} onclick={() => void save().catch(() => {})}>
        <SquarePen class="size-3.5" />
        {saving ? "Saving…" : "Save"}
        <Kbd class="ml-1 hidden border-transparent bg-transparent text-[10px] text-current opacity-60 sm:inline-flex">Ctrl+S</Kbd>
      </Button>
    {/if}
  </div>
</div>

<div class="relative min-h-0 flex-1">
  {#if following}
    <div class="absolute inset-0" in:fade={{ duration: 120 }}>
      <FollowView {alias} path={node.path} />
    </div>
  {:else if loading}
    <!-- Delayed, so a file that arrives quickly does not flash a skeleton first. -->
    <div class="space-y-1.5 p-4" aria-hidden="true" in:fade={{ delay: 150, duration: 120 }}>
      {#each [60, 82, 40, 70, 55, 90, 35] as w, i (i)}
        <Skeleton class="h-3" style="width: {w}%" />
      {/each}
    </div>
  {:else if error}
    {@render cannotOpen(reason)}
  {:else}
    {#if text !== null}
      <!-- Hidden rather than removed behind an SVG's picture: it holds the unsaved edits. -->
      <div class={["absolute inset-0", showImage && "invisible"]} in:fade={{ duration: 120 }}>
        {#await editorModule then { default: Editor }}
          <Editor
            bind:this={editor}
            value={text}
            filename={node.name}
            vimMode={settings.vimMode}
            autoSave={settings.autoSave}
            fontSize={settings.fontSize}
            readOnly={truncated}
            ondirty={(d) => (dirty = d)}
            {onsave}
          />
        {/await}
      </div>
    {/if}
    {#if image && showImage}
      {#if broken === image.url}
        {@render cannotOpen("The image is damaged, or in a format that can't be shown.")}
      {:else}
        <ImagePreview {image} name={node.name} onbroken={() => (broken = image.url)} />
      {/if}
    {/if}
  {/if}
</div>
