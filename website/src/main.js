import "@fontsource-variable/host-grotesk";
import "@fontsource/atkinson-hyperlegible-mono/400.css";
import "./site.css";
import { artUrl, correct, followTheme, onSystemTheme, picker, wear, worn } from "./look.js";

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

// "On this page" marks the part you are reading.
const toc = document.querySelector(".toc");
if (toc) {
  const links = [...toc.children];
  const parts = links.map((a) => document.querySelector(a.hash));
  let marked;
  const mark = () => {
    const end = scrollY > 0 && innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    const last = parts.findLastIndex((e) => e.getBoundingClientRect().top < innerHeight * 0.2);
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

// The header lies on the scene until the page is scrolled.
const header = document.querySelector(".top");
const settle = () => header.classList.toggle("scrolled", scrollY > 24);
addEventListener("scroll", settle, { passive: true });
settle();

// The scene on top of the other pages. The start page changes its own (home.js).
document.documentElement.dataset.theme = worn.theme;
followTheme();
const banner = document.querySelector(".banner [data-sky]");
if (banner) {
  correct(banner, artUrl(worn.name, worn.theme));
  const change = async (name, theme) => {
    const next = new Image(480, 440);
    next.src = artUrl(name, theme);
    next.alt = "";
    wear(name, theme);
    await next.decode().catch(() => {});
    if (worn.name !== name || worn.theme !== theme) return;
    const old = [...banner.children];
    banner.append(next);
    await next.animate({ opacity: [0, 1] }, { duration: 500, easing: "ease-out" }).finished;
    for (const e of old) e.remove();
  };
  onSystemTheme((theme) => change(worn.name, theme));
  const looks = document.querySelector("[data-looks]");
  if (looks) {
    picker(looks, (name) => change(name, worn.theme));
    looks.hidden = false;
  }
}
