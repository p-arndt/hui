import "@fontsource-variable/host-grotesk";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "./site.css";

// The big buttons download for the visitor's own system. Phones keep the link to the download page.
const SYSTEMS = {
  windows: ["Windows", "For 64-bit Windows."],
  macos: ["macOS", "For Apple silicon, macOS 13 or newer."],
  linux: ["Linux", "For x86-64, Ubuntu 24.04, Debian 13 or newer."],
};
const { os } = document.documentElement.dataset;
if (os) {
  const [name, needs] = SYSTEMS[os];
  for (const a of document.querySelectorAll("[data-download]")) {
    a.href = a.dataset[os];
    a.textContent = `Download for ${name}`;
  }
  document.querySelector("[data-needs]")?.append(needs);
}

for (const button of document.querySelectorAll("button[data-copy]")) {
  button.hidden = false;
  button.setAttribute("aria-live", "polite");
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.previousElementSibling.textContent.trim());
      button.textContent = "Copied";
    } catch {
      getSelection()?.selectAllChildren(button.previousElementSibling);
      button.textContent = "Selected";
    }
    setTimeout(() => (button.textContent = "Copy"), 1600);
  });
}

// "Make it look like yours": pick one of hui's backdrops and the picture of the app wears it. The
// order is that of the thumbnails in thumbs-*.webp; the number is the accent hue hui gives it.
const LOOKS = {
  aurora: 250,
  sakura: 5,
  synthwave: 335,
  lanterns: 55,
  city: 70,
  koi: 40,
  lighthouse: 80,
  balloons: 25,
  snow: 225,
  abyss: 195,
  orbit: 280,
  galaxy: 15,
  forest: 145,
  dunes: 65,
  eclipse: 90,
  dusk: 355,
  tide: 200,
  nebula: 310,
  prism: 340,
  matrix: 148,
  contours: 170,
  ember: 45,
};
const shots = import.meta.glob("./looks/*.webp", { eager: true, query: "?url", import: "default" });
const light = matchMedia("(prefers-color-scheme: light)");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const looks = document.querySelector("[data-looks]");
if (looks) {
  const stage = document.querySelector("[data-look]");
  const label = looks.querySelector("[data-look-name]");
  const title = (name) => name[0].toUpperCase() + name.slice(1);
  const url = (name) => shots[`./looks/${name}-${light.matches ? "light" : "dark"}.webp`];
  let current = "balloons";

  const show = async (name) => {
    current = name;
    label.textContent = title(name);
    const next = new Image(1440, 888);
    next.src = url(name);
    next.alt = `hui with the backdrop ${name}`;
    const loaded = await next.decode().then(() => true, () => false);
    // A later choice has overtaken this one, or there is nothing to show.
    if (current !== name || !loaded) return;
    document.documentElement.style.setProperty("--hue", LOOKS[name]);
    const old = [...stage.children];
    stage.append(next);
    await next.animate({ opacity: [0, 1] }, { duration: calm.matches ? 0 : 350, easing: "ease-out" }).finished;
    for (const e of old) e.remove();
  };

  // Radio buttons, so the arrow keys go through them and Tab passes them in one step.
  Object.keys(LOOKS).forEach((name, i) => {
    const r = document.createElement("input");
    r.type = "radio";
    r.name = "look";
    r.value = name;
    r.title = title(name);
    r.setAttribute("aria-label", r.title);
    r.checked = name === current;
    r.style.setProperty("--i", i);
    r.addEventListener("change", () => show(name));
    r.addEventListener("pointerenter", () => (new Image().src = url(name)), { once: true });
    looks.append(r);
  });
  looks.hidden = false;
  light.addEventListener("change", () => show(current));
}

// "On this page" marks the part you are reading.
const toc = document.querySelector(".toc");
if (toc) {
  const links = [...toc.children];
  const parts = links.map((a) => document.querySelector(a.hash));
  let marked;
  const mark = () => {
    const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const last = parts.findLastIndex((e) => e.getBoundingClientRect().top < innerHeight * 0.35);
    const at = end ? links.length - 1 : Math.max(last, 0);
    if (links[at] === marked) return;
    marked?.removeAttribute("aria-current");
    marked = links[at];
    marked.setAttribute("aria-current", "true");
    // On narrow screens the list is one line that scrolls sideways.
    toc.scrollTo({ left: marked.offsetLeft - toc.clientWidth / 3 });
  };
  addEventListener("scroll", mark, { passive: true });
  addEventListener("resize", mark);
  mark();
}
