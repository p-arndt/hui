<script lang="ts">
	// The picker's own small window, over whatever app is in front: type, Enter, and the main window
	// comes up on that host. It only shows what the main window sends and tells Go what was picked.
	import { onMount } from "svelte";
	import SearchIcon from "@lucide/svelte/icons/search";
	import SquareTerminalIcon from "@lucide/svelte/icons/square-terminal";
	import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
	import FileTextIcon from "@lucide/svelte/icons/file-text";
	import ContainerIcon from "@lucide/svelte/icons/container";
	import { DesktopService } from "$bindings/hui/services/index";
	import HostIcon from "$lib/components/common/HostIcon.svelte";
	import { Kbd } from "$lib/components/ui/kbd";
	import { askPickerData, onPickerData, onPickerShown } from "$lib/events";
	import { pickerResults, type PickerItem } from "$lib/picker";

	const TAB_ICONS = { shell: SquareTerminalIcon, files: FolderOpenIcon, editor: FileTextIcon, docker: ContainerIcon };

	let items = $state.raw<PickerItem[]>([]);
	let query = $state("");
	let selected = $state(0);
	let input = $state<HTMLInputElement | null>(null);
	let list = $state<HTMLElement | null>(null);
	const results = $derived(pickerResults(items, query));

	onMount(() => {
		const offs = [
			onPickerShown(() => {
				query = "";
				selected = 0;
				input?.focus();
				askPickerData();
			}),
			onPickerData((d) => {
				items = d.items;
				const root = document.documentElement;
				root.classList.toggle("dark", d.look.dark);
				root.toggleAttribute("data-os2", d.look.os2);
				root.dataset.background = d.look.background;
			}),
		];
		// The first show can come before this page has loaded.
		askPickerData();
		input?.focus();
		return () => offs.forEach((off) => off());
	});

	$effect(() => {
		void results;
		list?.querySelector(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" });
	});

	function pick(item: PickerItem | undefined, mode: "" | "shell" | "files" = "") {
		if (item) void DesktopService.Open({ alias: item.alias, tab: mode ? "" : (item.tab ?? ""), mode });
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.isComposing) return;
		const down = e.key === "ArrowDown" || (e.ctrlKey && (e.key === "n" || e.key === "j"));
		const up = e.key === "ArrowUp" || (e.ctrlKey && (e.key === "p" || e.key === "k"));
		if (down) selected = Math.max(0, Math.min(selected + 1, results.length - 1));
		else if (up) selected = Math.max(selected - 1, 0);
		else if (e.key === "Enter") pick(results[selected], e.ctrlKey || e.metaKey ? "files" : e.shiftKey ? "shell" : "");
		else if (e.key === "Escape") void DesktopService.HidePicker();
		else return;
		e.preventDefault();
	}
</script>

<svelte:window onkeydown={onKeydown} oncontextmenu={(e) => e.preventDefault()} />

<div class="flex h-screen flex-col overflow-hidden bg-popover text-sm text-foreground">
	<div class="relative flex shrink-0 items-center gap-3 px-4 after:absolute after:inset-x-4 after:bottom-0 after:h-px after:bg-foreground/6">
		<SearchIcon class="size-4 shrink-0 text-muted-foreground" />
		<input
			bind:this={input}
			bind:value={query}
			data-palette-input
			role="combobox"
			aria-expanded="true"
			aria-controls="picker-results"
			aria-activedescendant={results.length ? `picker-${selected}` : undefined}
			aria-label="Search hosts and open tabs"
			placeholder="Go to a host or an open tab…"
			spellcheck="false"
			autocomplete="off"
			class="h-13 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
			oninput={() => (selected = 0)}
		/>
	</div>

	<div bind:this={list} id="picker-results" role="listbox" aria-label="Results" class="min-h-0 flex-1 scroll-py-8 overflow-y-auto px-1.5 pb-1.5">
		{#each results as item, index (item.tab ?? `host:${item.alias}`)}
			{@const active = index === selected}
			{#if index === 0 || results[index - 1].kind !== item.kind}
				<div class="section-label px-2.5 pt-3 pb-1" role="presentation">{item.kind}</div>
			{/if}
			<button
				type="button"
				role="option"
				id="picker-{index}"
				tabindex={-1}
				aria-selected={active}
				data-index={index}
				class={["flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px]", active ? "bg-hover text-foreground" : "text-ink-2"]}
				onmousemove={() => (selected = index)}
				onclick={() => pick(item)}
			>
				{#if item.tabKind}
					{@const Icon = TAB_ICONS[item.tabKind]}
					<Icon class="size-4 shrink-0 text-muted-foreground" />
				{:else}
					<HostIcon status={item.status} class="size-4" />
				{/if}
				<span class="min-w-0 shrink truncate">{item.label}</span>
				<span class="measured min-w-0 flex-1 truncate text-xs text-muted-foreground">{item.detail}</span>
			</button>
		{:else}
			<p class="px-3 py-10 text-center text-[13px] text-muted-foreground">
				{query ? `Nothing matches “${query}”.` : "No hosts yet."}
			</p>
		{/each}
	</div>

	<div class="relative flex shrink-0 items-center gap-4 px-4 py-2 text-xs text-muted-foreground before:absolute before:inset-x-4 before:top-0 before:h-px before:bg-foreground/6">
		<span class="flex items-center gap-1.5"><Kbd>↵</Kbd> go there</span>
		<span class="flex items-center gap-1.5"><Kbd>⇧ ↵</Kbd> new shell</span>
		<span class="flex items-center gap-1.5"><Kbd>Ctrl ↵</Kbd> files</span>
		<span class="ml-auto flex items-center gap-1.5"><Kbd>esc</Kbd> back</span>
	</div>
</div>
