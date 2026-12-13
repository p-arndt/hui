<script lang="ts">
	import KeyRoundIcon from "@lucide/svelte/icons/key-round";
	import * as Dialog from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import { Input } from "$lib/components/ui/input";
	import { Label } from "$lib/components/ui/label";
	import { ws } from "$lib/state/workspace.svelte";

	const head = $derived(ws.authQueue[0] ?? null);
	let answers = $state<string[]>([]);

	// A new prompt at the head of the queue gets a fresh answer buffer.
	$effect(() => {
		answers = (head?.questions ?? []).map(() => "");
	});

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (!head) return;
		void ws.answerAuth([...answers], false);
	}

	function cancel() {
		void ws.answerAuth([], true);
	}
</script>

<Dialog.Root
	open={head !== null}
	onOpenChange={(o) => {
		if (!o) cancel();
	}}
>
	<Dialog.Content showCloseButton={false} class="sm:max-w-[420px]">
		{#if head}
			<form onsubmit={submit} class="grid gap-4">
				<Dialog.Header>
					<Dialog.Title class="flex items-center gap-2">
						<KeyRoundIcon class="size-4 text-muted-foreground" />
						{#if head.local}
							<span>Unlock key for <span class="measured">{head.jump ? `${head.user}@${head.host}` : head.alias}</span></span>
						{:else}
							<span>Sign in to <span class="measured">{head.jump ? `${head.user}@${head.host}` : head.alias}</span></span>
						{/if}
					</Dialog.Title>
					<!-- Behind a ProxyJump the bastion asks first; it must not look like the target. -->
					{#if head.host}
						<p class="text-xs text-muted-foreground">
							{#if head.jump}
								Jump host on the way to <span class="measured">{head.alias}</span>
							{:else}
								<span class="measured">{head.user}@{head.host}</span>
							{/if}
						</p>
					{/if}
					<!-- Only the SSH engine sets local, so a server asking the same words never gets this line. -->
					{#if head.local}
						<Dialog.Description>
							This passphrase unlocks a key on this computer. It is never sent to the server.
						</Dialog.Description>
					{:else}
						<!-- A server can word its question like a key prompt; this says where the answer goes. -->
						<p class="text-xs text-muted-foreground">The server is asking. Your answers are sent to it.</p>
					{/if}
					{#if head.name || head.instruction}
						<Dialog.Description class="grid gap-1">
							{#if head.name}<span class="text-ink-2">{head.name}</span>{/if}
							{#if head.instruction}<span>{head.instruction}</span>{/if}
						</Dialog.Description>
					{/if}
				</Dialog.Header>

				{#each head.questions ?? [] as q, i (i)}
					<div class="grid gap-1.5">
						<Label for="auth-q-{i}" class="text-xs text-muted-foreground">{q.text}</Label>
						<Input
							id="auth-q-{i}"
							class="measured"
							type={q.echo ? "text" : "password"}
							autocomplete="off"
							spellcheck={false}
							autofocus={i === 0}
							bind:value={answers[i]}
						/>
					</div>
				{/each}

				<Dialog.Footer class="items-center sm:justify-between">
					<p class="text-xs text-muted-foreground">
						Nothing is stored. One prompt covers every shell, file and tunnel on this host.
					</p>
					<div class="flex gap-2">
						<Button type="button" variant="outline" onclick={cancel}>Cancel</Button>
						<Button type="submit">{head.local ? "Unlock" : "Sign in"}</Button>
					</div>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
