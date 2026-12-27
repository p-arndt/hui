// What moves in a scene: stars that twinkle, petals, embers, rain of glyphs. One canvas over the art.
import type { Art } from "$lib/appearance";

type Kind = "star" | "snow" | "petal" | "ember" | "lantern" | "bubble" | "ripple" | "glyph" | "mote";

const LIFE: Record<Art, Kind> = {
  aurora: "star",
  nebula: "star",
  galaxy: "star",
  orbit: "star",
  eclipse: "star",
  city: "star",
  lighthouse: "star",
  synthwave: "star",
  dusk: "mote",
  contours: "mote",
  forest: "mote",
  dunes: "mote",
  balloons: "mote",
  prism: "mote",
  snow: "snow",
  sakura: "petal",
  ember: "ember",
  lanterns: "lantern",
  abyss: "bubble",
  tide: "bubble",
  koi: "ripple",
  matrix: "glyph",
};
/** Particles on a large screen; fewer on a small one. */
const COUNT: Record<Kind, number> = { star: 90, snow: 130, petal: 46, ember: 80, lantern: 22, bubble: 44, ripple: 7, glyph: 44, mote: 44 };
const COLORS: Record<Kind, [dark: string[], light: string[]]> = {
  star: [["#ffffff", "#cfe3ff"], ["#ffffff"]],
  snow: [["#ffffff"], ["#8ea6c8", "#ffffff"]],
  petal: [["#f7b6cc", "#fbd3e0", "#f29bb9"], ["#ec8fb0", "#f3aac4", "#e2769c"]],
  ember: [["#ffd98a", "#fb923c", "#f97316"], ["#ea580c", "#f97316"]],
  lantern: [["#ffc46b", "#ff9d5c"], ["#f98a4b", "#fbb06a"]],
  bubble: [["#a5f3fc"], ["#ffffff"]],
  ripple: [["#c8fff4"], ["#ffffff"]],
  glyph: [["#5dff9b", "#c9ffdd"], ["#0b8a45"]],
  mote: [["#ffe9b0", "#ffffff"], ["#ffffff", "#ffe08a"]],
};
const GLYPHS = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄ0123456789$#~/";

interface Particle {
  x: number;
  y: number;
  /** 0 to 1, near ones are larger and faster. */
  depth: number;
  phase: number;
  color: string;
}

/** Brings the art to life on canvas until the returned function is called. */
export function live(canvas: HTMLCanvasElement, art: Art, dark: boolean): () => void {
  const g = canvas.getContext("2d");
  if (!g) return () => {};
  const kind = LIFE[art];
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(1.5, devicePixelRatio);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  g.scale(dpr, dpr);
  const colors = COLORS[kind][dark ? 0 : 1];
  const share = Math.min(1, 0.35 + (w * h) / 2_200_000);
  const all: Particle[] = Array.from({ length: Math.round(COUNT[kind] * share) }, () => ({
    x: Math.random() * w,
    y: Math.random() * h,
    depth: Math.random() ** 1.6,
    phase: Math.random() * Math.PI * 2,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  const disc = (x: number, y: number, r: number, alpha: number) => {
    g.globalAlpha = Math.max(0, Math.min(1, alpha));
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  /** Moves p and wraps it round at the edges. */
  const move = (p: Particle, vx: number, vy: number, dt: number) => {
    p.x = (p.x + vx * dt + w + 40) % (w + 40);
    p.y = (p.y + vy * dt + h + 40) % (h + 40);
  };
  /** Rising things fade out before they reach the top. */
  const up = (p: Particle) => Math.min(1, p.y / (h * 0.3));

  const draw: Record<Kind, (p: Particle, t: number, dt: number) => void> = {
    star(p, t) {
      disc(p.x, p.y * 0.8, 0.5 + p.depth * 1.1, (dark ? 0.15 : 0.3) + 0.75 * Math.sin(t * (0.5 + p.depth) + p.phase) ** 6);
    },
    snow(p, t, dt) {
      move(p, 12 + Math.sin(t * 0.6 + p.phase) * 14, 22 + p.depth * 60, dt);
      disc(p.x - 20, p.y - 20, 0.8 + p.depth * 2.6, 0.3 + p.depth * 0.55);
    },
    petal(p, t, dt) {
      move(p, 26 + Math.sin(t * 0.7 + p.phase) * 26, 24 + p.depth * 44, dt);
      g.save();
      g.translate(p.x - 20, p.y - 20);
      g.rotate(t * 0.7 + p.phase);
      g.scale(1, 0.3 + 0.7 * Math.abs(Math.cos(t * 1.1 + p.phase)));
      g.globalAlpha = 0.75;
      g.beginPath();
      g.ellipse(0, 0, 3.5 + p.depth * 5, 2.2 + p.depth * 3, 0, 0, 7);
      g.fill();
      g.restore();
    },
    ember(p, t, dt) {
      move(p, Math.sin(t * 1.3 + p.phase) * 22, -(30 + p.depth * 90), dt);
      const a = up(p) * (0.5 + 0.4 * Math.sin(t * 5 + p.phase));
      disc(p.x, p.y, 3 + p.depth * 6, a * 0.14);
      disc(p.x, p.y, 0.7 + p.depth * 1.5, a);
    },
    lantern(p, t, dt) {
      move(p, Math.sin(t * 0.4 + p.phase) * 8, -(6 + p.depth * 16), dt);
      const r = 1.6 + p.depth * 4;
      const a = up(p) * (0.75 + 0.15 * Math.sin(t * 2 + p.phase));
      disc(p.x, p.y, r * 3.4, a * 0.13);
      g.globalAlpha = a;
      g.beginPath();
      g.roundRect(p.x - r * 0.8, p.y - r, r * 1.6, r * 2.1, r * 0.55);
      g.fill();
    },
    bubble(p, t, dt) {
      move(p, Math.sin(t + p.phase) * 10, -(14 + p.depth * 40), dt);
      g.globalAlpha = up(p) * 0.45;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(p.x, p.y, 1.5 + p.depth * 6, 0, 7);
      g.stroke();
      disc(p.x - p.depth * 2, p.y - p.depth * 2, 0.8, up(p) * 0.7);
    },
    ripple(p, t, dt) {
      p.phase += dt * 0.28;
      if (p.phase > 1.5) Object.assign(p, { phase: 0, x: Math.random() * w, y: Math.random() * h });
      g.lineWidth = 1.2;
      for (const late of [0, 0.18, 0.36]) {
        const age = p.phase - late;
        if (age < 0 || age > 1) continue;
        g.globalAlpha = (1 - age) * 0.35;
        g.beginPath();
        g.arc(p.x, p.y, 6 + age * (60 + p.depth * 70), 0, 7);
        g.stroke();
      }
    },
    glyph(p, t, dt) {
      const size = 11 + p.depth * 8;
      move(p, 0, 50 + p.depth * 130, dt);
      g.font = `${size}px monospace`;
      const row = Math.floor(p.y / size);
      const column = Math.round(p.x / 18) * 18;
      for (let i = 0; i < 9; i++) {
        g.globalAlpha = (0.25 + p.depth * 0.5) * (1 - i / 9);
        const glyph = GLYPHS[(((row - i) * 7 + Math.floor(p.phase * 40)) % GLYPHS.length + GLYPHS.length) % GLYPHS.length];
        g.fillText(glyph, column, (row - i) * size);
      }
    },
    mote(p, t, dt) {
      move(p, 6 + Math.sin(t * 0.3 + p.phase) * 12, -4 + Math.cos(t * 0.4 + p.phase) * 9, dt);
      const a = Math.max(0, Math.sin(t * 0.7 + p.phase));
      disc(p.x - 20, p.y - 20, 3 + p.depth * 5, a * 0.12);
      disc(p.x - 20, p.y - 20, 0.8 + p.depth * 1.3, a * 0.8);
    },
  };

  let last = performance.now();
  let shooting = 4;
  let frame = requestAnimationFrame(function tick(ms) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (ms - last) / 1000);
    last = ms;
    g.clearRect(0, 0, w, h);
    for (const p of all) {
      g.fillStyle = g.strokeStyle = p.color;
      draw[kind](p, ms / 1000, dt);
    }
    // Now and then a shooting star, by night only.
    if (kind === "star" && dark) {
      shooting -= dt;
      if (shooting < 0) {
        const age = -shooting / 0.9;
        const x = w * (0.45 + age * 0.35);
        const y = h * (0.08 + age * 0.2);
        const trail = g.createLinearGradient(x, y, x - 130, y - 70);
        trail.addColorStop(0, "#fff");
        trail.addColorStop(1, "transparent");
        g.globalAlpha = Math.sin(Math.min(1, age) * Math.PI);
        g.strokeStyle = trail;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 130, y - 70);
        g.stroke();
        if (age >= 1) shooting = 7 + Math.random() * 8;
      }
    }
  });
  return () => cancelAnimationFrame(frame);
}
