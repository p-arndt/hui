<script lang="ts">
	// The easter egg bunny. It hops along the top edge of the status bar from left to right and
	// notices the mouse: a pointer just ahead of it makes it stop, sit up and wonder ("?"); if
	// the pointer stays, it somersaults over it. Hovering it pets it (hearts), clicking it makes
	// it do a happy twist jump, and it can be picked up by the scruff, carried and thrown: it
	// bounces off the window edges and lands a little dizzy. Halfway it stops once to sniff and
	// leaves a flower behind. After a while it stops caring and hops off. Simple physics per
	// frame; bunny.gone() at the end.
	import { onMount } from "svelte";
	import { bunny } from "$lib/state/bunny.svelte";

	const SIZE = 54;
	/** px/s², tuned for snappy, cartoonish hops. */
	const G = 2600;
	const HOP = { vy: 340, vx: 300 };
	const LEAP_VY = 760;
	const LAND_S = 0.09;
	/** How long it ponders a pointer before jumping over it. */
	const PONDER_S = 1.1;
	/** After this it ignores the mouse and leaves. */
	const ATTENTION_S = 28;

	type Mode = "air" | "ground" | "sit" | "sniff" | "held" | "dizzy";
	type Jump = "hop" | "leap" | "binky" | "thrown";
	/** Where the bunny was taken: pointer offset from its top left, and whether it was dragged. */
	type Grab = { dx: number; dy: number; x0: number; y0: number; moved: boolean };
	type Fx = { id: number; x: number; y: number; dx: number; size: number; hue: number };

	// What is drawn.
	let x = $state(-SIZE);
	let h = $state(0);
	let rot = $state(0);
	let sx = $state(1);
	let sy = $state(1);
	let twist = $state(1);
	let ears = $state(0);
	let bubble = $state<string | null>(null);
	let ground = $state(window.innerHeight - 30);
	let puffs = $state<Fx[]>([]);
	let sparks = $state<Fx[]>([]);
	let hearts = $state<Fx[]>([]);
	let flower = $state<Fx | null>(null);
	let held = $state(false);

	let seq = 0;
	let pointer: { x: number; y: number } | null = null;
	/** Smoothed pointer velocity in px/s, for throwing. */
	let pvx = 0;
	let pvy = 0;
	let lastMove = 0;
	let grab: Grab | null = null;
	/** A grab that just ended, for the next frame to act on (a click or a throw). */
	let letGo: Grab | null = null;

	/** Adds a short-lived effect particle to one of the lists and drops it after ms. */
	function emit(kind: "puffs" | "sparks" | "hearts", item: Partial<Fx>, ms: number): void {
		const f: Fx = { id: seq++, x: 0, y: 0, dx: 0, size: 8, hue: 0, ...item };
		const set = (fn: (l: Fx[]) => Fx[]) => {
			if (kind === "puffs") puffs = fn(puffs);
			else if (kind === "sparks") sparks = fn(sparks);
			else hearts = fn(hearts);
		};
		set((l) => [...l, f]);
		setTimeout(() => set((l) => l.filter((p) => p.id !== f.id)), ms);
	}

	function dust(n: number, spread: number): void {
		for (let i = 0; i < n; i++) {
			emit("puffs", { x: x + SIZE / 2, y: ground, dx: (i - (n - 1) / 2) * spread, size: 6 + Math.random() * 5 }, 700);
		}
	}

	function heart(burst = false): void {
		const dx = (Math.random() - 0.5) * (burst ? 80 : 20);
		emit("hearts", { x: x + SIZE * (0.35 + Math.random() * 0.5), y: ground - h - SIZE * 0.9, dx }, 1200);
	}

	/** The top of the status bar, so the bunny hops on it like on a floor. */
	function measureGround(): void {
		const bar = document.querySelector("footer");
		ground = bar ? bar.getBoundingClientRect().top : window.innerHeight;
	}

	onMount(() => {
		measureGround();
		const onMove = (e: PointerEvent) => {
			const now = performance.now();
			if (pointer && lastMove) {
				const d = Math.max(4, now - lastMove) / 1000;
				pvx = pvx * 0.5 + ((e.clientX - pointer.x) / d) * 0.5;
				pvy = pvy * 0.5 + ((e.clientY - pointer.y) / d) * 0.5;
			}
			lastMove = now;
			pointer = { x: e.clientX, y: e.clientY };
			if (grab && Math.hypot(e.clientX - grab.x0, e.clientY - grab.y0) > 5) grab.moved = true;
		};
		const onLeave = () => (pointer = null);
		const onUp = () => {
			letGo = grab;
			grab = null;
		};
		window.addEventListener("pointermove", onMove);
		window.addEventListener("pointerup", onUp);
		window.addEventListener("pointercancel", onUp);
		document.documentElement.addEventListener("pointerleave", onLeave);
		window.addEventListener("resize", measureGround);

		let mode: Mode = "ground";
		let jump: Jump = "hop";
		let vx = 0;
		let vy = 0;
		let airT = 0;
		let airDur = 1;
		let groundT = LAND_S; // ready to hop right away
		let landSquash = 0;
		let sitT = 0;
		let awayT = 0;
		let petT = 0;
		let petting = false;
		let sniffT = 0;
		let sniffed = false;
		let sparkT = 0;
		let heldT = 0;
		let dizzyT = 0;
		let T = 0;
		let last = 0;
		let frame = 0;

		const launch = (kind: Jump, upward: number, forward: number) => {
			mode = "air";
			jump = kind;
			vy = upward;
			vx = forward;
			airT = 0;
			airDur = (2 * upward) / G;
			bubble = kind === "leap" ? "!" : null;
		};

		const step = (now: number) => {
			const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
			last = now;
			T += dt;
			const bored = T > ATTENTION_S;
			const front = x + SIZE;
			const p = bored ? null : pointer;
			// A pointer a little ahead of the bunny, low enough to be in its way.
			const near = !!p && p.x > x + SIZE * 0.6 && p.x - front < 140 && p.y > ground - 170 && p.y < ground + 24;
			const over = !!p && p.x > x + 4 && p.x < front - 4 && p.y > ground - h - SIZE + 6 && p.y < ground - h;

			if (grab?.moved && mode !== "held") {
				mode = "held";
				held = true;
				heldT = 0;
				twist = 1;
			}
			if (letGo) {
				const g = letGo;
				letGo = null;
				if (mode === "held") {
					// Thrown: off it goes with the pointer's speed.
					held = false;
					const clamp = (v: number, a: number) => Math.max(-a, Math.min(a, v));
					launch("thrown", clamp(-pvy, 1300), clamp(pvx, 1600));
					bubble = Math.hypot(pvx, pvy) > 900 ? "wheee" : null;
					T = Math.min(T, ATTENTION_S - 10); // it sticks around a little longer after that
				} else if (!g.moved && mode !== "air") {
					launch("binky", 620, 40);
					for (let i = 0; i < 7; i++) heart(true);
					dust(4, 12);
				}
			}

			if (mode === "air") {
				airT += dt;
				x += vx * dt;
				h += vy * dt;
				vy -= G * dt;
				const t = Math.min(1, airT / airDur);
				if (jump === "leap") {
					rot = 360 * (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
					sparkT += dt;
					if (sparkT > 0.025) {
						sparkT = 0;
						const jitter = () => (Math.random() - 0.5) * 18;
						emit("sparks", { x: x + SIZE / 2 + jitter(), y: ground - h - SIZE / 2 + jitter(), hue: Math.random() * 360 }, 900);
					}
				} else if (jump === "thrown") {
					rot += vx * dt * 0.6;
					// The window edges bounce it back in.
					const right = window.innerWidth - SIZE;
					if (x < 0 || x > right) {
						x = x < 0 ? 0 : right;
						vx = -vx * 0.5;
						dust(3, 10);
					}
					if (ground - h - SIZE < 0) {
						h = ground - SIZE;
						vy = -Math.abs(vy) * 0.3;
					}
				} else if (jump === "binky") {
					// A mid-air twist: it turns round and back.
					twist = Math.cos(t * Math.PI * 2);
					rot = Math.sin(t * Math.PI * 2) * 12;
				} else {
					rot = Math.max(-12, Math.min(12, -vy * 0.03));
				}
				const stretch = Math.min(0.16, Math.abs(vy) / 2600);
				sy = 1 + stretch;
				sx = 1 - stretch * 0.7;
				ears = vy > 0 ? 30 : -16;
				if (h <= 0 && vy < 0 && jump === "thrown" && vy < -700) {
					// Hit the floor hard: one bounce.
					h = 0;
					vy = -vy * 0.35;
					vx *= 0.6;
					dust(5, 14);
				} else if (h <= 0 && vy < 0) {
					h = 0;
					rot = 0;
					twist = 1;
					mode = "ground";
					groundT = 0;
					landSquash = jump === "hop" ? 0.18 : 0.32;
					dust(jump === "hop" ? 3 : 7, jump === "hop" ? 10 : 15);
					if (jump === "leap") bubble = null;
					if (jump === "thrown") {
						mode = "dizzy";
						dizzyT = 0;
						bubble = "💫";
					}
				}
			} else if (mode === "ground") {
				groundT += dt;
				const q = Math.min(1, groundT / LAND_S);
				const s = Math.sin(Math.PI * q) * landSquash;
				sy = 1 - s;
				sx = 1 + s * 0.8;
				ears = -18 * (1 - q);
				if (groundT >= LAND_S) {
					if (x > window.innerWidth + SIZE) return bunny.gone();
					if (over || near) {
						mode = "sit";
						sitT = 0;
						awayT = 0;
					} else if (!sniffed && !bored && x > window.innerWidth * 0.4) {
						mode = "sniff";
						sniffT = 0;
						sniffed = true;
					} else {
						launch("hop", HOP.vy, bored ? HOP.vx * 1.7 : HOP.vx);
					}
				}
			} else if (mode === "sit") {
				// Sitting up, ears perked, looking at whatever is in front of it.
				ears = 34 + Math.sin(T * 14) * 4;
				rot = -6;
				if (over) {
					if (!petting) bunny.pets++;
					petting = true;
					sy = 0.9 + Math.sin(T * 10) * 0.02;
					sx = 1.06;
					bubble = "♥";
					petT += dt;
					if (petT > 0.16) {
						petT = 0;
						heart();
					}
					sitT = 0;
				} else {
					petting = false;
					sy += (1.04 - sy) * 0.2;
					sx += (0.98 - sx) * 0.2;
					if (near && p) {
						bubble = "?";
						sitT += dt;
						awayT = 0;
						if (sitT > PONDER_S) {
							// Over the pointer: aim to land well past it.
							const dist = Math.max(140, p.x + 80 - x);
							launch("leap", LEAP_VY, dist / ((2 * LEAP_VY) / G));
						}
					} else {
						awayT += dt;
						if (awayT > 0.25) launch("hop", HOP.vy, HOP.vx);
					}
				}
			} else if (mode === "held") {
				// Dangling by the scruff: it follows the pointer and swings with its movement.
				heldT += dt;
				if (pointer && grab) {
					x = pointer.x - grab.dx;
					h = Math.max(0, ground - SIZE - (pointer.y - grab.dy));
				}
				if (performance.now() - lastMove > 60) {
					pvx *= 0.85;
					pvy *= 0.85;
				}
				rot = Math.max(-35, Math.min(35, pvx * 0.03)) + Math.sin(T * 6) * 4;
				ears = -28;
				sy = 1.12;
				sx = 0.92;
				bubble = heldT < 1.2 ? "!?" : heldT < 3.5 ? "…" : "put me down";
			} else if (mode === "dizzy") {
				dizzyT += dt;
				rot = Math.sin(dizzyT * 12) * 10 * (1 - dizzyT);
				ears = -10;
				sy = 0.95;
				sx = 1.05;
				if (dizzyT > 1) launch("hop", HOP.vy, HOP.vx);
			} else {
				// Sniffing the ground; a flower comes up where it sniffed.
				sniffT += dt;
				rot = 8 + Math.sin(sniffT * 30) * 2;
				ears = -6 + Math.sin(sniffT * 9) * 6;
				sy = 0.94;
				sx = 1.04;
				bubble = sniffT < 0.5 ? "…" : "✿";
				if (sniffT > 0.5 && !flower) {
					flower = { id: seq++, x: x + SIZE + 4, y: ground, dx: 0, size: 18, hue: 300 + Math.random() * 60 };
				}
				if (sniffT > 1.1) launch("hop", HOP.vy, HOP.vx);
			}
			frame = requestAnimationFrame(step);
		};
		frame = requestAnimationFrame(step);

		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onUp);
			document.documentElement.removeEventListener("pointerleave", onLeave);
			window.removeEventListener("resize", measureGround);
		};
	});

	const lift = $derived(Math.min(1, h / 110));
</script>

<div class="bunny-stage" aria-hidden="true">
	{#if flower}
		<span class="flower" style:left="{flower.x}px" style:top="{flower.y}px" style:--h={flower.hue}>✿</span>
	{/if}

	<span
		class="shadow"
		style:left="{x + SIZE * 0.15}px"
		style:top="{ground - 4}px"
		style:width="{SIZE * 0.7}px"
		style:opacity={0.35 * (1 - lift * 0.7)}
		style:transform="scaleX({1 - lift * 0.5})"
	></span>

	{#each puffs as f (f.id)}
		<span class="puff" style:left="{f.x}px" style:top="{f.y}px" style:--dx="{f.dx}px" style:--s="{f.size}px"></span>
	{/each}
	{#each sparks as f (f.id)}
		<span class="spark" style:left="{f.x}px" style:top="{f.y}px" style:--h={f.hue}>✦</span>
	{/each}
	{#each hearts as f (f.id)}
		<span class="heart" style:left="{f.x}px" style:top="{f.y}px" style:--dx="{f.dx}px">♥</span>
	{/each}

	{#if bubble}
		{#key bubble}
			<span class="bubble" style:left="{x + SIZE * 0.62}px" style:top="{ground - h - SIZE - 22}px">{bubble}</span>
		{/key}
	{/if}

	<!-- The bunny itself takes the pointer: hovering pets it, a click makes it jump for joy, and
	     dragging carries it (thrown on release). -->
	<div
		class={["bunny", { held }]}
		role="presentation"
		style:left="{x}px"
		style:top="{ground - SIZE}px"
		style:width="{SIZE}px"
		style:height="{SIZE}px"
		style:transform="translateY({-h}px) rotate({rot}deg) scale({sx * twist}, {sy})"
		onpointerdown={(e) => {
			e.preventDefault();
			grab = { dx: e.clientX - x, dy: e.clientY - (ground - h - SIZE), x0: e.clientX, y0: e.clientY, moved: false };
			// Keep the moves coming while it is carried fast, even off the bunny.
			if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
		}}
	>
		<svg viewBox="0 0 64 64" width={SIZE} height={SIZE}>
			<!-- ears pivot at the head: back on the way up, forward on landing, perked when curious -->
			<g style:transform="rotate({ears}deg)" style:transform-origin="38px 24px">
				<path d="M33 24 C27 12 27 2 32 1 C37 0 39 12 38 23 Z" class="fur" />
				<path d="M33 21 C30 12 30 5 32 4 C35 4 36 12 36 21 Z" class="pink" />
			</g>
			<g style:transform="rotate({ears * 0.7 - 12}deg)" style:transform-origin="42px 25px">
				<path d="M40 24 C38 11 41 2 46 3 C51 4 48 15 44 25 Z" class="fur" />
				<path d="M41 21 C40 12 42 6 45 6 C48 7 46 14 43 21 Z" class="pink" />
			</g>
			<ellipse cx="27" cy="44" rx="19" ry="14" class="fur" />
			<ellipse cx="19" cy="49" rx="10" ry="9" class="fur" />
			<circle cx="8" cy="41" r="5.5" class="tail" />
			<circle cx="42" cy="33" r="12" class="fur" />
			<circle cx="47" cy="31" r="2.1" class="eye" />
			<circle cx="47.7" cy="30.3" r="0.7" fill="white" />
			<ellipse cx="53.4" cy="35" rx="1.8" ry="1.4" class="nose" />
			<circle cx="44" cy="37" r="2.6" class="cheek" />
			<ellipse cx="36" cy="56.5" rx="6" ry="3" class="fur" />
			<ellipse cx="16" cy="57" rx="8" ry="3.2" class="fur" />
		</svg>
	</div>
</div>

<style>
	.bunny-stage {
		position: fixed;
		inset: 0;
		z-index: 70;
		pointer-events: none;
		overflow: hidden;
	}
	.bunny {
		position: absolute;
		pointer-events: auto;
		cursor: grab;
		touch-action: none;
		transform-origin: 50% 100%;
		filter: drop-shadow(0 2px 3px oklch(0% 0 0 / 25%));
		will-change: transform, left;
	}
	.bunny.held {
		cursor: grabbing;
		transform-origin: 50% 0;
	}
	.bunny svg {
		overflow: visible;
	}
	.fur {
		fill: oklch(97% 0.01 80);
		stroke: oklch(35% 0.02 60);
		stroke-width: 1.6;
		stroke-linejoin: round;
	}
	.pink {
		fill: oklch(83% 0.08 10);
	}
	.tail {
		fill: white;
		stroke: oklch(35% 0.02 60);
		stroke-width: 1.4;
	}
	.eye {
		fill: oklch(22% 0.02 60);
	}
	.nose {
		fill: oklch(70% 0.14 10);
	}
	.cheek {
		fill: oklch(80% 0.1 15 / 55%);
	}
	.shadow {
		position: absolute;
		height: 7px;
		border-radius: 50%;
		background: oklch(0% 0 0);
		filter: blur(2px);
	}
	.bubble {
		position: absolute;
		min-width: 22px;
		padding: 1px 6px;
		border-radius: 10px 10px 10px 2px;
		background: oklch(98% 0.01 80);
		color: oklch(30% 0.03 20);
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		text-align: center;
		box-shadow: 0 2px 6px oklch(0% 0 0 / 25%);
		animation: pop 180ms cubic-bezier(0.3, 1.6, 0.5, 1);
	}
	.puff {
		position: absolute;
		width: var(--s);
		height: var(--s);
		margin: calc(var(--s) / -2) 0 0 calc(var(--s) / -2);
		border-radius: 50%;
		background: oklch(85% 0.02 80 / 80%);
		animation: puff 650ms ease-out forwards;
	}
	.spark {
		position: absolute;
		font-size: 12px;
		line-height: 1;
		color: oklch(85% 0.17 var(--h));
		text-shadow: 0 0 6px oklch(85% 0.17 var(--h) / 80%);
		animation: spark 850ms ease-out forwards;
	}
	.heart {
		position: absolute;
		font-size: 15px;
		line-height: 1;
		color: oklch(70% 0.2 10);
		text-shadow: 0 0 8px oklch(70% 0.2 10 / 60%);
		animation: heart 1150ms ease-out forwards;
	}
	.flower {
		position: absolute;
		margin: -18px 0 0 -6px;
		font-size: 18px;
		line-height: 1;
		color: oklch(78% 0.15 var(--h));
		transform-origin: 50% 100%;
		animation: grow 500ms cubic-bezier(0.3, 1.6, 0.5, 1) both;
	}
	@keyframes pop {
		from {
			transform: scale(0.3);
			opacity: 0;
		}
	}
	@keyframes grow {
		from {
			transform: scale(0);
		}
	}
	@keyframes puff {
		from {
			transform: translate(0, 0) scale(0.4);
			opacity: 0.9;
		}
		to {
			transform: translate(var(--dx), -10px) scale(1.6);
			opacity: 0;
		}
	}
	@keyframes spark {
		from {
			transform: translateY(0) scale(1) rotate(0deg);
			opacity: 1;
		}
		to {
			transform: translateY(14px) scale(0.2) rotate(140deg);
			opacity: 0;
		}
	}
	@keyframes heart {
		0% {
			transform: translate(0, 0) scale(0.5);
			opacity: 0;
		}
		15% {
			opacity: 1;
			transform: translate(calc(var(--dx) * 0.2), -8px) scale(1.1);
		}
		100% {
			transform: translate(var(--dx), -60px) scale(0.8);
			opacity: 0;
		}
	}
</style>
