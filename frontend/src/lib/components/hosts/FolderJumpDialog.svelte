<script lang="ts">
	// Sets the jump host a folder lends its hosts: every host in it that sets no ProxyJump or
	// ProxyCommand of its own goes through it. hop's store keeps it, so plain ssh agrees.
	import { untrack } from "svelte";
	import { ws } from "$lib/state/workspace.svelte";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import * as FieldUI from "$lib/components/ui/field";
	import LoaderIcon from "@lucide/svelte/icons/loader-circle";
	import { folderJump, jumpProblem } from "./jump";

	let { folder = $bindable() }: { folder: string | null } = $props();

	let value = $state("");
	let busy = $state(false);
	const current = $derived(folder ? folderJump(ws.folderJumps, folder) : "");
	const problem = $derived(jumpProblem(value));
	const invalid = $derived(problem !== "");

	$effect(() => {
		if (folder === null) return;
		untrack(() => {
			value = current;
			busy = false;
		});
	});

	async function save(jump: string, ev?: Event) {
		ev?.preventDefault();
		if (busy || folder === null || jumpProblem(jump)) return;
		const name = folder;
		busy = true;
		const ok = await ws.setFolderJump(name, jump.trim());
		busy = false;
		// Closed and reopened for another folder meanwhile: that dialog is not this save's to close.
		if (ok && folder === name) folder = null;
	}
</script>

<Dialog.Root open={folder !== null} onOpenChange={(o) => !o && (folder = null)}>
	<Dialog.Content class="gap-4 p-5 sm:max-w-[420px]">
		<Dialog.Header>
			<Dialog.Title>Jump host for {folder}</Dialog.Title>
		</Dialog.Header>
		<form class="flex flex-col gap-4" onsubmit={(e) => save(value, e)} novalidate>
			<FieldUI.Field class="gap-1.5" data-invalid={invalid || undefined}>
				<FieldUI.Label for="folder-jump" class="text-xs font-normal text-muted-foreground">ProxyJump</FieldUI.Label>
				<Input
					id="folder-jump"
					class="measured"
					bind:value
					placeholder="bastion"
					autocapitalize="off"
					spellcheck={false}
					autofocus
					list="folder-jump-hosts"
					aria-invalid={invalid || undefined}
				/>
				<!-- Suggests the saved hosts; any [user@]host[:port] works too. -->
				<datalist id="folder-jump-hosts">
					{#each ws.hosts as h (h.alias)}<option value={h.alias}></option>{/each}
				</datalist>
				{#if invalid}
					<FieldUI.Error class="text-[11px]">{problem}</FieldUI.Error>
				{:else}
					<FieldUI.Description class="text-[11px]">
						A host alias or [user@]host[:port]. Hosts in this folder without their own ProxyJump or ProxyCommand
						connect through it; a host's own ProxyJump wins, and "none" there connects directly.
					</FieldUI.Description>
				{/if}
			</FieldUI.Field>
			<div class="flex gap-2">
				{#if current}
					<Button variant="ghost" size="sm" type="button" disabled={busy} onclick={() => save("")}>Remove</Button>
				{/if}
				<div class="ml-auto flex gap-2">
					<Button variant="ghost" size="sm" type="button" onclick={() => (folder = null)}>Cancel</Button>
					<Button type="submit" size="sm" disabled={busy || invalid}>
						{#if busy}<LoaderIcon class="animate-spin" />Saving…{:else}Save{/if}
					</Button>
				</div>
			</div>
		</form>
	</Dialog.Content>
</Dialog.Root>
