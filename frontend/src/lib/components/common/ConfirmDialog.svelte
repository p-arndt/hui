<script lang="ts">
	// Asks before something that can't be undone. Cancel has focus, so Enter is the safe answer.
	import type { Snippet } from "svelte";
	import * as AlertDialog from "$lib/components/ui/alert-dialog";
	import { Button } from "$lib/components/ui/button";

	let {
		open,
		title,
		children,
		confirmLabel = "Delete",
		busyLabel = "Deleting…",
		busy = false,
		onconfirm,
		oncancel,
	}: {
		open: boolean;
		title: string;
		children: Snippet;
		confirmLabel?: string;
		busyLabel?: string;
		busy?: boolean;
		onconfirm: () => void;
		oncancel: () => void;
	} = $props();

	let cancelEl = $state<HTMLButtonElement | null>(null);
</script>

<AlertDialog.Root {open} onOpenChange={(o) => !o && oncancel()}>
	<AlertDialog.Content
		class="sm:max-w-[420px]"
		onOpenAutoFocus={(e) => {
			e.preventDefault();
			cancelEl?.focus();
		}}
	>
		<AlertDialog.Header>
			<AlertDialog.Title>{title}</AlertDialog.Title>
			<AlertDialog.Description>{@render children()}</AlertDialog.Description>
		</AlertDialog.Header>
		<AlertDialog.Footer>
			<AlertDialog.Cancel bind:ref={cancelEl} variant="ghost" size="sm">Cancel</AlertDialog.Cancel>
			<!-- A plain button: the dialog stays open while the action runs. -->
			<Button variant="destructive" size="sm" disabled={busy} onclick={onconfirm}>
				{busy ? busyLabel : confirmLabel}
			</Button>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
