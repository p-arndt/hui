/**
 * Autumn: leaves to whirl, rake and jump into, a tree to shake, pumpkins to carve, and the animals
 * who live off all of it. This file puts the parts on the stage; each autumn-*.ts is one of them.
 */
import { drawEarth, drawGrass, drawPebbles, Puddle } from "./autumn-ground";
import { Hedgehog } from "./autumn-hedgehog";
import { Leaves } from "./autumn-leaves";
import { type Ball, collide, Loose } from "./autumn-loose";
import { Pumpkins } from "./autumn-pumpkins";
import { Squirrel } from "./autumn-squirrel";
import { Tree } from "./autumn-tree";
import { Weather } from "./autumn-weather";
import { type Actor, GROUND, World } from "./autumn-world";
import { Bits } from "./kit";
import { Plate } from "./plate";
import type { Scene, Stage } from "./stage";

/** Everything of the scene, so that tests can play with the parts. */
export function createAutumnWorld(stage: Stage): { world: World; scene: Scene } {
	const world = new World(stage, new Bits({ gravity: 420, drag: 0.8, max: 160 }));
	world.weather = new Weather(world);
	world.leaves = new Leaves(world);
	world.loose = new Loose(world);
	world.tree = new Tree(world);
	world.puddle = new Puddle(world);
	world.pumpkins = new Pumpkins(world);
	world.hedgehog = new Hedgehog(world);
	world.squirrel = new Squirrel(world);

	/** From the front of the stage to the back, the order in which they are asked about a press. */
	const actors: Actor[] = [
		world.hedgehog,
		world.loose,
		world.squirrel,
		world.pumpkins,
		world.puddle,
		world.leaves,
		world.tree,
		world.weather,
	];

	const balls: Ball[] = [];
	function bump(): void {
		balls.length = 0;
		balls.push(...world.loose.items);
		for (const p of world.pumpkins.list) if (p.grown === 1) balls.push(p);
		const { hedgehog } = world;
		if (hedgehog.curled) balls.push(hedgehog.body);
		// On his feet he walks in front of everything, and only what hits him hard touches him.
		else for (const b of balls) hedgehog.meet(b);
		collide(balls);
	}

	const treePlate = new Plate();
	const earthPlate = new Plate();
	let swayed = 0;
	/** Left alone the tree sways so slowly that every other frame is enough. */
	function drawTree(g: CanvasRenderingContext2D): void {
		const { tree, squirrel } = world;
		const { x, size } = world.layout.tree;
		const stale = stage.t < 1.6 || tree.busy() || squirrel.busy() || ++swayed % 2 === 0;
		const tall = Math.min(stage.h, 140 * size + 10);
		const box = { x: x - 115 * size, y: stage.h - tall, w: 230 * size, h: tall };
		treePlate.draw(g, box, `${stage.dark}`, stale, (own) => {
			tree.drawTrunk(own);
			squirrel.drawInTree(own);
			tree.drawCrown(own);
		});
	}
	function drawFloor(g: CanvasRenderingContext2D): void {
		const tall = GROUND + 3;
		earthPlate.draw(g, { x: 0, y: stage.h - tall, w: stage.w, h: tall }, `${stage.dark}`, false, (own) => {
			drawEarth(own, world);
			drawPebbles(own, world);
		});
	}

	const scene: Scene = {
		step(dt) {
			for (const a of actors) a.step(dt);
			bump();
			world.dust.step(dt);
		},
		press(p) {
			for (const a of actors) {
				const taken = a.press?.(p);
				if (taken) return taken;
			}
			return undefined;
		},
		hover(p) {
			for (const a of actors) {
				const cursor = a.hover?.(p);
				if (cursor) return cursor;
			}
			return null;
		},
		resize() {
			world.resize();
			for (const a of actors) a.resize?.();
		},
		busy: () => actors.some((a) => a.busy?.()),
		draw(g) {
			world.sprites.begin(g);
			drawTree(g);
			drawFloor(g);
			world.puddle.draw(g);
			world.pumpkins.draw(g);
			world.leaves.draw(g, false);
			world.loose.draw(g);
			world.squirrel.drawOnGround(g);
			world.hedgehog.draw(g);
			world.leaves.draw(g, true);
			drawGrass(g, world);
			world.dust.draw(g);
			world.weather.draw(g);
			world.leaves.drawRake(g);
		},
	};
	return { world, scene };
}

export const createAutumn = (stage: Stage): Scene => createAutumnWorld(stage).scene;
