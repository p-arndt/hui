// Pure helpers for the file browser: paths (POSIX), sizes, times and file kinds.

export type FileKind = "dir" | "code" | "text" | "archive" | "image" | "file";

const CODE = new Set([
  "js", "mjs", "cjs", "ts", "tsx", "jsx", "svelte", "vue", "go", "rs", "py", "rb", "php", "java", "kt",
  "c", "h", "cc", "cpp", "hpp", "cs", "swift", "sh", "bash", "zsh", "fish", "ps1", "lua", "sql",
  "json", "jsonc", "yaml", "yml", "toml", "xml", "html", "htm", "css", "scss", "less", "nix", "tf",
  "dockerfile", "makefile", "mk",
]);
const TEXT = new Set(["txt", "md", "markdown", "rst", "log", "conf", "cfg", "ini", "env", "csv", "tsv", "lock"]);
const ARCHIVE = new Set(["zip", "tar", "gz", "tgz", "bz2", "xz", "zst", "7z", "rar", "deb", "rpm", "jar"]);
const IMAGE = new Set(["png", "jpg", "jpeg", "gif", "svg", "webp", "bmp", "ico", "tif", "tiff", "avif"]);

export function fileKind(name: string, isDir: boolean): FileKind {
  if (isDir) return "dir";
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : name.startsWith(".") ? name.slice(1).toLowerCase() : "";
  if (CODE.has(ext) || CODE.has(name.toLowerCase())) return "code";
  if (TEXT.has(ext) || (name.startsWith(".") && dot <= 0)) return "text";
  if (ARCHIVE.has(ext)) return "archive";
  if (IMAGE.has(ext)) return "image";
  return "file";
}

/** 0 B, 1.2 KB, 340 MB ... */
export function humanSize(n: number): string {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${units[i]}`;
}

/** Unix seconds to "just now", "12 min ago", "3 h ago", "5 d ago", then a date. */
export function relTime(sec: number, now = Date.now()): string {
  if (!sec || sec <= 0) return "—";
  const d = Math.max(0, now / 1000 - sec);
  if (d < 45) return "just now";
  if (d < 3600) return `${Math.round(d / 60)} min ago`;
  if (d < 86400) return `${Math.round(d / 3600)} h ago`;
  if (d < 86400 * 30) return `${Math.round(d / 86400)} d ago`;
  return new Date(sec * 1000).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function absTime(sec: number): string {
  return sec > 0 ? new Date(sec * 1000).toLocaleString() : "";
}

/** POSIX join that handles the "/" root without doubling slashes. */
export function joinPath(dir: string, name: string): string {
  if (!dir) return name;
  return dir.endsWith("/") ? dir + name : `${dir}/${name}`;
}

export function parentPath(p: string): string {
  const trimmed = p.length > 1 ? p.replace(/\/+$/, "") : p;
  const i = trimmed.lastIndexOf("/");
  return i <= 0 ? "/" : trimmed.slice(0, i);
}

/** Breadcrumb crumbs: the root plus one crumb per segment, each with its absolute path. */
export function crumbsOf(p: string): { label: string; path: string }[] {
  const out = [{ label: "/", path: "/" }];
  let acc = "";
  for (const seg of p.split("/").filter(Boolean)) {
    acc += "/" + seg;
    out.push({ label: seg, path: acc });
  }
  return out;
}

/** One row of the explorer tree. */
export interface TreeNode {
  path: string;
  name: string;
  isDir: boolean;
  depth: number;
  entry: import("$bindings/hui/services/models").FileEntry;
}
