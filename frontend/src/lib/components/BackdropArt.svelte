<script lang="ts">
	import type { Art } from '$lib/appearance';
	import {
		ART_HEIGHT,
		ART_WIDTH,
		clouds,
		contourLines,
		ribbons,
		ridges,
		sparks,
		stars,
		waves
	} from '$lib/backdrop-art';
	import { settings } from '$lib/state/settings.svelte';
	import { SCENES } from './art/scenes';

	let { variant, class: klass = '' }: { variant: Art | 'custom'; class?: string } = $props();

	// Several instances are on screen (backdrop + settings previews); gradient ids must not clash.
	const uid = $props.id();
	const id = (name: string) => `${uid}-${name}`;

	const lines = contourLines();
	const ridgePaths = ridges();
	const ribbonPaths = ribbons();
	const starList = stars();
	const wavePaths = waves();
	const cloudList = clouds();
	const sparkList = sparks();

	type Glow = [color: string, opacity: number];
	type Glow2 = [color: string, opacity: number, color2: string, opacity2: number];
	interface Palette {
		contours: { sky: string[]; sun: Glow2; tide: Glow; line: string[]; lineOpacity: number };
		aurora: { sky: string[]; haze: Glow; star: string; starOpacity: number; ribbons: string[]; ribbonOpacity: number; blend: string };
		dusk: { sky: string[]; sun: Glow2; star: string; starOpacity: number; ridges: string[] };
		tide: { sky: string[]; sun: Glow2; waves: string[]; crest: string; crestOpacity: number };
		nebula: { sky: string[]; clouds: string[]; cloudOpacity: number; blend: string; star: string; starOpacity: number };
		ember: { sky: string[]; fire: Glow2; spark: string[]; sparkSize: number };
	}

	/** The same scenes in two lights: night on graphite, day on paper. Shapes never change. */
	const DARK: Palette = {
		contours: {
			sky: ['#16301f', '#112622', '#0c1714'],
			sun: ['#b8f03c', 0.42, '#7fcf4a', 0.14],
			tide: ['#3fb8a4', 0.22],
			line: ['#8fe0c8', '#d4f78a', '#eaffc0'],
			lineOpacity: 1
		},
		aurora: {
			sky: ['#0b1628', '#0c1320', '#0d1117'],
			haze: ['#2dd4bf', 0.16],
			star: '#e8f0ff',
			starOpacity: 1,
			ribbons: ['#5eead4', '#b8f03c', '#a78bfa', '#38bdf8'],
			ribbonOpacity: 0.4,
			blend: 'screen'
		},
		dusk: {
			sky: ['#2a1a3a', '#6b3a4a', '#c9774a', '#3a2238', '#140f1a'],
			sun: ['#ffd08a', 0.9, '#ff9e5e', 0.35],
			star: '#fff4e6',
			starOpacity: 0.7,
			ridges: ['#4a2c52', '#372343', '#271a33', '#1a1324', '#110d17']
		},
		tide: {
			sky: ['#0d2233', '#14465a', '#07141c'],
			sun: ['#7dd3fc', 0.5, '#2dd4bf', 0.12],
			waves: ['#123a4a', '#0f3140', '#0c2835', '#0a202b', '#081923', '#06131b'],
			crest: '#a5f3fc',
			crestOpacity: 0.35
		},
		nebula: {
			sky: ['#1a1033', '#110b22', '#0b0816'],
			clouds: ['#c026d3', '#7c3aed', '#db2777', '#4f46e5', '#a855f7', '#ec4899', '#6366f1'],
			cloudOpacity: 0.45,
			blend: 'screen',
			star: '#f5e8ff',
			starOpacity: 1
		},
		ember: {
			sky: ['#1c0c0a', '#2a110c', '#120807'],
			fire: ['#f97316', 0.55, '#dc2626', 0.22],
			spark: ['#fff1c2', '#fbbf24', '#f97316'],
			sparkSize: 2.2
		}
	};
	// By day: clear skies with real colour, the motif in saturated mid-tones that ink still reads
	// on. No stars in a daylight sky; the nebula keeps white sparkles, the tide white foam.
	const LIGHT: Palette = {
		contours: {
			sky: ['#cdeedc', '#d9f1c6', '#eef7ea'],
			sun: ['#c6f24a', 0.75, '#9be05a', 0.28],
			tide: ['#5fd3bd', 0.45],
			line: ['#13846b', '#4b9a0c', '#69a612'],
			lineOpacity: 2.2
		},
		aurora: {
			sky: ['#d3e6ff', '#e4eeff', '#f3f6fb'],
			haze: ['#2dd4bf', 0.3],
			star: '#ffffff',
			starOpacity: 0,
			ribbons: ['#14b8a6', '#84cc16', '#8b5cf6', '#0ea5e9'],
			ribbonOpacity: 0.5,
			blend: 'multiply'
		},
		dusk: {
			sky: ['#f1d8ef', '#ffcbc6', '#ffbb7c', '#f9d9e2', '#fbeff1'],
			sun: ['#ffe6ad', 1, '#ffad66', 0.5],
			star: '#ffffff',
			starOpacity: 0,
			ridges: ['#ecc4d9', '#dfadcc', '#cf98c0', '#bd85b3', '#aa74a6']
		},
		tide: {
			sky: ['#cdeefa', '#b3e5f2', '#eef8fb'],
			sun: ['#e0f5ff', 0.9, '#5eead4', 0.25],
			waves: ['#bfe6ef', '#a7dce8', '#8fd1e1', '#7ac6da', '#67bbd2', '#56afc9'],
			crest: '#ffffff',
			crestOpacity: 0.95
		},
		nebula: {
			sky: ['#e9dffb', '#f2eafb', '#faf7fd'],
			clouds: ['#d946ef', '#8b5cf6', '#ec4899', '#6366f1', '#a855f7', '#f472b6', '#818cf8'],
			cloudOpacity: 0.42,
			blend: 'multiply',
			star: '#ffffff',
			starOpacity: 1
		},
		ember: {
			sky: ['#ffe4d2', '#ffd2ba', '#fff0e6'],
			fire: ['#fb923c', 0.75, '#f43f5e', 0.3],
			spark: ['#ea580c', '#f97316', '#f59e0b'],
			sparkSize: 3.4
		}
	};

	const P = $derived(settings.theme === 'dark' ? DARK : LIGHT);
</script>

<div class="overflow-hidden {klass}" aria-hidden="true">
	{#if variant === 'custom'}
		<div class="custom-art h-full w-full"></div>
	{:else}
		<svg
			class="size-full"
			viewBox="0 0 {ART_WIDTH} {ART_HEIGHT}"
			preserveAspectRatio="xMinYMin slice"
			fill="none"
		>
			{#if variant === 'contours'}
				{@const c = P.contours}
				<!-- Contour lines over a moss-to-teal sky, lit from the top right. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.55" stop-color={c.sky[1]} />
						<stop offset="1" stop-color={c.sky[2]} />
					</linearGradient>
					<radialGradient id={id('sun')} cx="0.78" cy="0.05" r="0.55">
						<stop offset="0" stop-color={c.sun[0]} stop-opacity={c.sun[1]} />
						<stop offset="0.45" stop-color={c.sun[2]} stop-opacity={c.sun[3]} />
						<stop offset="1" stop-color={c.sun[2]} stop-opacity="0" />
					</radialGradient>
					<radialGradient id={id('tide')} cx="0.12" cy="0.9" r="0.5">
						<stop offset="0" stop-color={c.tide[0]} stop-opacity={c.tide[1]} />
						<stop offset="1" stop-color={c.tide[0]} stop-opacity="0" />
					</radialGradient>
					<linearGradient id={id('line')} x1="0" y1="0" x2="1" y2="0">
						<stop offset="0" stop-color={c.line[0]} />
						<stop offset="0.7" stop-color={c.line[1]} />
						<stop offset="1" stop-color={c.line[2]} />
					</linearGradient>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<rect width="100%" height="100%" fill="url(#{id('tide')})" />
				<rect width="100%" height="100%" fill="url(#{id('sun')})" />
				<g stroke="url(#{id('line')})" stroke-width="0.7" stroke-linecap="round">
					{#each lines as line, i (i)}
						<path d={line.d} stroke-opacity={line.opacity * c.lineOpacity} />
					{/each}
				</g>
			{:else if variant === 'aurora'}
				{@const c = P.aurora}
				<!-- Blurred bands of teal, lime and violet over a sky with a few stars. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.5" stop-color={c.sky[1]} />
						<stop offset="1" stop-color={c.sky[2]} />
					</linearGradient>
					<radialGradient id={id('haze')} cx="0.3" cy="0.45" r="0.6">
						<stop offset="0" stop-color={c.haze[0]} stop-opacity={c.haze[1]} />
						<stop offset="1" stop-color={c.haze[0]} stop-opacity="0" />
					</radialGradient>
					<filter id={id('blur')} x="-10%" y="-50%" width="120%" height="200%">
						<feGaussianBlur stdDeviation="11" />
					</filter>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<rect width="100%" height="100%" fill="url(#{id('haze')})" />
				{#each starList as s, i (i)}
					<circle cx={s.x} cy={s.y} r={s.r} fill={c.star} fill-opacity={s.o * c.starOpacity} />
				{/each}
				<g filter="url(#{id('blur')})" style="mix-blend-mode: {c.blend}">
					{#each ribbonPaths as d, i (i)}
						<path {d} fill={c.ribbons[i % c.ribbons.length]} fill-opacity={c.ribbonOpacity - i * 0.06} />
					{/each}
				</g>
			{:else if variant === 'dusk'}
				{@const c = P.dusk}
				<!-- Layered ridges under an amber-to-violet evening sky. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.14" stop-color={c.sky[1]} />
						<stop offset="0.28" stop-color={c.sky[2]} />
						<stop offset="0.5" stop-color={c.sky[3]} />
						<stop offset="1" stop-color={c.sky[4]} />
					</linearGradient>
					<radialGradient id={id('sun')} cx="0.72" cy="0.24" r="0.32">
						<stop offset="0" stop-color={c.sun[0]} stop-opacity={c.sun[1]} />
						<stop offset="0.35" stop-color={c.sun[2]} stop-opacity={c.sun[3]} />
						<stop offset="1" stop-color={c.sun[2]} stop-opacity="0" />
					</radialGradient>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<rect width="100%" height="100%" fill="url(#{id('sun')})" />
				{#each starList.slice(0, 12) as s, i (i)}
					<circle cx={s.x} cy={s.y * 0.6} r={s.r} fill={c.star} fill-opacity={s.o * c.starOpacity} />
				{/each}
				{#each ridgePaths as d, i (i)}
					<path {d} fill={c.ridges[i]} />
				{/each}
			{:else if variant === 'tide'}
				{@const c = P.tide}
				<!-- Swells rolling in under a cold dawn, a line of light on every crest. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.3" stop-color={c.sky[1]} />
						<stop offset="1" stop-color={c.sky[2]} />
					</linearGradient>
					<radialGradient id={id('sun')} cx="0.3" cy="0.18" r="0.45">
						<stop offset="0" stop-color={c.sun[0]} stop-opacity={c.sun[1]} />
						<stop offset="0.5" stop-color={c.sun[2]} stop-opacity={c.sun[3]} />
						<stop offset="1" stop-color={c.sun[2]} stop-opacity="0" />
					</radialGradient>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<rect width="100%" height="100%" fill="url(#{id('sun')})" />
				{#each wavePaths as wave, i (i)}
					<path d={wave.d} fill={c.waves[i]} />
					<path
						d={wave.crest}
						stroke={c.crest}
						stroke-width="0.8"
						stroke-opacity={c.crestOpacity - i * 0.04}
					/>
				{/each}
			{:else if variant === 'nebula'}
				{@const c = P.nebula}
				<!-- Clouds of magenta and indigo gas along one arm, stars shining through. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.6" stop-color={c.sky[1]} />
						<stop offset="1" stop-color={c.sky[2]} />
					</linearGradient>
					<filter id={id('blur')} x="-50%" y="-50%" width="200%" height="200%">
						<feGaussianBlur stdDeviation="18" />
					</filter>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<g filter="url(#{id('blur')})" style="mix-blend-mode: {c.blend}">
					{#each cloudList as cl, i (i)}
						<ellipse
							cx={cl.cx}
							cy={cl.cy}
							rx={cl.rx}
							ry={cl.ry}
							transform="rotate({cl.angle} {cl.cx} {cl.cy})"
							fill={c.clouds[i % c.clouds.length]}
							fill-opacity={c.cloudOpacity}
						/>
					{/each}
				</g>
				{#each starList as s, i (i)}
					<circle cx={s.x} cy={s.y} r={s.r} fill={c.star} fill-opacity={s.o * c.starOpacity} />
				{/each}
			{:else if variant === 'ember'}
				{@const c = P.ember}
				<!-- Embers rising out of a low red glow. -->
				<defs>
					<linearGradient id={id('sky')} x1="0" y1="0" x2="0" y2="1">
						<stop offset="0" stop-color={c.sky[0]} />
						<stop offset="0.55" stop-color={c.sky[1]} />
						<stop offset="1" stop-color={c.sky[2]} />
					</linearGradient>
					<radialGradient id={id('fire')} cx="0.55" cy="0.75" r="0.6">
						<stop offset="0" stop-color={c.fire[0]} stop-opacity={c.fire[1]} />
						<stop offset="0.4" stop-color={c.fire[2]} stop-opacity={c.fire[3]} />
						<stop offset="1" stop-color={c.fire[2]} stop-opacity="0" />
					</radialGradient>
					<radialGradient id={id('spark')}>
						<stop offset="0" stop-color={c.spark[0]} />
						<stop offset="0.4" stop-color={c.spark[1]} />
						<stop offset="1" stop-color={c.spark[2]} stop-opacity="0" />
					</radialGradient>
				</defs>
				<rect width="100%" height="100%" fill="url(#{id('sky')})" />
				<rect width="100%" height="100%" fill="url(#{id('fire')})" />
				{#each sparkList as s, i (i)}
					<circle cx={s.x} cy={s.y} r={s.r * c.sparkSize} fill="url(#{id('spark')})" fill-opacity={s.o} />
				{/each}
			{:else}
				{@const Scene = SCENES[variant]}
				<Scene dark={settings.theme === 'dark'} />
			{/if}
		</svg>
	{/if}
</div>
