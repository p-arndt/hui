import "@fontsource-variable/host-grotesk";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "./site.css";

// The big button downloads for the visitor's own system. Phones keep the link to the download page.
const ua = navigator.userAgent;
const phone = /Android|iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
const os = phone ? null : /Windows/.test(ua) ? "windows" : /Mac/.test(ua) ? "macos" : /Linux/.test(ua) ? "linux" : null;
const main = document.querySelector("[data-download]");
if (os && main) {
  main.href = main.dataset[os];
  main.textContent = `Download for ${{ windows: "Windows", macos: "macOS", linux: "Linux" }[os]}`;
}

for (const button of document.querySelectorAll("button[data-copy]")) {
  button.hidden = false;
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
const looks = document.querySelector("[data-looks]");
if (looks) {
  const stage = document.querySelector("[data-look]");
  let current = "aurora";

  const show = async (name) => {
    current = name;
    for (const b of looks.children) b.setAttribute("aria-pressed", String(b.dataset.name === name));
    const next = new Image(1440, 888);
    next.src = shots[`./looks/${name}-${light.matches ? "light" : "dark"}.webp`];
    next.alt = `hui with the backdrop ${name}`;
    await next.decode().catch(() => {});
    // A later click has overtaken this one.
    if (current !== name) return;
    document.documentElement.style.setProperty("--hue", LOOKS[name]);
    const old = [...stage.children];
    stage.append(next);
    await next.animate({ opacity: [0, 1] }, { duration: 350, easing: "ease-out" }).finished;
    for (const e of old) e.remove();
  };

  Object.keys(LOOKS).forEach((name, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.name = name;
    b.title = name[0].toUpperCase() + name.slice(1);
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(name === current));
    b.style.setProperty("--i", i);
    b.addEventListener("click", () => show(name));
    looks.append(b);
  });
  light.addEventListener("change", () => show(current));
}
