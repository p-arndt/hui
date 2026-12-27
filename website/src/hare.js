// The hare of the logo, redrawn in parts that can move: it crouches, pushes off, stretches in the air
// and lands on its front paws.

const SHAPES = `
<svg viewBox="-20 -60 440 400" aria-hidden="true">
  <g data-part="body">
    <g data-part="farEar"><path class="fur far" d="M300 50C268 18 222 4 184 2c14 18 60 34 112 58Z"/></g>
    <g data-part="farPaw"><path class="fur far" d="M238 160c14-10 60-10 96-2 30 7 48 14 47 20-3 9-52 9-88 5-30-4-48-11-55-23Z"/></g>
    <g data-part="farFoot"><path class="fur far" d="M118 178 66 190c-13 3-19 9-25 20L16 254c16 4 36-3 78-37l40-8Z"/></g>
    <path class="fur" d="M98 131c-14-9-40-7-51 7-10 13-5 32 12 35 14 3 28-3 40-14Z"/>
    <path class="fur" d="M92 176c-6-30 14-55 46-74 34-20 80-25 124-21 0-9 8-15 24-16l6-18c40-3 78 14 101 41-7 24-42 41-92 52-14 14-36 26-64 38-34 14-66 24-94 24-26 0-46-8-51-26Z"/>
    <path class="shade" d="M272 110c12 12 34 14 58 11 28-4 48-14 62-33-5 25-42 42-91 52-10 9-22 17-38 25 10-14 24-26 38-31-14-5-24-13-29-24Z"/>
    <ellipse class="eye" cx="335" cy="77" rx="11.5" ry="7.5" transform="rotate(20 335 77)"/>
    <g data-part="ear"><path class="fur" d="M294 47C246 26 184 18 127 22c22 40 74 50 157 45Z"/><path class="shade" d="M284 66c-30-22-84-35-134-36 38 12 72 26 98 38Z"/></g>
    <g data-part="paw"><path class="fur edge" d="M238 150c14-12 62-14 100-3 34 9 60 17 59 24-3 10-56 10-96 5-34-4-56-12-63-26Z"/></g>
    <g data-part="haunch">
      <g data-part="foot"><path class="fur" d="M112 172 58 188c-13 4-19 9-25 20L2 258c19 5 41-3 88-41l42-14Z"/></g>
      <path class="fur edge" d="M94 168c-1-30 30-48 62-46 28 2 38 24 30 50-10 30-44 45-80 45-16 0-28-3-36-8 14-8 24-20 24-41Z"/>
    </g>
  </g>
</svg>`;

/** How it holds itself, by the part of a hop that has passed: angles in degrees, lengths as a share of its own. */
const POSES = [
  // on its front paws, the hind legs still behind
  { at: 0, body: 15, drop: 0, tall: 1, long: 1, haunch: -18, foot: -40, paw: 58, reach: 0.82, ear: 34 },
  // the hind feet come down beside them
  { at: 0.11, body: 5, drop: 38, tall: 0.86, long: 1.07, haunch: -22, foot: -112, paw: 82, reach: 0.72, ear: 16 },
  { at: 0.21, body: -7, drop: 58, tall: 0.8, long: 1.1, haunch: -10, foot: -128, paw: 70, reach: 0.7, ear: 2 },
  // off
  { at: 0.32, body: -21, drop: 0, tall: 1.03, long: 1.02, haunch: 4, foot: 0, paw: 34, reach: 0.86, ear: -8 },
  { at: 0.55, body: -8, drop: 0, tall: 1, long: 1.05, haunch: 0, foot: 6, paw: -4, reach: 1, ear: 2 },
  { at: 0.8, body: 7, drop: 0, tall: 1, long: 1.02, haunch: -8, foot: -6, paw: 12, reach: 1, ear: 18 },
  { at: 1, body: 15, drop: 0, tall: 1, long: 1, haunch: -18, foot: -40, paw: 58, reach: 0.82, ear: 34 },
];
const OFF = 0.3;
const HOP = 820;

const smooth = (t) => t * t * (3 - 2 * t);
function poseAt(u) {
  const i = Math.max(1, POSES.findIndex((p) => p.at >= u));
  const [a, b] = [POSES[i - 1], POSES[i]];
  const t = smooth((u - a.at) / (b.at - a.at));
  return Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + (b[k] - a[k]) * t]));
}
/** Where it is within a hop: the share of the way it has come, and how high it is from 0 to 1. */
function flight(u) {
  if (u < OFF) return { way: 0.05 * (u / OFF), up: 0 };
  const v = (u - OFF) / (1 - OFF);
  return { way: 0.05 + 0.95 * v, up: 4 * v * (1 - v) };
}

export function draw(element) {
  element.innerHTML = SHAPES;
}

/** The transforms of all parts in one pose. */
function transforms(p) {
  return {
    body: `translateY(${p.drop}px) rotate(${p.body}deg) scale(${p.long}, ${p.tall})`,
    haunch: `rotate(${p.haunch}deg)`,
    foot: `rotate(${p.foot}deg)`,
    farFoot: `rotate(${p.foot * 0.9 - 6}deg)`,
    paw: `rotate(${p.paw}deg) scaleX(${p.reach})`,
    farPaw: `rotate(${p.paw + 12}deg) scaleX(${p.reach})`,
    ear: `rotate(${p.ear}deg)`,
    farEar: `rotate(${p.ear * 1.25 + 4}deg)`,
  };
}

/**
 * Plans a run from x to x in hops. xs is where the hare is at each step, for whatever moves with it;
 * start() sets it off and returns its animations.
 */
export function run(element, { from, to, ground }) {
  const width = element.offsetWidth;
  const hops = Math.max(2, Math.min(4, Math.round(Math.abs(to - from) / 560)));
  const duration = hops * HOP;
  const height = Math.min(width * 1.05, 150);
  const steps = hops * 26;
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (i / steps) * hops;
    const hop = Math.min(hops - 1, Math.floor(t));
    const { way, up } = flight(t - hop);
    return { x: from + ((to - from) * (hop + way)) / hops, up, pose: poseAt(t - hop) };
  });
  const timing = { duration, easing: "linear", fill: "both" };
  const side = to < from ? -1 : 1;

  function start() {
    const parts = frames.map((f) => transforms(f.pose));
    const moves = Object.keys(parts[0]).map((name) =>
      element.querySelector(`[data-part="${name}"]`).animate({ transform: parts.map((p) => p[name]) }, timing),
    );
    moves.push(
      element.animate(
        { transform: frames.map((f) => `translate(${f.x - width / 2}px, ${ground - f.up * height}px) scaleX(${side})`), opacity: frames.map(() => 1) },
        { ...timing, fill: "none" },
      ),
    );
    for (let hop = 0; hop < hops; hop++) moves.push(...dust(element, from + ((to - from) * hop) / hops - side * width * 0.2, ground + element.offsetHeight * 0.82, side, (hop + OFF * 0.8) * HOP));
    return moves;
  }
  return { timing, xs: frames.map((f) => f.x), start };
}

/** A little of the ground flies up behind it where it pushes off. */
function dust(element, x, y, side, delay) {
  return Array.from({ length: 7 }, (_, i) => {
    const puff = document.createElement("i");
    puff.className = "puff";
    element.parentElement.append(puff);
    const away = -side * (14 + i * 11);
    const size = 1.3 - i * 0.12;
    const a = puff.animate(
      [
        { transform: `translate(${x}px, ${y}px) scale(0.3)`, opacity: 0 },
        { opacity: 0.75, offset: 0.06 },
        { transform: `translate(${x + away}px, ${y - 10 - (i % 3) * 13}px) scale(${size})`, opacity: 0 },
      ],
      { duration: 520 + i * 45, delay, easing: "cubic-bezier(0.1, 0.7, 0.3, 1)", fill: "backwards" },
    );
    a.finished.catch(() => {}).then(() => puff.remove());
    return a;
  });
}
