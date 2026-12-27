// The state of the demo window, and the tour that plays in it until someone takes over.
import { FILES, HOSTS, answer, webTag, type Host, type Line } from "./server";

export type Kind = "shell" | "files" | "docker";
export interface Tab {
  id: number;
  host: Host;
  kind: Kind;
  lines: Line[];
  input: string;
}
class Stopped extends Error {}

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
  /** The tour is playing; the first touch ends it. */
  touring = $state(false);

  saved = $state<Record<string, string>>({ ...FILES });
  draft = $state<Record<string, string>>({ ...FILES });
  file = $state<string | null>(null);
  updating = $state(false);
  web = $state({ tag: "1.8.2", up: "Up 2 hours" });
  logs = $state(LOGS.slice(0, 5));

  #ids = 0;
  #last = 0;
  #tour = 0;

  tab = $derived(this.tabs.find((t) => t.id === this.active));
  dirty = $derived(!!this.file && this.draft[this.file] !== this.saved[this.file]);

  constructor() {
    this.reset();
  }

  reset(): void {
    this.tabs = [];
    this.saved = { ...FILES };
    this.draft = { ...FILES };
    this.file = null;
    this.web = { tag: "1.8.2", up: "Up 2 hours" };
    this.logs = LOGS.slice(0, 5);
    this.updating = false;
    this.leader = this.palette = false;
    this.sidebar = true;
    const tab = this.open("prod-web-1", "shell");
    this.#run(tab, "uptime");
  }

  isOpen = (name: string) => this.tabs.some((t) => t.host.name === name);

  open(name: string, kind: Kind, fresh = false): Tab {
    const there = !fresh && this.tabs.find((t) => t.host.name === name && t.kind === kind);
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
    this.open(this.tab?.host.name ?? "prod-web-1", kind, fresh);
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
    const at = this.tabs.findIndex((t) => t.id === id);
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

  stop(): void {
    this.#tour++;
    this.touring = false;
  }

  async tour(): Promise<void> {
    const turn = ++this.#tour;
    this.touring = true;
    const wait = async (ms: number) => {
      await pause(ms);
      if (turn !== this.#tour) throw new Stopped();
    };
    const type = async (tab: Tab, text: string) => {
      for (const letter of text) {
        tab.input += letter;
        await wait(45 + Math.random() * 55);
      }
      await wait(260);
      this.enter(tab);
    };
    try {
      for (;;) {
        const shell = this.open("prod-web-1", "shell");
        await wait(1200);
        await type(shell, "docker compose ps");
        await wait(2200);

        this.here("files");
        await wait(1100);
        const name = "docker-compose.yml";
        this.file = name;
        await wait(1300);
        // web 1.8.2 becomes 1.8.3, one key at a time.
        const edit = (tag: string) => (this.draft[name] = this.saved[name].replace(/(example\/web:)\S+/, `$1${tag}`));
        edit("1.8.");
        await wait(420);
        edit("1.8.3");
        await wait(1200);
        this.save();
        await wait(1500);

        this.here("docker");
        await wait(1500);
        await this.update();
        await wait(2600);

        this.activate(shell.id);
        await wait(700);
        await type(shell, "docker compose ps");
        await wait(4500);
        this.reset();
      }
    } catch (e) {
      if (!(e instanceof Stopped)) throw e;
    }
  }
}

export const prompt = (h: Host) => `${h.user}@${h.name}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
