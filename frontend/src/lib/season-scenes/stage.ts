/**
 * The stage the seasonal scenes play on: a canvas standing on the status bar, a fixed-rate
 * simulation and the pointer. A scene is plain TypeScript that knows nothing of the app around it.
 */

export interface Point {
	x: number;
	y: number;
}

/** What a scene sees of the world. All lengths are scene units; the floor is the line y = h. */
export interface Stage {
	/** Size of the stage. Changes at run time; Scene.resize is called after it did. */
	w: number;
	h: number;
	/**
	 * Tabs are open: the stage is the narrow sidebar, drawn behind the host list. Otherwise it is
	 * drawn in front of the start screen: all of the main panel, or for a subtle scene its corner.
	 */
	calm: boolean;
	/** The app's theme; colours must read on near-black and on near-white. */
	dark: boolean;
	/** The pointer, with a smoothed velocity in units per second. */
	pointer: { x: number; y: number; vx: number; vy: number; inside: boolean; down: boolean };
	/** Seconds the simulation has run. */
	t: number;
}

/** Follows the pointer from a press to its release. */
export interface Drag {
	move?(p: Point): void;
	/** v is the pointer's velocity on release in units per second, for throwing. */
	end?(p: Point, v: Point): void;
}

export type Cursor = "grab" | "pointer";

export interface Scene {
	/** Advances the simulation by exactly STEP seconds. */
	step(dt: number): void;
	/** Draws everything onto a cleared canvas, already scaled to scene units. */
	draw(g: CanvasRenderingContext2D): void;
	/** A press at p. Returns a drag, true for a plain click, or nothing to leave the press to the app. */
	press?(p: Point): Drag | boolean | undefined;
	/** The cursor over p, or null where a press would do nothing. */
	hover?(p: Point): Cursor | null;
	/** The stage changed its size or its calm flag: bring everything back inside. */
	resize?(): void;
	/** Something is moving fast enough to need 60 frames a second instead of 30. */
	busy?(): boolean;
}

export type SceneFactory = (stage: Stage) => Scene;

export const STEP = 1 / 60;
const IDLE_FRAME_MS = 1000 / 31;
/** How much of a step may be taken ahead of time, so that a frame which comes early still gets its step. */
const EARLY = 0.4;
/**
 * A frame this close to a whole number of steps counts as exactly that. WebKit rounds frame times to
 * whole milliseconds, and once what is owed happens to lie on the edge of a step, that alone gives
 * one frame no step and the next one two, for minutes on end.
 */
const ROUNDING_MS = 3;

/** How many steps to take in a frame that came ms after the last one, and what is owed after it. */
export function stepsDue(owed: number, ms: number): { steps: number; owed: number } {
	const whole = Math.round(ms / 1000 / STEP) * STEP;
	const passed = Math.abs(whole * 1000 - ms) <= ROUNDING_MS ? whole : ms / 1000;
	// A pause (a hidden window) is skipped, not caught up on.
	const due = Math.min(owed + passed, 0.1);
	const steps = Math.max(0, Math.floor(due / STEP + EARLY));
	return { steps, owed: due - steps * STEP };
}
/** The pointer keeps the stage at full rate for this long after it last moved over it. */
const ACTIVE_MS = 1500;
/** After these a scene has made its entrance; with reduced motion it is shown as it is then. */
const SETTLE_STEPS = 240;

export interface StageProps {
	/** Size of the canvas in CSS pixels. */
	width: number;
	height: number;
	calm: boolean;
	/** CSS pixels per scene unit. */
	scale: number;
	dark: boolean;
	/** False while the window is in the background: the scene freezes. */
	awake: boolean;
	/** Reduced motion: one settled picture, nothing moves or reacts. */
	still: boolean;
}

export interface StageHandle {
	set(props: StageProps): void;
	stop(): void;
}

/** Runs a scene on canvas until stopped. accepts decides which presses are the scene's to take. */
export function runStage(
	canvas: HTMLCanvasElement,
	create: SceneFactory,
	props: StageProps,
	accepts: (e: PointerEvent) => boolean,
	onCursor: (c: Cursor | "grabbing" | null) => void = () => {},
): StageHandle {
	const g = canvas.getContext("2d");
	if (!g) return { set() {}, stop() {} };

	let scale = props.scale;
	let dpr = 1;
	const stage: Stage = {
		w: 1,
		h: 1,
		calm: props.calm,
		dark: props.dark,
		pointer: { x: 0, y: 0, vx: 0, vy: 0, inside: false, down: false },
		t: 0,
	};

	function measure(): void {
		scale = props.scale;
		dpr = window.devicePixelRatio || 1;
		canvas.width = Math.round(props.width * dpr);
		canvas.height = Math.round(props.height * dpr);
		stage.w = props.width / scale;
		stage.h = props.height / scale;
		stage.calm = props.calm;
		stage.dark = props.dark;
	}
	measure();
	const scene = create(stage);

	function paint(): void {
		g!.setTransform(1, 0, 0, 1, 0, 0);
		g!.clearRect(0, 0, canvas.width, canvas.height);
		g!.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
		scene.draw(g!);
	}
	function advance(): void {
		stage.t += STEP;
		scene.step(STEP);
	}

	// ---- pointer ----
	let drag: Drag | null = null;
	let pressed = false;
	let lastMove = 0;
	const at = (e: PointerEvent): Point => {
		const r = canvas.getBoundingClientRect();
		return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
	};
	function track(e: PointerEvent): Point {
		const p = at(e);
		const now = performance.now();
		const q = stage.pointer;
		const dt = Math.max(4, now - lastMove) / 1000;
		// After a pause the first move says nothing about speed.
		const fresh = now - lastMove > 120;
		q.vx = fresh ? 0 : q.vx * 0.5 + ((p.x - q.x) / dt) * 0.5;
		q.vy = fresh ? 0 : q.vy * 0.5 + ((p.y - q.y) / dt) * 0.5;
		q.x = p.x;
		q.y = p.y;
		q.inside = p.x >= 0 && p.x <= stage.w && p.y >= 0 && p.y <= stage.h;
		lastMove = now;
		return p;
	}
	const reacts = () => props.awake && !props.still;
	function onMove(e: PointerEvent): void {
		const p = track(e);
		if (!reacts()) return;
		if (pressed) drag?.move?.(p);
		else onCursor(stage.pointer.inside && accepts(e) ? (scene.hover?.(p) ?? null) : null);
	}
	function onDown(e: PointerEvent): void {
		if (e.button !== 0 || !reacts() || !accepts(e)) return;
		const p = track(e);
		if (!stage.pointer.inside) return;
		const hit = scene.press?.(p);
		if (!hit) return;
		pressed = true;
		stage.pointer.down = true;
		drag = hit === true ? null : hit;
		onCursor("grabbing");
	}
	/** A press the scene took must not select text or move the focus out of a terminal. */
	function onMouseDown(e: MouseEvent): void {
		if (!pressed) return;
		e.preventDefault();
		e.stopPropagation();
	}
	function release(p: Point): void {
		if (!pressed) return;
		const q = stage.pointer;
		const still = performance.now() - lastMove > 90;
		const d = drag;
		pressed = false;
		q.down = false;
		drag = null;
		d?.end?.(p, still ? { x: 0, y: 0 } : { x: q.vx, y: q.vy });
		onCursor(null);
	}
	const onUp = (e: PointerEvent) => release(at(e));
	const letGo = () => release(stage.pointer);
	const onLeave = () => (stage.pointer.inside = false);
	window.addEventListener("pointermove", onMove);
	window.addEventListener("pointerdown", onDown, { capture: true });
	window.addEventListener("mousedown", onMouseDown, { capture: true });
	window.addEventListener("pointerup", onUp);
	window.addEventListener("pointercancel", letGo);
	window.addEventListener("blur", letGo);
	document.documentElement.addEventListener("pointerleave", onLeave);

	// ---- time ----
	let frame = 0;
	let last = performance.now();
	let owed = 0;
	let settled = false;
	function tick(now: number): void {
		frame = requestAnimationFrame(tick);
		const active = pressed || (stage.pointer.inside && now - lastMove < ACTIVE_MS) || !!scene.busy?.();
		if (!active && now - last < IDLE_FRAME_MS) return;
		const next = stepsDue(owed, now - last);
		owed = next.owed;
		last = now;
		if (now - lastMove > 90) stage.pointer.vx = stage.pointer.vy = 0;
		if (!next.steps) return;
		for (let i = 0; i < next.steps; i++) advance();
		paint();
	}
	function schedule(): void {
		cancelAnimationFrame(frame);
		if (props.still) {
			// Once is enough: a later resize must not catch a figure in the middle of a blink.
			for (let i = settled ? 1 : SETTLE_STEPS; i > 0; i--) advance();
			settled = true;
			paint();
		} else if (props.awake) {
			last = performance.now();
			frame = requestAnimationFrame(tick);
		} else {
			paint();
		}
	}
	schedule();

	return {
		set(next) {
			const resized = next.width !== props.width || next.height !== props.height || next.calm !== props.calm || next.scale !== props.scale;
			props = next;
			stage.dark = next.dark;
			if (!reacts()) letGo();
			if (resized) {
				letGo();
				measure();
				scene.resize?.();
				paint();
			}
			schedule();
		},
		stop() {
			cancelAnimationFrame(frame);
			onCursor(null);
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerdown", onDown, { capture: true });
			window.removeEventListener("mousedown", onMouseDown, { capture: true });
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", letGo);
			window.removeEventListener("blur", letGo);
			document.documentElement.removeEventListener("pointerleave", onLeave);
		},
	};
}
