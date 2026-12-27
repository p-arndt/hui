// The state of the window: the site's own pages and the invented servers, each in a tab.
import { FILES, HOSTS, answer, webTag, type Host, type Line } from "./server";

export type Kind = "shell" | "files" | "docker";
export const PAGES = ["hui", "download", "backdrops", "keys"] as const;
export type Page = (typeof PAGES)[number];
export const TITLES: Record<Page, string> = { hui: "Start", download: "Download", backdrops: "Backdrops", keys: "Keys" };
export interface Tab {
  id: number;
  /** A page of the site has no server behind it. */
  host: Host;
  kind: Kind;
  page?: Page;
  lines: Line[];
  input: string;
}
const WELCOME: Line[] = [
  { text: "Welcome to Ubuntu 24.04.2 LTS (GNU/Linux 6.8.0-45-generic x86_64)" },
  { text: "" },
  { text: "Last login: Tue Jul 21 09:04:11 2026 from 10.0.4.18" },
  { text: "" },
];
const LOGS = [
  "INFO  GET /health 200 1ms",
  "INFO  GET /api/orders 200 14ms",
  "INFO  POST /api/orders 201 32ms",
  "WARN  cache miss for orders:latest",
  "INFO  GET /api/orders 200 41ms",
  "INFO  GET /assets/app.js 304 2ms",
];

export class Demo {
  tabs = $state<Tab[]>([]);
  active = $state(0);
  sidebar = $state(true);
  leader = $state(false);
  palette = $state(false);

  saved = $state<Record<string, string>>({ ...FILES });
  draft = $state<Record<string, string>>({ ...FILES });
  file = $state<string | null>(null);
  updating = $state(false);
  web = $state({ tag: "1.8.2", up: "Up 2 hours" });
  logs = $state(LOGS.slice(0, 5));

  #ids = 0;
  #last = 0;

  tab = $derived(this.tabs.find((t) => t.id === this.active));
  dirty = $derived(!!this.file && this.draft[this.file] !== this.saved[this.file]);

  constructor() {
    for (const page of PAGES) this.show(page);
    this.show("hui");
  }

  /** Goes to a page's tab. They are all open from the start and stay open. */
  show(page: Page): void {
    const there = this.tabs.find((t) => t.page === page);
    if (there) return this.activate(there.id);
    this.tabs.push({ id: ++this.#ids, host: HOSTS[0], kind: "shell", page, lines: [], input: "" });
    this.activate(this.#ids);
  }

  isOpen = (name: string) => this.tabs.some((t) => !t.page && t.host.name === name);

  open(name: string, kind: Kind, fresh = false): Tab {
    const there = !fresh && this.tabs.find((t) => !t.page && t.host.name === name && t.kind === kind);
    if (there) {
      this.activate(there.id);
      return there;
    }
    const host = HOSTS.find((h) => h.name === name)!;
    this.tabs.push({ id: ++this.#ids, host, kind, lines: kind === "shell" ? [...WELCOME] : [], input: "" });
    this.activate(this.#ids);
    return this.tabs[this.tabs.length - 1];
  }
  /** Another tab on the host in front, as the leader's keys open them. */
  here(kind: Kind, fresh = false): void {
    this.open(this.tab && !this.tab.page ? this.tab.host.name : "prod-web-1", kind, fresh);
  }
  activate(id: number): void {
    if (id !== this.active) this.#last = this.active;
    this.active = id;
  }
  back(): void {
    if (this.tabs.some((t) => t.id === this.#last)) this.activate(this.#last);
  }
  step(by: number): void {
    const at = this.tabs.findIndex((t) => t.id === this.active);
    if (this.tabs.length) this.activate(this.tabs[(at + by + this.tabs.length) % this.tabs.length].id);
  }
  close(id: number): void {
    const at = this.tabs.findIndex((t) => t.id === id && !t.page);
    if (at < 0) return;
    this.tabs.splice(at, 1);
    if (this.active === id) this.active = this.tabs[Math.max(0, at - 1)]?.id ?? 0;
  }

  enter(tab: Tab): void {
    const input = tab.input;
    tab.input = "";
    if (input.trim() === "clear") tab.lines = [];
    else if (/^\s*(exit|logout)\s*$/.test(input)) this.close(tab.id);
    else this.#run(tab, input);
  }
  #run(tab: Tab, input: string): void {
    tab.lines.push({ prompt: prompt(tab.host), text: input }, ...answer(input, tab.host, this.saved, this.web));
    if (tab.lines.length > 200) tab.lines.splice(0, tab.lines.length - 200);
  }

  save(): void {
    if (this.file) this.saved[this.file] = this.draft[this.file];
  }

  /** Compose pulls the tag in the saved file and starts web again. */
  async update(): Promise<void> {
    if (this.updating) return;
    this.updating = true;
    const tag = webTag(this.saved["docker-compose.yml"]);
    this.log(`Pulling ghcr.io/example/web:${tag}`);
    await pause(1300);
    this.log("Recreating web");
    await pause(900);
    this.web = { tag, up: "Up 3 seconds" };
    this.log(`INFO  web ${tag} listening on :8080`);
    this.updating = false;
  }
  log(line = LOGS[Math.floor(Math.random() * LOGS.length)]): void {
    this.logs = [...this.logs.slice(-40), line];
  }

}

export const prompt = (h: Host) => `${h.user}@${h.name}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
