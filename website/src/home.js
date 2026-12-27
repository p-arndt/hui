import { draw, run } from "./hare.js";
import { live } from "./life.js";
import { artUrl, correct, names, onSystemTheme, picker, title, wear, worn } from "./look.js";

const windows = import.meta.glob("./looks/*.webp", { eager: true, query: "?url", import: "default" });
const windowUrl = (name, theme) => new URL(windows[`./looks/${name}-${theme}.webp`], location.href).href;

const $ = (part) => document.querySelector(`[data-${part}]`);
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const hero = $("hero");
const stage = $("stage");
const hare = $("hare");
const seam = $("seam");
const [sky, lowerSky] = document.querySelectorAll("[data-sky]");
draw(hare);
for (const s of [sky, lowerSky]) correct(s, artUrl(worn.name, worn.theme));
correct(stage, windowUrl(worn.name, worn.theme));

// ---- what moves in the scene ----

let stopLife = () => {};
let heroSeen = true;
function startLife() {
  stopLife();
  stopLife = heroSeen && !calm.matches ? live($("life"), worn.name, worn.theme === "dark") : () => {};
}
new IntersectionObserver(([e]) => {
  heroSeen = e.isIntersecting;
  startLife();
}).observe(hero);
calm.addEventListener("change", startLife);

// ---- changing the scene ----

let moving = [];

function planRun(back) {
  const width = hare.offsetWidth;
  const ends = [-width * 0.75, hero.clientWidth + width * 0.75];
  if (back) ends.reverse();
  return run(hare, { from: ends[0], to: ends[1], ground: $("dock").offsetTop - hare.offsetHeight * 0.81 });
}

/** Uncovers element behind a slanted edge that keeps to the hare. */
function uncover(element, back, { xs, timing }) {
  const all = hero.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const lean = (y) => all.height * 0.05 * (1 - (2 * y) / all.height);
  const side = back ? box.width : 0;
  const clipPath = xs.map((x) => {
    const top = x + lean(box.top - all.top) - (box.left - all.left);
    const bottom = x + lean(box.bottom - all.top) - (box.left - all.left);
    return `polygon(${side}px 0, ${top}px 0, ${bottom}px ${box.height}px, ${side}px ${box.height}px)`;
  });
  return element.animate({ clipPath }, timing);
}

const layer = (parent, url, size, alt = "") => {
  const image = new Image(...size);
  image.src = url;
  image.alt = alt;
  return { parent, image, ready: image.decode().catch(() => {}) };
};

async function change(name, theme) {
  const back = names.indexOf(name) < names.indexOf(worn.name);
  const hop = name !== worn.name && !calm.matches && heroSeen;
  Object.assign(asked, { name, theme });
  $("look-name").textContent = title(name);
  const layers = [
    layer(sky, artUrl(name, theme), [480, 440]),
    layer(stage, windowUrl(name, theme), [2560, 1600], `hui with the backdrop ${name}`),
    layer(lowerSky, artUrl(name, theme), [480, 440]),
  ];
  await Promise.all(layers.map((l) => l.ready));
  // A later choice has overtaken this one.
  if (asked.name !== name || asked.theme !== theme) return;

  for (const a of moving) a.finish();
  const old = layers.flatMap((l) => [...l.parent.children]);
  for (const l of layers) l.parent.append(l.image);
  wear(name, theme, { window: { dark: windowUrl(name, "dark"), light: windowUrl(name, "light") } });
  labelSwitch();

  stopLife();
  const canvas = $("life");
  canvas.style.opacity = 0;
  const fade = (image, duration) => image.animate({ opacity: [0, 1] }, { duration, easing: "ease-out" });
  if (hop) {
    const plan = planRun(back);
    moving = [
      uncover(layers[0].image, back, plan),
      uncover(layers[1].image, back, plan),
      // left, not transform: that would run on the compositor, a frame ahead of the edge.
      seam.animate({ left: plan.xs.map((x) => `${x}px`), opacity: plan.xs.map(() => 1) }, { ...plan.timing, fill: "none" }),
      ...plan.start(),
      fade(layers[2].image, 600),
    ];
    for (const a of moving) a.startTime = document.timeline.currentTime;
  } else moving = layers.map((l) => fade(l.image, calm.matches ? 0 : 700));

  const mine = moving;
  await Promise.all(mine.map((a) => a.finished));
  for (const e of old) e.remove();
  if (moving !== mine) return;
  for (const a of mine) a.cancel();
  moving = [];
  startLife();
  canvas.style.opacity = "";
}
const asked = { ...worn };

// ---- the dock ----

const load = (url) => (new Image().src = url);
$("dock").hidden = false;
$("look-name").textContent = title(worn.name);
picker($("looks"), (name) => change(name, asked.theme), (name) => {
  load(artUrl(name, asked.theme));
  load(windowUrl(name, asked.theme));
});
const themeSwitch = $("theme-switch");
function labelSwitch() {
  themeSwitch.title = asked.theme === "dark" ? "Switch to day" : "Switch to night";
  themeSwitch.setAttribute("aria-label", themeSwitch.title);
}
labelSwitch();
themeSwitch.addEventListener("click", () => change(asked.name, asked.theme === "dark" ? "light" : "dark"));
onSystemTheme((theme) => change(asked.name, theme));

// It comes by once when the page opens, so that it is no surprise later.
if (!calm.matches && scrollY < 200) setTimeout(() => moving.length || planRun(false).start(), 600);

// ---- the tour ----

const steps = [...$("tour").querySelectorAll(".step")];
const reading = new IntersectionObserver(
  (entries) => {
    for (const e of entries)
      if (e.isIntersecting) for (const s of steps) s.classList.toggle("active", s === e.target.parentElement);
  },
  { rootMargin: "-46% 0px -46% 0px" },
);
for (const s of steps) reading.observe(s.firstElementChild);

// ---- the keyboard ----

/** What each key does after Ctrl+O, as on the Keys page. */
const DOES = {
  Tab: "The tab before",
  w: "Close the tab",
  r: "Reconnect",
  t: "Tunnels",
  o: "Back to the servers",
  p: "Find anything by name",
  d: "Disconnect",
  f: "Files",
  h: "Previous tab",
  l: "Next tab",
  c: "Docker",
  b: "Show or hide the sidebar",
  n: "Another shell",
  ",": "Settings",
  "/": "Find in the terminal",
};
for (let i = 1; i <= 9; i++) DOES[i] = `Tab ${i}`;
/** The keys of a keyboard, and how wide the ones without a letter are. */
const ROWS = [
  [..."`1234567890-=", 2],
  ["Tab", ..."qwertyuiop[]", 1.5],
  [1.75, ..."asdfghjkl;'", 2.25],
  [2.25, ..."zxcvbnm,./", 2.75],
];
const caps = {};
const press = (key) => {
  for (const [k, cap] of Object.entries(caps)) cap.classList.toggle("on", k === key);
  $("does").textContent = DOES[key];
};
for (const row of ROWS) {
  const line = document.createElement("div");
  for (const key of row) {
    const does = typeof key === "string" && DOES[key];
    const cap = document.createElement(does ? "button" : "span");
    if (typeof key === "number") cap.style.setProperty("--u", key);
    else cap.textContent = key.length === 1 ? key.toUpperCase() : key;
    if (key === "Tab") cap.style.setProperty("--u", 1.5);
    if (!does) cap.ariaHidden = "true";
    else {
      cap.type = "button";
      cap.setAttribute("aria-label", `${key}: ${does}`);
      for (const event of ["pointerenter", "focus", "click"]) cap.addEventListener(event, () => press(key));
      caps[key] = cap;
    }
    line.append(cap);
  }
  $("board").append(line);
}
press("f");
let boardSeen = false;
new IntersectionObserver(([e]) => (boardSeen = e.isIntersecting), { threshold: 0.4 }).observe($("board"));
addEventListener("keydown", (e) => {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (boardSeen && caps[key] && !e.ctrlKey && !e.metaKey && !e.altKey) press(key);
});
