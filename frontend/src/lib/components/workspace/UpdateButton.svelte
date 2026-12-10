<script lang="ts">
	// The title bar's update chip (only while an update is available) and the update dialog,
	// which the chip, the toast, the palette and the settings all open.
	import ArrowDownToLineIcon from "@lucide/svelte/icons/arrow-down-to-line";
	import LoaderIcon from "@lucide/svelte/icons/loader-circle";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { updater } from "$lib/state/updater.svelte";

	const PHASE_TEXT = {
		checking: "Checking for updates…",
		installing: "Downloading and verifying the update…",
		restarting: "Restarting…",
	} as const;

	const description = $derived.by(() => {
		if (updater.phase) return PHASE_TEXT[updater.phase];
		if (updater.status?.installed) return `hui ${updater.available} is installed. Restart hui to finish updating.`;
		if (updater.available) {
			return `Version ${updater.available} is available (you have ${updater.version}). Installing it restarts hui. Open shells and file transfers are closed.`;
		}
		return updater.message || (updater.error ? "Could not check for updates." : "");
	});

	const blockWhileBusy = (e: Event) => updater.busy && e.preventDefault();
</script>

{#if updater.available && !updater.open}
	<Button
		size="sm"
		variant="outline"
		class="shrink-0 border-signal/50 bg-signal-soft text-foreground [--wails-draggable:no-drag] hover:border-signal hover:bg-signal-soft"
		title="Version {updater.available} is available"
		onclick={() => (updater.open = true)}
	>
		<ArrowDownToLineIcon />
		Update {updater.available}
	</Button>
{/if}

<!-- One layer above other dialogs: it also opens from the settings, whose portal mounts later
     and would otherwise cover it at the same z-index. -->
<Dialog.Root bind:open={updater.open}>
	<Dialog.Content
		class="z-[60] sm:max-w-[440px]"
		overlayClass="z-[60]"
		showCloseButton={!updater.busy}
		onInteractOutside={blockWhileBusy}
		onEscapeKeydown={blockWhileBusy}
	>
		<Dialog.Header>
			<Dialog.Title>Software update</Dialog.Title>
			<Dialog.Description class="flex items-start gap-2">
				{#if updater.busy}<LoaderIcon class="mt-0.5 size-4 shrink-0 animate-spin" />{/if}
				<span>{description}</span>
			</Dialog.Description>
		</Dialog.Header>
		{#if updater.error}
			<p role="alert" class="rounded-md border border-bad/30 bg-bad-soft px-2.5 py-2 text-xs break-words text-bad">
				{updater.error}
			</p>
		{/if}
		{#if updater.available && !updater.busy}
			<Dialog.Footer>
				<Button variant="ghost" onclick={() => (updater.open = false)}>Later</Button>
				<Button onclick={() => void updater.install()}>
					{updater.status?.installed ? "Restart" : "Install and restart"}
				</Button>
			</Dialog.Footer>
		{/if}
	</Dialog.Content>
</Dialog.Root>
