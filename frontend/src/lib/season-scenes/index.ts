import type { Season } from "$lib/season";
import type { SceneFactory } from "./stage";

type Load = () => Promise<SceneFactory>;

/** Each season's two scenes, loaded only when they are shown. */
export const scenes: Record<Season, { playful: Load; subtle: Load }> = {
	winter: {
		playful: () => import("./winter").then((m) => m.createWinter),
		subtle: () => import("./winter-subtle").then((m) => m.createWinterSubtle),
	},
	spring: {
		playful: () => import("./spring").then((m) => m.createSpring),
		subtle: () => import("./spring-subtle").then((m) => m.createSpringSubtle),
	},
	summer: {
		playful: () => import("./summer").then((m) => m.createSummer),
		subtle: () => import("./summer-subtle").then((m) => m.createSummerSubtle),
	},
	autumn: {
		playful: () => import("./autumn").then((m) => m.createAutumn),
		subtle: () => import("./autumn-subtle").then((m) => m.createAutumnSubtle),
	},
};
