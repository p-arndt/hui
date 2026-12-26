import { describe, expect, it } from "vitest";
import { STEP, stepsDue } from "./stage";

describe("stepsDue", () => {
	it("gives every frame of a 60 Hz display one step, wherever the count stands", () => {
		for (let start = -0.395; start < 0.6; start += 0.01) {
			let owed = start * STEP;
			for (let i = 0; i < 300; i++) {
				// Frame times as WebKit reports them: 16 or 17, and off by one now and then.
				const next = stepsDue(owed, [17, 16, 17, 18, 16, 17, 16][i % 7]);
				expect(next.steps).toBe(1);
				owed = next.owed;
			}
		}
	});

	it("keeps the speed on a 120 Hz display and at half rate", () => {
		for (const [ms, frames] of [[1000 / 120, 1200], [1000 / 30, 300]]) {
			let owed = 0;
			let steps = 0;
			for (let i = 0; i < frames; i++) {
				const next = stepsDue(owed, ms);
				steps += next.steps;
				owed = next.owed;
			}
			expect(Math.abs(steps - 600)).toBeLessThanOrEqual(1);
		}
	});

	it("skips a pause instead of catching up", () => {
		expect(stepsDue(0, 60_000).steps).toBeLessThanOrEqual(6);
	});
});
