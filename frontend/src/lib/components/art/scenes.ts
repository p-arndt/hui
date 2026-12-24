import type { Component } from 'svelte';
import type { Art } from '$lib/appearance';
import Abyss from './Abyss.svelte';
import Balloons from './Balloons.svelte';
import City from './City.svelte';
import Dunes from './Dunes.svelte';
import Eclipse from './Eclipse.svelte';
import Forest from './Forest.svelte';
import Galaxy from './Galaxy.svelte';
import Koi from './Koi.svelte';
import Lanterns from './Lanterns.svelte';
import Lighthouse from './Lighthouse.svelte';
import Matrix from './Matrix.svelte';
import Orbit from './Orbit.svelte';
import Prism from './Prism.svelte';
import Sakura from './Sakura.svelte';
import Snow from './Snow.svelte';
import Synthwave from './Synthwave.svelte';

/** Arts BackdropArt draws itself. */
type Inline = 'aurora' | 'dusk' | 'contours' | 'tide' | 'nebula' | 'ember';

/** Every other art is a component of its own: shapes and both palettes in one file. */
export const SCENES: Record<Exclude<Art, Inline>, Component<{ dark: boolean }>> = {
	sakura: Sakura,
	forest: Forest,
	synthwave: Synthwave,
	eclipse: Eclipse,
	dunes: Dunes,
	orbit: Orbit,
	city: City,
	snow: Snow,
	abyss: Abyss,
	lanterns: Lanterns,
	galaxy: Galaxy,
	koi: Koi,
	matrix: Matrix,
	lighthouse: Lighthouse,
	balloons: Balloons,
	prism: Prism
};
