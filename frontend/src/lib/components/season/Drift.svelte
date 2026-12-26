<script lang="ts">
	// Snow, petals, fireflies or leaves drifting through the element this sits in. It belongs behind
	// that element's content, and never in front of a glass card: a card blurs what is behind it, so
	// something moving there would have it blurred again on every frame.
	import { drifts, newParticle, particleCount, step, type DriftKind, type Particle, type Season } from "$lib/season";
	import { season } from "$lib/state/season.svelte";
	import { settings } from "$lib/state/settings.svelte";

	/** Slow drifting looks the same at 30 frames a second, for half the work. */
	const FRAME_MS = 1000 / 31;
	/** Matches the canvas's fade below, so the drift stops only once it is out of sight. */
	const FADE_MS = 900;
	/** Share of the height over which particles fade in at the top and out at the bottom. */
	const EDGE = { top: 0.15, bottom: 0.12 };
	/** Beyond this the flakes are no crisper, only dearer. */
	const MAX_DPR = 1.5;

	const COLORS: Record<"dark" | "light", Record<DriftKind, string[]>> = {
		dark: {
			snow: ["#ffffff"],
			petal: ["#f7b6cc", "#fbd3e0", "#f29bb9"],
			mote: ["#ffe08a"],
			leaf: ["#d9772b", "#c2492a", "#e0a63a"],
		},
		light: {
			snow: ["#8ea6c8"],
			petal: ["#ec8fb0", "#f3aac4", "#e2769c"],
			mote: ["#d99a1c"],
			leaf: ["#d9772b", "#b8432a", "#cf9528"],
		},
	};

	const density = $derived(settings.seasonal === "subtle" ? 0.5 : 1);

	let canvas = $state<HTMLCanvasElement>();
	let width = $state(0);
	let height = $state(0);

	/** Drawn into the particles rather than laid over the canvas: a CSS mask costs a pass on every frame. */
	function edgeFade(y: number, h: number): number {
		return Math.max(0, Math.min(1, y / (h * EDGE.top), (h - y) / (h * EDGE.bottom)));
	}

	function draw(g: CanvasRenderingContext2D, p: Particle, kind: DriftKind, colors: string[], t: number, fade: number): void {
		g.fillStyle = colors[Math.floor(p.tint * colors.length)];
		if (kind === "snow") {
			g.globalAlpha = fade * (0.25 + p.tint * 0.45);
			g.beginPath();
			g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
			g.fill();
			return;
		}
		if (kind === "mote") {
			const glow = fade * Math.max(0, Math.sin(t * p.spin + p.phase));
			// On paper a halo reads as a notification badge, so by day only the speck is drawn.
			if (settings.theme === "dark") {
				g.globalAlpha = glow * 0.1;
				for (const spread of [4.5, 2.6]) {
					g.beginPath();
					g.arc(p.x, p.y, p.size * spread, 0, Math.PI * 2);
					g.fill();
				}
			}
			g.globalAlpha = glow * 0.85;
			g.beginPath();
			g.arc(p.x, p.y, p.size, 0, Math.PI * 2);
			g.fill();
			return;
		}
		g.save();
		g.translate(p.x, p.y);
		g.rotate(t * p.spin * 0.6 + p.phase);
		// Seen from the edge and from the front in turn, as a tumbling leaf is.
		g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(t * p.spin + p.phase)));
		g.globalAlpha = fade * 0.6;
		g.beginPath();
		if (kind === "petal") {
			g.ellipse(0, 0, p.size, p.size * 0.62, 0, 0, Math.PI * 2);
		} else {
			g.moveTo(-p.size, 0);
			g.quadraticCurveTo(0, -p.size * 0.85, p.size, 0);
			g.quadraticCurveTo(0, p.size * 0.85, -p.size, 0);
		}
		g.fill();
		g.restore();
	}

	function run(el: HTMLCanvasElement, now: Season, w: number, h: number, colors: string[]): () => void {
		const g = el.getContext("2d");
		if (!g) return () => {};
		const dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
		el.width = Math.round(w * dpr);
		el.height = Math.round(h * dpr);
		g.scale(dpr, dpr);
		const particles = Array.from({ length: Math.round(particleCount(now, w, h) * density) }, () => newParticle(now, w, h));
		const { kind } = drifts[now];
		let last = performance.now();
		let frame = requestAnimationFrame(function tick(ms) {
			frame = requestAnimationFrame(tick);
			if (ms - last < FRAME_MS) return;
			// A window that was hidden for a while carries on where it was instead of jumping.
			const dt = Math.min(0.1, (ms - last) / 1000);
			last = ms;
			g.globalAlpha = 1;
			g.clearRect(0, 0, w, h);
			for (const p of particles) {
				step(p, now, ms / 1000, dt, w, h);
				const fade = edgeFade(p.y, h);
				if (fade > 0) draw(g, p, kind, colors, ms / 1000, fade);
			}
		});
		return () => cancelAnimationFrame(frame);
	}

	let moving = $state(true);
	$effect(() => {
		if (season.awake) {
			moving = true;
			return;
		}
		const t = setTimeout(() => (moving = false), FADE_MS);
		return () => clearTimeout(t);
	});

	$effect(() => {
		const now = season.current;
		if (!canvas || !now || !moving || width < 1 || height < 1) return;
		const theme = settings.theme === "dark" ? "dark" : "light";
		return run(canvas, now, width, height, COLORS[theme][drifts[now].kind]);
	});
</script>

{#if season.current && !season.still}
	<div class="drift" aria-hidden="true" bind:clientWidth={width} bind:clientHeight={height}>
		<canvas bind:this={canvas} class={{ asleep: !season.awake }}></canvas>
	</div>
{/if}

<style>
	/* A layer of its own. Without one WebKit paints the canvas into the layer below, and blurs the
	 * whole backdrop art again for every frame. */
	.drift {
		will-change: transform;
		position: absolute;
		inset: 0;
		z-index: -1;
		overflow: hidden;
		pointer-events: none;
	}
	/* One layer for all that lies over the drift; else WebKit gives every row in it a layer of its own. */
	.drift ~ :global(*) {
		will-change: opacity;
	}
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		transition: opacity 900ms ease;
	}
	canvas.asleep {
		opacity: 0;
	}
	@starting-style {
		canvas {
			opacity: 0;
		}
	}
</style>
