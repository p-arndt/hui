<script lang="ts">
  // Offered when a save was refused: save as root instead. Asks for a password only if sudo does.
  import { tick } from "svelte";
  import ShieldAlert from "@lucide/svelte/icons/shield-alert";
  import * as Dialog from "$lib/components/ui/dialog";
  import { Button } from "$lib/components/ui/button";
  import { Input } from "$lib/components/ui/input";
  import { Label } from "$lib/components/ui/label";
  import type { SudoSave } from "./sudo-save.svelte";

  let { sudo, alias, onclosed }: { sudo: SudoSave; alias: string; onclosed: () => void } = $props();

  let password = $state("");
  let input = $state<HTMLInputElement | null>(null);
  let saveEl = $state<HTMLElement | null>(null);

  async function submit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    const answer = password;
    password = "";
    await sudo.submit(answer);
    await tick();
    // Both were disabled during the save, which took the focus away.
    if (sudo.open) (input ?? saveEl)?.focus();
  }

  function cancel(): void {
    if (!sudo.busy) password = "";
    sudo.cancel();
  }
</script>

<Dialog.Root bind:open={() => sudo.open, (o) => !o && cancel()}>
  <Dialog.Content
    showCloseButton={false}
    class="sm:max-w-[440px]"
    onOpenAutoFocus={(e) => {
      e.preventDefault();
      saveEl?.focus();
    }}
    onCloseAutoFocus={(e) => {
      e.preventDefault();
      onclosed();
    }}
  >
    <form onsubmit={submit} class="grid gap-4">
      <Dialog.Header>
        <Dialog.Title class="flex items-center gap-2">
          <ShieldAlert class="size-4 text-muted-foreground" />
          Save with sudo?
        </Dialog.Title>
        <Dialog.Description>
          Your account on {alias} may not write <span class="measured break-all">{sudo.path}</span>. sudo can save it as root;
          owner and permissions stay as they are.
        </Dialog.Description>
      </Dialog.Header>

      {#if sudo.needsPassword}
        <div class="grid gap-1.5">
          <Label for="sudo-password" class="text-xs text-muted-foreground">Your password on {alias}</Label>
          <Input
            id="sudo-password"
            class="measured"
            type="password"
            autocomplete="off"
            spellcheck={false}
            disabled={sudo.busy}
            aria-invalid={sudo.error !== null}
            aria-describedby={sudo.error ? "sudo-error" : undefined}
            bind:ref={input}
            bind:value={password}
          />
        </div>
      {/if}
      {#if sudo.error}
        <p id="sudo-error" role="alert" class="text-xs break-words text-bad">{sudo.error}</p>
      {/if}

      <Dialog.Footer class="items-center sm:justify-between">
        <p class="text-xs text-muted-foreground">
          {sudo.needsPassword ? "The password goes to sudo only. Nothing is stored." : ""}
        </p>
        <div class="flex gap-2">
          <Button type="button" variant="outline" disabled={sudo.busy} onclick={cancel}>Cancel</Button>
          <Button type="submit" bind:ref={saveEl} disabled={sudo.busy || (sudo.needsPassword && !password)}>
            {sudo.busy ? "Saving…" : "Save with sudo"}
          </Button>
        </div>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
