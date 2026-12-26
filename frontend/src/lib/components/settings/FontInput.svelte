<script lang="ts">
	// The terminal's font: the monospaced fonts of this computer to pick from, or a name typed in.
	import { onMount } from "svelte";
	import ComboInput from "$lib/components/common/ComboInput.svelte";
	import { fonts } from "$lib/state/fonts.svelte";
	import { cleanFontName, settings } from "$lib/state/settings.svelte";
	import { FONTS } from "./catalog";

	const BUILT_IN = FONTS[0];
	const options = $derived(
		fonts.monospaced.length
			? [BUILT_IN, ...fonts.monospaced.filter((f) => f !== BUILT_IN.value).map((value) => ({ value }))]
			: FONTS,
	);

	// On every visit: a font may have been installed since the last one.
	onMount(() => void fonts.load());
</script>

<ComboInput
	id="terminal-font"
	class="w-72"
	label="Installed fonts"
	note="Or type the name of any installed font into the field."
	value={settings.fontFamily || BUILT_IN.value}
	{options}
	onchange={(name) => {
		// The built-in font is the default, stored as "": picking it by name is no change.
		const font = cleanFontName(name);
		settings.set({ fontFamily: font === BUILT_IN.value ? "" : font });
	}}
/>
