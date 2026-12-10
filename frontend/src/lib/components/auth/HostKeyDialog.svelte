<script lang="ts">
	import ShieldQuestionMarkIcon from "@lucide/svelte/icons/shield-question-mark";
	import CopyIcon from "@lucide/svelte/icons/copy";
	import CheckIcon from "@lucide/svelte/icons/check";
	import * as AlertDialog from "$lib/components/ui/alert-dialog";
	import { Button } from "$lib/components/ui/button";
	import { ws } from "$lib/state/workspace.svelte";

	const hk = $derived(ws.hostKey);
	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copy() {
		if (!hk) return;
		try {
			await navigator.clipboard.writeText(hk.fingerprint);
			copied = true;
			clearTimeout(copyTimer);
			copyTimer = setTimeout(() => (copied = false), 1500);
		} catch {
			/* clipboard unavailable: the fingerprint is still selectable */
		}
	}

	// Cancel has focus when the dialog opens; trusting a key is the deliberate step.
	function focusCancel(e: Event) {
		e.preventDefault();
		document.getElementById("hostkey-cancel")?.focus();
	}
</script>

<AlertDialog.Root
	open={hk !== null}
	onOpenChange={(o) => {
		if (!o) ws.dismissHostKey();
	}}
>
	<AlertDialog.Content onOpenAutoFocus={focusCancel} class="sm:max-w-[440px]">
		<AlertDialog.Header>
			<AlertDialog.Title class="flex items-center gap-2">
				<ShieldQuestionMarkIcon class="size-4 text-muted-foreground" />
				<span>Trust <span class="measured">{hk?.hostname ?? ""}</span>?</span>
			</AlertDialog.Title>
			<AlertDialog.Description>
				This is the first connection to <span class="measured text-foreground">{hk?.hostname ?? ""}</span>
				(alias <span class="measured">{hk?.alias ?? ""}</span>). hui has no host key on record for it.
				Compare the fingerprint with a trusted source, for example
				<code class="measured text-xs text-ink-2">ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub</code>
				on the server.
			</AlertDialog.Description>
		</AlertDialog.Header>

		<div class="flex items-start gap-2 rounded-md border bg-background px-2.5 py-2">
			<div class="grid min-w-0 flex-1 gap-1">
				<span class="text-xs text-muted-foreground">{hk?.keyType ?? ""}</span>
				<code class="measured text-xs leading-relaxed break-all text-ink-2 select-text">{hk?.fingerprint ?? ""}</code>
			</div>
			<Button variant="ghost" size="icon-sm" class="shrink-0 text-muted-foreground" aria-label="Copy fingerprint" title="Copy fingerprint" onclick={copy}>
				{#if copied}<CheckIcon />{:else}<CopyIcon />{/if}
			</Button>
		</div>

		<AlertDialog.Footer>
			<AlertDialog.Cancel id="hostkey-cancel" onclick={() => ws.dismissHostKey()}>Cancel</AlertDialog.Cancel>
			<AlertDialog.Action onclick={() => void ws.trustHostKey()}>Trust and connect</AlertDialog.Action>
		</AlertDialog.Footer>
	</AlertDialog.Content>
</AlertDialog.Root>
