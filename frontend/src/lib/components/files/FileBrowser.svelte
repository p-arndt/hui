<script lang="ts">
  // A VS Code style explorer for one host: the tree on the left, the selected file in an
  // editor on the right. State and file operations live in Explorer and OpenFile.
  import { onDestroy, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import * as Dialog from "$lib/components/ui/dialog";
  import * as Resizable from "$lib/components/ui/resizable";
  import { Button } from "$lib/components/ui/button";
  import ConfirmDialog from "$lib/components/common/ConfirmDialog.svelte";
  import { onFilesDropped } from "$lib/events";
  import { ws, type Tab } from "$lib/state/workspace.svelte";
  import { settings } from "$lib/state/settings.svelte";
  import ConflictDialog from "./ConflictDialog.svelte";
  import ExplorerHeader from "./ExplorerHeader.svelte";
  import FileMenu from "./FileMenu.svelte";
  import FilePreview from "./FilePreview.svelte";
  import FileTree from "./FileTree.svelte";
  import FolderSummary from "./FolderSummary.svelte";
  import SudoDialog from "./SudoDialog.svelte";
  import { Explorer } from "./explorer.svelte";
  import { parentPath, type TreeNode } from "./format";
  import { OpenFile } from "./open-file.svelte";

  let { tab, active }: { tab: Tab; active: boolean } = $props();

  /** Coming back to a tab after this long refreshes its listing. */
  const STALE_MS = 10_000;

  // The alias of a tab never changes; untrack says so and keeps these one instance per tab.
  const alias = untrack(() => tab.alias);
  const file = new OpenFile(alias, { onsaved: (node) => void explorer.list(parentPath(node.path)) });
  const explorer = new Explorer(alias, {
    onroot: (path) => ws.setPath(tab.id, path),
    onselect: (node) => file.follow(node),
  });

  // Fetched ahead, so the first file does not wait for the editor's code.
  void import("./CodeEditor.svelte");

  // Releases the picture on show.
  onDestroy(() => file.close());

  let hostEl = $state<HTMLDivElement | null>(null);
  let tree = $state<ReturnType<typeof FileTree> | null>(null);
  let preview = $state<ReturnType<typeof FilePreview> | null>(null);

  // First activation lists the start folder; coming back later refreshes a stale listing.
  // A path set from outside (status bar, palette, a shell's "files here") re-roots.
  let started = false;
  $effect(() => {
    if (!active) return;
    untrack(() => {
      if (!started) {
        started = true;
        // With a file to show, that opens the folder.
        if (!tab.reveal) void explorer.openRoot(tab.path ?? "");
      } else if (Date.now() - explorer.loadedAt > STALE_MS) {
        void explorer.refresh();
      }
    });
  });
  $effect(() => {
    const p = tab.path;
    untrack(() => {
      if (started && p && p !== explorer.root) void explorer.openRoot(p);
    });
  });

  // A file named from outside (a compose file from the Docker tab) is selected in its folder.
  $effect(() => {
    const path = tab.reveal;
    if (!path || !active) return;
    untrack(() => {
      ws.revealed(tab.id);
      void show(path);
    });
  });

  async function show(path: string): Promise<void> {
    const dir = parentPath(path);
    if (explorer.root !== dir) await explorer.openRoot(dir);
    explorer.select(path);
    if (!explorer.selectedNode) toast.error(`${path} is not there`);
  }

  let menu = $state<{ open: boolean; x: number; y: number; node: TreeNode | null }>({
    open: false,
    x: 0,
    y: 0,
    node: null,
  });

  function openMenu(node: TreeNode | null, ev: MouseEvent): void {
    ev.preventDefault();
    if (node) explorer.select(node.path);
    const r = hostEl?.getBoundingClientRect();
    menu = { open: true, x: ev.clientX - (r?.left ?? 0), y: ev.clientY - (r?.top ?? 0), node };
  }

  // With auto save on, moving to another file saves this one instead of asking
  // (pre, so the unsaved-changes dialog never flashes). A file it may not write needs the user.
  $effect.pre(() => {
    if (file.pending && settings.autoSave && !file.denied) void resolvePending("autosave");
  });

  async function resolvePending(action: "save" | "autosave" | "discard" | "cancel"): Promise<void> {
    const path = await file.resolvePending(action, (quiet) => preview?.save(quiet) ?? Promise.resolve());
    if (path) explorer.select(path);
  }

  async function confirmDelete(): Promise<void> {
    await explorer.confirmDelete();
    tree?.focus();
  }

  // Files dragged from the OS onto a data-file-drop-target of this explorer are uploaded there.
  $effect(() =>
    onFilesDropped((e) => {
      if (e.alias === alias) void explorer.uploadPaths(e.dir, e.paths);
    }),
  );
</script>

<div bind:this={hostEl} class="relative flex h-full min-h-0 flex-col bg-work">
  <Resizable.PaneGroup direction="horizontal" class="min-h-0 flex-1">
    <Resizable.Pane defaultSize={34} minSize={20} maxSize={60} class="flex min-w-0 flex-col bg-chrome/40">
      <ExplorerHeader {explorer} {alias} />
      <FileTree
        bind:this={tree}
        {explorer}
        {alias}
        onmenu={openMenu}
        onpeek={(node) => (node.isDir ? explorer.prefetch(node.path) : file.prefetch(node))}
      />
    </Resizable.Pane>

    <Resizable.Handle />

    <Resizable.Pane defaultSize={66} class="flex min-w-0 flex-col">
      {#if file.node}
        {@const node = file.node}
        <FilePreview
          bind:this={preview}
          bind:dirty={file.dirty}
          {alias}
          {node}
          text={file.text}
          error={file.error}
          image={file.image}
          source={file.source}
          loading={file.loading}
          saving={file.saving}
          truncated={file.truncated}
          following={file.following}
          onsave={file.save}
          onsource={(on, text) => file.showSource(on, text)}
          oncopy={() => explorer.copyPath(node.path)}
          ondownload={() => void explorer.download(node)}
          onopenremote={() => void ws.openEditor(alias, node.path)}
          onfollow={(on) => (on ? (file.following = true) : file.load(node))}
          onpopout={() => {
            file.load(node);
            void ws.openFollow(alias, node.path);
          }}
        />
      {:else}
        {@const dir = explorer.selectedNode?.isDir ? explorer.selectedNode.path : explorer.root}
        <FolderSummary
          {dir}
          entries={explorer.visible(dir) ?? null}
          onshell={() => void ws.openShell(alias, dir)}
          onupload={() => void explorer.pickUpload(dir, false)}
          onnewfolder={() => void explorer.startCreate(dir)}
        />
      {/if}
    </Resizable.Pane>
  </Resizable.PaneGroup>

  <FileMenu {explorer} {alias} onfollow={(node) => file.startFollow(node)} bind:open={menu.open} x={menu.x} y={menu.y} node={menu.node} />
</div>

<Dialog.Root open={file.pending !== null} onOpenChange={(o) => !o && void resolvePending("cancel")}>
  <Dialog.Content class="sm:max-w-[440px]">
    <Dialog.Header>
      <Dialog.Title>Save changes to {file.node?.name}?</Dialog.Title>
      <Dialog.Description>Your edits are not on {alias} yet. Without saving they are lost.</Dialog.Description>
    </Dialog.Header>
    <Dialog.Footer>
      <Button size="sm" variant="ghost" onclick={() => void resolvePending("cancel")}>Cancel</Button>
      <Button size="sm" variant="secondary" onclick={() => void resolvePending("discard")}>Don't save</Button>
      <!-- svelte-ignore a11y_autofocus -->
      <Button size="sm" autofocus onclick={() => void resolvePending("save")}>Save</Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>

<SudoDialog sudo={file.sudo} {alias} onclosed={() => preview?.focus()} />

<ConflictDialog conflict={explorer.conflict} onchoose={(c) => explorer.conflict?.resolve(c)} />

<ConfirmDialog
  open={explorer.toDelete !== null}
  title="Delete {explorer.toDelete?.name}?"
  busy={explorer.deleting}
  oncancel={() => (explorer.toDelete = null)}
  onconfirm={() => void confirmDelete()}
>
  <span class="measured">{explorer.toDelete?.path}</span>
  {explorer.toDelete?.isDir ? "and everything inside it" : ""} will be deleted on {alias}. This cannot be undone.
</ConfirmDialog>
