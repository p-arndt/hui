<script lang="ts">
	// The highlight of a menu. It glides to the focused item instead of jumping from row to row. Goes inside
	// the menu's content, which has to be positioned; app.css then turns the items' own highlight off.
	const follow = (glide: HTMLElement) => {
		const menu = glide.parentElement!;
		const move = (e: FocusEvent) => {
			const item = (e.target as HTMLElement).closest<HTMLElement>("[role^='menuitem']");
			// A destructive item keeps its own red highlight.
			if (!item || item.dataset.variant === "destructive") return hide();
			// Out of sight it has no place to glide from, so it appears right where it is needed. The menu itself
			// gets the focus for a moment between two items; the highlight has not faded by then.
			const appears = getComputedStyle(glide).opacity === "0";
			if (appears) glide.style.transitionProperty = "opacity";
			glide.style.height = `${item.offsetHeight}px`;
			glide.style.transform = `translateY(${item.offsetTop}px)`;
			glide.style.opacity = "1";
			if (appears) {
				void glide.offsetHeight;
				glide.style.transitionProperty = "";
			}
		};
		const hide = () => {
			glide.style.opacity = "0";
		};
		menu.addEventListener("focusin", move);
		menu.addEventListener("focusout", hide);
		return () => {
			menu.removeEventListener("focusin", move);
			menu.removeEventListener("focusout", hide);
		};
	};
</script>

<span
	class="menu-glide pointer-events-none absolute inset-x-1 top-0 rounded-lg bg-foreground/9 opacity-0 shadow-(--shadow-raise) transition-[transform,height,opacity] duration-(--dur-short) ease-out"
	aria-hidden="true"
	{@attach follow}
></span>
