import { describe, expect, it } from "vitest";
import { drifts, isChristmas, newParticle, particleCount, seasonAt, seasons, step } from "$lib/season";

describe("seasonAt", () => {
	it("gives each month its meteorological season", () => {
		const byMonth = Array.from({ length: 12 }, (_, m) => seasonAt(new Date(2026, m, 15)));
		expect(byMonth).toEqual([
			"winter", "winter",
			"spring", "spring", "spring",
			"summer", "summer", "summer",
			"autumn", "autumn", "autumn",
			"winter",
		]);
	});

	it("changes on the first of the month", () => {
		expect(seasonAt(new Date(2026, 1, 28, 23, 59))).toBe("winter");
		expect(seasonAt(new Date(2026, 2, 1))).toBe("spring");
		expect(seasonAt(new Date(2026, 11, 1))).toBe("winter");
	});
});

describe("isChristmas", () => {
	it("holds from the 24th to the 26th of December only", () => {
		const days = [23, 24, 25, 26, 27].map((d) => isChristmas(new Date(2026, 11, d, 12)));
		expect(days).toEqual([false, true, true, true, false]);
		expect(isChristmas(new Date(2026, 10, 25))).toBe(false);
	});
});

describe("particles", () => {
	it("are none in a collapsed sidebar and capped in a huge window", () => {
		for (const s of seasons) {
			expect(particleCount(s, 0, 800)).toBe(0);
			expect(particleCount(s, 8000, 5000)).toBe(drifts[s].max);
		}
	});

	it("stay within reach of the window however long they drift", () => {
		for (const s of seasons) {
			const p = newParticle(s, 300, 200);
			for (let i = 0; i < 5000; i++) {
				step(p, s, i / 30, 1 / 30, 300, 200);
				const reach = p.size * 2 + 2;
				expect(p.x).toBeGreaterThanOrEqual(-reach);
				expect(p.x).toBeLessThanOrEqual(300 + reach);
				expect(p.y).toBeGreaterThanOrEqual(-reach);
				expect(p.y).toBeLessThanOrEqual(200 + reach);
			}
		}
	});
});
