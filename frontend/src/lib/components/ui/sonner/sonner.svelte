<script lang="ts">
	import { mode } from 'mode-watcher';
	import { Toaster as Sonner, type ToasterProps as SonnerProps } from 'svelte-sonner';
	import Loader2Icon from '@lucide/svelte/icons/loader-2';
	import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
	import OctagonXIcon from '@lucide/svelte/icons/octagon-x';
	import InfoIcon from '@lucide/svelte/icons/info';
	import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';

	let { ...restProps }: SonnerProps = $props();
</script>

<Sonner
	theme={mode.current}
	class="toaster group"
	offset={40}
	style="--normal-bg: var(--color-paper-2); --normal-text: var(--color-ink); --normal-border: transparent; --success-bg: var(--color-paper-2); --success-text: var(--color-ink); --success-border: transparent; --error-bg: var(--color-paper-2); --error-text: var(--color-ink); --error-border: transparent; --info-bg: var(--color-paper-2); --info-text: var(--color-ink); --info-border: transparent; --warning-bg: var(--color-paper-2); --warning-text: var(--color-ink); --warning-border: transparent; --border-radius: 10px; font-family: var(--font-body);"
	toastOptions={{
		classes: {
			toast: 'cn-toast shadow-(--shadow-float)!',
			title: 'text-[13px] font-medium',
			description: 'text-[12px] text-muted-foreground'
		}
	}}
	{...restProps}
>
	{#snippet loadingIcon()}
		<Loader2Icon class="size-4 animate-spin" />
	{/snippet}
	{#snippet successIcon()}
		<CircleCheckIcon class="size-4 text-ok" />
	{/snippet}
	{#snippet errorIcon()}
		<OctagonXIcon class="size-4 text-bad" />
	{/snippet}
	{#snippet infoIcon()}
		<InfoIcon class="size-4 text-signal-text" />
	{/snippet}
	{#snippet warningIcon()}
		<TriangleAlertIcon class="size-4 text-warn" />
	{/snippet}
</Sonner>
