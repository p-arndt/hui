import { oval } from "./autumn-world";

const HEM = 5;

/** The ghost around the origin; hide (0..1) is how far his hands cover his eyes. */
export function paintGhost(g: CanvasRenderingContext2D, t: number, dark: boolean, hide: number, amazed: boolean): void {
	const body = g.createLinearGradient(-8, -14, 8, 16);
	body.addColorStop(0, "#ffffff");
	body.addColorStop(0.55, dark ? "#dfe5fb" : "#e6eafc");
	body.addColorStop(1, dark ? "rgba(160,172,226,0.35)" : "rgba(140,152,212,0.55)");
	g.fillStyle = body;
	g.beginPath();
	g.moveTo(-9.5, 11);
	g.bezierCurveTo(-11, -4, -9, -14.5, 0, -14.5);
	g.bezierCurveTo(9, -14.5, 11, -4, 9.5, 11);
	for (let i = 0; i < HEM; i++) {
		const w = 19 / HEM;
		const x = 9.5 - i * w;
		const drop = 12 + Math.sin(t * 4 + i * 1.7) * 2;
		g.quadraticCurveTo(x - w * 0.25, drop + 5, x - w * 0.5, drop);
		g.quadraticCurveTo(x - w * 0.75, drop - 4, x - w, i === HEM - 1 ? 11 : drop - 1);
	}
	g.fill();
	g.strokeStyle = dark ? "rgba(255,255,255,0.5)" : "rgba(84,96,160,0.7)";
	g.lineWidth = 0.8;
	g.stroke();
	g.fillStyle = "rgba(244,140,150,0.55)";
	oval(g, -4.4, -1.6, 1.9, 1.1);
	oval(g, 6, -1.6, 1.9, 1.1);
	const blink = t % 3.7 < 0.12 ? 0.15 : 1;
	g.fillStyle = "#2a2d4a";
	oval(g, -2, -5, 1.4, 2.1 * blink);
	oval(g, 4, -5, 1.4, 2.1 * blink);
	g.fillStyle = "#fff";
	oval(g, -1.5, -5.8, 0.5, 0.6 * blink);
	oval(g, 4.5, -5.8, 0.5, 0.6 * blink);
	g.fillStyle = "#4b3a5c";
	oval(g, 1, -0.7, 1, amazed ? 1.9 : 0.8);
	g.fillStyle = "#f4f6ff";
	g.strokeStyle = "rgba(90,100,160,0.6)";
	g.lineWidth = 0.7;
	for (const side of [-1, 1]) {
		const wave = Math.sin(t * 2.4 + side) * 1.2;
		oval(g, side * (9 - hide * 6.4) + 0.8, 1.5 + wave * (1 - hide) - hide * 6, 3 + hide * 0.4, 2.3, side * -0.5);
		g.stroke();
	}
}
