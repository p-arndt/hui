export const REPO = "https://github.com/p-arndt/hui";
export const RELEASES = `${REPO}/releases/latest`;
export type Os = "windows" | "darwin" | "linux";

export const version = __RELEASE__?.version;
export const fileOf = (os: Os) => __RELEASE__?.files[os].url ?? RELEASES;
export const sizeOf = (os: Os) => (__RELEASE__ ? `${(__RELEASE__.files[os].size / 1e6).toFixed(1)} MB` : "");

const RAW = "https://raw.githubusercontent.com/p-arndt/hui/main";
export const PLATFORMS: { os: Os; name: string; needs: string; packages?: string; command: string; shell: string; note: string }[] = [
  {
    os: "windows",
    name: "Windows",
    needs: "64-bit",
    command: `irm ${RAW}/install.ps1 | iex`,
    shell: "PowerShell",
    note: "hui.exe is not signed yet, so SmartScreen may ask the first time. Choose More info, then Run anyway.",
  },
  {
    os: "darwin",
    name: "macOS",
    needs: "Apple silicon, macOS 13 or newer",
    command: `curl -fsSL ${RAW}/install.sh | sh`,
    shell: "Terminal",
    note: "The command starts without a warning. If you download the file, allow it once under System Settings, Privacy & Security, Open Anyway.",
  },
  {
    os: "linux",
    name: "Linux",
    needs: "x86-64, Ubuntu 24.04, Debian 13 or newer",
    packages: "sudo apt install libgtk-4-1 libwebkitgtk-6.0-4",
    command: `curl -fsSL ${RAW}/install.sh | sh`,
    shell: "Shell",
    note: "Needs GTK 4 and WebKitGTK 6.0. Fedora: gtk4 webkitgtk6.0. Arch: gtk4 webkitgtk-6.0.",
  },
];

/** The system hui could run on here, or null on a phone. */
export function detectOs(): Os | null {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1)) return null;
  if (/Windows/.test(ua)) return "windows";
  if (/Mac/.test(ua)) return "darwin";
  return /Linux/.test(ua) ? "linux" : null;
}
