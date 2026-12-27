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
