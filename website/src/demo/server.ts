// The invented servers in the demo window, and just enough of a shell to type into.
export interface Host {
  name: string;
  user: string;
  address: string;
  folder: string;
}
export const HOSTS: Host[] = [
  { name: "nas", user: "admin", address: "10.0.4.20", folder: "Home" },
  { name: "pi-hole", user: "pi", address: "10.0.4.21", folder: "Home" },
  { name: "prod-db", user: "postgres", address: "10.0.8.5", folder: "Prod" },
  { name: "prod-web-1", user: "deploy", address: "10.0.8.7", folder: "Prod" },
  { name: "prod-web-2", user: "deploy", address: "10.0.8.8", folder: "Prod" },
  { name: "staging", user: "deploy", address: "10.0.9.2", folder: "Staging" },
  { name: "build-box", user: "ci", address: "10.0.9.14", folder: "Staging" },
];
export const FOLDERS = [...new Set(HOSTS.map((h) => h.folder))];

export const FILES: Record<string, string> = {
  "docker-compose.yml": `services:
  web:
    image: ghcr.io/example/web:1.8.2
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    env_file: .env
    depends_on: [db, cache]

  db:
    image: postgres:16-alpine
    volumes:
      - pgdata:/var/lib/postgresql/data

  cache:
    image: redis:7-alpine

volumes:
  pgdata:
`,
  "deploy.sh": `#!/usr/bin/env bash
set -euo pipefail

cd /home/deploy
docker compose pull
docker compose up -d --remove-orphans
docker image prune -f
echo "deployed"
`,
  "main.py": `from fastapi import FastAPI

app = FastAPI()


@app.get("/health")
def health():
    return {"status": "ok"}
`,
  "notes.txt": `Backups run at 03:00.
The certificate renews itself.
`,
};

export const webTag = (compose: string) => compose.match(/example\/web:(\S+)/)?.[1] ?? "latest";

export interface Line {
  text: string;
  /** The prompt before a typed command. */
  prompt?: string;
}
const out = (text: string): Line[] => text.split("\n").map((line) => ({ text: line }));

/** What the server answers. state is what the other tabs have changed on it. */
export function answer(input: string, host: Host, files: Record<string, string>, web: { tag: string; up: string }): Line[] {
  const [cmd, ...args] = input.trim().split(/\s+/);
  const compose = `NAME    IMAGE                          STATUS        PORTS
web     ${`ghcr.io/example/web:${web.tag}`.padEnd(30)} ${web.up.padEnd(13)} 127.0.0.1:8080->8080/tcp
db      postgres:16-alpine             Up 37 days    5432/tcp
cache   redis:7-alpine                 Up 37 days    6379/tcp`;
  switch (cmd) {
    case "":
      return [];
    case "help":
      return out("This server is made up, but try: ls, cat deploy.sh, uptime, df -h, free -h,\ndocker compose ps, whoami, hostname, hop, clear");
    case "ls":
      return out(Object.keys(files).join("  "));
    case "pwd":
      return out(`/home/${host.user}`);
    case "whoami":
      return out(host.user);
    case "hostname":
      return out(host.name);
    case "uname":
      return out(`Linux ${host.name} 6.8.0-45-generic x86_64 GNU/Linux`);
    case "date":
      return out(new Date().toString());
    case "echo":
      return out(args.join(" "));
    case "uptime":
      return out(" 09:14:22 up 37 days,  4:12,  1 user,  load average: 0.18, 0.24, 0.21");
    case "df":
      return out("Filesystem      Size  Used Avail Use% Mounted on\n/dev/vda1        78G   32G   43G  43% /\n/dev/vdb1       196G   88G  100G  47% /srv/backups");
    case "free":
      return out("        total   used   free\nMem:    7.8Gi  2.9Gi  4.9Gi\nSwap:   2.0Gi     0B  2.0Gi");
    case "cat": {
      const file = files[args[0]];
      return out(file?.trimEnd() ?? `cat: ${args[0] ?? ""}: No such file or directory`);
    }
    case "docker":
      return args[0] === "ps" || args.join(" ") === "compose ps" ? out(compose) : out("Try: docker compose ps");
    case "hop":
    case "hui":
      return out("  (\\_/)\n  ( •.•)   already here.\n  / > >");
    case "sudo":
      return out(`${host.user} is not in the sudoers file. This incident will be reported. Kidding.`);
    case "vim":
    case "nano":
      return out("In hui, press Ctrl+O then f: the files are one tab away.");
    default:
      return out(`${cmd}: command not found. Try help.`);
  }
}

export interface Token {
  text: string;
  kind?: "key" | "string" | "number" | "comment" | "word";
}
const TOKENS =
  /(?<comment>#.*$)|(?<string>"[^"]*"|'[^']*')|(?<key>^\s*(?:- )?[\w.-]+(?=:(?:\s|$)))|(?<word>\b(?:from|import|def|return|set|cd|echo|docker|if|then|fi)\b)|(?<number>\b\d+(?:\.\d+)*\b)/gm;

/** Enough colour for the few files here. */
export function highlight(line: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKENS)) {
    if (m.index > at) tokens.push({ text: line.slice(at, m.index) });
    const kind = Object.entries(m.groups ?? {}).find(([, v]) => v !== undefined)?.[0] as Token["kind"];
    tokens.push({ text: m[0], kind });
    at = m.index + m[0].length;
  }
  if (at < line.length) tokens.push({ text: line.slice(at) });
  return tokens;
}
