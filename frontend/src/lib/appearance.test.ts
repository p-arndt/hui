import { afterEach, describe, expect, it, vi } from "vitest";

type AppearanceModule = typeof import("./appearance");

// appearance.ts reads navigator once, at import time, so each user agent needs a fresh module.
async function load(userAgent: string | undefined): Promise<AppearanceModule> {
	vi.resetModules();
	vi.stubGlobal("navigator", userAgent === undefined ? undefined : { userAgent });
	return import("./appearance");
}

const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)";
const LINUX = "Mozilla/5.0 (X11; Linux x86_64)";

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("background and backdrop lists", () => {
	it("lists the backgrounds, with none and custom among them", async () => {
		const m = await load(LINUX);
		expect(m.backgrounds).toContain("none");
		expect(m.backgrounds).toContain("custom");
		expect(new Set(m.backgrounds).size).toBe(m.backgrounds.length);
	});

	it("lists the backdrops in blur, acrylic, clear order", async () => {
		const m = await load(LINUX);
		expect(m.backdrops).toEqual(["blur", "acrylic", "clear"]);
	});
});

describe("defaults", () => {
	it("starts with a background from the list and no custom image", async () => {
		const m = await load(LINUX);
		expect(m.backgrounds).toContain(m.defaults.background);
		expect(m.defaults.image).toBe("");
	});

	it("starts with the desktop not shown through, at a sane amount", async () => {
		const m = await load(LINUX);
		expect(m.defaults.seeThrough).toBe(false);
		expect(m.defaults.seeThroughAmount).toBeGreaterThanOrEqual(0);
		expect(m.defaults.seeThroughAmount).toBeLessThanOrEqual(100);
	});

	it("starts with a backdrop from the list", async () => {
		const m = await load(LINUX);
		expect(m.backdrops).toContain(m.defaults.backdrop);
	});
});

describe("canSeeDesktop", () => {
	it("is true on Windows and macOS", async () => {
		expect((await load(WINDOWS)).canSeeDesktop).toBe(true);
		expect((await load(MAC)).canSeeDesktop).toBe(true);
	});

	it("is false on Linux", async () => {
		expect((await load(LINUX)).canSeeDesktop).toBe(false);
	});

	it("is false without a navigator, as during server rendering", async () => {
		expect((await load(undefined)).canSeeDesktop).toBe(false);
	});
});

describe("canPickBackdrop", () => {
	it("is true only on Windows", async () => {
		expect((await load(WINDOWS)).canPickBackdrop).toBe(true);
		expect((await load(MAC)).canPickBackdrop).toBe(false);
		expect((await load(LINUX)).canPickBackdrop).toBe(false);
	});

	it("is false without a navigator", async () => {
		expect((await load(undefined)).canPickBackdrop).toBe(false);
	});
});
