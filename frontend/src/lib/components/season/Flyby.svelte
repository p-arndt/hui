<script lang="ts">
	// Now and then something crosses the window: a bird, geese heading south in autumn, a sleigh at
	// Christmas. Rare on purpose, so it stays a small surprise.
	import { isChristmas } from "$lib/season";
	import { season } from "$lib/state/season.svelte";

	const MINUTE = 60_000;
	const FIRST: [number, number] = [0.5 * MINUTE, 1.5 * MINUTE];
	const NEXT: [number, number] = [5 * MINUTE, 11 * MINUTE];

	type Flight = { kind: "bird" | "geese" | "sleigh"; top: number; mirrored: boolean };
	let flight = $state<Flight | null>(null);
	let flown = false;

	$effect(() => {
		const now = season.current;
		if (!now || !season.awake || season.still || flight) return;
		const [min, max] = flown ? NEXT : FIRST;
		const t = setTimeout(
			() => {
				flown = true;
				flight = {
					kind: now === "autumn" ? "geese" : now === "winter" && isChristmas(new Date()) ? "sleigh" : "bird",
					top: 8 + Math.random() * 14,
					mirrored: Math.random() < 0.5,
				};
			},
			min + Math.random() * (max - min),
		);
		return () => clearTimeout(t);
	});

	/** The V behind the leading goose: how far back and how far off the line each one flies. */
	const GEESE = [
		[0, 0],
		[17, -9],
		[17, 9],
		[34, -18],
		[34, 18],
	];
</script>

{#snippet bird(delay: number)}
	<g class="wing far" style:animation-delay="{delay}ms"><path d="M15 9 C12 2 7 0 3 1 C6 4 8 7 11 10 Z" /></g>
	<path class="body" d="M2 10 L7 9 C11 5.5 18 5 22 7.5 C23 6 25.5 6 26.5 7.6 L29.5 8.6 L26.4 9.6 C24 13 15 14.5 9 11.5 L3 12.5 Z" />
	<path class="belly" d="M25.6 9.9 C23 12.8 16 13.6 11 11.9 C16 12 21 11 23.5 8.6 Z" />
	<circle class="eye" cx="25" cy="7.9" r="0.7" />
	<g class="wing" style:animation-delay="{delay}ms"><path d="M18 9 C15 1 9 -2 4 -1 C7 3 9 7 13 10.5 Z" /></g>
{/snippet}

{#if flight && season.current}
	<div class={["sky", season.current, { mirrored: flight.mirrored }]} aria-hidden="true">
		<div class={["flight", flight.kind]} style:top="{flight.top}%" onanimationend={(e) => e.target === e.currentTarget && (flight = null)}>
			<div class="bob">
				{#if flight.kind === "sleigh"}
					<svg viewBox="0 -4 78 28" width="94" height="34">
						{#each [56, 40] as x (x)}
							<g transform="translate({x} 0)">
								<path class="deer" d="M1 10 C4 8 9 8 12 9 L15 4 L19 5.5 L18.5 7.5 L16 8 L14 13 L18 17 L16.5 18 L11 14 L5 14 L1 19 L-0.5 18 L2 13 Z" />
								<path class="antler" d="M15.5 4 L14 0.5 M14.7 2 L12.4 1 M16 4 L17.5 0.5 M16.8 2 L19 1.4" />
							</g>
						{/each}
						<circle class="glow" cx="75.4" cy="6" r="1.3" />
						<path class="rein" d="M26 11 C36 13 50 11 68 9" />
						<path class="sack" d="M4 11 C2 4 8 1 11 4 C14 5 14 9 13 12 Z" />
						<path class="coat" d="M14 13 C13 7 16 5 18.5 5 C21.5 5 23 8 22.5 13 Z" />
						<circle class="face" cx="19" cy="3.6" r="2.3" />
						<path class="coat" d="M16.4 3 C16.5 -0.5 19 -1.5 20.5 -0.6 C19.8 0.4 21 1.6 21.4 2.6 Z" />
						<path class="sleigh-body" d="M2 10 C4 11 6 12 12 12 L22 12 C25 12 26 9 26 7 C29 9 28 17 23 17 L7 17 C3 17 2 13 2 10 Z" />
						<path class="runner" d="M4 20.5 L25 20.5 C28.5 20.5 29.5 18.5 29 16.5 M9 17 L9 20.5 M21 17 L21 20.5" />
					</svg>
				{:else if flight.kind === "geese"}
					<svg viewBox="-38 -22 72 52" width="80" height="58">
						{#each GEESE as [back, off], i (i)}
							<g transform="translate({-back} {off}) scale(0.55)">{@render bird(i * -110)}</g>
						{/each}
					</svg>
				{:else}
					<svg viewBox="0 -5 32 22" width="32" height="22">{@render bird(0)}</svg>
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.sky {
		position: absolute;
		inset: 0;
		z-index: 10;
		overflow: hidden;
		pointer-events: none;
		--body: #6fa8dc;
		--wing: #4d86bd;
		--belly: #f6e3c5;
	}
	.sky.mirrored {
		transform: scaleX(-1);
	}
	.sky.summer {
		--body: #e9eef2;
		--wing: #a9b6c2;
		--belly: #ffffff;
	}
	.sky.autumn {
		--body: #8d7a66;
		--wing: #6d5c4c;
		--belly: #cfc0ae;
	}
	.sky.winter {
		--body: #7d6b5d;
		--wing: #65564a;
		--belly: #e0632f;
	}
	svg {
		display: block;
		overflow: visible;
		filter: drop-shadow(0 1px 1.5px rgb(0 0 0 / 0.35));
	}
	.flight {
		position: absolute;
		left: 0;
		animation: cross 12s linear both;
	}
	.flight.geese {
		animation-duration: 19s;
	}
	.flight.sleigh {
		animation-duration: 15s;
	}
	.bob {
		animation: bob 2.6s ease-in-out infinite alternate;
	}
	.body {
		fill: var(--body);
	}
	.belly {
		fill: var(--belly);
	}
	.eye {
		fill: #26221f;
	}
	.wing {
		fill: var(--wing);
		transform-origin: 14px 9.5px;
		animation: flap 260ms ease-in-out infinite alternate;
	}
	.wing.far {
		fill: var(--body);
	}
	.geese .wing {
		animation-duration: 420ms;
	}
	.deer {
		fill: #9a6b43;
	}
	.antler {
		fill: none;
		stroke: #c9a47c;
		stroke-width: 0.8;
		stroke-linecap: round;
	}
	.glow {
		fill: #ff4b3e;
		filter: drop-shadow(0 0 2px #ff4b3e);
	}
	.rein {
		fill: none;
		stroke: #d8b25a;
		stroke-width: 0.6;
	}
	.sack {
		fill: #a97c4d;
	}
	.coat {
		fill: #d23b34;
	}
	.face {
		fill: #f8e6da;
	}
	.sleigh-body {
		fill: #a52a2a;
	}
	.runner {
		fill: none;
		stroke: #d8b25a;
		stroke-width: 1.2;
		stroke-linecap: round;
	}
	@keyframes cross {
		from {
			transform: translateX(-110px);
		}
		to {
			transform: translateX(calc(100vw + 20px));
		}
	}
	@keyframes bob {
		from {
			transform: translateY(-9px) rotate(-3deg);
		}
		to {
			transform: translateY(9px) rotate(3deg);
		}
	}
	@keyframes flap {
		from {
			transform: scaleY(1);
		}
		to {
			transform: scaleY(-0.65);
		}
	}
</style>
