// The backdrop the site wears, the same on every page and on the next visit. head.html puts the saved
// one on before anything is drawn.
// hui's backdrops: the accent hue it gives each, and the hue of the scene itself, which the page takes on.
// The order is that of the thumbnails in thumbs-*.webp.
export const LOOKS = {
  aurora: [250, 240],
  sakura: [5, 352],
  synthwave: [335, 312],
  lanterns: [55, 292],
  city: [70, 300],
  koi: [40, 178],
  lighthouse: [80, 262],
  balloons: [25, 300],
  snow: [225, 256],
  abyss: [195, 232],
  orbit: [280, 282],
  galaxy: [15, 276],
  forest: [145, 160],
  dunes: [65, 42],
  eclipse: [90, 88],
  dusk: [355, 325],
  tide: [200, 222],
  nebula: [310, 300],
  prism: [340, 320],
  matrix: [148, 156],
  contours: [170, 160],
  ember: [45, 32],
};
export const names = Object.keys(LOOKS);
const arts = import.meta.glob("./art/*.svg", { eager: true, query: "?url", import: "default" });
const daylight = matchMedia("(prefers-color-scheme: light)");
const system = () => (daylight.matches ? "light" : "dark");
const root = document.documentElement;

const full = (url) => new URL(url, location.href).href;
export const artUrl = (name, theme) => full(arts[`./art/${name}-${theme}.svg`]);
export const title = (name) => name[0].toUpperCase() + name.slice(1);

let saved = {};
try {
  saved = JSON.parse(localStorage.getItem("look")) ?? {};
} catch {
  // Storage is off or holds something else: the site starts with its default.
}
export const worn = {
  name: names.includes(saved.name) ? saved.name : "lighthouse",
  theme: saved.theme ?? system(),
};

/** What head.html put on can be missing or from an older build of the site. */
export function correct(parent, url) {
  if (worn.name === "lighthouse") return;
  parent.querySelector("source")?.remove();
  const image = parent.querySelector("img");
  if (image.src !== url) image.src = url;
}

/** Puts the colours on and remembers them. The theme is only kept while it is not the system's. */
export function wear(name, theme, pictures = {}) {
  Object.assign(worn, { name, theme });
  const [hue, ground] = LOOKS[name];
  root.dataset.theme = theme;
  root.style.setProperty("--hue", hue);
  root.style.setProperty("--ground", ground);
  followTheme();
  saved = { name, hue, ground, art: { dark: artUrl(name, "dark"), light: artUrl(name, "light") }, ...pictures };
  if (theme !== system()) saved.theme = theme;
  try {
    localStorage.setItem("look", JSON.stringify(saved));
  } catch {
    // Not remembered, then.
  }
}

/** The other pictures follow the system unless they are told the theme. */
export function followTheme() {
  for (const s of document.querySelectorAll("source")) s.media = worn.theme === "light" ? "all" : "not all";
}

/** Without a choice of their own, visitors get their system's theme, also when it changes. */
export function onSystemTheme(change) {
  daylight.addEventListener("change", () => saved.theme || change(system()));
}

/** Fills a fieldset with the backdrops. Radio buttons, so the arrow keys go through them and Tab passes them in one step. */
export function picker(fieldset, choose, preview = () => {}) {
  names.forEach((name, i) => {
    const r = document.createElement("input");
    r.type = "radio";
    r.name = "look";
    r.value = name;
    r.title = title(name);
    r.setAttribute("aria-label", r.title);
    r.checked = name === worn.name;
    r.style.setProperty("--i", i);
    r.addEventListener("change", () => choose(name));
    r.addEventListener("pointerenter", () => preview(name));
    fieldset.append(r);
  });
  const chosen = fieldset.querySelector(":checked");
  fieldset.scrollLeft = chosen.offsetLeft - fieldset.clientWidth / 2;
}
